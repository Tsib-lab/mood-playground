/* 细沙沙盘 · 高度场数据与物理模拟（纯函数，无 DOM / React 依赖）。

   【高度场】
   heights 存储每格“沙面填充高度”：0 为托盘底，常规沙面约 0.36–0.92；
   剧烈拨沙瞬间堆起的局部沙脊可以短暂超过 1（沙堆高于名义满高），
   始终 ≥ 0。行优先、Float32Array 连续存储；边界为封闭托盘（沙粒不会越界流失）。

   【物理：基于安息角的邻域滑落】
   不做整场模糊。每个活跃格只与周围 8 个邻居比较高度差：
   - 局部坡度 slope = (Δh · SAND_DEPTH_SCALE) / cellSize（Δh 为归一化高度差，
     SAND_DEPTH_SCALE 把高度单位换算为 CSS 像素的沙层厚度），
     对角线距离更远，允许的高度差按 √2 放大；
   - 只有当坡度超过安息角 tan(angleOfRepose) 时才发生转移，转移量由阻尼系数 damping
     乘以超出量决定，且只流向更低的邻居（不会无条件向四周扩散）；
   - 单步单方向转移量另有上限 SAND_MAX_FLOW_PER_STEP：高沙脊以有限流速连续塌落，
     不会在 0.1 秒内瞬间塌完，也不会在安息角附近拖出长时间难以察觉的蠕动尾巴；
   - 只流向低处的转移配合欠松弛，每一步都严格降低高度平方和，避免持续震荡；
   - 每次转移在同一格上扣减多少，就给邻居增加多少，沙量守恒；
     单格最多流出 85% 高度，保证高度始终 ≥ 0；
   - 只处理活跃队列（发生变化及其邻居），用两个复用的 Int32Array 队列做
     Gauss-Seidel 式传播；队列清空即达到稳定状态，不再有能量输入。

   【拨沙交互：displaceSand】
   指针路径（CSS 像素）由 displaceSand 映射到网格坐标并按固定间距落笔：
   - 每次落笔以笔刷圆心为基准，把笔刷范围内每格的一部分沙量（strength 比例 ×
     圆滑衰减，且不超过单格上限 maxTransfer）推到笔刷范围之外：沿拨动方向前方
     forwardPushPx、向两侧 sidePushPx，形成真实沟槽、两侧沙脊和前方沙堆；
     推送距离必须大于沙脊留得住的范围，否则沙只在笔刷内部来回挪动，挖不出高差；
   - 位移量通过双线性分摊写入相邻 4 格（复用暂存数组，不分配临时对象），
     源格扣减多少目标格就增加多少，沙量严格守恒；目标坐标被限制在网格内，边界不流失；
   - 落笔间距固定、跨 pointermove 记录剩余相位，快速拖动与多次小步移动得到一致结果；
   - 拨沙只修改真实高度场，落笔后重建活跃队列，超过安息角的堆积由物理步进自然滑落。

   【抚沙复原：smoothSand】
   指针路径同样按固定间距落笔，但每枚笔刷对不同沙粒做“高→低”的局部再分配：
   - 笔刷圆形范围内每格权重按 (1 - r²/R²)² 柔和衰减到 0，边界没有生硬圆盘；
   - 每次落笔对范围内每格与 8 邻格的当前高度差做一次受权重约束的交换：
     高的一侧把一部分沙量交给低的一侧（高→低，绝不反向堆积），交换量严格小于
     高度差的一半，因此任意一次交换都只降低高度平方和（方差），不会过冲或震荡；
   - 每对交换在同一格上扣减多少、邻格就增加多少，沙量严格守恒；新高度是两格
     旧高度的凸组合，始终非负且不会超过原有最大高度；
   - 同一区域反复来回抚动时，范围内部逐次趋向局部均值（越来越平整），松手即停；
     不会把区域直接设成固定高度，也不删除沙子，全部真实写回 heights；
   - 路径插值沿用固定间距与剩余相位（smoothPhasePx），快速拖动也没有断点；
     抚平只会降低相邻高差，落笔后仍重建活跃队列，保证与安息角物理一致。

   【沙耙：rakeSand / finishSandRakeStroke】
   第三个独立工具（不改动拨沙 / 抚沙参数与算法）：多齿耙头垂直拖动方向等距排开（默认 7 齿）：
   - 指针路径先做抗抖（小于 1.1px 的抖动不进控制点），再用非均匀 Hermite 样条按 ≤0.75px
     细分求位置与解析切线，平滑经过所有输入点，避免每段 pointermove 弦方向直接决定整排齿向；
   - 耙头朝向是独立状态 rakeAngle：首枚落笔对齐切线，之后每枚向当前切线最短弧靠拢并限幅
     ≤0.09rad（最外侧齿单步横移 ≤ 6.5px，保证相邻落笔齿迹大幅重叠、无缺口）；
   - 每枚落笔按转角限幅收紧间距（2–6px）并按比例缩放单齿强度，保持单位弧长总强度不变；
     紧弯处内侧齿按 κ·d ≤ 0.88 压缩偏移（不越过曲率中心自交），外侧按局部弧长速度补偿强度；
   - 每齿以 (1 - r²/R²)² 柔和权重按当前高度比例取沙（单格单枚累计 ≤ 42%，单次比例
     strength=0.15，不会出现负高度），再沿「中心 → 齿位」的连续法向侧推（不再用 side=±1 跳变）
     略加前推，把沙挤向齿间堆成圆润沙垄，中心线不出现裂缝或窄硬硬脊；
   - 单枚落笔内所有齿的源格扣减与目标格双线性增量先累计到 rakeDeltaScratch，最后统一结算
     heights = max(0, heights + delta)，严格守恒且非负（目标夹在网格内）；高度场真实修改，
     渲染完全由真实坡度与高度着色，不画假纹路；
   - 指针抬起由 finishSandRakeStroke 补入最后一段并 flush 样条尾部，松手后与拖动中走同一
     高度场；快速拖动与稠密 pointermove 经过同一平滑样条与可变间距落笔，落笔分布一致、无断层；
     耙完后重建活跃队列，超出安息角的沙垄由现有物理模拟继续自然滑落。

   【确定性测试场景】
   applySandScenario(grid, scenario) 提供 default / flat / center-dune / left-dune /
   double-dune 五种确定性沙面，全部使用固定公式，不依赖随机数。 */

export const SAND_CELL_SIZE = 4
export const SAND_BASE_HEIGHT = 0.62

export const SAND_HEIGHT_MIN = 0.36
export const SAND_HEIGHT_MAX = 0.92
/* 渲染着色使用的高度色带范围：低处偏深沙棕，高处暖白；剧烈拨沙堆起的高沙脊可到 1.25。 */
export const SAND_RENDER_MIN = 0.28
export const SAND_RENDER_MAX = 1.25

/* ---------- 物理参数（可配置，默认值按干细沙的观感选取） ---------- */

/* 安息角（度）：干细沙取 30°（处于真实干沙 30°–34° 的下沿）。
   只有实际坡度超过该值，高处的沙才会向低处滑落并最终停在这个坡度。 */
export const SAND_ANGLE_OF_REPOSE_DEGREES = 30
/* 高度单位换算：高度 1.0 对应 90 CSS 像素的沙层厚度，用于把 Δh 换算成真实坡度。 */
export const SAND_DEPTH_SCALE = 90
/* 阻尼 / 欠松弛系数：每步转移超出安息角部分的比例（再受下方流速上限约束）。
   0.12 配合 1/120s 固定步长，让沙脊/沙堆在约 1–2 秒内明显连续塌落，数秒内完全稳定；
   既不一步抹平，也不会长时间缓慢蠕动到用户以为“没有变化”。 */
export const SAND_DAMPING = 0.12
/* 单步单方向最大转移量（归一化高度）：模拟干沙雪崩的有限流速，避免高沙脊在 0.1s 内瞬间塌完，
   也让松手后的滑落成为持续可辨的连续过程。 */
export const SAND_MAX_FLOW_PER_STEP = 0.0007
/* 坡度容差：低于该超出量的微小差异不再触发转移，避免浮点噪声导致永不停歇。 */
export const SAND_SLOPE_EPSILON = 1e-4
/* 固定时间步长（秒）与单帧最多追赶的步数。
   1/120s 的固定步长让 60Hz / 120Hz 屏幕在相同墙钟时间内推进相同步数，
   拨沙形成的局部堆积在松手后约 1–2 秒内明显塌落，约 3–4 秒内完全稳定。 */
export const SAND_FIXED_STEP_SECONDS = 1 / 120
export const SAND_MAX_STEPS_PER_FRAME = 4

const DEG_TO_RAD = Math.PI / 180
const SQRT2 = Math.SQRT2

/* 8 邻域：前 4 个为正交（距离 1），后 4 个为对角（距离 √2，权重减半）。 */
const NEIGHBOR_DC = [1, -1, 0, 0, 1, 1, -1, -1] as const
const NEIGHBOR_DR = [0, 0, 1, -1, 1, -1, 1, -1] as const
const NEIGHBOR_DIAGONAL = [false, false, false, false, true, true, true, true] as const
const NEIGHBOR_WEIGHT = [1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5] as const

export interface SandGrid {
  /** 横向格子数 */
  cols: number
  /** 纵向格子数 */
  rows: number
  /** 每格对应的 CSS 像素尺寸 */
  cellSize: number
  /** 画布逻辑宽度（CSS 像素） */
  width: number
  /** 画布逻辑高度（CSS 像素） */
  height: number
  /** 行优先的高度场，长度 = cols * rows，取值 0–1 */
  heights: Float32Array
}

export const SAND_SCENARIOS = [
  'default',
  'flat',
  'center-dune',
  'left-dune',
  'double-dune',
] as const

export type SandScenario = (typeof SAND_SCENARIOS)[number]

export interface SandGridOptions {
  cellSize?: number
  baseHeight?: number
  scenario?: SandScenario
}

export interface SandSimulationOptions {
  /** 安息角（度） */
  angleOfRepose?: number
  /** 阻尼 / 欠松弛系数，0–1 */
  damping?: number
  /** 高度单位换算（CSS 像素 / 高度 1.0） */
  depthScale?: number
  /** 单步单方向最大转移量（归一化高度） */
  maxFlowPerStep?: number
}

export interface SandSimulation {
  grid: SandGrid
  angleOfRepose: number
  damping: number
  depthScale: number
  maxFlowPerStep: number
  /* 活跃格队列（双缓冲，复用，不随帧分配）：queueA/countA 为当前步，queueB/countB 为下一步 */
  queueA: Int32Array
  queueB: Int32Array
  countA: number
  countB: number
  /* 标记某格是否已进入 queueB（0/1），每步结束后清回 0 */
  queued: Uint8Array
  /* 单格 8 个方向的转移量暂存（复用，避免每格分配） */
  amounts: Float64Array
  /* 拨沙落笔的双线性分摊暂存（按需一次扩容，之后每枚笔刷复用并清零） */
  strokeScratch: Float32Array
  /* 一次连续拨沙中，距上一次落笔的路径余量（CSS 像素），跨 pointermove 复用 */
  strokePhasePx: number
  /* 一次连续抚沙中，距上一次抚沙落笔的路径余量（CSS 像素），与拨沙相位互不干扰 */
  smoothPhasePx: number
  /* 一次连续沙耙中，距上一次沙耙落笔的路径余量（CSS 像素），与拨沙 / 抚沙相位互不干扰 */
  rakePhasePx: number
  /* 沙耙耙头当前朝向（弧度，CSS 坐标，沿运动方向），跨 pointermove 连续平滑过渡 */
  rakeAngle: number
  /* 当前一笔沙耙是否已经确定初始朝向（首枚落笔直接对齐切线，不从上一次残留朝向转过来） */
  rakeHasAngle: boolean
  /* 当前一笔沙耙的平滑控制点窗口（最多 4 个点，每点 x/y 共 8 个数；追加第 4 个点时处理中间段） */
  rakeCtrl: Float64Array
  rakeCtrlCount: number
  /* 当前一笔沙耙在首次 begin 传入起点时的状态；未开始 / 结束后为 false */
  rakePathActive: boolean
  /* 上一次真正接纳进平滑路径的采样点（CSS 像素），用于过滤微小抖动 */
  rakeAcceptedX: number
  rakeAcceptedY: number
  /* 最近一次 pointer 输入的原始点（CSS 像素），finish 时补入末尾不足阈值的位移 */
  rakeLastInputX: number
  rakeLastInputY: number
  /* 沙耙单枚落笔的净变化暂存（源扣减为负、目标增量为正，统一结算前不改 heights） */
  rakeDeltaScratch: Float64Array
  /* 沙耙单枚落笔中每格累计被取走的沙量上限控制暂存 */
  rakeOutScratch: Float64Array
  /* 已执行的固定步数 */
  stepCount: number
  /* 上一步结束后剩余的活跃格数 */
  lastActiveCount: number
  /* 当前是否已经稳定（没有待处理的活跃格） */
  settled: boolean
}

export interface SandGridStats {
  cols: number
  rows: number
  cellCount: number
  min: number
  max: number
  mean: number
  total: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/* ============================ 高度场网格 ============================ */

/* 创建高度场网格：按 CSS 尺寸与目标格宽计算行列数，并按场景铺设初始沙面。 */
export function createSandGrid(
  width: number,
  height: number,
  options: SandGridOptions = {},
): SandGrid {
  const safeWidth = Math.max(1, Number.isFinite(width) ? width : 1)
  const safeHeight = Math.max(1, Number.isFinite(height) ? height : 1)
  const rawCellSize = options.cellSize ?? SAND_CELL_SIZE
  const cellSize =
    Number.isFinite(rawCellSize) && rawCellSize > 0 ? rawCellSize : SAND_CELL_SIZE

  const cols = Math.max(1, Math.round(safeWidth / cellSize))
  const rows = Math.max(1, Math.round(safeHeight / cellSize))
  const grid: SandGrid = {
    cols,
    rows,
    cellSize,
    width: safeWidth,
    height: safeHeight,
    heights: new Float32Array(cols * rows),
  }

  const scenario = options.scenario ?? 'default'
  if (scenario === 'default') {
    resetSandGrid(grid, options.baseHeight)
  } else {
    applySandScenario(grid, scenario)
  }
  return grid
}

/* 重新铺设默认沙面：整盘铺满浅沙，带一点缓慢起伏的沙丘感，无剧烈高差（稳定状态）。 */
export function resetSandGrid(
  grid: SandGrid,
  baseHeight: number = SAND_BASE_HEIGHT,
): void {
  const { cols, rows, heights } = grid
  const base = clamp(
    Number.isFinite(baseHeight) ? baseHeight : SAND_BASE_HEIGHT,
    SAND_HEIGHT_MIN,
    SAND_HEIGHT_MAX,
  )

  for (let row = 0; row < rows; row += 1) {
    const v = rows > 1 ? row / (rows - 1) : 0.5
    for (let col = 0; col < cols; col += 1) {
      const u = cols > 1 ? col / (cols - 1) : 0.5
      /* 左侧略鼓的主沙丘 + 向右下方缓慢回落 + 极轻的细纹起伏（坡度远低于安息角）。 */
      const dune = Math.sin(u * Math.PI) * 0.11
      const falloff = (v - 0.38) * 0.08
      const ripple = Math.sin(u * 9.2 + v * 4.1) * 0.015
      heights[row * cols + col] = clamp(
        base + dune - falloff + ripple,
        SAND_HEIGHT_MIN,
        SAND_HEIGHT_MAX,
      )
    }
  }
}

/* 往高度场叠加一个确定性的高斯沙丘（只影响沙丘覆盖的局部区域）。 */
function addGaussianDune(
  grid: SandGrid,
  centerCol: number,
  centerRow: number,
  sigma: number,
  amplitude: number,
): void {
  const { cols, rows, heights } = grid
  const sigmaSq = sigma * sigma
  const invTwoSigmaSq = 1 / (2 * sigmaSq)
  const radius = Math.ceil(sigma * 3)
  const colStart = Math.max(0, Math.floor(centerCol - radius))
  const colEnd = Math.min(cols - 1, Math.ceil(centerCol + radius))
  const rowStart = Math.max(0, Math.floor(centerRow - radius))
  const rowEnd = Math.min(rows - 1, Math.ceil(centerRow + radius))
  const radiusSq = radius * radius

  for (let row = rowStart; row <= rowEnd; row += 1) {
    const dy = row - centerRow
    for (let col = colStart; col <= colEnd; col += 1) {
      const dx = col - centerCol
      const distSq = dx * dx + dy * dy
      if (distSq > radiusSq) continue
      const index = row * cols + col
      heights[index] = clamp(
        heights[index] + amplitude * Math.exp(-distSq * invTwoSigmaSq),
        0,
        1,
      )
    }
  }
}

/* 确定性测试场景：用于在没有用户交互时验证物理效果（纯函数调用，不暴露给最终用户）。
   - default     : 默认初始沙面（缓坡，稳定）
   - flat        : 平整沙面（严格等高，稳定）
   - center-dune : 中央陡沙丘（超出安息角，向四周滑落）
   - left-dune   : 偏左陡沙丘（向低处与左边界扩散）
   - double-dune : 两座独立陡沙丘（分别滑落，低处交汇） */
export function applySandScenario(grid: SandGrid, scenario: SandScenario): void {
  const { cols, rows, heights } = grid
  if (cols <= 0 || rows <= 0) return

  if (scenario === 'default') {
    resetSandGrid(grid)
    return
  }

  const baseHeight = scenario === 'flat' ? 0.56 : scenario === 'double-dune' ? 0.32 : 0.34
  heights.fill(baseHeight)
  if (scenario === 'flat') return

  const minDim = Math.min(cols, rows)
  const sigma = clamp(minDim * 0.036, 2.6, 4)

  if (scenario === 'center-dune') {
    addGaussianDune(grid, cols * 0.5, rows * 0.54, sigma, 0.58)
    return
  }
  if (scenario === 'left-dune') {
    addGaussianDune(grid, cols * 0.24, rows * 0.52, sigma, 0.55)
    return
  }
  if (scenario === 'double-dune') {
    addGaussianDune(grid, cols * 0.3, rows * 0.44, sigma * 0.82, 0.47)
    addGaussianDune(grid, cols * 0.68, rows * 0.58, sigma * 0.78, 0.44)
  }
}

/* 清空沙面（全部回落到 0），保留网格尺寸，供后续复用。 */
export function clearSandGrid(grid: SandGrid): void {
  grid.heights.fill(0)
}

/* 释放网格：清空高度数据；便于卸载时及时释放引用。 */
export function disposeSandGrid(grid: SandGrid | null): void {
  if (!grid) return
  grid.heights.fill(0)
  grid.cols = 0
  grid.rows = 0
  grid.width = 0
  grid.height = 0
}

/* 读取某格高度，越界返回 0。 */
export function getSandHeight(grid: SandGrid, col: number, row: number): number {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return 0
  return grid.heights[row * grid.cols + col]
}

/* 在网格坐标（CSS 像素）处双线性采样高度，后续绘制指针笔刷 / 读数时复用。 */
export function sampleSandHeight(grid: SandGrid, x: number, y: number): number {
  if (grid.cols <= 0 || grid.rows <= 0 || grid.width <= 0 || grid.height <= 0) return 0
  const cellX = clamp(x / grid.width, 0, 1) * (grid.cols - 1)
  const cellY = clamp(y / grid.height, 0, 1) * (grid.rows - 1)
  const x0 = Math.floor(cellX)
  const y0 = Math.floor(cellY)
  const x1 = Math.min(grid.cols - 1, x0 + 1)
  const y1 = Math.min(grid.rows - 1, y0 + 1)
  const fx = cellX - x0
  const fy = cellY - y0

  const h00 = grid.heights[y0 * grid.cols + x0]
  const h10 = grid.heights[y0 * grid.cols + x1]
  const h01 = grid.heights[y1 * grid.cols + x0]
  const h11 = grid.heights[y1 * grid.cols + x1]
  const top = h00 + (h10 - h00) * fx
  const bottom = h01 + (h11 - h01) * fx
  return top + (bottom - top) * fy
}

/* 统计信息：网格规模、沙量总和、高度范围（沙量守恒校验用 total）。 */
export function getSandGridStats(grid: SandGrid): SandGridStats {
  const cellCount = grid.cols * grid.rows
  if (cellCount <= 0) {
    return { cols: 0, rows: 0, cellCount: 0, min: 0, max: 0, mean: 0, total: 0 }
  }
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  let total = 0
  for (let index = 0; index < cellCount; index += 1) {
    const value = grid.heights[index]
    if (value < min) min = value
    if (value > max) max = value
    total += value
  }
  return {
    cols: grid.cols,
    rows: grid.rows,
    cellCount,
    min,
    max,
    mean: total / cellCount,
    total,
  }
}

/* ============================ 物理模拟 ============================ */

/* 正交邻格允许的最大高度差（归一化高度单位）：tan(安息角) × 格宽 / 高度换算。 */
export function getSandSlopeLimit(sim: SandSimulation, diagonal = false): number {
  const orth = (Math.tan(sim.angleOfRepose * DEG_TO_RAD) * sim.grid.cellSize) / sim.depthScale
  return diagonal ? orth * SQRT2 : orth
}

export function getSandCriticalSlope(sim: SandSimulation): number {
  return getSandSlopeLimit(sim, false)
}

/* 判断某格是否存在超过安息角的下坡邻居（只考虑更低的方向）。 */
function cellHasRunoff(
  heights: Float32Array,
  cols: number,
  rows: number,
  cell: number,
  critOrth: number,
  critDiag: number,
): boolean {
  const col = cell % cols
  const row = (cell - col) / cols
  const h = heights[cell]
  for (let d = 0; d < 8; d += 1) {
    const nc = col + NEIGHBOR_DC[d]
    const nr = row + NEIGHBOR_DR[d]
    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
    const limit = NEIGHBOR_DIAGONAL[d] ? critDiag : critOrth
    if (h - heights[nr * cols + nc] > limit + SAND_SLOPE_EPSILON) return true
  }
  return false
}

/* 重新扫描整个网格，把超出安息角的格子放入活跃队列（初始化 / 场景切换 / 手动改高度后调用）。 */
export function seedSandSimulation(sim: SandSimulation): number {
  const { grid } = sim
  const { cols, rows, heights } = grid
  const total = cols * rows
  sim.countA = 0
  sim.countB = 0
  sim.settled = true
  if (cols < 2 || rows < 2 || total <= 0) return 0

  const critOrth = getSandSlopeLimit(sim, false)
  const critDiag = getSandSlopeLimit(sim, true)
  const queue = sim.queueA
  let count = 0
  for (let cell = 0; cell < total; cell += 1) {
    if (cellHasRunoff(heights, cols, rows, cell, critOrth, critDiag)) {
      queue[count] = cell
      count += 1
    }
  }
  sim.countA = count
  sim.settled = count === 0
  sim.lastActiveCount = count
  return count
}

/* 创建模拟状态：预分配双队列与暂存数组；初始沙面稳定时活跃格为 0。 */
export function createSandSimulation(
  grid: SandGrid,
  options: SandSimulationOptions = {},
): SandSimulation {
  const rawAngle = options.angleOfRepose ?? SAND_ANGLE_OF_REPOSE_DEGREES
  const rawDamping = options.damping ?? SAND_DAMPING
  const rawDepthScale = options.depthScale ?? SAND_DEPTH_SCALE
  const rawMaxFlow = options.maxFlowPerStep ?? SAND_MAX_FLOW_PER_STEP
  const cellCount = Math.max(1, grid.cols * grid.rows)

  const sim: SandSimulation = {
    grid,
    angleOfRepose: clamp(Number.isFinite(rawAngle) ? rawAngle : SAND_ANGLE_OF_REPOSE_DEGREES, 5, 85),
    damping: clamp(Number.isFinite(rawDamping) ? rawDamping : SAND_DAMPING, 0.01, 0.45),
    depthScale:
      Number.isFinite(rawDepthScale) && rawDepthScale > 0 ? rawDepthScale : SAND_DEPTH_SCALE,
    maxFlowPerStep: clamp(
      Number.isFinite(rawMaxFlow) ? rawMaxFlow : SAND_MAX_FLOW_PER_STEP,
      0.0002,
      0.05,
    ),
    queueA: new Int32Array(cellCount),
    queueB: new Int32Array(cellCount),
    countA: 0,
    countB: 0,
    queued: new Uint8Array(cellCount),
    amounts: new Float64Array(8),
    strokeScratch: new Float32Array(0),
    strokePhasePx: 0,
    smoothPhasePx: 0,
    rakePhasePx: 0,
    rakeAngle: 0,
    rakeHasAngle: false,
    rakeCtrl: new Float64Array(8),
    rakeCtrlCount: 0,
    rakePathActive: false,
    rakeAcceptedX: 0,
    rakeAcceptedY: 0,
    rakeLastInputX: 0,
    rakeLastInputY: 0,
    rakeDeltaScratch: new Float64Array(0),
    rakeOutScratch: new Float64Array(0),
    stepCount: 0,
    lastActiveCount: 0,
    settled: true,
  }
  seedSandSimulation(sim)
  return sim
}

/* 执行一个固定步长的滑落更新（只处理活跃队列及其受影响邻居）。
   返回本步是否发生了沙子转移；队列清空时 sim.settled 变为 true。
   所有转移均在同一格扣减并对邻居等量增加，沙量严格守恒；单格扣减上限 85%，
   保证高度不为负；网格外邻居直接忽略，边界不产生沙量流失。 */
export function stepSandSimulation(sim: SandSimulation): boolean {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2 || sim.countA === 0) {
    sim.settled = sim.countA === 0
    return false
  }

  const critOrth = getSandSlopeLimit(sim, false)
  const critDiag = getSandSlopeLimit(sim, true)
  const relax = sim.damping
  const maxFlow = sim.maxFlowPerStep
  const eps = SAND_SLOPE_EPSILON
  const { queueA: current, queueB: next, queued, amounts } = sim
  const activeCount = sim.countA
  let nextCount = 0
  let moved = false

  for (let q = 0; q < activeCount; q += 1) {
    const cell = current[q]
    const col = cell % cols
    const row = (cell - col) / cols
    const h = heights[cell]
    let totalOut = 0

    /* 1) 只看更低的邻居，且只有超出安息角的部分才参与转移 */
    for (let d = 0; d < 8; d += 1) {
      const nc = col + NEIGHBOR_DC[d]
      const nr = row + NEIGHBOR_DR[d]
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) {
        amounts[d] = 0
        continue
      }
      const limit = NEIGHBOR_DIAGONAL[d] ? critDiag : critOrth
      const diff = h - heights[nr * cols + nc]
      if (diff > limit + eps) {
        const weight = NEIGHBOR_WEIGHT[d]
        const raw = relax * weight * (diff - limit)
        const cap = maxFlow * weight
        const amount = raw > cap ? cap : raw
        amounts[d] = amount
        totalOut += amount
      } else {
        amounts[d] = 0
      }
    }

    if (totalOut <= 0) continue

    /* 2) 保守上限：单格最多流出当前高度的 85%，不足时等比缩放（仍严格守恒） */
    const maxOut = h * 0.85
    const scale = totalOut > maxOut ? maxOut / totalOut : 1
    let applied = 0

    for (let d = 0; d < 8; d += 1) {
      const raw = amounts[d]
      if (raw <= 0) continue
      const amount = raw * scale
      if (amount <= 0) continue
      const nc = col + NEIGHBOR_DC[d]
      const nr = row + NEIGHBOR_DR[d]
      const nIdx = nr * cols + nc
      heights[nIdx] += amount
      applied += amount
      if (queued[nIdx] === 0) {
        queued[nIdx] = 1
        next[nextCount] = nIdx
        nextCount += 1
      }
    }

    if (applied <= 0) continue
    heights[cell] = h - applied
    if (queued[cell] === 0) {
      queued[cell] = 1
      next[nextCount] = cell
      nextCount += 1
    }
    /* 中心格高度下降后，比它更高的相邻格可能出现新的超坡，而它们自己不会收到沙子；
       因此把中心格的 8 个相邻格一并放入下一步队列（queued 去重）。
       收到沙子的格子本身已入队，它变高后会由下一步的转移自行处理更低邻居。 */
    for (let d = 0; d < 8; d += 1) {
      const nc = col + NEIGHBOR_DC[d]
      const nr = row + NEIGHBOR_DR[d]
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
      const nIdx = nr * cols + nc
      if (queued[nIdx] === 0) {
        queued[nIdx] = 1
        next[nextCount] = nIdx
        nextCount += 1
      }
    }
    moved = true
  }

  /* 3) 清空入队标记并交换双缓冲队列，供下一步继续传播 */
  for (let j = 0; j < nextCount; j += 1) queued[next[j]] = 0
  sim.queueA = next
  sim.queueB = current
  sim.countA = nextCount
  sim.countB = 0
  sim.stepCount += 1
  sim.lastActiveCount = nextCount
  sim.settled = nextCount === 0
  return moved
}

/* 连续跑到稳定（供 reduced-motion 同步收敛与物理测试使用），返回执行步数。 */
export function settleSandSimulation(sim: SandSimulation, maxSteps = 6000): number {
  let steps = 0
  while (sim.countA > 0 && steps < maxSteps) {
    stepSandSimulation(sim)
    steps += 1
  }
  return steps
}

/* 释放模拟状态：清空引用与队列容量，便于组件卸载时回收。 */
export function disposeSandSimulation(sim: SandSimulation | null): void {
  if (!sim) return
  sim.countA = 0
  sim.countB = 0
  sim.settled = true
  sim.queueA = new Int32Array(0)
  sim.queueB = new Int32Array(0)
  sim.queued = new Uint8Array(0)
  sim.amounts = new Float64Array(0)
  sim.strokeScratch = new Float32Array(0)
  sim.strokePhasePx = 0
  sim.smoothPhasePx = 0
  sim.rakePhasePx = 0
  sim.rakeAngle = 0
  sim.rakeHasAngle = false
  sim.rakeCtrl = new Float64Array(0)
  sim.rakeCtrlCount = 0
  sim.rakePathActive = false
  sim.rakeDeltaScratch = new Float64Array(0)
  sim.rakeOutScratch = new Float64Array(0)
}

/* 测试 / 调试辅助：返回当前网格中超出安息角的格子数量（稳定状态应为 0）。 */
export function countUnstableCells(sim: SandSimulation): number {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2) return 0
  const critOrth = getSandSlopeLimit(sim, false)
  const critDiag = getSandSlopeLimit(sim, true)
  let count = 0
  for (let cell = 0; cell < cols * rows; cell += 1) {
    if (cellHasRunoff(heights, cols, rows, cell, critOrth, critDiag)) count += 1
  }
  return count
}

/* 测试 / 调试辅助：返回当前最大坡度超出量（归一化高度，0 表示全部在安息角以内）。 */
export function getMaxSlopeExcess(sim: SandSimulation): number {
  const { grid } = sim
  const { cols, rows, heights } = grid
  const critOrth = getSandSlopeLimit(sim, false)
  const critDiag = getSandSlopeLimit(sim, true)
  let maxExcess = 0
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const h = heights[row * cols + col]
      for (let d = 0; d < 8; d += 1) {
        const nc = col + NEIGHBOR_DC[d]
        const nr = row + NEIGHBOR_DR[d]
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
        const limit = NEIGHBOR_DIAGONAL[d] ? critDiag : critOrth
        const excess = h - heights[nr * cols + nc] - limit
        if (excess > maxExcess) maxExcess = excess
      }
    }
  }
  return maxExcess
}

/* ============================ 拨沙交互（指针推动高度场） ============================ */

export interface SandPoint {
  /** 网格坐标（CSS 像素，原点在沙面左上角） */
  x: number
  y: number
}

export interface SandBrushOptions {
  /** 笔刷半径（CSS 像素），默认 22 */
  radiusPx?: number
  /** 单次落笔强度：每格被推动的沙量比例（0–1），默认 0.2 */
  strength?: number
  /** 单次落笔单格最多被移走的高度比例（0–1），默认 0.26 */
  maxTransfer?: number
  /** 前方推动距离（CSS 像素，决定前方堆积范围），默认约半径的 0.29 */
  forwardPushPx?: number
  /** 侧向推开距离（CSS 像素，决定沟槽两侧隆起范围），默认约半径的 0.32 */
  sidePushPx?: number
  /** 沿路径落笔间距（CSS 像素），默认约半径的 0.32 */
  spacingPx?: number
}

export interface SandBrushConfig {
  radiusPx: number
  strength: number
  maxTransfer: number
  forwardPushPx: number
  sidePushPx: number
  spacingPx: number
}

/* 拨沙几何：拨动细沙时，沙粒必须被推离笔刷覆盖范围，才能在路径上留下真正的沟槽、
   两侧沙脊和前方沙堆；如果前推距离小于笔刷半径，沙子只会在笔刷内部来回挪动，
   每次只能挖出约 5px 的浅痕，沙脊高度也远低于安息角，松手后几乎无沙可滑落。
   加大推力后配合有限流速：松手时沟槽约 18–20px 深、沙脊约 11–13px 高、前方沙堆
   约 35–40px 高，滑落过程可见且最终收成安息角 30° 的自然小沙丘。 */
const SAND_BRUSH_RADIUS_PX = 28
/* 每格单次落笔取走的沙量比例：决定沟槽深度（配合下方前推/侧推距离）。 */
const SAND_BRUSH_STRENGTH = 0.28
/* 单格单次最多移走的高度比例，防止一次落笔掏空单格。 */
const SAND_BRUSH_MAX_TRANSFER = 0.34
/* 前推距离约为 0.82R：把沙推到笔刷前方外侧，沿途堆成较高的沙堆（松手后继续滑落）。 */
const SAND_BRUSH_FORWARD_RATIO = 0.84
/* 侧向推开约为 0.55R：把沙挤到沟槽两侧，形成有高度的沙脊。 */
const SAND_BRUSH_SIDE_RATIO = 0.59
/* 沿路径落笔间距约为 0.36R，重叠足够柔和、不产生方块断层。 */
const SAND_BRUSH_SPACING_RATIO = 0.34
/* 新的一笔开始后，第一枚落笔出现在路径全长的这一比例处，避免按下瞬间的微小抖动决定方向。 */
const SAND_BRUSH_FIRST_STAMP_RATIO = 0.35

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/* 把外部传入的拨沙参数收敛到安全范围；未指定前方/侧向范围与间距时按半径比例推导。 */
export function resolveSandBrush(options: SandBrushOptions = {}): SandBrushConfig {
  const radiusPx = clamp(finiteOr(options.radiusPx, SAND_BRUSH_RADIUS_PX), 8, 64)
  const strength = clamp(finiteOr(options.strength, SAND_BRUSH_STRENGTH), 0, 1)
  const maxTransfer = clamp(finiteOr(options.maxTransfer, SAND_BRUSH_MAX_TRANSFER), 0.02, 1)
  const forwardPushPx = clamp(
    finiteOr(options.forwardPushPx, radiusPx * SAND_BRUSH_FORWARD_RATIO),
    0,
    radiusPx * 0.9,
  )
  const sidePushPx = clamp(
    finiteOr(options.sidePushPx, radiusPx * SAND_BRUSH_SIDE_RATIO),
    0,
    radiusPx * 0.6,
  )
  const spacingPx = clamp(
    finiteOr(options.spacingPx, radiusPx * SAND_BRUSH_SPACING_RATIO),
    2,
    radiusPx,
  )
  return { radiusPx, strength, maxTransfer, forwardPushPx, sidePushPx, spacingPx }
}

export const SAND_BRUSH_DEFAULTS: SandBrushConfig = resolveSandBrush()

/* 开始一笔新的连续拨沙：重置落笔相位，使第一枚笔刷落在路径前段（约 0.35 个间距处）。 */
export function beginSandStroke(
  sim: SandSimulation,
  options: SandBrushOptions = {},
): SandBrushConfig {
  const config = resolveSandBrush(options)
  sim.strokePhasePx = config.spacingPx * (1 - SAND_BRUSH_FIRST_STAMP_RATIO)
  return config
}

/* 在网格坐标 (cx, cy) 处落下一枚方向为 (dirX, dirY) 的笔刷。
   - 圆心附近衰减权重最大、边缘平滑归零（(1 - r²/R²)²），不产生方块或断层；
   - 每格取当前沙量的一小部分 amount 向前方 + 两侧推开：前方位移 forwardCells·falloff，
     侧向位移 sideCells·(lat/R)·falloff（两侧朝外分开，形成沟槽两侧的隆起与前方堆积）；
   - 被移走的 amount 通过双线性分摊写入 4 个相邻格，源格扣减总量与目标格增加总量相等。 */
function stampSandBrush(
  sim: SandSimulation,
  cx: number,
  cy: number,
  dirX: number,
  dirY: number,
  config: SandBrushConfig,
  radiusCells: number,
  forwardCells: number,
  sideCells: number,
): boolean {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2) return false

  const reach = radiusCells + forwardCells + sideCells + 2
  const half = Math.ceil(reach)
  const side = half * 2 + 1
  const scratchSize = side * side
  if (sim.strokeScratch.length < scratchSize) {
    sim.strokeScratch = new Float32Array(scratchSize)
  }
  const scratch = sim.strokeScratch
  const baseCol = Math.floor(cx) - half
  const baseRow = Math.floor(cy) - half

  const radSq = radiusCells * radiusCells
  const invRad = 1 / radiusCells
  const { strength, maxTransfer } = config
  const colStart = Math.max(0, Math.floor(cx - radiusCells))
  const colEnd = Math.min(cols - 1, Math.ceil(cx + radiusCells))
  const rowStart = Math.max(0, Math.floor(cy - radiusCells))
  const rowEnd = Math.min(rows - 1, Math.ceil(cy + radiusCells))
  let moved = false

  for (let row = rowStart; row <= rowEnd; row += 1) {
    const oy = row - cy
    const rowBase = row * cols
    for (let col = colStart; col <= colEnd; col += 1) {
      const ox = col - cx
      const r2 = ox * ox + oy * oy
      if (r2 >= radSq) continue
      const index = rowBase + col
      const h = heights[index]
      if (h <= 1e-7) continue

      const span = 1 - r2 / radSq
      const falloff = span * span
      let frac = strength * falloff
      if (frac > maxTransfer) frac = maxTransfer
      if (frac <= 0) continue

      const amount = h * frac
      if (amount <= 0) continue
      heights[index] = h - amount
      moved = true

      const lat = -ox * dirY + oy * dirX
      const pushForward = forwardCells * falloff
      /* 侧向推开：用一次方衰减，让笔刷两翼也能明显把沙子挤向两侧，形成沟槽边缘的隆起。 */
      const pushSide = sideCells * (lat * invRad) * span
      const ux = dirX * pushForward - dirY * pushSide
      const uy = dirY * pushForward + dirX * pushSide

      let tx = col + ux
      let ty = row + uy
      if (tx < 0) tx = 0
      else if (tx > cols - 1) tx = cols - 1
      if (ty < 0) ty = 0
      else if (ty > rows - 1) ty = rows - 1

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

      scratch[sy0 * side + sx0] += amount * (1 - fx) * (1 - fy)
      scratch[sy0 * side + sx1] += amount * fx * (1 - fy)
      scratch[sy1 * side + sx0] += amount * (1 - fx) * fy
      scratch[sy1 * side + sx1] += amount * fx * fy
    }
  }

  if (!moved) return false

  /* 把分摊好的增量加回高度场并清零暂存（目标坐标已被限制在网格内，不会流失）。 */
  for (let sy = 0; sy < side; sy += 1) {
    const row = baseRow + sy
    const scratchRow = sy * side
    const inRow = row >= 0 && row < rows
    for (let sx = 0; sx < side; sx += 1) {
      const value = scratch[scratchRow + sx]
      if (value === 0) continue
      scratch[scratchRow + sx] = 0
      if (!inRow) continue
      const col = baseCol + sx
      if (col >= 0 && col < cols) heights[row * cols + col] += value
    }
  }
  return true
}

export interface SandStrokeResult {
  /** 本段路径实际落下的笔刷数量 */
  stamps: number
  /** 是否有沙量被推动 */
  moved: boolean
  /** 本段路径长度（CSS 像素） */
  distance: number
}

/* 沿指针路径拨沙：from → to 为 CSS 像素坐标（沙面左上角为原点）。
   - 路径按固定间距（spacingPx）落笔，相位记录在 sim.strokePhasePx 中跨事件延续，
     因此无论 pointermove 事件频率高低，相同路径长度的拨沙量与分布基本一致；
   - 快速拖动时单段路径会被拆成多枚笔刷，不会出现断层；
   - 落笔完成后重建活跃队列（seedSandSimulation），让超过安息角的堆积自然滑落。 */
export function displaceSand(
  sim: SandSimulation,
  from: SandPoint,
  to: SandPoint,
  options: SandBrushOptions = {},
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

  const config = resolveSandBrush(options)
  const dirX = dx / distance
  const dirY = dy / distance
  const cellPx =
    (grid.width / (grid.cols - 1) + grid.height / (grid.rows - 1)) * 0.5 || grid.cellSize
  const radiusCells = config.radiusPx / cellPx
  const forwardCells = config.forwardPushPx / cellPx
  const sideCells = config.sidePushPx / cellPx
  const spacing = config.spacingPx

  let phase = sim.strokePhasePx
  if (!Number.isFinite(phase) || phase < 0) phase = 0
  if (phase > spacing) phase = spacing

  let cursor = spacing - phase
  let stamps = 0
  let moved = false
  const scaleX = (grid.cols - 1) / grid.width
  const scaleY = (grid.rows - 1) / grid.height

  while (cursor <= distance + 1e-9) {
    const t = cursor / distance
    const px = from.x + dx * t
    const py = from.y + dy * t
    if (
      stampSandBrush(
        sim,
        px * scaleX,
        py * scaleY,
        dirX,
        dirY,
        config,
        radiusCells,
        forwardCells,
        sideCells,
      )
    ) {
      moved = true
    }
    stamps += 1
    cursor += spacing
  }

  if (stamps > 0) {
    const lastStampAt = cursor - spacing
    sim.strokePhasePx = Math.min(spacing, Math.max(0, distance - lastStampAt))
  } else {
    sim.strokePhasePx = Math.min(spacing, phase + distance)
  }

  if (moved) seedSandSimulation(sim)
  return { stamps, moved, distance }
}

/* ============================ 抚沙复原（局部整平交互） ============================ */

export interface SandSmoothOptions {
  /** 抚沙笔刷半径（CSS 像素），默认 44 */
  radiusPx?: number
  /** 单次落笔每对相邻格的高度差收敛比例（0–0.3），默认 0.2025 */
  relax?: number
  /** 沿路径落笔间距（CSS 像素），默认约半径的 0.25 */
  spacingPx?: number
}

export interface SandSmoothConfig {
  radiusPx: number
  relax: number
  spacingPx: number
}

export interface SandSmoothResult {
  /** 本段路径落下的抚沙笔刷数量 */
  stamps: number
  /** 是否真的修改了高度场（存在可收敛的高度差） */
  changed: boolean
  /** 本段路径长度（CSS 像素） */
  distance: number
}

/* 抚沙几何默认值：半径扩大到 44px，一次划动覆盖更宽的柔和掌面，路径落笔
   间距收紧到 11px（0.25R），让快速拖动也有足够重叠、不削弱效果。
   relax 控制单枚笔刷对局部高差的收敛速度：以原 0.09 为 1×，对比了
   1.5× / 2× / 2.5×；这里取 2.25×（0.2025），单次划过就有明显平整变化、
   2–3 次基本复原，同时每枚笔刷仍是渐进收敛（方差单调不增、无震荡），
   不会一下抹平，沙量严格守恒。 */
const SAND_SMOOTH_RADIUS_PX = 44
const SAND_SMOOTH_RELAX = 0.2025
const SAND_SMOOTH_SPACING_RATIO = 0.25
const SAND_SMOOTH_FIRST_STAMP_RATIO = 0.35
/* 高度差低于该值视为已平整，避免浮点尾数反复触发无意义的微小交换。 */
const SAND_SMOOTH_EPSILON = 1e-5

/* 把外部传入的抚沙参数收敛到安全范围；relax 上限 0.3 仍明显低于 0.5，
   保证每次高→低交换都只做两格高度的凸组合（不过冲、不产生负高度）。 */
export function resolveSandSmooth(options: SandSmoothOptions = {}): SandSmoothConfig {
  const radiusPx = clamp(finiteOr(options.radiusPx, SAND_SMOOTH_RADIUS_PX), 8, 64)
  const relax = clamp(finiteOr(options.relax, SAND_SMOOTH_RELAX), 0.001, 0.3)
  const spacingPx = clamp(
    finiteOr(options.spacingPx, radiusPx * SAND_SMOOTH_SPACING_RATIO),
    2,
    radiusPx,
  )
  return { radiusPx, relax, spacingPx }
}

export const SAND_SMOOTH_DEFAULTS: SandSmoothConfig = resolveSandSmooth()

/* 开始一次新的连续抚沙：重置抚沙落笔相位，使第一枚笔刷落在路径前段（约 0.35 个间距处）。 */
export function beginSandSmoothStroke(
  sim: SandSimulation,
  options: SandSmoothOptions = {},
): SandSmoothConfig {
  const config = resolveSandSmooth(options)
  sim.smoothPhasePx = config.spacingPx * (1 - SAND_SMOOTH_FIRST_STAMP_RATIO)
  return config
}

/* 在网格坐标 (cx, cy) 落下一枚抚沙笔刷：
   - 圆形范围内的格子按 (1 - r²/R²)² 得到柔和权重 w，在半径处平滑归零；
   - 对范围内每格与 8 邻格逐一比较当前高度：高的一侧向低的一侧交换
     amount = relax · w · neighborWeight · (h高 - h低)；
   - 每次交换都是严格守恒（一减一增相等）且 amount ≤ relax·diff ≤ 0.3·diff，
     两格新高度是旧高度的凸组合：差值按 (1 - 2·relax·w·weight) 单调缩小，
     不会反向越过、不会震荡，也始终非负且不超过原有最大高度；
   - 相邻格可以在笔刷范围外：范围边缘的沙会流向周围较低的位置，
     而范围外更高的沙也会顺着边缘格被带进来填低谷，边缘权重趋零所以没有硬边界。 */
function stampSandSmooth(
  sim: SandSimulation,
  cx: number,
  cy: number,
  radiusCells: number,
  relax: number,
): boolean {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2) return false

  const radSq = radiusCells * radiusCells
  const colStart = Math.max(0, Math.floor(cx - radiusCells))
  const colEnd = Math.min(cols - 1, Math.ceil(cx + radiusCells))
  const rowStart = Math.max(0, Math.floor(cy - radiusCells))
  const rowEnd = Math.min(rows - 1, Math.ceil(cy + radiusCells))
  let changed = false

  for (let row = rowStart; row <= rowEnd; row += 1) {
    const oy = row - cy
    const rowBase = row * cols
    for (let col = colStart; col <= colEnd; col += 1) {
      const ox = col - cx
      const r2 = ox * ox + oy * oy
      if (r2 >= radSq) continue
      const span = 1 - r2 / radSq
      const w = relax * span * span
      if (w <= 0) continue
      const index = rowBase + col

      for (let d = 0; d < 8; d += 1) {
        const nc = col + NEIGHBOR_DC[d]
        const nr = row + NEIGHBOR_DR[d]
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
        const nIdx = nr * cols + nc
        const hi = heights[index]
        const hj = heights[nIdx]
        const diff = hi - hj
        if (diff > -SAND_SMOOTH_EPSILON && diff < SAND_SMOOTH_EPSILON) continue
        /* signed amount：diff > 0 时本格减、邻格加；diff < 0 时反过来（高→低） */
        const amount = w * NEIGHBOR_WEIGHT[d] * diff
        heights[index] = hi - amount
        heights[nIdx] = hj + amount
        changed = true
      }
    }
  }
  return changed
}

/* 沿指针路径抚沙复原：from → to 为 CSS 像素坐标（沙面左上角为原点）。
   - 与拨沙一样按固定间距落笔、用 sim.smoothPhasePx 跨 pointermove 记录剩余相位，
     快速拖动会被拆成多枚连续笔刷，不留断点；
   - 只缩短局部高差、把高处沙量分向低处，松手即停，结果保留在高度场中；
   - 发生修改后重建活跃队列，若边缘出现超安息角坡度仍交由物理步进自然滑落。 */
export function smoothSand(
  sim: SandSimulation,
  from: SandPoint,
  to: SandPoint,
  options: SandSmoothOptions = {},
): SandSmoothResult {
  const { grid } = sim
  if (grid.cols < 2 || grid.rows < 2 || grid.width <= 0 || grid.height <= 0) {
    return { stamps: 0, changed: false, distance: 0 }
  }
  if (
    !Number.isFinite(from.x) ||
    !Number.isFinite(from.y) ||
    !Number.isFinite(to.x) ||
    !Number.isFinite(to.y)
  ) {
    return { stamps: 0, changed: false, distance: 0 }
  }

  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  if (!(distance > 1e-3)) return { stamps: 0, changed: false, distance: 0 }

  const config = resolveSandSmooth(options)
  const cellPx =
    (grid.width / (grid.cols - 1) + grid.height / (grid.rows - 1)) * 0.5 || grid.cellSize
  const radiusCells = config.radiusPx / cellPx
  const spacing = config.spacingPx

  let phase = sim.smoothPhasePx
  if (!Number.isFinite(phase) || phase < 0) phase = 0
  if (phase > spacing) phase = spacing

  let cursor = spacing - phase
  let stamps = 0
  let changed = false
  const scaleX = (grid.cols - 1) / grid.width
  const scaleY = (grid.rows - 1) / grid.height

  while (cursor <= distance + 1e-9) {
    const t = cursor / distance
    const px = from.x + dx * t
    const py = from.y + dy * t
    if (stampSandSmooth(sim, px * scaleX, py * scaleY, radiusCells, config.relax)) {
      changed = true
    }
    stamps += 1
    cursor += spacing
  }

  if (stamps > 0) {
    const lastStampAt = cursor - spacing
    sim.smoothPhasePx = Math.min(spacing, Math.max(0, distance - lastStampAt))
  } else {
    sim.smoothPhasePx = Math.min(spacing, phase + distance)
  }

  if (changed) seedSandSimulation(sim)
  return { stamps, changed, distance }
}

/* ============================ 沙耙（多齿平行梳纹交互） ============================ */

export interface SandRakeOptions {
  /** 耙齿数量（至少 5 个），默认 7 */
  toothCount?: number
  /** 单个耙齿的柔和笔刷半径（CSS 像素），默认 9 */
  toothRadiusPx?: number
  /** 相邻耙齿中心间距（CSS 像素），默认 24 */
  toothSpacingPx?: number
  /** 每个耙齿单次落笔取走的沙量比例（0–1），默认 0.15 */
  strength?: number
  /** 单格单次最多移走的高度比例（0–1），默认 0.34 */
  maxTransfer?: number
  /** 耙齿把沙粒向两侧推开的距离（CSS 像素），默认 13 */
  pushPx?: number
  /** 沿路径落笔间距（CSS 像素），默认 6 */
  spacingPx?: number
}

export interface SandRakeConfig {
  toothCount: number
  toothRadiusPx: number
  toothSpacingPx: number
  strength: number
  maxTransfer: number
  pushPx: number
  spacingPx: number
}

export const SAND_RAKE_MIN_TEETH = 5
const SAND_RAKE_TOOTH_COUNT = 7
const SAND_RAKE_TOOTH_RADIUS_PX = 9
const SAND_RAKE_TOOTH_SPACING_PX = 24
/* 单齿单枚落笔取沙比例：配合新的连续侧推与松手自然滑落，中心线单次扫过约减去
   10%–16% 高度，留在安息角附近，不会在拖动中大面积塌平沙纹。 */
const SAND_RAKE_STRENGTH = 0.15
const SAND_RAKE_MAX_TRANSFER = 0.34
const SAND_RAKE_PUSH_PX = 13
const SAND_RAKE_SPACING_PX = 6
/* 新的一笔沙耙开始后，第一枚落笔出现在路径全长的这一比例处，避免按下瞬间方向抖动。 */
const SAND_RAKE_FIRST_STAMP_RATIO = 0.35
/* 输入路径滤波：小于该距离的 pointer 抖动不进入平滑控制点（CSS 像素）。 */
const SAND_RAKE_PATH_MIN_POINT_PX = 1.1
/* 单枚落笔耙头最大允许转角（弧度）：最外侧齿横向扫掠 ≤ 72px × 0.09 ≈ 6.5px，
   根两枚齿的齿迹仍大幅重叠，不会出现缺口或断层。 */
const SAND_RAKE_MAX_TURN_RAD = 0.09
/* 耙头朝向向路径切线靠拢的比例与最大步长；最短弧插值避免 ±π 处翻转。 */
const SAND_RAKE_ANGLE_FOLLOW = 0.82
/* 平滑样条的细采样步长（CSS 像素）：先按弧长细分，再按可变间距落笔。 */
const SAND_RAKE_SAMPLE_PX = 0.75
/* 紧弯细分后的最小落笔间距（CSS 像素），与角度上限共同保证齿迹连续。 */
const SAND_RAKE_MIN_SPACING_PX = 2
/* 紧弯时内侧齿偏移的压缩上限：κ·d 超过该值后按比例收紧内侧齿，避免越过曲率中心自交。 */
const SAND_RAKE_CUSP_LIMIT = 0.88
/* 每颗齿按局部弧长速度因子补偿的上下限（内侧重叠多→减弱，外侧稀疏→增强）。 */
const SAND_RAKE_TOOTH_FACTOR_MIN = 0.2
const SAND_RAKE_TOOTH_FACTOR_MAX = 1.8
/* 单枚落笔内同一格累计被取走的比例上限：多齿在紧弯重叠时也不会把格子抽成负高度。 */
const SAND_RAKE_CELL_MAX_REMOVE = 0.42
/* 内侧/外侧前向轻推比例（沿运动方向），保持沟槽前方有少量自然沙堆。 */
const SAND_RAKE_FORWARD_RATIO = 0.18

/* 沙耙参数收敛：齿数至少 5 个；齿距保持在 1.8R–4R 之间，避免牙齿互相重叠成硬块或留出断裂带；
   pushPx 让被齿拨开的沙粒离开齿迹、挤进两齿之间堆成沙垄；落笔间距不超过齿半径，保证路径连续。 */
export function resolveSandRake(options: SandRakeOptions = {}): SandRakeConfig {
  const toothCount = Math.round(
    clamp(finiteOr(options.toothCount, SAND_RAKE_TOOTH_COUNT), SAND_RAKE_MIN_TEETH, 9),
  )
  const toothRadiusPx = clamp(finiteOr(options.toothRadiusPx, SAND_RAKE_TOOTH_RADIUS_PX), 4, 16)
  const toothSpacingPx = clamp(
    finiteOr(options.toothSpacingPx, SAND_RAKE_TOOTH_SPACING_PX),
    toothRadiusPx * 1.8,
    toothRadiusPx * 4,
  )
  const strength = clamp(finiteOr(options.strength, SAND_RAKE_STRENGTH), 0, 1)
  const maxTransfer = clamp(finiteOr(options.maxTransfer, SAND_RAKE_MAX_TRANSFER), 0.02, 0.6)
  const pushPx = clamp(finiteOr(options.pushPx, SAND_RAKE_PUSH_PX), 1, toothRadiusPx * 2.4)
  const spacingPx = clamp(finiteOr(options.spacingPx, SAND_RAKE_SPACING_PX), 2, toothRadiusPx)
  return { toothCount, toothRadiusPx, toothSpacingPx, strength, maxTransfer, pushPx, spacingPx }
}

export const SAND_RAKE_DEFAULTS: SandRakeConfig = resolveSandRake()

/* 耙头当前朝向单位向量（平滑后的实际方向），供 Canvas 笔刷提示读取；尚未开始拖动时默认朝右。 */
export function getSandRakeDirection(sim: SandSimulation): SandPoint {
  if (!sim.rakeHasAngle) return { x: 1, y: 0 }
  return { x: Math.cos(sim.rakeAngle), y: Math.sin(sim.rakeAngle) }
}

/* 把角度差折算到 (-π, π]，用于最短弧旋转与曲率符号计算。 */
function wrapAngle(angle: number): number {
  let wrapped = angle
  while (wrapped > Math.PI) wrapped -= Math.PI * 2
  while (wrapped < -Math.PI) wrapped += Math.PI * 2
  return wrapped
}

/* 把当前笔的平滑路径状态清空（不改变高度场）。 */
function resetRakePathState(sim: SandSimulation): void {
  sim.rakeCtrlCount = 0
  sim.rakePathActive = false
  sim.rakeHasAngle = false
  sim.rakeAngle = 0
}

/* 用起点初始化平滑控制点窗口：[S, S]，等待后续采样点补齐 P1/P2/P3。 */
function seedRakePath(sim: SandSimulation, x: number, y: number): void {
  const ctrl = sim.rakeCtrl
  ctrl[0] = x
  ctrl[1] = y
  ctrl[2] = x
  ctrl[3] = y
  sim.rakeCtrlCount = 2
  sim.rakePathActive = true
  sim.rakeAcceptedX = x
  sim.rakeAcceptedY = y
  sim.rakeLastInputX = x
  sim.rakeLastInputY = y
}

/* 开始一笔新的连续沙耙：重置落笔相位与耙头朝向；若传入起点则把它作为平滑路径的第一个控制点。 */
export function beginSandRakeStroke(
  sim: SandSimulation,
  start?: SandPoint,
  options: SandRakeOptions = {},
): SandRakeConfig {
  const config = resolveSandRake(options)
  sim.rakePhasePx = config.spacingPx * (1 - SAND_RAKE_FIRST_STAMP_RATIO)
  resetRakePathState(sim)
  if (
    start &&
    Number.isFinite(start.x) &&
    Number.isFinite(start.y)
  ) {
    seedRakePath(sim, start.x, start.y)
  }
  return config
}

interface SandRakeGeometry {
  cellPx: number
  scaleX: number
  scaleY: number
  radiusCells: number
  spacingCells: number
  pushCells: number
  forwardCells: number
}

function getSandRakeGeometry(grid: SandGrid, config: SandRakeConfig): SandRakeGeometry {
  const cellPx =
    (grid.width / (grid.cols - 1) + grid.height / (grid.rows - 1)) * 0.5 || grid.cellSize
  return {
    cellPx,
    scaleX: (grid.cols - 1) / grid.width,
    scaleY: (grid.rows - 1) / grid.height,
    radiusCells: config.toothRadiusPx / cellPx,
    spacingCells: config.toothSpacingPx / cellPx,
    pushCells: config.pushPx / cellPx,
    forwardCells: (config.pushPx * SAND_RAKE_FORWARD_RATIO) / cellPx,
  }
}

/* 落下一枚多齿耙头（网格坐标 cx/cy，方向 dirX/dirY，kappaCells 为带符号曲率 × 格宽）：
   - 同一枚落笔内所有齿共享方向，但每个齿的位置与作用强度按局部曲率修正：
     · 内侧齿偏移压缩到 κ·|d| ≤ CUSP_LIMIT，避免越过曲率中心自交；
     · 每齿按弧长速度因子 (1 - κ·d_eff) 补偿取沙强度，使弯道内外侧单次扫过深度更均匀；
   - 侧推使用连续位移 pushSide = pushCells·(lat/R)·(1 - r²/R²)，
     中心线 lat=0 时位移为 0，二侧平滑外推，不再有 side = ±1 的跳变裂缝；
   - 源格扣减与目标格双线性增量都先累计到 rakeDeltaScratch，所有齿算完后统一结算，
     源扣减总量与目标增量相等；每格累计取走上限保证非负与守恒。 */
function stampSandRake(
  sim: SandSimulation,
  cx: number,
  cy: number,
  dirX: number,
  dirY: number,
  kappaCells: number,
  weightScale: number,
  config: SandRakeConfig,
  geom: SandRakeGeometry,
): boolean {
  const { grid } = sim
  const { cols, rows, heights } = grid
  if (cols < 2 || rows < 2) return false

  const { radiusCells, spacingCells, pushCells, forwardCells } = geom
  const perpX = -dirY
  const perpY = dirX
  const halfCount = (config.toothCount - 1) * 0.5
  const reach =
    halfCount * spacingCells + radiusCells + pushCells + forwardCells + 4
  const half = Math.ceil(reach) + 2
  const extent = half * 2 + 1
  const scratchSize = extent * extent
  if (sim.rakeDeltaScratch.length < scratchSize) {
    sim.rakeDeltaScratch = new Float64Array(scratchSize)
    sim.rakeOutScratch = new Float64Array(scratchSize)
  }
  const delta = sim.rakeDeltaScratch
  const out = sim.rakeOutScratch
  delta.fill(0, 0, scratchSize)
  out.fill(0, 0, scratchSize)

  const baseCol = Math.floor(cx) - half
  const baseRow = Math.floor(cy) - half
  const radSq = radiusCells * radiusCells
  const invRad = 1 / radiusCells
  const { strength, maxTransfer } = config
  const absKappa = Math.abs(kappaCells)
  const maxBaseOffset = halfCount * spacingCells
  const innerScale =
    absKappa * maxBaseOffset > SAND_RAKE_CUSP_LIMIT
      ? SAND_RAKE_CUSP_LIMIT / (absKappa * maxBaseOffset)
      : 1
  let moved = false

  for (let tooth = 0; tooth < config.toothCount; tooth += 1) {
    const baseOffset = (tooth - halfCount) * spacingCells
    let offset = baseOffset
    /* 只有弯道内侧（κ 与偏移同号）需要压缩，外侧保持完整耙幅。 */
    if (kappaCells * baseOffset > 0) offset *= innerScale
    const speedFactor = clamp(
      1 - kappaCells * offset,
      SAND_RAKE_TOOTH_FACTOR_MIN,
      SAND_RAKE_TOOTH_FACTOR_MAX,
    )
    const toothStrength = strength * weightScale * speedFactor
    if (toothStrength <= 0) continue

    const tx = cx + perpX * offset
    const ty = cy + perpY * offset
    const colStart = Math.max(0, Math.floor(tx - radiusCells))
    const colEnd = Math.min(cols - 1, Math.ceil(tx + radiusCells))
    const rowStart = Math.max(0, Math.floor(ty - radiusCells))
    const rowEnd = Math.min(rows - 1, Math.ceil(ty + radiusCells))

    for (let row = rowStart; row <= rowEnd; row += 1) {
      const oy = row - ty
      const rowBase = row * cols
      const sy = row - baseRow
      if (sy < 0 || sy >= extent) continue
      for (let col = colStart; col <= colEnd; col += 1) {
        const ox = col - tx
        const r2 = ox * ox + oy * oy
        if (r2 >= radSq) continue
        const sx = col - baseCol
        if (sx < 0 || sx >= extent) continue
        const index = rowBase + col
        const h = heights[index]
        if (h <= 1e-7) continue

        const span = 1 - r2 / radSq
        const falloff = span * span
        const frac = Math.min(maxTransfer, toothStrength * falloff)
        if (frac <= 0) continue

        const localIndex = sy * extent + sx
        const cap = h * SAND_RAKE_CELL_MAX_REMOVE - out[localIndex]
        if (cap <= 0) continue
        const amount = Math.min(h * frac, cap)
        if (amount <= 0) continue

        out[localIndex] += amount
        delta[localIndex] -= amount
        moved = true

        const lat = ox * perpX + oy * perpY
        const pushSide = pushCells * (lat * invRad) * span
        const pushForward = forwardCells * falloff
        let destX = col + perpX * pushSide + dirX * pushForward
        let destY = row + perpY * pushSide + dirY * pushForward
        if (destX < 0) destX = 0
        else if (destX > cols - 1) destX = cols - 1
        if (destY < 0) destY = 0
        else if (destY > rows - 1) destY = rows - 1

        const x0 = Math.floor(destX)
        const y0 = Math.floor(destY)
        const fx = destX - x0
        const fy = destY - y0
        const x1 = x0 < cols - 1 ? x0 + 1 : x0
        const y1 = y0 < rows - 1 ? y0 + 1 : y0
        const sx0 = x0 - baseCol
        const sx1 = x1 - baseCol
        const sy0 = y0 - baseRow
        const sy1 = y1 - baseRow
        /* 目标一定落在扩展后的暂存范围内；越界防御避免异常参数丢沙。 */
        if (
          sx0 < 0 ||
          sx1 >= extent ||
          sy0 < 0 ||
          sy1 >= extent
        ) {
          continue
        }

        delta[sy0 * extent + sx0] += amount * (1 - fx) * (1 - fy)
        delta[sy0 * extent + sx1] += amount * fx * (1 - fy)
        delta[sy1 * extent + sx0] += amount * (1 - fx) * fy
        delta[sy1 * extent + sx1] += amount * fx * fy
      }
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
      const col = baseCol + sx
      if (col < 0 || col >= cols) continue
      const index = heightRow + col
      const next = heights[index] + value
      heights[index] = next < 0 ? 0 : next
    }
  }
  return true
}

interface SandRakeStampOutcome {
  stamps: number
  moved: boolean
}

/* 在当前路径弧长位置落下一枚耙头：先平滑耙头朝向（最短弧、限幅跟随），再调用推沙核。 */
function placeRakeStamp(
  sim: SandSimulation,
  x: number,
  y: number,
  targetAngle: number,
  kappaCells: number,
  weightScale: number,
  config: SandRakeConfig,
  geom: SandRakeGeometry,
): SandRakeStampOutcome {
  const target = wrapAngle(targetAngle)
  if (!sim.rakeHasAngle) {
    sim.rakeAngle = target
    sim.rakeHasAngle = true
  } else {
    const diff = wrapAngle(target - sim.rakeAngle)
    let step = diff * SAND_RAKE_ANGLE_FOLLOW
    if (step > SAND_RAKE_MAX_TURN_RAD) step = SAND_RAKE_MAX_TURN_RAD
    else if (step < -SAND_RAKE_MAX_TURN_RAD) step = -SAND_RAKE_MAX_TURN_RAD
    sim.rakeAngle = wrapAngle(sim.rakeAngle + step)
  }
  const dirX = Math.cos(sim.rakeAngle)
  const dirY = Math.sin(sim.rakeAngle)
  const moved = stampSandRake(
    sim,
    x * geom.scaleX,
    y * geom.scaleY,
    dirX,
    dirY,
    kappaCells,
    weightScale,
    config,
    geom,
  )
  return { stamps: 1, moved }
}

/* 处理一段平滑样条（P1→P2，使用 P0/P3 计算连续切线），按弧长细分并落笔。
   使用弦长加权的 Hermite 切线：直线保持笔直，曲线在控制点处方向连续，
   不需要保存额外的样条导数状态；采样步长 ≤ 0.75px，快速拖动时也不会跳过弯道。 */
function processRakeSplineSegment(
  sim: SandSimulation,
  config: SandRakeConfig,
  geom: SandRakeGeometry,
): SandRakeStampOutcome {
  const ctrl = sim.rakeCtrl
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
  if (!(d1 > 1e-4)) return { stamps: 0, moved: false }

  /* 非均匀 Hermite 切线（P1、P2 处方向分别与 P2-P0、P3-P1 共线，保证跨段 C1）。 */
  const m1x = d0 + d1 > 1e-9 ? ((p2x - p0x) * d1) / (d0 + d1) : p2x - p1x
  const m1y = d0 + d1 > 1e-9 ? ((p2y - p0y) * d1) / (d0 + d1) : p2y - p1y
  const m2x = d1 + d2 > 1e-9 ? ((p3x - p1x) * d1) / (d1 + d2) : p2x - p1x
  const m2y = d1 + d2 > 1e-9 ? ((p3y - p1y) * d1) / (d1 + d2) : p2y - p1y

  const segments = Math.max(1, Math.min(2400, Math.ceil(d1 / SAND_RAKE_SAMPLE_PX)))
  const spacing = config.spacingPx
  let phase = sim.rakePhasePx
  if (!Number.isFinite(phase) || phase < 0) phase = 0

  let prevX = p1x
  let prevY = p1y
  let prevTheta = Math.atan2(m1y, m1x)
  if (!Number.isFinite(prevTheta)) prevTheta = Math.atan2(p2y - p1y, p2x - p1x)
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
    if (!(dl > 1e-7)) {
      prevTheta = curTheta
      continue
    }
    const dTheta = wrapAngle(curTheta - prevTheta)
    const kappaPx = dTheta / dl
    const kappaCells = kappaPx * geom.cellPx
    /* 按局部曲率收紧落笔间距：单枚落笔切向转角 ≤ 上限，外侧齿不会因跳转而断开；
       强度按实际间距 / 基础间距缩放，使单位中心线长度总取沙强度保持一致。 */
    const allowedPx = clamp(
      Math.min(spacing, SAND_RAKE_MAX_TURN_RAD / Math.max(Math.abs(kappaPx), 1e-6)),
      SAND_RAKE_MIN_SPACING_PX,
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
      const frac = dl > 1e-9 ? Math.min(1, Math.max(0, (cursor + advance) / dl)) : 1
      const sx = prevX + dx * frac
      const sy = prevY + dy * frac
      const stampAngle = prevTheta + dTheta * frac
      const placed = placeRakeStamp(
        sim,
        sx,
        sy,
        stampAngle,
        kappaCells,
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

  sim.rakePhasePx = phase
  return { stamps, moved }
}

/* 追加一个路径采样点（过滤小于阈值的抖动），满 4 个控制点时处理中间一段；
   返回本次处理的落笔结果。 */
function appendRakePoint(
  sim: SandSimulation,
  x: number,
  y: number,
  config: SandRakeConfig,
  geom: SandRakeGeometry,
  force: boolean,
): SandRakeStampOutcome {
  const dx = x - sim.rakeAcceptedX
  const dy = y - sim.rakeAcceptedY
  const dist = Math.hypot(dx, dy)
  if (!force ? dist < SAND_RAKE_PATH_MIN_POINT_PX : !(dist > 0.05)) {
    return { stamps: 0, moved: false }
  }
  const ctrl = sim.rakeCtrl
  if (sim.rakeCtrlCount >= 4) {
    /* 正常流程不会到 4（处理后会移窗），防御性处理。 */
    sim.rakeCtrlCount = 3
  }
  ctrl[sim.rakeCtrlCount * 2] = x
  ctrl[sim.rakeCtrlCount * 2 + 1] = y
  sim.rakeCtrlCount += 1
  sim.rakeAcceptedX = x
  sim.rakeAcceptedY = y

  if (sim.rakeCtrlCount >= 4) return processRakeSplineSegment(sim, config, geom)
  return { stamps: 0, moved: false }
}

/* 移除已经处理过的左端控制点，把 [P1,P2,P3] 留作下一段的 [P0,P1,P2]。 */
function shiftRakeCtrlWindow(sim: SandSimulation): void {
  const ctrl = sim.rakeCtrl
  if (sim.rakeCtrlCount < 4) return
  ctrl[0] = ctrl[2]
  ctrl[1] = ctrl[3]
  ctrl[2] = ctrl[4]
  ctrl[3] = ctrl[5]
  ctrl[4] = ctrl[6]
  ctrl[5] = ctrl[7]
  sim.rakeCtrlCount = 3
}

/* 沿指针路径拖动沙耙：from → to 为 CSS 像素坐标（沙面左上角为原点）。
   - 输入先以 1.1px 阈值滤除抖动，再进入非均匀 Hermite 平滑样条；首尾补点保证覆盖到终点；
   - 在样条上按弧长细分、按局部曲率自适应落笔间距，并用独立的耙头角度状态做最短弧平滑跟随；
   - 紧弯时压缩内侧齿偏移并按弧长速度因子补偿每齿强度，避免越过曲率中心自交和内外深浅不均；
   - 每枚落笔在独立暂存中累计源扣减/目标增量后统一结算，质量守恒、高度非负。 */
export function rakeSand(
  sim: SandSimulation,
  from: SandPoint,
  to: SandPoint,
  options: SandRakeOptions = {},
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

  const config = resolveSandRake(options)
  const geom = getSandRakeGeometry(grid, config)
  if (!sim.rakePathActive) {
    /* 兼容未显式调用 begin 的调用方：以 from 作为路径起点，不重置角度/相位以外的参数。 */
    seedRakePath(sim, from.x, from.y)
  }
  /* 如果调用方给的 from 与上一原始输入不一致（跳跃式调用），先把它补进路径保证连续。 */
  if (
    Math.hypot(from.x - sim.rakeLastInputX, from.y - sim.rakeLastInputY) > 0.05 &&
    Math.hypot(from.x - sim.rakeAcceptedX, from.y - sim.rakeAcceptedY) >
      SAND_RAKE_PATH_MIN_POINT_PX
  ) {
    const gap = appendRakePoint(sim, from.x, from.y, config, geom, false)
    if (gap.stamps > 0) shiftRakeCtrlWindow(sim)
  }
  sim.rakeLastInputX = to.x
  sim.rakeLastInputY = to.y

  let stamps = 0
  let moved = false
  const appended = appendRakePoint(sim, to.x, to.y, config, geom, false)
  stamps += appended.stamps
  if (appended.moved) moved = true
  if (appended.stamps > 0) shiftRakeCtrlWindow(sim)

  if (moved) seedSandSimulation(sim)
  return { stamps, moved, distance }
}

/* 结束一笔沙耙：补入末尾尚未达到滤波阈值的最后位移，处理最后一段剩余路径，
   然后清理平滑窗口与角度状态，交由下一次 begin 重新开始。
   返回本次收尾补齐的落笔数量与是否修改高度场。 */
export function finishSandRakeStroke(
  sim: SandSimulation,
  options: SandRakeOptions = {},
  endPoint?: SandPoint,
): SandStrokeResult {
  const { grid } = sim
  if (grid.cols < 2 || grid.rows < 2 || grid.width <= 0 || grid.height <= 0) {
    resetRakePathState(sim)
    return { stamps: 0, moved: false, distance: 0 }
  }
  const config = resolveSandRake(options)
  const geom = getSandRakeGeometry(grid, config)
  let stamps = 0
  let moved = false

  if (sim.rakePathActive) {
    let endX = sim.rakeLastInputX
    let endY = sim.rakeLastInputY
    if (endPoint && Number.isFinite(endPoint.x) && Number.isFinite(endPoint.y)) {
      endX = endPoint.x
      endY = endPoint.y
    }
    const tail = appendRakePoint(sim, endX, endY, config, geom, true)
    stamps += tail.stamps
    if (tail.moved) moved = true
    if (sim.rakeCtrlCount >= 4) {
      shiftRakeCtrlWindow(sim)
      /* 若补点后又凑出一个完整 4 点窗口（极少见），继续处理。 */
      while (sim.rakeCtrlCount >= 4) {
        const extra = processRakeSplineSegment(sim, config, geom)
        stamps += extra.stamps
        if (extra.moved) moved = true
        shiftRakeCtrlWindow(sim)
      }
    }
    /* 窗口剩下 [P0,P1,P2]：把 P2 当作终点补一个重复 P3，处理最后一段 P1→P2。 */
    if (sim.rakeCtrlCount >= 3) {
      const ctrl = sim.rakeCtrl
      ctrl[6] = ctrl[4]
      ctrl[7] = ctrl[5]
      const last = processRakeSplineSegment(sim, config, geom)
      stamps += last.stamps
      if (last.moved) moved = true
    }
  }

  resetRakePathState(sim)
  sim.rakePhasePx = 0
  if (moved) seedSandSimulation(sim)
  return { stamps, moved, distance: 0 }
}

