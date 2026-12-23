/* 云朵软捏捏：2.5D 软胶表面 + 统一受力场（纯函数，无 React 依赖）。
   原始力度经 shapeResponse（p^0.6 非线性曲线）得到响应力度 r。
   云朵被视为有厚度的俯视表面：sampleSurface(p, press, force, stretch, dragAngle)
   对任意材质点返回同一套受力结果——修正后的二维位置 (x, y)、局部高度场 height
   与固定光方向下的受光斜率 lightTilt。它由三部分叠加而成：
   1. 局部高度场：手指下方高斯凹陷（负高度）+ 周围被挤出的环形隆起（正高度）；
   2. 二维表面流动 = -gain · ∇h：凹陷内材料向按压点收束（俯视缩短），环峰外被向外推挤；
      轮廓采样同一位移场，所以边缘按压出现真实内陷、两侧/远侧被挤鼓；
   3. 整体 squash（横向摊开、纵向压矮、略微下沉）与拖动拉伸/局部拉扯。
   表面光照由高度场梯度与固定光方向（SVG 坐标系左上）导出：迎光处泛白高光，
   背光处泛淡紫灰柔影；sampleSurfaceLobes 在材质空间对受光斜率场取样求背光谷/迎光峰，
   由 Hessian 主轴量出等值瓣形状并生成至多 4 枚随材质一起形变、旋转的柔光核/柔影核
   （sampleSurfaceLobes 的锚点与渐变发射器都由同一受力场推动）；材质空间的主高光、
   反光斑也由同一流场推动。零力度时所有位移、高度、受光量与光照层严格为 0。
   轮廓与表面光照共享同一份采样结果，不再有独立椭圆 dent 贴片。 */

export interface CloudPoint {
  x: number
  y: number
}

export const CLOUD_VIEWBOX = { width: 600, height: 420 } as const

/* 云朵视觉中心（键盘按压点也落在身体中心，偏向饱满的下半部）。 */
export const CLOUD_CENTER: CloudPoint = { x: 300, y: 226 }

/* 26 个轮廓锚点（顺时针），不使用随机布局：
   顶部一个高圆拱加左右两个低圆瓣，左右各一个饱满侧瓣，底部是向下鼓出的圆肚子。 */
export const CLOUD_BASE_POINTS: readonly CloudPoint[] = [
  { x: 48, y: 268 },
  { x: 50, y: 214 },
  { x: 72, y: 162 },
  { x: 112, y: 116 },
  { x: 160, y: 86 },
  { x: 206, y: 86 },
  { x: 244, y: 112 },
  { x: 268, y: 88 },
  { x: 300, y: 62 },
  { x: 340, y: 52 },
  { x: 380, y: 62 },
  { x: 410, y: 96 },
  { x: 444, y: 88 },
  { x: 486, y: 88 },
  { x: 526, y: 112 },
  { x: 550, y: 154 },
  { x: 558, y: 208 },
  { x: 552, y: 264 },
  { x: 528, y: 314 },
  { x: 486, y: 348 },
  { x: 428, y: 366 },
  { x: 360, y: 376 },
  { x: 292, y: 376 },
  { x: 224, y: 367 },
  { x: 160, y: 348 },
  { x: 100, y: 314 },
]

/* ---------- 有效力度：超过 0.85 后平滑趋近上限，不在上限处突然截断 ---------- */

export const PRESSURE_KNEE = 0.9
export const PRESSURE_CAP = 1.26
export const MAX_EFFECTIVE_PRESSURE = 1.16

/* 原始力度 0–1.3 → 视觉有效力度 0–约 1.15；
   0.9 以内线性，之后用 tanh 平滑压缩，没有硬钳制或平台突变。 */
export function softenPressure(pressure: number): number {
  const raw = Math.max(0, Number.isFinite(pressure) ? pressure : 0)
  if (raw <= PRESSURE_KNEE) return Math.min(raw, MAX_EFFECTIVE_PRESSURE)
  const span = PRESSURE_CAP - PRESSURE_KNEE
  return PRESSURE_KNEE + span * Math.tanh((raw - PRESSURE_KNEE) / span)
}

/* 非线性力度响应曲线：q = p^0.6。
   轻力度被明显抬起，越重增量越小，保证轻触就有柔软反馈、深按仍保留体积感：
   p=0.10→0.25, 0.20→0.38, 0.35→0.53, 0.60→0.74, 0.85→0.91, 1.00→1.00。
   起点连续为 0，不会在接触瞬间跳变。squash / dent / swell 与光影全部使用这同一响应值。 */
export const RESPONSE_EXPONENT = 0.6

export function shapeResponse(pressure: number): number {
  const effective = softenPressure(pressure)
  if (effective <= 0) return 0
  return Math.pow(effective, RESPONSE_EXPONENT)
}

/* ---------- 轮廓与 2.5D 表面参数（viewBox 单位，r = shapeResponse(pressure)，约 0–1.12） ---------- */

/* squash：整体体积守恒的压扁摊开（横向摊开、纵向以贴地线为锚点压矮并略微下沉）。 */
export const SQUASH_WIDEN = 0.09
export const SQUASH_FLATTEN = 0.105
export const SQUASH_GROUND_Y = 374
export const SQUASH_SINK = 2.0

/* 统一表面场：同一高度场同时给出二维流动、轮廓位移与表面受光。
   - CONTACT_RADIUS / SURFACE_DENT_HEIGHT：手指下方高斯凹陷的半径与 r=1 时的表面高度下降；
   - RING_RADIUS / SURFACE_RING_HEIGHT：凹陷周围被挤出材料形成的环形隆起（峰在 RING_RADIUS）；
   - SURFACE_FLOW_GAIN：水平表面流动 = -gain · ∇h；盆内材质向按压点收束，环峰外材质被向外推挤；
   - 半径随响应力度轻微扩张（SURFACE_RADIUS_BASE + SURFACE_RADIUS_GAIN · r），
     所以轻按与深按不只是透明度差异，接触范围与隆起形态也随力度变化；
   - 内部按压时接触/隆起略微横向拉伸，靠近边缘时隆起向云朵内部偏移（EDGE_RING_BIAS）。 */
export const CONTACT_RADIUS = 84
export const RING_RADIUS = 132
export const SURFACE_DENT_HEIGHT = 38
export const SURFACE_RING_HEIGHT = 15
export const SURFACE_FLOW_GAIN = 22
export const SURFACE_RADIUS_BASE = 0.86
export const SURFACE_RADIUS_GAIN = 0.26
export const CONTACT_ANISO_X = 0.06
export const CONTACT_ANISO_Y = 0.05
export const RING_ANISO_X = 0.1
export const RING_ANISO_Y = 0.08
export const EDGE_RING_BIAS = 0.4

/* 光方向固定在 SVG 坐标系（指向光源：左上）；lightTilt = -∇h · L > 0 为迎光，< 0 为背光。 */
export const SURFACE_LIGHT_DIR = { x: -0.6, y: -0.8 } as const

/* 底部由桌面/地面支撑：越靠近底部的轮廓，越不允许局部流动把它向上吸起或向下鼓出。
   权重由 1 平滑降到 GROUND_GUARD_MIN（高度场不受此限制，底部按压仍有表面明暗）。 */
export const GROUND_GUARD_START = 335
export const GROUND_GUARD_END = 377
export const GROUND_GUARD_MIN = 0.15

/* 拖动：整体沿运动方向拉长（上限约 15.5%）、垂直方向收窄，并在按压点附近额外局部拉扯。 */
export const MAX_STRETCH = 0.18
export const STRETCH_ALONG_GAIN = 0.9
export const STRETCH_ACROSS_NARROW = 0.44
export const DRAG_STRETCH_ORIGIN_SHIFT = 0.35
export const LOCAL_PULL_STRENGTH = 13
export const LOCAL_PULL_SIGMA = 118

/* 表面光照渲染：由高度场受光斜率 lightTilt = −∇h · L（固定光方向，左上）直接导出。
   受光斜率在按压点两侧形成一对主极值（背光谷 = 凹陷左上内壁，迎光峰 = 凹陷右下内壁），
   环形隆起外坡与云体边缘另有较弱的次级极值。每帧在云朵材质空间对整片斜率场取样求极值，
   并在极值处由 Hessian 主轴量出“受光等值瓣”的形状，生成材质空间柔影核/柔光核：
     · 位置 = 极值点经同一受力场（表面流动 / squash / 局部拉扯 / 拖动拉伸）映射后的位置；
     · 形状 = 沿等值瓣主轴拉长的有机闭合锚点（非 SVG 椭圆），并逐点再经同一受力场推动；
     · 半径 = 等值瓣半轴（峰值衰减到 LIGHT_LOBE_FALLOFF 的距离）乘扩散系数（迎光 LIGHT_LOBE_SPREAD，背光 LIGHT_LOBE_SHADE_SPREAD 更紧）；
     · 不透明度 = 峰值强度（|lightTilt| / LIGHT_TILT_REFERENCE）的幂函数。
   极值随按压位置与力度移动，零力度时无任何光照层，不存在固定椭圆贴片。
   每片表面只叠 2–4 枚大而柔的渐变层（而不是上百枚小圆片），避免多层渐变抖动累积出织纹。 */
export const LIGHT_TILT_REFERENCE = 0.44
export const LIGHT_LOBE_LIGHT_GAIN = 0.5
export const LIGHT_LOBE_SHADE_GAIN = 0.42
export const LIGHT_LOBE_LIGHT_MAX = 0.62
export const LIGHT_LOBE_SHADE_MAX = 0.5
export const LIGHT_LOBE_EXPONENT = 1.15
export const LIGHT_LOBE_MIN_STRENGTH = 0.045
export const LIGHT_LOBE_ONSET_STRENGTH = 0.11
export const LIGHT_LOBE_FALLOFF = 0.32
export const LIGHT_LOBE_SPREAD = 1.75
/* 背光柔影核比迎光柔光核收得更紧：暗部在视觉上更容易显得“面积大”，
   所以暗壁瓣用更小的扩散系数与半径上限，位置与走向仍由同一受光斜率场决定。 */
export const LIGHT_LOBE_SHADE_SPREAD = 1.42
export const LIGHT_LOBE_RADIUS_MIN = 56
export const LIGHT_LOBE_RADIUS_MAX = 160
export const LIGHT_LOBE_SHADE_RADIUS_MAX = 122
/* 光斑径向渐变的安全收边系数：按光斑全部锚点做最小二乘仿射拟合后，再把渐变椭圆缩小 6%，
   保证渐变椭圆始终落在（受表面流动扭曲的）光斑轮廓以内，路径边界处不会出现硬边或残影。 */
export const LIGHT_LOBE_GRADIENT_INSET = 0.94

export interface SurfaceSample {
  /* 该材质点受力后的 viewBox 坐标（局部表面流动 → squash → 局部拉扯 → 拖动拉伸） */
  x: number
  y: number
  /* 位移向量（viewBox 单位） */
  dx: number
  dy: number
  /* 局部高度场（正 = 材料被挤出隆起，负 = 被压入凹陷），viewBox 等价单位 */
  height: number
  /* 固定光方向上的受光斜率：> 0 迎光，< 0 背光，零力度恒为 0 */
  lightTilt: number
  /* 接触压力（响应力度 × 局部接触核） */
  contact: number
}

interface CubicSegment {
  p0: CloudPoint
  c1: CloudPoint
  c2: CloudPoint
  p1: CloudPoint
}

function round2(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/* 闭合 Catmull-Rom 转三次贝塞尔：经过全部锚点且一阶连续，轮廓始终圆润。 */
export function buildSmoothClosedPath(points: readonly CloudPoint[]): string {
  const count = points.length
  if (count < 3) return ''

  const segments: string[] = [`M ${round2(points[0].x)} ${round2(points[0].y)}`]

  for (let index = 0; index < count; index += 1) {
    const previous = points[(index - 1 + count) % count]
    const current = points[index]
    const next = points[(index + 1) % count]
    const afterNext = points[(index + 2) % count]

    const control1X = current.x + (next.x - previous.x) / 6
    const control1Y = current.y + (next.y - previous.y) / 6
    const control2X = next.x - (afterNext.x - current.x) / 6
    const control2Y = next.y - (afterNext.y - current.y) / 6

    segments.push(
      `C ${round2(control1X)} ${round2(control1Y)} ${round2(control2X)} ${round2(control2Y)} ${round2(next.x)} ${round2(next.y)}`,
    )
  }

  segments.push('Z')
  return segments.join(' ')
}

/* 基础轮廓的三次贝塞尔分段（与 buildSmoothClosedPath 完全一致）。 */
function getBaseSegments(): CubicSegment[] {
  const count = CLOUD_BASE_POINTS.length
  const segments: CubicSegment[] = []
  for (let index = 0; index < count; index += 1) {
    const previous = CLOUD_BASE_POINTS[(index - 1 + count) % count]
    const current = CLOUD_BASE_POINTS[index]
    const next = CLOUD_BASE_POINTS[(index + 1) % count]
    const afterNext = CLOUD_BASE_POINTS[(index + 2) % count]
    segments.push({
      p0: current,
      c1: {
        x: current.x + (next.x - previous.x) / 6,
        y: current.y + (next.y - previous.y) / 6,
      },
      c2: {
        x: next.x - (afterNext.x - current.x) / 6,
        y: next.y - (afterNext.y - current.y) / 6,
      },
      p1: next,
    })
  }
  return segments
}

const BASE_SEGMENTS = getBaseSegments()

/* 每段贝塞尔加密采样 4 个点（共 104 个采样点），让边缘内陷/鼓起过渡更柔和。 */
export const CLOUD_DENSE_POINTS: readonly CloudPoint[] = BASE_SEGMENTS.flatMap(
  (segment) => {
    const points: CloudPoint[] = []
    for (let step = 0; step < 4; step += 1) {
      const t = step / 4
      const mt = 1 - t
      const a = mt * mt * mt
      const b = 3 * mt * mt * t
      const c = 3 * mt * t * t
      const d = t * t * t
      points.push({
        x:
          a * segment.p0.x +
          b * segment.c1.x +
          c * segment.c2.x +
          d * segment.p1.x,
        y:
          a * segment.p0.y +
          b * segment.c1.y +
          c * segment.c2.y +
          d * segment.p1.y,
      })
    }
    return points
  },
)

/* 每个采样点的单位外法线（顺时针轮廓：切线 (tx, ty) 的外法线为 (ty, -tx)）。 */
export const CLOUD_DENSE_NORMALS: readonly CloudPoint[] = CLOUD_DENSE_POINTS.map(
  (_, index, points) => {
    const count = points.length
    const previous = points[(index - 1 + count) % count]
    const next = points[(index + 1) % count]
    const dx = next.x - previous.x
    const dy = next.y - previous.y
    const length = Math.hypot(dx, dy) || 1
    return { x: dy / length, y: -dx / length }
  },
)

export const CLOUD_OUTLINE_PATH = buildSmoothClosedPath(CLOUD_DENSE_POINTS)

const BASE_BOUNDS = CLOUD_BASE_POINTS.reduce(
  (bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y),
  }),
  { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
)

/* 归一化边缘程度（连续 0–1，仅用于鼓起方向权重与阴影微偏移，不再作为 dent/swell 的开关）：
   云朵内部（<0.28）为 0，贴边（>0.86）为 1。 */
export function edgeFactorAt(pressX: number, pressY: number): number {
  const nx = (pressX - CLOUD_CENTER.x) / 255
  const ny = (pressY - CLOUD_CENTER.y) / 162
  return smoothstep(0.28, 0.86, Math.hypot(nx, ny))
}

/* ---------- 统一表面受力场（轮廓、内部流动、高度与光照的唯一来源） ---------- */

interface SurfaceContext {
  response: number
  stretch: number
  cosA: number
  sinA: number
  alongScale: number
  acrossScale: number
  stretchOriginX: number
  stretchOriginY: number
  pullRatio: number
  pressX: number
  pressY: number
  edgeBlend: number
  interiorBlend: number
  toCenterX: number
  toCenterY: number
  r1x: number
  r1y: number
  r2x: number
  r2y: number
  ringBiasX: number
  ringBiasY: number
}

function prepareSurface(
  pressX: number,
  pressY: number,
  pressure: number,
  stretch: number,
  dragAngle: number,
): SurfaceContext {
  const r = shapeResponse(pressure)
  const activeStretch = clamp(Number.isFinite(stretch) ? stretch : 0, 0, MAX_STRETCH)
  const centerX = CLOUD_CENTER.x
  const centerY = CLOUD_CENTER.y
  const offsetX = pressX - centerX
  const offsetY = pressY - centerY
  const distanceFromCenter = Math.hypot(offsetX, offsetY)
  const edgeBlend = edgeFactorAt(pressX, pressY)
  const interiorBlend = 1 - edgeBlend
  /* 按压点指向云朵中心的方向；边缘按压时隆起重量偏向云朵内部（可用的材料更多）。 */
  const toCenterX = distanceFromCenter > 1 ? -offsetX / distanceFromCenter : 0
  const toCenterY = distanceFromCenter > 1 ? -offsetY / distanceFromCenter : -1
  const radiusGain = SURFACE_RADIUS_BASE + SURFACE_RADIUS_GAIN * r
  const ringBias = EDGE_RING_BIAS * edgeBlend

  return {
    response: r,
    stretch: activeStretch,
    cosA: Math.cos(dragAngle),
    sinA: Math.sin(dragAngle),
    alongScale: 1 + activeStretch * STRETCH_ALONG_GAIN,
    acrossScale: 1 - activeStretch * STRETCH_ACROSS_NARROW,
    stretchOriginX: centerX + offsetX * DRAG_STRETCH_ORIGIN_SHIFT,
    stretchOriginY: centerY + offsetY * DRAG_STRETCH_ORIGIN_SHIFT,
    pullRatio: activeStretch / MAX_STRETCH,
    pressX,
    pressY,
    edgeBlend,
    interiorBlend,
    toCenterX,
    toCenterY,
    r1x: CONTACT_RADIUS * radiusGain * (1 + CONTACT_ANISO_X * interiorBlend),
    r1y: CONTACT_RADIUS * radiusGain * (1 - CONTACT_ANISO_Y * interiorBlend),
    r2x: RING_RADIUS * radiusGain * (1 + RING_ANISO_X * interiorBlend),
    r2y: RING_RADIUS * radiusGain * (1 - RING_ANISO_Y * interiorBlend),
    ringBiasX: (ringBias * toCenterX) / RING_RADIUS,
    ringBiasY: (ringBias * toCenterY) / RING_RADIUS,
  }
}

/* 在已准备好的受力上下文上采样任意材质点：高度场、受光斜率、水平流动、整体仿射全部在此完成。 */
function sampleWithContext(context: SurfaceContext, point: CloudPoint): SurfaceSample {
  const r = context.response
  if (r < 1e-5) {
    return { x: point.x, y: point.y, dx: 0, dy: 0, height: 0, lightTilt: 0, contact: 0 }
  }

  const dxPress = point.x - context.pressX
  const dyPress = point.y - context.pressY
  const uDent =
    (dxPress * dxPress) / (context.r1x * context.r1x) +
    (dyPress * dyPress) / (context.r1y * context.r1y)
  const dentKernel = Math.exp(-uDent)
  const uRing =
    (dxPress * dxPress) / (context.r2x * context.r2x) +
    (dyPress * dyPress) / (context.r2y * context.r2y)
  const ringExp = Math.exp(-uRing)
  /* 环形隆起剖面：中心为 0、在 d = RING_RADIUS 处达到 1、远处平滑衰减；与体积挤出形状一致。 */
  const ringKernel = Math.E * uRing * ringExp
  const ringBias = 1 + dxPress * context.ringBiasX + dyPress * context.ringBiasY

  /* 高度场梯度（解析求导，供受光斜率与水平流动共用）。 */
  const dentSlopeBase = SURFACE_DENT_HEIGHT * r * dentKernel
  const gradX = dentSlopeBase * ((2 * dxPress) / (context.r1x * context.r1x)) +
    SURFACE_RING_HEIGHT * r *
      (Math.E * (1 - uRing) * ringExp * ((2 * dxPress) / (context.r2x * context.r2x)) * ringBias +
        ringKernel * context.ringBiasX)
  const gradY = dentSlopeBase * ((2 * dyPress) / (context.r1y * context.r1y)) +
    SURFACE_RING_HEIGHT * r *
      (Math.E * (1 - uRing) * ringExp * ((2 * dyPress) / (context.r2y * context.r2y)) * ringBias +
        ringKernel * context.ringBiasY)

  const height =
    SURFACE_RING_HEIGHT * r * ringKernel * ringBias - SURFACE_DENT_HEIGHT * r * dentKernel
  const lightTilt = -(gradX * SURFACE_LIGHT_DIR.x + gradY * SURFACE_LIGHT_DIR.y)

  /* 水平表面流动：盆内 ∇h 朝外，-gain·∇h 向内收束；环峰外 ∇h 朝内，-gain·∇h 向外推挤。 */
  const flowX = -SURFACE_FLOW_GAIN * gradX
  const flowY = -SURFACE_FLOW_GAIN * gradY
  const groundGuard =
    1 - (1 - GROUND_GUARD_MIN) * smoothstep(GROUND_GUARD_START, GROUND_GUARD_END, point.y)

  const centerX = CLOUD_CENTER.x
  let x = centerX + (point.x + flowX * groundGuard - centerX) * (1 + SQUASH_WIDEN * r)
  let y =
    SQUASH_GROUND_Y +
    (point.y + flowY * groundGuard - SQUASH_GROUND_Y) * (1 - SQUASH_FLATTEN * r) +
    SQUASH_SINK * r

  /* 拖动：按压点附近的局部拉扯，以及沿运动方向的整体拉伸（原点偏向按压点）。 */
  if (context.pullRatio > 0.001) {
    const distanceToPress = Math.hypot(dxPress, dyPress)
    const nearPull = Math.exp(-((distanceToPress / LOCAL_PULL_SIGMA) ** 2))
    const pullAmount = LOCAL_PULL_STRENGTH * r * context.pullRatio * nearPull
    x += context.cosA * pullAmount
    y += context.sinA * pullAmount
  }

  if (context.stretch > 1e-4) {
    const ox = x - context.stretchOriginX
    const oy = y - context.stretchOriginY
    const along = ox * context.cosA + oy * context.sinA
    const across = -ox * context.sinA + oy * context.cosA
    const nextAlong = along * context.alongScale
    const nextAcross = across * context.acrossScale
    x = context.stretchOriginX + nextAlong * context.cosA - nextAcross * context.sinA
    y = context.stretchOriginY + nextAlong * context.sinA + nextAcross * context.cosA
  }

  return {
    x,
    y,
    dx: x - point.x,
    dy: y - point.y,
    height,
    lightTilt,
    contact: r * dentKernel,
  }
}

/* 统一受力采样函数：任意材质点 p 在 (按点 press、原始力度 force、拖动拉伸 stretch / dragAngle)
   下的二维位置、高度场与受光斜率。轮廓、表面流动、高光/暗部都从这里取数。 */
export function sampleSurface(
  point: CloudPoint,
  press: CloudPoint,
  force: number,
  stretch = 0,
  dragAngle = 0,
): SurfaceSample {
  return sampleWithContext(
    prepareSurface(press.x, press.y, force, stretch, dragAngle),
    point,
  )
}

/* 轮廓形变：只对 104 个轮廓采样点调用同一份 sampleWithContext，不再有独立的 dent/swell 分支。 */
export function deformCloudOutline(
  pressX: number,
  pressY: number,
  pressure: number,
  stretch = 0,
  dragAngle = 0,
): CloudPoint[] {
  const r = shapeResponse(pressure)
  const activeStretch = clamp(Number.isFinite(stretch) ? stretch : 0, 0, MAX_STRETCH)
  if (r < 1e-4 && activeStretch < 1e-4) {
    return CLOUD_DENSE_POINTS.map((point) => ({ ...point }))
  }
  const context = prepareSurface(pressX, pressY, pressure, activeStretch, dragAngle)
  return CLOUD_DENSE_POINTS.map((point) => {
    const sample = sampleWithContext(context, point)
    return { x: sample.x, y: sample.y }
  })
}

/* 把一组材质空间点（主高光、反光斑等）通过同一受力场映射到当前 viewBox 位置。 */
export function warpCloudMaterialPoints(
  points: readonly CloudPoint[],
  pressX: number,
  pressY: number,
  pressure: number,
  stretch = 0,
  dragAngle = 0,
): CloudPoint[] {
  const r = shapeResponse(pressure)
  const activeStretch = clamp(Number.isFinite(stretch) ? stretch : 0, 0, MAX_STRETCH)
  if (r < 1e-4 && activeStretch < 1e-4) {
    return points.map((point) => ({ x: point.x, y: point.y }))
  }
  const context = prepareSurface(pressX, pressY, pressure, activeStretch, dragAngle)
  return points.map((point) => {
    const sample = sampleWithContext(context, point)
    return { x: sample.x, y: sample.y }
  })
}

/* 判断坐标是否在云朵的有效互动区域内（基础轮廓内或边缘外扩一点）。 */
export function isPointWithinCloudBounds(x: number, y: number, tolerance = 16): boolean {
  if (
    x < BASE_BOUNDS.minX - tolerance ||
    x > BASE_BOUNDS.maxX + tolerance ||
    y < BASE_BOUNDS.minY - tolerance ||
    y > BASE_BOUNDS.maxY + tolerance
  ) {
    return false
  }

  let inside = false
  const count = CLOUD_BASE_POINTS.length
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const a = CLOUD_BASE_POINTS[i]
    const b = CLOUD_BASE_POINTS[j]
    const intersects =
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    if (intersects) inside = !inside
  }
  if (inside) return true

  for (let i = 0; i < count; i += 1) {
    const a = CLOUD_BASE_POINTS[i]
    const b = CLOUD_BASE_POINTS[(i + 1) % count]
    const abx = b.x - a.x
    const aby = b.y - a.y
    const lengthSquared = abx * abx + aby * aby
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lengthSquared),
    )
    const closestX = a.x + abx * t
    const closestY = a.y + aby * t
    if (Math.hypot(x - closestX, y - closestY) <= tolerance) return true
  }

  return false
}

/* ---------- 受光斜率场的极值瓣（表面明暗的唯一来源） ---------- */

/* 基础云朵多边形内判定（偶数-奇数射线法）：只用来把斜率场的取样范围限制在云体内部。 */
function isInsideBaseCloud(x: number, y: number): boolean {
  let inside = false
  const count = CLOUD_BASE_POINTS.length
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const a = CLOUD_BASE_POINTS[i]
    const b = CLOUD_BASE_POINTS[j]
    const intersects =
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    if (intersects) inside = !inside
  }
  return inside
}

export interface SurfaceLobe {
  /* light = 迎光柔光核（白）；shade = 背光柔影核（淡紫灰） */
  kind: 'light' | 'shade'
  /* 极值点经同一受力场映射后的材质位置（viewBox 坐标） */
  x: number
  y: number
  /* 极值处受光等值瓣的主半轴 / 次半轴 / 朝向（材质空间，已含 LIGHT_LOBE_SPREAD 放大） */
  rx: number
  ry: number
  rotation: number
  /* 已由同一受力场（表面流动 / squash / 局部拉扯 / 拖动拉伸）映射后的闭合光斑锚点 */
  points: CloudPoint[]
  /* 径向渐变（userSpaceOnUse 单位圆）的仿射发射器：matrix(ux uy vx vy x y)。
     由全部光斑锚点做最小二乘仿射拟合得到，捕捉同一受力场对光斑的局部压扁/拉伸/流动；
     再按锚点回代的最小半径收缩，保证渐变恰好在光斑轮廓以内衰减到 0。 */
  emitter: { x: number; y: number; ux: number; uy: number; vx: number; vy: number }
  /* 平均半径 (rx + ry) / 2 */
  radius: number
  /* 叠加到表面的不透明度（峰值强度的幂函数） */
  opacity: number
  /* 归一化峰值强度 |lightTilt| / LIGHT_TILT_REFERENCE */
  strength: number
}

interface LobeExtremum {
  x: number
  y: number
  /* 有符号归一化受光斜率（lightTilt / LIGHT_TILT_REFERENCE） */
  value: number
}

const LOBE_GRID_STEP = 12
const LOBE_SECONDARY_DISTANCE = 74
const LOBE_ANCHOR_COUNT = 16
const LOBE_ANCHOR_WOBBLE_A = 0.045
const LOBE_ANCHOR_WOBBLE_B = 0.024
const LOBE_ANISOTROPY_MAX = 1.75

/* 归一化受光斜率：> 0 迎光，< 0 背光。 */
function sampleTilt(context: SurfaceContext, x: number, y: number): number {
  return sampleWithContext(context, { x, y }).lightTilt / LIGHT_TILT_REFERENCE
}

/* 在云朵材质空间的粗网格上找受光斜率的局部极大/极小（主极值与次级极值都参与）。 */
function findTiltExtrema(context: SurfaceContext): {
  maxima: LobeExtremum[]
  minima: LobeExtremum[]
} {
  const step = LOBE_GRID_STEP
  const xs: number[] = []
  const ys: number[] = []
  for (let x = 44; x <= 556; x += step) xs.push(x)
  for (let y = 50; y <= 380; y += step) ys.push(y)
  const cols = xs.length
  const rows = ys.length
  const values = new Float64Array(cols * rows).fill(Number.NaN)
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const x = xs[i]
      const y = ys[j]
      if (!isInsideBaseCloud(x, y)) continue
      values[j * cols + i] = sampleTilt(context, x, y)
    }
  }
  const maxima: LobeExtremum[] = []
  const minima: LobeExtremum[] = []
  for (let j = 1; j < rows - 1; j += 1) {
    for (let i = 1; i < cols - 1; i += 1) {
      const value = values[j * cols + i]
      if (Number.isNaN(value)) continue
      let isMax = true
      let isMin = true
      for (let dj = -1; dj <= 1 && (isMax || isMin); dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          if (di === 0 && dj === 0) continue
          const neighbor = values[(j + dj) * cols + (i + di)]
          if (Number.isNaN(neighbor)) continue
          if (neighbor > value) isMax = false
          if (neighbor < value) isMin = false
        }
      }
      if (isMax && value > 0) maxima.push({ x: xs[i], y: ys[j], value })
      if (isMin && value < 0) minima.push({ x: xs[i], y: ys[j], value })
    }
  }
  return { maxima, minima }
}

/* 在极值附近做几步小范围爬山，把位置与峰值强度收敛到连续场的真实极值。 */
function refineExtremum(
  context: SurfaceContext,
  seed: LobeExtremum,
  sign: 1 | -1,
): LobeExtremum {
  let x = seed.x
  let y = seed.y
  let best = sign * sampleTilt(context, x, y)
  for (const step of [6, 3, 1.5]) {
    for (let move = 0; move < 6; move += 1) {
      let nextX = x
      let nextY = y
      let nextBest = best
      for (let dj = -1; dj <= 1; dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          if (di === 0 && dj === 0) continue
          const candidate = sign * sampleTilt(context, x + di * step, y + dj * step)
          if (candidate > nextBest) {
            nextBest = candidate
            nextX = x + di * step
            nextY = y + dj * step
          }
        }
      }
      if (nextBest <= best) break
      x = nextX
      y = nextY
      best = nextBest
    }
  }
  return { x, y, value: sign * best }
}

/* 由极值点的 Hessian 主轴量出受光等值瓣的形状：斜率沿等值线方向衰减比沿光轴慢，
   所以等值瓣天然顺着按压凹陷的壁面走向拉长。
   g = sign · tilt 在极值处取峰值 g0；A = −Hessian(g) 的特征值 λ 与主轴给出半轴与朝向：
   半轴 = sqrt(2·g0·(1−FALLOFF)/λ) × SPREAD，再限制长宽比与上下限。 */
function measureLobeShape(
  context: SurfaceContext,
  x: number,
  y: number,
  sign: 1 | -1,
  magnitude: number,
  spreadFactor: number,
  radiusMax: number,
): { rx: number; ry: number; rotation: number } {
  const g = (px: number, py: number) => sign * sampleTilt(context, px, py)
  const g0 = Math.max(magnitude, 1e-4)
  const h = 6
  const gxx = (g(x + h, y) - 2 * g0 + g(x - h, y)) / (h * h)
  const gyy = (g(x, y + h) - 2 * g0 + g(x, y - h)) / (h * h)
  const gxy =
    (g(x + h, y + h) - g(x + h, y - h) - g(x - h, y + h) + g(x - h, y - h)) /
    (4 * h * h)
  const a = -gxx
  const b = -gxy
  const d = -gyy
  const mean = (a + d) / 2
  const spread = Math.hypot((a - d) / 2, b)
  const lambda1 = mean + spread
  const lambda2 = mean - spread
  const target = 2 * g0 * (1 - LIGHT_LOBE_FALLOFF) * spreadFactor * spreadFactor

  let rx = lambda1 > 1e-6 ? Math.sqrt(target / lambda1) : 70
  let ry = lambda2 > 1e-6 ? Math.sqrt(target / lambda2) : rx
  const rotation = spread > 1e-9 ? 0.5 * Math.atan2(2 * b, a - d) : 0

  rx = clamp(rx, LIGHT_LOBE_RADIUS_MIN, radiusMax)
  ry = clamp(ry, LIGHT_LOBE_RADIUS_MIN, radiusMax)
  if (rx < ry) {
    const swap = rx
    rx = ry
    ry = swap
  }
  if (rx > ry * LOBE_ANISOTROPY_MAX) ry = rx / LOBE_ANISOTROPY_MAX
  return { rx, ry, rotation: rx === ry ? 0 : rotation }
}

/* 在极值周围的材质空间生成一圈柔和起伏的闭合锚点（有机形状，非椭圆路径），再逐点送入同一受力场：
   表面流动、squash、局部拉扯与拖动拉伸都会真实推动光斑形状。phase 由明/暗确定，稳定可复现。
   同时返回每个锚点的材质局部偏移，供渐变发射器做仿射拟合。 */
function buildLobeAnchors(
  context: SurfaceContext,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  phase: number,
): { points: CloudPoint[]; locals: CloudPoint[] } {
  const cosR = Math.cos(rotation)
  const sinR = Math.sin(rotation)
  const points: CloudPoint[] = []
  const locals: CloudPoint[] = []
  for (let index = 0; index < LOBE_ANCHOR_COUNT; index += 1) {
    const angle = (index / LOBE_ANCHOR_COUNT) * Math.PI * 2
    const wobble =
      1 +
      LOBE_ANCHOR_WOBBLE_A * Math.sin(3 * angle + phase) +
      LOBE_ANCHOR_WOBBLE_B * Math.cos(5 * angle - phase)
    const localX = Math.cos(angle) * rx * wobble
    const localY = Math.sin(angle) * ry * wobble
    const offsetX = localX * cosR - localY * sinR
    const offsetY = localX * sinR + localY * cosR
    const sample = sampleWithContext(context, { x: cx + offsetX, y: cy + offsetY })
    points.push({ x: sample.x, y: sample.y })
    locals.push({ x: offsetX, y: offsetY })
  }
  return { points, locals }
}

/* 拟合渐变发射椭圆：对（材质局部偏移 → 形变后相对中心偏移）做最小二乘仿射拟合得到 A（无量纲），
   再右乘材质椭圆的基 (R·diag(rx, ry))，换算到“渐变单位圆”坐标：单位圆 → 形变后光斑椭圆。
   把每个锚点回代求它在渐变单位圆里的半径，取最小值按 INSET 缩小，保证渐变零边界严格落在
   （被表面流动扭曲的）光斑轮廓以内，路径边界处透明度已经为 0，不会出现硬边。 */
function fitLobeEmitter(
  center: CloudPoint,
  points: readonly CloudPoint[],
  locals: readonly CloudPoint[],
  rx: number,
  ry: number,
  rotation: number,
): { x: number; y: number; ux: number; uy: number; vx: number; vy: number } {
  let sxx = 0
  let sxy = 0
  let syy = 0
  let pxx = 0
  let pxy = 0
  let pyx = 0
  let pyy = 0
  for (let i = 0; i < points.length; i += 1) {
    const lx = locals[i].x
    const ly = locals[i].y
    const px = points[i].x - center.x
    const py = points[i].y - center.y
    sxx += lx * lx
    sxy += lx * ly
    syy += ly * ly
    pxx += px * lx
    pxy += px * ly
    pyx += py * lx
    pyy += py * ly
  }
  const det = sxx * syy - sxy * sxy
  if (Math.abs(det) < 1e-6) {
    return { x: center.x, y: center.y, ux: rx, uy: 0, vx: 0, vy: ry }
  }
  const a00 = (pxx * syy - pxy * sxy) / det
  const a01 = (-pxx * sxy + pxy * sxx) / det
  const a10 = (pyx * syy - pyy * sxy) / det
  const a11 = (-pyx * sxy + pyy * sxx) / det
  const aDet = a00 * a11 - a01 * a10
  const cosR = Math.cos(rotation)
  const sinR = Math.sin(rotation)
  let minRatio = 1
  if (Math.abs(aDet) > 1e-6) {
    for (let i = 0; i < points.length; i += 1) {
      const px = points[i].x - center.x
      const py = points[i].y - center.y
      /* q = A⁻¹·p 是材质空间（已旋转）偏移；转回光斑局部坐标再除以半轴得到渐变单位圆半径。 */
      const qx = (a11 * px - a01 * py) / aDet
      const qy = (-a10 * px + a00 * py) / aDet
      const localX = cosR * qx + sinR * qy
      const localY = -sinR * qx + cosR * qy
      const ratio = Math.hypot(localX / rx, localY / ry)
      if (ratio < minRatio) minRatio = ratio
    }
  }
  const scale = Math.min(1, minRatio) * LIGHT_LOBE_GRADIENT_INSET
  /* 单位圆 (cos t, sin t) → 材质椭圆偏移 R·diag(rx, ry)·(cos t, sin t) → 经 A 到形变后偏移。 */
  return {
    x: center.x,
    y: center.y,
    ux: (a00 * cosR + a01 * sinR) * rx * scale,
    uy: (a10 * cosR + a11 * sinR) * rx * scale,
    vx: (-a00 * sinR + a01 * cosR) * ry * scale,
    vy: (-a10 * sinR + a11 * cosR) * ry * scale,
  }
}

function buildLobe(
  context: SurfaceContext,
  seed: LobeExtremum,
  sign: 1 | -1,
): SurfaceLobe | null {
  const refined = refineExtremum(context, seed, sign)
  const magnitude = Math.abs(refined.value)
  if (magnitude < LIGHT_LOBE_MIN_STRENGTH) return null
  const kind = sign > 0 ? 'light' : 'shade'
  const shape = measureLobeShape(
    context,
    refined.x,
    refined.y,
    sign,
    magnitude,
    kind === 'light' ? LIGHT_LOBE_SPREAD : LIGHT_LOBE_SHADE_SPREAD,
    kind === 'light' ? LIGHT_LOBE_RADIUS_MAX : LIGHT_LOBE_SHADE_RADIUS_MAX,
  )
  const center = sampleWithContext(context, { x: refined.x, y: refined.y })
  const gain = kind === 'light' ? LIGHT_LOBE_LIGHT_GAIN : LIGHT_LOBE_SHADE_GAIN
  const cap = kind === 'light' ? LIGHT_LOBE_LIGHT_MAX : LIGHT_LOBE_SHADE_MAX
  const fadeIn = smoothstep(LIGHT_LOBE_MIN_STRENGTH, LIGHT_LOBE_ONSET_STRENGTH, magnitude)
  const opacity =
    Math.min(cap, gain * Math.pow(Math.min(magnitude, 1.35), LIGHT_LOBE_EXPONENT)) * fadeIn
  const phase = kind === 'light' ? 0.6 : 2.1
  const anchors = buildLobeAnchors(
    context,
    refined.x,
    refined.y,
    shape.rx,
    shape.ry,
    shape.rotation,
    phase,
  )
  return {
    kind,
    x: center.x,
    y: center.y,
    rx: shape.rx,
    ry: shape.ry,
    rotation: shape.rotation,
    points: anchors.points,
    emitter: fitLobeEmitter(
      center,
      anchors.points,
      anchors.locals,
      shape.rx,
      shape.ry,
      shape.rotation,
    ),
    radius: (shape.rx + shape.ry) / 2,
    opacity,
    strength: magnitude,
  }
}

/* 每个符号取一个主极值 + 一个离主极值足够远的次级极值（最多 2 枚，整片表面至多 4 枚光照层）。 */
function pickLobes(
  context: SurfaceContext,
  candidates: readonly LobeExtremum[],
  sign: 1 | -1,
): SurfaceLobe[] {
  if (candidates.length === 0) return []
  const sorted = [...candidates].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
  const primarySeed = sorted[0]
  const primary = buildLobe(context, primarySeed, sign)
  if (!primary) return []
  const lobes: SurfaceLobe[] = [primary]
  for (let index = 1; index < sorted.length; index += 1) {
    const candidate = sorted[index]
    if (Math.abs(candidate.value) < LIGHT_LOBE_MIN_STRENGTH) break
    if (
      Math.hypot(candidate.x - primarySeed.x, candidate.y - primarySeed.y) <
      LOBE_SECONDARY_DISTANCE
    ) {
      continue
    }
    const secondary = buildLobe(context, candidate, sign)
    if (secondary) {
      lobes.push(secondary)
      break
    }
  }
  return lobes
}

/* 每帧对整片材质空间受光斜率场取样，返回按场导出的柔影核与柔光核（最多 4 枚）。
   零力度时返回空数组，表面光照严格为零。 */
export function sampleSurfaceLobes(
  pressX: number,
  pressY: number,
  pressure: number,
  stretch = 0,
  dragAngle = 0,
): SurfaceLobe[] {
  const r = shapeResponse(pressure)
  if (r < 1e-5) return []
  const activeStretch = clamp(Number.isFinite(stretch) ? stretch : 0, 0, MAX_STRETCH)
  const context = prepareSurface(pressX, pressY, pressure, activeStretch, dragAngle)
  const { maxima, minima } = findTiltExtrema(context)
  return [...pickLobes(context, minima, -1), ...pickLobes(context, maxima, 1)]
}

/* 材质空间光斑：椭圆基形经过平滑起伏调制，不是 SVG 椭圆；每帧再由统一受力场推动锚点。 */
function buildMaterialBlob(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotationDeg: number,
  count: number,
  phase: number,
): CloudPoint[] {
  const rotation = (rotationDeg * Math.PI) / 180
  const cosR = Math.cos(rotation)
  const sinR = Math.sin(rotation)
  const points: CloudPoint[] = []
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2
    const wobble =
      1 + 0.055 * Math.sin(3 * angle + phase) + 0.03 * Math.cos(5 * angle - phase)
    const localX = Math.cos(angle) * rx * wobble
    const localY = Math.sin(angle) * ry * wobble
    points.push({
      x: cx + localX * cosR - localY * sinR,
      y: cy + localX * sinR + localY * cosR,
    })
  }
  return points
}

/* 左上主高光与右下柔和反光：定义在云朵材质坐标中，压扁/拖动/局部受力时随材料一起变形。 */
export const GLOSS_MATERIAL_POINTS: readonly CloudPoint[] = buildMaterialBlob(
  210,
  142,
  198,
  122,
  -10,
  18,
  0.4,
)

export const BOUNCE_MATERIAL_POINTS: readonly CloudPoint[] = buildMaterialBlob(
  452,
  300,
  132,
  82,
  -12,
  16,
  1.1,
)
