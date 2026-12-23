/* 细沙沙盘 · 自由画纹路（第四个工具，独立于拨沙 / 抚沙 / 沙耙）。
   本模块只依赖 sandSimulation 的高度场与 seedSandSimulation，不改动
   displaceSand / smoothSand / rakeSand 的任何算法、参数或状态，也不在
   SandSimulation 上新增字段：每个 sim 的路径、相位与暂存数组保存在模块级
   WeakMap 中，sim 重建或被释放后旧状态随 GC 回收。

   交互与形变：
   - 单指 / 鼠标 / 触控笔按住拖动即画一笔，单枚各向同性的圆形笔尖沿路径
     连续落笔：压出「一条」连续沟槽，并把取出的沙量推到两侧堆成沙肩；
   - 小于 1.1px 的指针抖动不进控制点；控制点进入 4 点窗口的非均匀 Hermite
     样条（P0–P3，处理 P1→P2 段），按 ≤0.75px 细采样并解析求切线 / 曲率；
   - 按局部曲率收紧落笔间距（2–spacing）并按比例缩放单枚强度，使单位弧长的
     总取沙量不因紧弯变密而改变；单笔起笔前几枚轻微渐入，收笔由 finish 冲刷
     样条尾部，快速拖动与多次小步移动走同一套弧长相位、不会留下断点；
   - 每枚落笔：圆内每格按 (1 - r²/R²)² 权重取走少量沙量，并沿路径法向向外
     推到两侧沙肩；中心线附近的格子把取出的沙量各一半分到左右两侧，避免
     中缝未清空变成双沟。所有源格扣减与目标格双线性增量先累计到 delta 暂存，
     全部算完后统一 heights[i] = max(0, heights[i] + delta[i])：严格守恒、非负；
   - 单格单枚累计取走上限、strength / maxTransfer 上限保证不会把格子抽空；
     落笔结束后重建活跃队列，超过安息角的沙肩交给现有物理步进自然滑落；
   - 不保存轨迹、不在 Canvas 上绘制装饰线：纹路完全来自真实高度场改变。 */

import {
  seedSandSimulation,
  type SandPoint,
  type SandSimulation,
  type SandStrokeResult,
} from './sandSimulation.ts'

export interface SandPatternOptions {
  /** 单个圆形笔尖的半径（CSS 像素），默认 9 */
  tipRadiusPx?: number
  /** 单次落笔取走的沙量比例（0–1），默认 0.16 */
  strength?: number
  /** 单格单次落笔最多被移走的高度比例（0–1），默认 0.32 */
  maxTransfer?: number
  /** 把沙推离路径中心线的基础侧推距离（CSS 像素），默认 12 */
  pushPx?: number
  /** 沿路径的落笔间距（CSS 像素），默认 4 */
  spacingPx?: number
}

export interface SandPatternConfig {
  tipRadiusPx: number
  strength: number
  maxTransfer: number
  pushPx: number
  spacingPx: number
}

const SAND_PATTERN_TIP_RADIUS_PX = 9
const SAND_PATTERN_STRENGTH = 0.16
const SAND_PATTERN_MAX_TRANSFER = 0.32
const SAND_PATTERN_PUSH_PX = 12
const SAND_PATTERN_SPACING_PX = 4
/* 新的一笔开始后，第一枚落笔落在路径前段的这一比例处（避免按下瞬间的微小抖动决定位置）。 */
const SAND_PATTERN_FIRST_STAMP_RATIO = 0.35
/* 小于该距离（CSS 像素）的输入抖动不进入样条控制点。 */
const SAND_PATTERN_PATH_MIN_POINT_PX = 1.1
/* 样条细采样步长（CSS 像素）。 */
const SAND_PATTERN_SAMPLE_PX = 0.75
/* 紧弯处按单枚转角上限收紧后的最小落笔间距（CSS 像素）。 */
const SAND_PATTERN_MIN_SPACING_PX = 2
/* 单枚落笔允许的最大切向转角（弧度），避免紧弯处相邻笔尖间距过大出现断点。 */
const SAND_PATTERN_MAX_TURN_RAD = 0.1
/* 单格单枚累计最多被取走的高度比例。 */
const SAND_PATTERN_CELL_MAX_REMOVE = 0.4
/* 沿运动方向的轻微前推比例（× pushPx），形成一点自然的犁前小沙堆。 */
const SAND_PATTERN_FORWARD_RATIO = 0.14
/* 中心线附近保证的最小外推比例（× pushPx），其余比例随 |lat|/R 渐增。 */
const SAND_PATTERN_BASE_OUT_RATIO = 0.7
/* 起笔前 4 枚落笔从 0.55 渐入到 1，避免起笔一个突兀深洞；轻点压痕取 0.55。 */
const SAND_PATTERN_ENTRY_START = 0.55
const SAND_PATTERN_ENTRY_STAMPS = 4
const SAND_PATTERN_TAP_RATIO = 0.55
/* 控制点在极近重合时视为退化的距离阈值。 */
const SAND_PATTERN_MIN_SEGMENT_PX = 1e-4
const SAND_PATTERN_MIN_SAMPLE_DIST_PX = 1e-7
/* 单个样条段最多细分数，防御异常超长输入导致卡顿。 */
const SAND_PATTERN_MAX_SAMPLES = 2400
/* 样条切线长度的安全上限（× 段弦长），避免控制点间距悬殊时过冲成环。 */
const SAND_PATTERN_TANGENT_LIMIT = 3

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/* 把外部传入的画纹参数收敛到安全范围。 */
export function resolveSandPattern(options: SandPatternOptions = {}): SandPatternConfig {
  const tipRadiusPx = clamp(finiteOr(options.tipRadiusPx, SAND_PATTERN_TIP_RADIUS_PX), 5, 16)
  const strength = clamp(finiteOr(options.strength, SAND_PATTERN_STRENGTH), 0, 1)
  const maxTransfer = clamp(finiteOr(options.maxTransfer, SAND_PATTERN_MAX_TRANSFER), 0.02, 1)
  const pushPx = clamp(finiteOr(options.pushPx, SAND_PATTERN_PUSH_PX), 1, tipRadiusPx * 2.4)
  const spacingPx = clamp(
    finiteOr(options.spacingPx, SAND_PATTERN_SPACING_PX),
    SAND_PATTERN_MIN_SPACING_PX,
    tipRadiusPx,
  )
  return { tipRadiusPx, strength, maxTransfer, pushPx, spacingPx }
}

export const SAND_PATTERN_DEFAULTS: SandPatternConfig = resolveSandPattern()

/* 每个模拟实例独立的画纹路径状态；不写入 SandSimulation，避免扩大冻结范围。 */
interface SandPatternState {
  /** 距上一次落笔在路径上的剩余相位（CSS 像素） */
  phasePx: number
  /** 平滑样条控制点窗口 [P0..P3]（x/y 共 8 个数） */
  ctrl: Float64Array
  ctrlCount: number
  pathActive: boolean
  acceptedX: number
  acceptedY: number
  lastInputX: number
  lastInputY: number
  /** 本笔已尝试落笔的枚数（用于起笔渐入与轻点判断） */
  stampCount: number
  /** 本笔原始输入累计长度（CSS 像素） */
  travelPx: number
  /** 单枚落笔的净高度变化暂存（源扣减为负、目标增量为正） */
  delta: Float64Array
  /** 单枚落笔中各格累计被取走的沙量上限控制暂存 */
  removed: Float64Array
}

const patternStates = new WeakMap<SandSimulation, SandPatternState>()

function getPatternState(sim: SandSimulation): SandPatternState {
  let state = patternStates.get(sim)
  if (!state) {
    state = {
      phasePx: 0,
      ctrl: new Float64Array(8),
      ctrlCount: 0,
      pathActive: false,
      acceptedX: 0,
      acceptedY: 0,
      lastInputX: 0,
      lastInputY: 0,
      stampCount: 0,
      travelPx: 0,
      delta: new Float64Array(0),
      removed: new Float64Array(0),
    }
    patternStates.set(sim, state)
  }
  return state
}

/* 把角度折算到 (-π, π]，用于样条逐采样切线与曲率符号计算。 */
function wrapAngle(angle: number): number {
  let wrapped = angle
  while (wrapped > Math.PI) wrapped -= Math.PI * 2
  while (wrapped < -Math.PI) wrapped += Math.PI * 2
  return wrapped
}

function resetPatternPath(state: SandPatternState): void {
  state.ctrlCount = 0
  state.pathActive = false
  state.stampCount = 0
  state.travelPx = 0
}

/* 用起点初始化控制点窗口：[S, S]，等待后续输入点补齐 P1/P2/P3。 */
function seedPatternPath(state: SandPatternState, x: number, y: number, phasePx: number): void {
  state.phasePx = phasePx
  state.ctrl[0] = x
  state.ctrl[1] = y
  state.ctrl[2] = x
  state.ctrl[3] = y
  state.ctrlCount = 2
  state.pathActive = true
  state.acceptedX = x
  state.acceptedY = y
  state.lastInputX = x
  state.lastInputY = y
  state.stampCount = 0
  state.travelPx = 0
}

/* 开始一笔新的自由画纹：重置相位与路径窗口；传入起点时作为第一个控制点。 */
export function beginSandPatternStroke(
  sim: SandSimulation,
  start?: SandPoint,
  options: SandPatternOptions = {},
): SandPatternConfig {
  const config = resolveSandPattern(options)
  const state = getPatternState(sim)
  resetPatternPath(state)
  state.phasePx = config.spacingPx * (1 - SAND_PATTERN_FIRST_STAMP_RATIO)
  if (start && Number.isFinite(start.x) && Number.isFinite(start.y)) {
    seedPatternPath(state, start.x, start.y, state.phasePx)
  }
  return config
}

interface SandPatternGeometry {
  cellPx: number
  scaleX: number
  scaleY: number
  radiusCells: number
  pushCells: number
  forwardCells: number
}

function getSandPatternGeometry(grid: SandSimulation['grid'], config: SandPatternConfig): SandPatternGeometry {
  const cellPx =
    (grid.width / (grid.cols - 1) + grid.height / (grid.rows - 1)) * 0.5 || grid.cellSize
  return {
    cellPx,
    scaleX: (grid.cols - 1) / grid.width,
    scaleY: (grid.rows - 1) / grid.height,
    radiusCells: config.tipRadiusPx / cellPx,
    pushCells: config.pushPx / cellPx,
    forwardCells: (config.pushPx * SAND_PATTERN_FORWARD_RATIO) / cellPx,
  }
}

/* 单枚圆形笔尖推沙核：把笔尖范围内每格的一部分沙量沿路径法向推到两侧沙肩。
   - 所有齿（单笔尖范围内的每格）的源格扣减先记负、目标格双线性分摊记正，都写入
     delta 暂存，整枚落笔结束后统一结算 max(0, heights + delta)：严格守恒、非负；
   - 目标横向位置 = 源格横向偏移 + 向外位移；中心线附近（|lat| ≤ 1e-4）的沙量
     各一半分向左右两侧，保证沟中心也被清空，避免出现双沟或未清中缝；
   - 目标坐标夹在网格内，沙量不流失；目标展开范围不足时整格跳过（不扣源格），
     保证任何参数下都不会只扣不加。 */
function stampSandPattern(
  sim: SandSimulation,
  state: SandPatternState,
  cx: number,
  cy: number,
  dirX: number,
  dirY: number,
  weightScale: number,
  taper: number,
  config: SandPatternConfig,
  geom: SandPatternGeometry,
): boolean {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2) return false
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return false

  const { radiusCells, pushCells, forwardCells } = geom
  if (!(radiusCells > 0) || !(pushCells > 0)) return false
  const dirLen = Math.hypot(dirX, dirY)
  if (!(dirLen > 1e-6)) return false
  const ux = dirX / dirLen
  const uy = dirY / dirLen
  const perpX = -uy
  const perpY = ux

  const reach =
    radiusCells + pushCells + forwardCells + 3
  const half = Math.ceil(reach) + 2
  const extent = half * 2 + 1
  const scratchSize = extent * extent
  if (state.delta.length < scratchSize) {
    state.delta = new Float64Array(scratchSize)
    state.removed = new Float64Array(scratchSize)
  }
  const delta = state.delta
  const removed = state.removed
  delta.fill(0, 0, scratchSize)
  removed.fill(0, 0, scratchSize)

  const baseCol = Math.floor(cx) - half
  const baseRow = Math.floor(cy) - half
  const radSq = radiusCells * radiusCells
  const invRad = 1 / radiusCells
  const stampStrength = config.strength * weightScale * taper
  if (!(stampStrength > 0)) return false
  const maxTransfer = config.maxTransfer
  const forward = forwardCells

  /* 目标格落点必须完全落在 delta 暂存范围内，否则本格不参与（避免丢沙）。 */
  const targetInScratch = (destX: number, destY: number): boolean => {
    const tx = destX < 0 ? 0 : destX > cols - 1 ? cols - 1 : destX
    const ty = destY < 0 ? 0 : destY > rows - 1 ? rows - 1 : destY
    const x0 = Math.floor(tx)
    const y0 = Math.floor(ty)
    const x1 = x0 < cols - 1 ? x0 + 1 : x0
    const y1 = y0 < rows - 1 ? y0 + 1 : y0
    return (
      x0 - baseCol >= 0 &&
      x0 - baseCol < extent &&
      x1 - baseCol >= 0 &&
      x1 - baseCol < extent &&
      y0 - baseRow >= 0 &&
      y0 - baseRow < extent &&
      y1 - baseRow >= 0 &&
      y1 - baseRow < extent
    )
  }

  const addTarget = (destX: number, destY: number, value: number): void => {
    const tx = destX < 0 ? 0 : destX > cols - 1 ? cols - 1 : destX
    const ty = destY < 0 ? 0 : destY > rows - 1 ? rows - 1 : destY
    const x0 = Math.floor(tx)
    const y0 = Math.floor(ty)
    const fx = tx - x0
    const fy = ty - y0
    const x1 = x0 < cols - 1 ? x0 + 1 : x0
    const y1 = y0 < rows - 1 ? y0 + 1 : y0
    const sx0 = x0 - baseCol
    const sx1 = x1 - baseCol
    const sy0 = y0 - baseRow
    const sy1 = y1 - baseRow
    delta[sy0 * extent + sx0] += value * (1 - fx) * (1 - fy)
    delta[sy0 * extent + sx1] += value * fx * (1 - fy)
    delta[sy1 * extent + sx0] += value * (1 - fx) * fy
    delta[sy1 * extent + sx1] += value * fx * fy
  }

  const colStart = Math.max(0, Math.floor(cx - radiusCells))
  const colEnd = Math.min(cols - 1, Math.ceil(cx + radiusCells))
  const rowStart = Math.max(0, Math.floor(cy - radiusCells))
  const rowEnd = Math.min(rows - 1, Math.ceil(cy + radiusCells))
  let moved = false

  for (let row = rowStart; row <= rowEnd; row += 1) {
    const oy = row - cy
    const rowBase = row * cols
    const sy = row - baseRow
    if (sy < 0 || sy >= extent) continue
    for (let col = colStart; col <= colEnd; col += 1) {
      const ox = col - cx
      const r2 = ox * ox + oy * oy
      if (r2 >= radSq) continue
      const index = rowBase + col
      const h = heights[index]
      if (!(h > 1e-7)) continue

      const span = 1 - r2 / radSq
      const falloff = span * span
      let frac = stampStrength * falloff
      if (frac > maxTransfer) frac = maxTransfer
      if (!(frac > 0)) continue

      const localIndex = sy * extent + (col - baseCol)
      if (localIndex < 0 || localIndex >= scratchSize) continue
      const cap = h * SAND_PATTERN_CELL_MAX_REMOVE - removed[localIndex]
      if (!(cap > 0)) continue
      const amount = Math.min(h * frac, cap)
      if (!(amount > 0)) continue

      const lat = ox * perpX + oy * perpY
      const absLat = Math.abs(lat)
      const latRatio = absLat * invRad
      const outwardCells =
        pushCells * (SAND_PATTERN_BASE_OUT_RATIO + (1 - SAND_PATTERN_BASE_OUT_RATIO) * latRatio) * span
      const forwardX = ux * forward * falloff
      const forwardY = uy * forward * falloff

      if (absLat <= 1e-4) {
        /* 中心线附近：左右各一半，保证沟中心被清空且两侧沙肩对称。 */
        const leftX = cx - perpX * outwardCells + forwardX
        const leftY = cy - perpY * outwardCells + forwardY
        const rightX = cx + perpX * outwardCells + forwardX
        const rightY = cy + perpY * outwardCells + forwardY
        if (!targetInScratch(leftX, leftY) || !targetInScratch(rightX, rightY)) continue
        removed[localIndex] += amount
        delta[localIndex] -= amount
        addTarget(leftX, leftY, amount * 0.5)
        addTarget(rightX, rightY, amount * 0.5)
      } else {
        const side = lat > 0 ? 1 : -1
        const destLat = lat + side * outwardCells
        const destX = cx + perpX * destLat + forwardX
        const destY = cy + perpY * destLat + forwardY
        if (!targetInScratch(destX, destY)) continue
        removed[localIndex] += amount
        delta[localIndex] -= amount
        addTarget(destX, destY, amount)
      }
      moved = true
    }
  }

  if (!moved) return false

  for (let sy = 0; sy < extent; sy += 1) {
    const row = baseRow + sy
    if (row < 0 || row >= rows) continue
    const scratchRow = sy * extent
    const heightRow = row * cols
    for (let sx = 0; sx < extent; sx += 1) {
      const value = delta[scratchRow + sx]
      if (value === 0) continue
      delta[scratchRow + sx] = 0
      const col = baseCol + sx
      if (col < 0 || col >= cols) continue
      const index = heightRow + col
      const next = heights[index] + value
      heights[index] = next > 0 ? next : 0
    }
  }
  return true
}

interface SandPatternStampOutcome {
  stamps: number
  moved: boolean
}

/* 在当前路径弧长位置落下一枚圆形笔尖：起笔前几枚轻微渐入，再调用推沙核。 */
function placePatternStamp(
  sim: SandSimulation,
  state: SandPatternState,
  x: number,
  y: number,
  dirX: number,
  dirY: number,
  weightScale: number,
  config: SandPatternConfig,
  geom: SandPatternGeometry,
): SandPatternStampOutcome {
  const entry =
    SAND_PATTERN_ENTRY_START +
    (1 - SAND_PATTERN_ENTRY_START) * Math.min(1, state.stampCount / SAND_PATTERN_ENTRY_STAMPS)
  const moved = stampSandPattern(
    sim,
    state,
    x * geom.scaleX,
    y * geom.scaleY,
    dirX,
    dirY,
    weightScale,
    entry,
    config,
    geom,
  )
  state.stampCount += 1
  return { stamps: 1, moved }
}

/* 处理一段平滑样条（P1→P2，P0/P3 用于连续切线），按弧长细分并按可变间距落笔。
   与沙耙使用相同的数学形式，但状态、相位、实现完全独立，互不影响。 */
function processPatternSplineSegment(
  sim: SandSimulation,
  state: SandPatternState,
  config: SandPatternConfig,
  geom: SandPatternGeometry,
): SandPatternStampOutcome {
  const ctrl = state.ctrl
  const p0x = ctrl[0]
  const p0y = ctrl[1]
  const p1x = ctrl[2]
  const p1y = ctrl[3]
  const p2x = ctrl[4]
  const p2y = ctrl[5]
  const p3x = ctrl[6]
  const p3y = ctrl[7]

  const d0 = Math.hypot(p1x - p0x, p1y - p0y)
  const d1 = Math.hypot(p2x - p1x, p2y - p1y)
  const d2 = Math.hypot(p3x - p2x, p3y - p2y)
  if (!(d1 > SAND_PATTERN_MIN_SEGMENT_PX)) return { stamps: 0, moved: false }

  /* 非均匀 Hermite 切线：P1、P2 处与跨段斜率一致（C1 连续）。 */
  const m1Den = d0 + d1
  const m2Den = d1 + d2
  let m1x = m1Den > 1e-9 ? ((p2x - p0x) * d1) / m1Den : p2x - p1x
  let m1y = m1Den > 1e-9 ? ((p2y - p0y) * d1) / m1Den : p2y - p1y
  let m2x = m2Den > 1e-9 ? ((p3x - p1x) * d1) / m2Den : p2x - p1x
  let m2y = m2Den > 1e-9 ? ((p3y - p1y) * d1) / m2Den : p2y - p1y

  /* 控制点间距悬殊或折返时限制切线长度，避免样条在控制点附近过冲打环。 */
  const chordX = p2x - p1x
  const chordY = p2y - p1y
  const limit = d1 * SAND_PATTERN_TANGENT_LIMIT
  const m1Len = Math.hypot(m1x, m1y)
  if (m1Len > limit) {
    const scale = limit / m1Len
    m1x *= scale
    m1y *= scale
  }
  const m2Len = Math.hypot(m2x, m2y)
  if (m2Len > limit) {
    const scale = limit / m2Len
    m2x *= scale
    m2y *= scale
  }
  /* 切线若与弦显著反向（极端折返），退化为沿弦方向，保持向前推进而不折回。 */
  if (m1x * chordX + m1y * chordY < 0) {
    m1x = chordX * 0.5
    m1y = chordY * 0.5
  }
  if (m2x * chordX + m2y * chordY < 0) {
    m2x = chordX * 0.5
    m2y = chordY * 0.5
  }

  const segments = Math.max(
    1,
    Math.min(SAND_PATTERN_MAX_SAMPLES, Math.ceil(d1 / SAND_PATTERN_SAMPLE_PX)),
  )
  const spacing = config.spacingPx
  let phase = state.phasePx
  if (!Number.isFinite(phase) || phase < 0) phase = 0
  if (phase > spacing) phase = spacing

  let prevX = p1x
  let prevY = p1y
  let prevTheta = Math.atan2(m1y, m1x)
  if (!Number.isFinite(prevTheta)) prevTheta = Math.atan2(chordY, chordX)
  let stamps = 0
  let moved = false

  for (let i = 1; i <= segments; i += 1) {
    const u = i / segments
    const u2 = u * u
    const u3 = u2 * u
    const h00 = 2 * u3 - 3 * u2 + 1
    const h10 = u3 - 2 * u2 + u
    const h01 = -2 * u3 + 3 * u2
    const h11 = u3 - u2
    const g00 = 6 * u2 - 6 * u
    const g10 = 3 * u2 - 4 * u + 1
    const g01 = -6 * u2 + 6 * u
    const g11 = 3 * u2 - 2 * u

    const curX = h00 * p1x + h10 * m1x + h01 * p2x + h11 * m2x
    const curY = h00 * p1y + h10 * m1y + h01 * p2y + h11 * m2y
    let tanX = g00 * p1x + g10 * m1x + g01 * p2x + g11 * m2x
    let tanY = g00 * p1y + g10 * m1y + g01 * p2y + g11 * m2y
    let tanLen = Math.hypot(tanX, tanY)
    if (!(tanLen > 1e-7)) {
      tanX = curX - prevX
      tanY = curY - prevY
      tanLen = Math.hypot(tanX, tanY)
    }
    const curTheta = tanLen > 1e-9 ? Math.atan2(tanY, tanX) : prevTheta
    const dx = curX - prevX
    const dy = curY - prevY
    const dl = Math.hypot(dx, dy)
    if (!(dl > SAND_PATTERN_MIN_SAMPLE_DIST_PX)) {
      prevTheta = curTheta
      continue
    }

    const dTheta = wrapAngle(curTheta - prevTheta)
    const kappaPx = dTheta / dl
    const allowedPx = clamp(
      Math.min(spacing, SAND_PATTERN_MAX_TURN_RAD / Math.max(Math.abs(kappaPx), 1e-6)),
      SAND_PATTERN_MIN_SPACING_PX,
      spacing,
    )
    const weightScale = allowedPx / spacing

    let cursor = 0
    while (cursor < dl - 1e-9) {
      const remaining = dl - cursor
      const need = allowedPx - phase
      if (need > remaining + 1e-9) {
        phase += remaining
        break
      }
      const advance = Math.max(0, need)
      const frac = Math.min(1, Math.max(0, (cursor + advance) / dl))
      const sx = prevX + dx * frac
      const sy = prevY + dy * frac
      const stampAngle = prevTheta + dTheta * frac
      const placed = placePatternStamp(
        sim,
        state,
        sx,
        sy,
        Math.cos(stampAngle),
        Math.sin(stampAngle),
        weightScale,
        config,
        geom,
      )
      stamps += placed.stamps
      if (placed.moved) moved = true
      cursor += advance
      phase = 0
      if (advance <= 1e-9 && cursor >= dl - 1e-9) break
    }

    prevX = curX
    prevY = curY
    prevTheta = curTheta
    if (phase > spacing) phase = spacing
  }

  state.phasePx = phase
  return { stamps, moved }
}

/* 追加一个路径采样点（过滤小于阈值的抖动）；满 4 个控制点时处理中间一段。 */
function appendPatternPoint(
  sim: SandSimulation,
  state: SandPatternState,
  x: number,
  y: number,
  config: SandPatternConfig,
  geom: SandPatternGeometry,
  force: boolean,
): SandPatternStampOutcome {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { stamps: 0, moved: false }
  const dx = x - state.acceptedX
  const dy = y - state.acceptedY
  const dist = Math.hypot(dx, dy)
  if (!force ? dist < SAND_PATTERN_PATH_MIN_POINT_PX : !(dist > 0.05)) {
    return { stamps: 0, moved: false }
  }
  if (state.ctrlCount >= 4) state.ctrlCount = 3
  const ctrl = state.ctrl
  ctrl[state.ctrlCount * 2] = x
  ctrl[state.ctrlCount * 2 + 1] = y
  state.ctrlCount += 1
  state.acceptedX = x
  state.acceptedY = y
  if (state.ctrlCount >= 4) return processPatternSplineSegment(sim, state, config, geom)
  return { stamps: 0, moved: false }
}

/* 移除已处理段的左端控制点，把 [P1,P2,P3] 留作下一段的 [P0,P1,P2]。 */
function shiftPatternCtrlWindow(state: SandPatternState): void {
  if (state.ctrlCount < 4) return
  const ctrl = state.ctrl
  ctrl[0] = ctrl[2]
  ctrl[1] = ctrl[3]
  ctrl[2] = ctrl[4]
  ctrl[3] = ctrl[5]
  ctrl[4] = ctrl[6]
  ctrl[5] = ctrl[7]
  state.ctrlCount = 3
}

/* 沿指针路径自由画纹：from → to 为 CSS 像素坐标（沙面左上角为原点）。
   调用方应先 beginSandPatternStroke；若未调用也会自动以 from 起笔。 */
export function drawSandPattern(
  sim: SandSimulation,
  from: SandPoint,
  to: SandPoint,
  options: SandPatternOptions = {},
): SandStrokeResult {
  const { grid } = sim
  if (grid.cols < 2 || grid.rows < 2 || grid.width <= 0 || grid.height <= 0) {
    return { stamps: 0, moved: false, distance: 0 }
  }
  if (
    !Number.isFinite(from.x) ||
    !Number.isFinite(from.y) ||
    !Number.isFinite(to.x) ||
    !Number.isFinite(to.y)
  ) {
    return { stamps: 0, moved: false, distance: 0 }
  }
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  if (!(distance > 1e-3)) return { stamps: 0, moved: false, distance: 0 }

  const config = resolveSandPattern(options)
  const geom = getSandPatternGeometry(grid, config)
  const state = getPatternState(sim)
  if (!state.pathActive) {
    const startPhase =
      Number.isFinite(state.phasePx) && state.phasePx > 0
        ? state.phasePx
        : config.spacingPx * (1 - SAND_PATTERN_FIRST_STAMP_RATIO)
    seedPatternPath(state, from.x, from.y, startPhase)
  }
  /* 跳跃式调用时把当前段起点补入路径，保持连续（正常连续拖动不会触发）。 */
  let stamps = 0
  let moved = false
  if (
    Math.hypot(from.x - state.lastInputX, from.y - state.lastInputY) > 0.05 &&
    Math.hypot(from.x - state.acceptedX, from.y - state.acceptedY) >
      SAND_PATTERN_PATH_MIN_POINT_PX
  ) {
    const gap = appendPatternPoint(sim, state, from.x, from.y, config, geom, false)
    stamps += gap.stamps
    if (gap.moved) moved = true
    if (gap.stamps > 0) shiftPatternCtrlWindow(state)
  }
  state.lastInputX = to.x
  state.lastInputY = to.y
  state.travelPx += distance

  const appended = appendPatternPoint(sim, state, to.x, to.y, config, geom, false)
  stamps += appended.stamps
  if (appended.moved) moved = true
  if (appended.stamps > 0) shiftPatternCtrlWindow(state)

  if (moved) seedSandSimulation(sim)
  return { stamps, moved, distance }
}

/* 结束一笔自由画纹：补入末尾点并冲刷样条尾部，重置路径与相位。
   若整笔没有产生任何落笔（轻点/极小移动），在终点留一枚 0.55 强度的轻柔压痕。 */
export function finishSandPatternStroke(
  sim: SandSimulation,
  options: SandPatternOptions = {},
  endPoint?: SandPoint,
): SandStrokeResult {
  const { grid } = sim
  const state = patternStates.get(sim)
  if (!state) return { stamps: 0, moved: false, distance: 0 }
  if (grid.cols < 2 || grid.rows < 2 || grid.width <= 0 || grid.height <= 0) {
    resetPatternPath(state)
    state.phasePx = 0
    return { stamps: 0, moved: false, distance: 0 }
  }

  const config = resolveSandPattern(options)
  const geom = getSandPatternGeometry(grid, config)
  let stamps = 0
  let moved = false

  if (state.pathActive) {
    let endX = state.lastInputX
    let endY = state.lastInputY
    if (endPoint && Number.isFinite(endPoint.x) && Number.isFinite(endPoint.y)) {
      endX = endPoint.x
      endY = endPoint.y
    }
    const tail = appendPatternPoint(sim, state, endX, endY, config, geom, true)
    stamps += tail.stamps
    if (tail.moved) moved = true
    if (state.ctrlCount >= 4) {
      shiftPatternCtrlWindow(state)
      while (state.ctrlCount >= 4) {
        const extra = processPatternSplineSegment(sim, state, config, geom)
        stamps += extra.stamps
        if (extra.moved) moved = true
        shiftPatternCtrlWindow(state)
      }
    }
    /* 窗口剩下 [P0,P1,P2]：把 P2 当作终点重复一次 P3，处理最后一段 P1→P2。 */
    if (state.ctrlCount >= 3) {
      const ctrl = state.ctrl
      ctrl[6] = ctrl[4]
      ctrl[7] = ctrl[5]
      const last = processPatternSplineSegment(sim, state, config, geom)
      stamps += last.stamps
      if (last.moved) moved = true
    }
    /* 整笔没有任何落笔（轻点）：终点留一枚轻柔的圆形压痕。 */
    if (state.stampCount === 0) {
      const tapMoved = stampSandPattern(
        sim,
        state,
        endX * geom.scaleX,
        endY * geom.scaleY,
        1,
        0,
        1,
        SAND_PATTERN_TAP_RATIO,
        config,
        geom,
      )
      stamps += 1
      if (tapMoved) moved = true
    }
  }

  const travelPx = state.travelPx
  resetPatternPath(state)
  state.phasePx = 0
  if (moved) seedSandSimulation(sim)
  return { stamps, moved, distance: travelPx }
}
