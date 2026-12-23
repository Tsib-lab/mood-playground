/* 细沙沙盘 · Canvas 2D 渲染层（无 React 依赖）。
   负责：渲染器创建 / 尺寸与 DPR 同步 / 画布清空 / 沙面着色绘制 / 拨沙笔刷提示。
   沙面使用自然的浅米色、浅棕色系，由高度场做柔和的坡面明暗与沟谷遮蔽，
   再叠一层确定性的细颗粒纹理；沙子的运动完全来自高度场，不做像素位移。
   笔刷提示只在按下时绘制，低对比、半透明，松开后由组件淡出。 */

import {
  SAND_DEPTH_SCALE,
  SAND_RENDER_MAX,
  SAND_RENDER_MIN,
  type SandGrid,
} from './sandSimulation'

/* 画布 DPR 上限：移动端与高刷高分屏不必按 3x 分配像素，控制在 2x 内。 */
export const SAND_MAX_DPR = 2

/* 基础沙色：浅米色 → 浅棕 / 沙金，全部保持低饱和暖色。 */
export const SAND_PALETTE = {
  tray: '#f3e7d4',
  duneLight: '#f6ead4',
  duneMid: '#e8d3b1',
  duneDeep: '#d3b68a',
  grainDark: 'rgba(132, 101, 63, 0.16)',
  grainLight: 'rgba(255, 249, 235, 0.22)',
} as const

/* 多齿沙耙的耙头提示：n 个齿沿拖动方向的垂直方向等距排开，方向由 dirX/dirY 决定。 */
export interface SandRakeOverlay {
  toothCount: number
  toothSpacing: number
  toothRadius: number
  dirX: number
  dirY: number
}

/* 拨沙 / 抚沙 / 沙耙的笔刷提示：位置与半径均为 CSS 像素（与高度场网格同一坐标系），
   opacity 由组件淡出控制；rake 非空时按多齿耙头形状绘制，否则绘制柔和的单个圆形笔刷。 */
export interface SandBrushOverlay {
  x: number
  y: number
  radius: number
  opacity: number
  rake?: SandRakeOverlay | null
}

export interface SandRenderer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  /** CSS 逻辑宽度 */
  width: number
  /** CSS 逻辑高度 */
  height: number
  dpr: number
  backingWidth: number
  backingHeight: number
  /* 高度场着色用的小尺寸离屏画布（2× 网格采样写入，再放大铺满画布） */
  shadingCanvas: HTMLCanvasElement | null
  shadingCtx: CanvasRenderingContext2D | null
  /* 着色专用的 2× 高度采样与水平/垂直轻度平滑缓冲（复用，不改物理高度场） */
  shadeFieldA: Float32Array | null
  shadeFieldB: Float32Array | null
  /* 预生成的细沙颗粒纹理，只创建一次 */
  grainPattern: CanvasPattern | null
}

const GRAIN_TILE_SIZE = 80

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/* 把原始 devicePixelRatio 收敛到 [1, SAND_MAX_DPR]，非法值退回 1。 */
export function clampSandDpr(rawDpr: number): number {
  if (!Number.isFinite(rawDpr) || rawDpr <= 0) return 1
  return Math.min(SAND_MAX_DPR, Math.max(1, rawDpr))
}

/* 初始化渲染器：取 2D 上下文（不透明画布）。环境不支持时返回 null，由组件降级处理。 */
export function createSandRenderer(canvas: HTMLCanvasElement): SandRenderer | null {
  let ctx: CanvasRenderingContext2D | null
  try {
    ctx = canvas.getContext('2d', { alpha: false })
  } catch {
    ctx = null
  }
  if (!ctx) return null

  return {
    canvas,
    ctx,
    width: 0,
    height: 0,
    dpr: 1,
    backingWidth: 0,
    backingHeight: 0,
    shadingCanvas: null,
    shadingCtx: null,
    shadeFieldA: null,
    shadeFieldB: null,
    grainPattern: null,
  }
}

/* 同步显示尺寸与像素缓冲：画布的 CSS 尺寸由外层容器决定，
   这里只写入 backing store 宽高（CSS 尺寸 × DPR），并设置绘制变换。 */
export function resizeSandRenderer(
  renderer: SandRenderer,
  cssWidth: number,
  cssHeight: number,
  rawDpr: number,
): void {
  const width = Math.max(1, cssWidth)
  const height = Math.max(1, cssHeight)
  const dpr = clampSandDpr(rawDpr)
  const backingWidth = Math.max(1, Math.round(width * dpr))
  const backingHeight = Math.max(1, Math.round(height * dpr))

  if (renderer.canvas.width !== backingWidth) renderer.canvas.width = backingWidth
  if (renderer.canvas.height !== backingHeight) renderer.canvas.height = backingHeight

  renderer.width = width
  renderer.height = height
  renderer.dpr = dpr
  renderer.backingWidth = backingWidth
  renderer.backingHeight = backingHeight
  /* 后续所有绘制都用 CSS 像素坐标，由变换统一放大到设备像素。 */
  renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

/* 清空画布并铺一层暖米色底（与托盘内衬同色系），供重新绘制沙面前调用。 */
export function clearSandCanvas(renderer: SandRenderer): void {
  const { ctx } = renderer
  if (renderer.backingWidth <= 0 || renderer.backingHeight <= 0) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = SAND_PALETTE.tray
  ctx.fillRect(0, 0, renderer.backingWidth, renderer.backingHeight)
  ctx.restore()
}

/* 生成确定性的细沙颗粒纹理（暖褐 / 浅米两色细点），只创建一次并缓存。 */
function ensureGrainPattern(renderer: SandRenderer): CanvasPattern | null {
  if (renderer.grainPattern) return renderer.grainPattern

  const tile = document.createElement('canvas')
  tile.width = GRAIN_TILE_SIZE
  tile.height = GRAIN_TILE_SIZE
  const tileCtx = tile.getContext('2d')
  if (!tileCtx) return null

  let seed = 20261217
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0xffffffff
  }

  for (let index = 0; index < 230; index += 1) {
    const x = random() * GRAIN_TILE_SIZE
    const y = random() * GRAIN_TILE_SIZE
    const radius = 0.4 + random() * 0.6
    tileCtx.fillStyle = random() > 0.42 ? SAND_PALETTE.grainDark : SAND_PALETTE.grainLight
    tileCtx.beginPath()
    tileCtx.arc(x, y, radius, 0, Math.PI * 2)
    tileCtx.fill()
  }

  const pattern = renderer.ctx.createPattern(tile, 'repeat')
  renderer.grainPattern = pattern
  return pattern
}

/* 高度场着色常量：固定左上方光向（已经归一化）；法线由真实高度的物理坡度得到
   （高度差 × 深度换算 / 格宽），不再使用任意放大系数。
   高光与阴影通过「向暖白 / 向暖棕混合」产生，而不是把接近 245 的基色继续相乘：
   旧实现中高光在约 250 处被截断成纯白，沙脊塌落时最亮的峰顶区域颜色不再变化，
   这正是松手后“看不出沙脊变矮”的直接原因之一。 */
const SHADE_LIGHT_X = -0.501
const SHADE_LIGHT_Y = -0.621
const SHADE_LIGHT_Z = 0.601
const SHADE_LIGHT_FALLOFF = 0.52
const SHADE_CAVITY_GAIN = 8.5
const SHADE_HIGHLIGHT_WEIGHT = 0.7
const SHADE_SHADOW_WEIGHT = 0.95
const SHADE_STEEPNESS_GAIN = 1.25
const SHADE_DIRECTION_WEIGHT = 0.55
const SHADE_STEEPNESS_WEIGHT = 0.48
const SHADE_CAVITY_WEIGHT = 0.35
const SHADE_HIGHLIGHT_COLOR = [252, 244, 225] as const
const SHADE_SHADOW_MULT = [0.56, 0.5, 0.42] as const

/* 把高度场着色到小尺寸离屏画布，再平滑放大铺满画布：
   - 高度决定基础沙色（高度 1 个归一化单位对应 90px 沙层厚度，坡面由真实物理高度差决定）；
   - 用 3×3 Sobel 梯度估计局部坡面朝向（对高度做一次 [1,2,1] 平滑避免单格硬折面），
     配合固定的左上方光向：受光坡面柔和提亮、背光坡面压成暖棕而不是发灰；
   - 比周围更低的沟谷略压暗（简单遮蔽），沙丘顶部与脊线略提亮；
   - 高光向暖白混合、阴影向暖棕混合，颜色通道不会被乘到 255 以上而截断，
     因此沙堆塌落时坡面由陡变缓会在整片受光/背光面上连续地改变明暗，真实反映高度场变化；
   - 全程逐格读取高度差，不做整图模糊，也不使用彩色渐变或夸张发光。 */
/* 在高度场网格坐标 (x, y) 处双线性采样；边界外按边界高度延伸，
   用于 2× 着色采样，不改动物理高度场。 */
function sampleHeightBilinear(
  heights: Float32Array,
  cols: number,
  rows: number,
  x: number,
  y: number,
): number {
  const cx = x < 0 ? 0 : x > cols - 1 ? cols - 1 : x
  const cy = y < 0 ? 0 : y > rows - 1 ? rows - 1 : y
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = x0 < cols - 1 ? x0 + 1 : x0
  const y1 = y0 < rows - 1 ? y0 + 1 : y0
  const fx = cx - x0
  const fy = cy - y0
  const i00 = y0 * cols + x0
  const i10 = y0 * cols + x1
  const i01 = y1 * cols + x0
  const i11 = y1 * cols + x1
  const top = heights[i00] + (heights[i10] - heights[i00]) * fx
  const bottom = heights[i01] + (heights[i11] - heights[i01]) * fx
  return top + (bottom - top) * fy
}

/* 把高度场着色到 2× 离屏画布（每 2 个 CSS 像素一个采样点），再平滑放大铺满画布：
   - 高度决定基础沙色（真实高度色带，不做整图模糊）；
   - 在 2× 采样点上对真实高度做双线性插值与中心差分求坡度法线（等效跨越 1 个原格的
     真实高度差），不再叠加会抹平 24px 耙纹的 [1,2,1] 预平滑；
   - 配合固定的左上方光向：受光坡面柔和提亮、背光坡面压成暖棕；比周围更低的沟谷略压暗，
     沙丘顶部与脊线略提亮；
   - 高光向暖白混合、阴影向暖棕混合，颜色通道不会被乘到 255 以上而截断；
   - 全程只读真实高度场，不绘制装饰线、不做假纹路或彩色渐变。 */
function drawHeightShading(renderer: SandRenderer, grid: SandGrid): void {
  const { cols, rows } = grid
  if (cols <= 0 || rows <= 0) return

  /* 2× 采样分辨率（边界不重复）：195×122 → 389×243，仍只依赖真实高度场。 */
  const outCols = cols > 1 ? cols * 2 - 1 : 1
  const outRows = rows > 1 ? rows * 2 - 1 : 1
  if (
    !renderer.shadingCanvas ||
    !renderer.shadingCtx ||
    renderer.shadingCanvas.width !== outCols ||
    renderer.shadingCanvas.height !== outRows
  ) {
    const shadingCanvas = document.createElement('canvas')
    shadingCanvas.width = outCols
    shadingCanvas.height = outRows
    const shadingCtx = shadingCanvas.getContext('2d')
    if (!shadingCtx) return
    renderer.shadingCanvas = shadingCanvas
    renderer.shadingCtx = shadingCtx
  }

  const shadingCtx = renderer.shadingCtx
  const image = shadingCtx.createImageData(outCols, outRows)
  const data = image.data
  const { heights } = grid

  /* 高度差（归一化高度/原格）换算成真实坡度（高度差 × 深度换算 / 原格宽）。 */
  const normalScale = SAND_DEPTH_SCALE / Math.max(1, grid.cellSize)

  /* 先构建 2× 高度采样，再做一遍很轻的 [1,2,3,2,1]/9 平滑（总跨度 4 个采样 ≈ 8px，
     比旧版在 4px 原格上做 3×3 二项平滑更窄）：24px 耙纹的振幅保留约 83%，
     同时把 4px 网格采样造成的细碎锯齿压下去，避免沟脊边缘发毛或变糊。 */
  const pixelCount = outCols * outRows
  if (!renderer.shadeFieldA || !renderer.shadeFieldB || renderer.shadeFieldA.length !== pixelCount) {
    renderer.shadeFieldA = new Float32Array(pixelCount)
    renderer.shadeFieldB = new Float32Array(pixelCount)
  }
  const fieldA = renderer.shadeFieldA
  const fieldB = renderer.shadeFieldB

  for (let outRow = 0; outRow < outRows; outRow += 1) {
    const sy = outRow * 0.5
    const rowOffset = outRow * outCols
    for (let outCol = 0; outCol < outCols; outCol += 1) {
      fieldA[rowOffset + outCol] = sampleHeightBilinear(heights, cols, rows, outCol * 0.5, sy)
    }
  }
  for (let outRow = 0; outRow < outRows; outRow += 1) {
    const rowOffset = outRow * outCols
    for (let outCol = 0; outCol < outCols; outCol += 1) {
      const index = rowOffset + outCol
      const l1 = outCol > 0 ? index - 1 : index
      const l2 = outCol > 1 ? index - 2 : l1
      const r1 = outCol < outCols - 1 ? index + 1 : index
      const r2 = outCol < outCols - 2 ? index + 2 : r1
      fieldB[index] =
        (fieldA[l2] + fieldA[l1] * 2 + fieldA[index] * 3 + fieldA[r1] * 2 + fieldA[r2]) / 9
    }
  }
  for (let outRow = 0; outRow < outRows; outRow += 1) {
    const rowOffset = outRow * outCols
    const u1 = outRow > 0 ? rowOffset - outCols : rowOffset
    const u2 = outRow > 1 ? rowOffset - outCols * 2 : u1
    const d1 = outRow < outRows - 1 ? rowOffset + outCols : rowOffset
    const d2 = outRow < outRows - 2 ? rowOffset + outCols * 2 : d1
    for (let outCol = 0; outCol < outCols; outCol += 1) {
      const index = rowOffset + outCol
      fieldA[index] =
        (fieldB[u2 + outCol] +
          fieldB[u1 + outCol] * 2 +
          fieldB[index] * 3 +
          fieldB[d1 + outCol] * 2 +
          fieldB[d2 + outCol]) /
        9
    }
  }

  for (let outRow = 0; outRow < outRows; outRow += 1) {
    const v = outRows > 1 ? outRow / (outRows - 1) : 0.5
    const rowOffset = outRow * outCols
    for (let outCol = 0; outCol < outCols; outCol += 1) {
      const u = outCols > 1 ? outCol / (outCols - 1) : 0.5
      const index = rowOffset + outCol

      const centerRaw = fieldA[index]
      /* 3×3 Sobel（2× 采样坐标，每步 0.5 原格，再 ×2 还原为每原格梯度） */
      const hasLeft = outCol > 0
      const hasRight = outCol < outCols - 1
      const hasUp = outRow > 0
      const hasDown = outRow < outRows - 1
      const hLeft = hasLeft ? fieldA[index - 1] : centerRaw
      const hRight = hasRight ? fieldA[index + 1] : centerRaw
      const hUp = hasUp ? fieldA[index - outCols] : centerRaw
      const hDown = hasDown ? fieldA[index + outCols] : centerRaw
      const hUpLeft = hasUp && hasLeft ? fieldA[index - outCols - 1] : centerRaw
      const hUpRight = hasUp && hasRight ? fieldA[index - outCols + 1] : centerRaw
      const hDownLeft = hasDown && hasLeft ? fieldA[index + outCols - 1] : centerRaw
      const hDownRight = hasDown && hasRight ? fieldA[index + outCols + 1] : centerRaw

      /* 高度色带：常规沙面 0.28–0.9；剧烈拨沙瞬间堆起的沙峰可到 1.25 左右。 */
      const height = clamp(centerRaw, SAND_RENDER_MIN, SAND_RENDER_MAX)

      const gradX =
        (((hRight - hLeft) * 2 + (hUpRight - hUpLeft) + (hDownRight - hDownLeft)) / 8) * 2
      const gradY =
        (((hDown - hUp) * 2 + (hDownLeft - hUpLeft) + (hDownRight - hUpRight)) / 8) * 2

      /* 由物理高度差求法线（真实坡度），再与固定光向做 Lambert 点积 */
      const nx = -gradX * normalScale
      const ny = -gradY * normalScale
      const slopeSq = nx * nx + ny * ny
      const invNormal = 1 / Math.sqrt(slopeSq + 1)
      const lambert = (nx * SHADE_LIGHT_X + ny * SHADE_LIGHT_Y + SHADE_LIGHT_Z) * invNormal
      /* 方向光平滑映射到 -1..1：朝光坡面略亮、背光坡面略暗；tanh 在大坡度处平滑趋近不硬截断 */
      const lightSignal = Math.tanh((lambert - SHADE_LIGHT_Z) / SHADE_LIGHT_FALLOFF)
      /* 顶光 / 形态阴影：坡面越陡，接收到的顶光越少而越暗。 */
      const steepSignal = clamp((1 - invNormal) * SHADE_STEEPNESS_GAIN, 0, 1)

      /* 沟谷（比四周低）压暗，脊线（比四周高）略提亮；比较 ±2 个采样（≈1 原格） */
      const twoLeft = outCol > 1 ? index - 2 : index - (hasLeft ? 1 : 0)
      const twoRight = outCol < outCols - 2 ? index + 2 : index + (hasRight ? 1 : 0)
      const twoUp = outRow > 1 ? index - outCols * 2 : index - (hasUp ? outCols : 0)
      const twoDown = outRow < outRows - 2 ? index + outCols * 2 : index + (hasDown ? outCols : 0)
      const neighborAverage =
        (fieldA[twoLeft] + fieldA[twoRight] + fieldA[twoUp] + fieldA[twoDown]) * 0.25
      const cavity = neighborAverage - centerRaw
      const cavitySignal = clamp(cavity * SHADE_CAVITY_GAIN, -0.8, 1)
      const shade = clamp(
        lightSignal * SHADE_DIRECTION_WEIGHT -
          steepSignal * SHADE_STEEPNESS_WEIGHT -
          cavitySignal * SHADE_CAVITY_WEIGHT,
        -1,
        1,
      )

      /* 高度 → 基础沙色（多段平滑色带，颜色随真实高度连续变化） */
      let r: number
      let g: number
      let b: number
      if (height < 0.5) {
        const k = (height - 0.28) / 0.22
        r = lerp(164, 196, k)
        g = lerp(126, 161, k)
        b = lerp(82, 115, k)
      } else if (height < 0.7) {
        const k = (height - 0.5) / 0.2
        r = lerp(196, 226, k)
        g = lerp(161, 204, k)
        b = lerp(115, 165, k)
      } else if (height < 0.9) {
        const k = (height - 0.7) / 0.2
        r = lerp(226, 240, k)
        g = lerp(204, 225, k)
        b = lerp(165, 198, k)
      } else {
        const k = (height - 0.9) / 0.35
        r = lerp(240, 247, k)
        g = lerp(225, 235, k)
        b = lerp(198, 214, k)
      }

      /* 受光面混向暖白、背光面混向暖棕，保留真实坡面明暗对比 */
      if (shade >= 0) {
        const k = shade * SHADE_HIGHLIGHT_WEIGHT
        r = lerp(r, SHADE_HIGHLIGHT_COLOR[0], k)
        g = lerp(g, SHADE_HIGHLIGHT_COLOR[1], k)
        b = lerp(b, SHADE_HIGHLIGHT_COLOR[2], k)
      } else {
        const k = -shade * SHADE_SHADOW_WEIGHT
        r *= 1 - (1 - SHADE_SHADOW_MULT[0]) * k
        g *= 1 - (1 - SHADE_SHADOW_MULT[1]) * k
        b *= 1 - (1 - SHADE_SHADOW_MULT[2]) * k
      }
      const ambient = (0.5 - u) * 7 + (0.5 - v) * 8
      const jitter = Math.sin(index * 12.9898 + 78.233) * 43758.5453
      const grain = (jitter - Math.floor(jitter) - 0.5) * 2.4
      const rr = r + ambient + grain
      const gg = g + ambient * 0.92 + grain
      const bb = b + ambient * 0.78 + grain

      const offset = index * 4
      data[offset] = clamp(Math.round(rr), 0, 255)
      data[offset + 1] = clamp(Math.round(gg), 0, 255)
      data[offset + 2] = clamp(Math.round(bb), 0, 255)
      data[offset + 3] = 255
    }
  }

  shadingCtx.putImageData(image, 0, 0)

  const { ctx } = renderer
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'medium'
  ctx.drawImage(
    renderer.shadingCanvas,
    0,
    0,
    outCols,
    outRows,
    0,
    0,
    renderer.width,
    renderer.height,
  )
  ctx.restore()
}

/* 在沙面上叠一层柔光、细颗粒与很轻的内沿暗影，让平面不显得像纯色块。 */
function drawSurfaceOverlays(renderer: SandRenderer): void {
  const { ctx, width, height } = renderer
  ctx.save()

  /* 左上柔光 → 右下轻微暖影（很淡，不盖住坡面明暗变化） */
  const sheen = ctx.createLinearGradient(0, 0, width, height)
  sheen.addColorStop(0, 'rgba(255, 250, 240, 0.1)')
  sheen.addColorStop(0.48, 'rgba(255, 250, 240, 0)')
  sheen.addColorStop(1, 'rgba(152, 119, 78, 0.06)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, width, height)

  /* 细沙颗粒纹理：低对比、只在上层做轻微颗粒感，避免盖住细沟与沙脊的真实光影 */
  const grain = ensureGrainPattern(renderer)
  if (grain) {
    ctx.globalAlpha = 0.44
    ctx.fillStyle = grain
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = 1
  }

  /* 紧贴画布边缘的柔和内影：沙面略微嵌入托盘 */
  const edge = Math.max(8, Math.min(20, Math.min(width, height) * 0.045))
  const topShade = ctx.createLinearGradient(0, 0, 0, edge)
  topShade.addColorStop(0, 'rgba(124, 97, 62, 0.16)')
  topShade.addColorStop(1, 'rgba(124, 97, 62, 0)')
  ctx.fillStyle = topShade
  ctx.fillRect(0, 0, width, edge)

  const leftShade = ctx.createLinearGradient(0, 0, edge, 0)
  leftShade.addColorStop(0, 'rgba(124, 97, 62, 0.1)')
  leftShade.addColorStop(1, 'rgba(124, 97, 62, 0)')
  ctx.fillStyle = leftShade
  ctx.fillRect(0, 0, edge, height)

  const bottomShade = ctx.createLinearGradient(0, height - edge, 0, height)
  bottomShade.addColorStop(0, 'rgba(108, 81, 48, 0)')
  bottomShade.addColorStop(1, 'rgba(108, 81, 48, 0.14)')
  ctx.fillStyle = bottomShade
  ctx.fillRect(0, height - edge, width, edge)

  ctx.restore()
}

/* 多齿耙头提示：一条很淡的柔和横向托影 + 每个耙齿一个低对比柔环，跟随指针与拖动方向；
   只作范围提示，不接触高度场、不绘制假纹路。 */
function drawRakeOverlay(renderer: SandRenderer, brush: SandBrushOverlay, rake: SandRakeOverlay): void {
  const { x, y, opacity } = brush
  const { toothCount, toothSpacing, toothRadius, dirX, dirY } = rake
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(toothCount) ||
    !Number.isFinite(toothSpacing) ||
    !Number.isFinite(toothRadius) ||
    !Number.isFinite(dirX) ||
    !Number.isFinite(dirY)
  ) {
    return
  }
  const count = Math.max(2, Math.min(9, Math.round(toothCount)))
  if (toothSpacing <= 0 || toothRadius <= 0) return
  const len = Math.hypot(dirX, dirY)
  if (!(len > 1e-6)) return
  const perpX = -dirY / len
  const perpY = dirX / len
  const halfSpan = ((count - 1) * 0.5) * toothSpacing
  const { ctx } = renderer

  ctx.save()
  ctx.globalAlpha = clamp(opacity, 0, 1)

  /* 耙头横向托影：极淡的暖棕色圆头细带，把一排齿视觉上连成一个耙头 */
  if (halfSpan > 0) {
    ctx.lineCap = 'round'
    ctx.lineWidth = toothRadius * 1.45
    ctx.strokeStyle = 'rgba(122, 92, 54, 0.05)'
    ctx.beginPath()
    ctx.moveTo(x - perpX * halfSpan, y - perpY * halfSpan)
    ctx.lineTo(x + perpX * halfSpan, y + perpY * halfSpan)
    ctx.stroke()
  }

  for (let i = 0; i < count; i += 1) {
    const offset = i * toothSpacing - halfSpan
    const tx = x + perpX * offset
    const ty = y + perpY * offset

    const inner = ctx.createRadialGradient(
      tx,
      ty,
      toothRadius * 0.2,
      tx,
      ty,
      toothRadius,
    )
    inner.addColorStop(0, 'rgba(122, 92, 54, 0.1)')
    inner.addColorStop(0.72, 'rgba(122, 92, 54, 0.04)')
    inner.addColorStop(1, 'rgba(122, 92, 54, 0)')
    ctx.fillStyle = inner
    ctx.beginPath()
    ctx.arc(tx, ty, toothRadius, 0, Math.PI * 2)
    ctx.fill()

    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(122, 92, 54, 0.06)'
    ctx.beginPath()
    ctx.arc(tx, ty, Math.max(0.5, toothRadius - 1), 0, Math.PI * 2)
    ctx.stroke()

    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(122, 92, 54, 0.24)'
    ctx.beginPath()
    ctx.arc(tx, ty, toothRadius, 0, Math.PI * 2)
    ctx.stroke()

    ctx.lineWidth = 0.8
    ctx.strokeStyle = 'rgba(255, 249, 235, 0.2)'
    ctx.beginPath()
    ctx.arc(tx, ty, Math.max(0.4, toothRadius - 1.6), Math.PI * 1.05, Math.PI * 1.55)
    ctx.stroke()
  }

  ctx.restore()
}

/* 在沙面上画很淡的笔刷范围提示：内侧极浅的暖色柔影 + 一圈低对比细线，
   只在按下 / 拖动时出现，不遮挡沙面纹理，也不使用高亮或霓虹色。 */
function drawBrushOverlay(renderer: SandRenderer, brush: SandBrushOverlay): void {
  if (brush.opacity <= 0.004) return
  if (brush.rake) {
    drawRakeOverlay(renderer, brush, brush.rake)
    return
  }
  const { x, y, radius, opacity } = brush
  if (!Number.isFinite(x) || !Number.isFinite(y) || radius <= 0) return
  const { ctx } = renderer

  ctx.save()
  ctx.globalAlpha = clamp(opacity, 0, 1)

  /* 内侧柔和的暖影：中心透明、靠近边缘略深一点，再在半径处淡出 → 没有明显圆盘感 */
  const inner = ctx.createRadialGradient(x, y, radius * 0.3, x, y, radius)
  inner.addColorStop(0, 'rgba(122, 92, 54, 0)')
  inner.addColorStop(0.74, 'rgba(122, 92, 54, 0.035)')
  inner.addColorStop(0.92, 'rgba(122, 92, 54, 0.08)')
  inner.addColorStop(1, 'rgba(122, 92, 54, 0)')
  ctx.fillStyle = inner
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()

  /* 外晕 + 细线：贴近沙色的暖褐色，低透明度，不抢眼 */
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(122, 92, 54, 0.06)'
  ctx.beginPath()
  ctx.arc(x, y, radius - 1.5, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = 1.2
  ctx.strokeStyle = 'rgba(122, 92, 54, 0.26)'
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.stroke()

  /* 左上侧一小段更亮的内弧，像柔和的受光边，让提示环看起来更轻 */
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(255, 249, 235, 0.22)'
  ctx.beginPath()
  ctx.arc(x, y, radius - 2.2, Math.PI * 1.05, Math.PI * 1.55)
  ctx.stroke()

  ctx.restore()
}

/* 基础沙面绘制：清空 → 高度场着色 → 柔光 / 颗粒 / 内沿暗影 →（可选）笔刷提示。
   每次调用都在当前 CSS 逻辑尺寸下整帧重绘；无粒子动画。 */
export function drawBaseSand(
  renderer: SandRenderer,
  grid: SandGrid,
  brush: SandBrushOverlay | null = null,
): void {
  if (!renderer || !grid) return
  if (renderer.width <= 0 || renderer.height <= 0) return
  if (grid.cols <= 0 || grid.rows <= 0) return

  clearSandCanvas(renderer)
  drawHeightShading(renderer, grid)
  drawSurfaceOverlays(renderer)
  if (brush) drawBrushOverlay(renderer, brush)
}

/* 释放渲染器：断开引用并把画布缓冲缩到 0，帮助卸载时及时回收显存 / 内存。 */
export function disposeSandRenderer(renderer: SandRenderer | null): void {
  if (!renderer) return
  renderer.grainPattern = null
  renderer.shadingCanvas = null
  renderer.shadingCtx = null
  renderer.shadeFieldA = null
  renderer.shadeFieldB = null
  renderer.width = 0
  renderer.height = 0
  renderer.dpr = 1
  renderer.backingWidth = 0
  renderer.backingHeight = 0
  if (renderer.canvas.width !== 0) renderer.canvas.width = 0
  if (renderer.canvas.height !== 0) renderer.canvas.height = 0
}
