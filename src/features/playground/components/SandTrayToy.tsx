import { useEffect, useRef, useState } from 'react'
import {
  SAND_BRUSH_DEFAULTS,
  SAND_CELL_SIZE,
  SAND_FIXED_STEP_SECONDS,
  SAND_MAX_STEPS_PER_FRAME,
  SAND_RAKE_DEFAULTS,
  SAND_SCENARIOS,
  SAND_SMOOTH_DEFAULTS,
  beginSandRakeStroke,
  beginSandSmoothStroke,
  beginSandStroke,
  countUnstableCells,
  createSandGrid,
  createSandSimulation,
  displaceSand,
  disposeSandGrid,
  disposeSandSimulation,
  finishSandRakeStroke,
  getMaxSlopeExcess,
  getSandCriticalSlope,
  getSandGridStats,
  getSandRakeDirection,
  rakeSand,
  sampleSandHeight,
  settleSandSimulation,
  smoothSand,
  stepSandSimulation,
  type SandGridStats,
  type SandScenario,
} from '../sandSimulation'
import {
  SAND_PATTERN_DEFAULTS,
  beginSandPatternStroke,
  drawSandPattern,
  finishSandPatternStroke,
} from '../sandPattern'
import {
  clampSandDpr,
  createSandRenderer,
  disposeSandRenderer,
  drawBaseSand,
  resizeSandRenderer,
  type SandBrushOverlay,
} from '../sandRenderer'
import '../sandTray.css'

/* 细沙沙盘 · 阶段 2：鼠标与手指拨沙
   - 管理 Canvas 尺寸、DPR、ResizeObserver、可见性与 rAF 生命周期；
   - 物理采用固定时间步长（1/120s）累加器推进，单帧最多追赶 4 步；
   - 指针交互统一使用 Pointer Events + setPointerCapture，同一时间只允许一个指针；
     拨沙 / 抚沙 / 沙耙 / 画纹通过 displaceSand / smoothSand / rakeSand / drawSandPattern
     直接修改高度场，路径按固定间距落笔并与事件频率无关；四套相位彼此独立、切换工具时清零；
   - 沙面稳定、没有指针交互且笔刷淡出完成后自动停止 rAF；松开后继续模拟直到稳定；
   - prefers-reduced-motion 下不启动任何 rAF：拨沙 / 抚沙 / 沙耙 / 画纹后同步收敛并绘制一帧；
   - 卸载时清理 Observer、动画帧、指针监听与交互状态、模拟状态和渲染器。 */

const SAND_ARIA_LABEL =
  '细沙沙盘的沙面，可以用鼠标或手指拨动、抚平、耙出沙纹或自由画纹。'
const SAND_HINT_ID = 'sand-tray-hint'
const DISPLACE_BRUSH_RADIUS_PX = SAND_BRUSH_DEFAULTS.radiusPx
const SMOOTH_BRUSH_RADIUS_PX = SAND_SMOOTH_DEFAULTS.radiusPx
/* 沙耙的覆盖半径：最外侧耙齿中心 + 齿半径（仅用于笔刷读数与调试，不参与物理计算）。 */
const RAKE_BRUSH_RADIUS_PX =
  ((SAND_RAKE_DEFAULTS.toothCount - 1) / 2) * SAND_RAKE_DEFAULTS.toothSpacingPx +
  SAND_RAKE_DEFAULTS.toothRadiusPx
/* 画纹的笔刷提示半径：笔尖半径 + 侧推沙肩的一半作用范围（仅用于笔刷读数与提示）。 */
const PATTERN_BRUSH_RADIUS_PX = Math.round(
  SAND_PATTERN_DEFAULTS.tipRadiusPx + SAND_PATTERN_DEFAULTS.pushPx * 0.5,
)
/* 松开后笔刷提示淡出时长（秒） */
const BRUSH_FADE_SECONDS = 0.26
/* 两次 pointermove 之间小于该距离（CSS 像素）的抖动直接忽略 */
const POINTER_MIN_MOVE = 0.05

type SandTool = 'displace' | 'smooth' | 'rake' | 'pattern'

const SAND_TOOL_OPTIONS: ReadonlyArray<{ id: SandTool; label: string }> = [
  { id: 'displace', label: '拨沙' },
  { id: 'smooth', label: '抚沙' },
  { id: 'rake', label: '沙耙' },
  { id: 'pattern', label: '画纹' },
]

const SAND_TOOL_COPY: Record<SandTool, { hint: string; footer: string }> = {
  displace: {
    hint: '按住沙面轻轻拖动，细沙会顺着方向滑开、堆起。',
    footer: '松开手，沙子会自己慢慢滑落，直到重新安静下来。',
  },
  smooth: {
    hint: '按住沙丘或沟槽来回轻抚，高处会慢慢填平低处。',
    footer: '抚过的区域会逐渐变平，松手后保留复原后的形状。',
  },
  rake: {
    hint: '按住沙面拖动，一排耙齿会梳出均匀的平行沙纹。',
    footer: '松手后沙纹会保留，也会自己滑落到更自然的坡度。',
  },
  pattern: {
    hint: '按住沙面自由拖动，一笔画出连续的沟槽与沙脊。',
    footer: '松手后纹路会保留，过陡的沙脊会自然滑落到更舒服的坡度。',
  },
}

function SandToolIcon({ tool }: { tool: SandTool }) {
  if (tool === 'displace') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M3.2 13.4c2.4-.3 3.7-1.3 4.5-2.8 1-1.8 2.5-3.1 4.6-3.1 1.4 0 2.7.6 3.7 1.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.78"
        />
        <path
          d="m13.4 6.6 2.4 2.6-3 1.6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.78"
        />
        <circle cx="4.5" cy="9.1" r="1" fill="currentColor" opacity="0.5" />
        <circle cx="8.2" cy="13.7" r="0.9" fill="currentColor" opacity="0.42" />
      </svg>
    )
  }
  if (tool === 'smooth') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M3.2 12.6c2.1 0 3.1-2.1 5-2.1 1.6 0 2.1.9 3.4.9 1.9 0 2.4-2.4 5.2-2.4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.78"
        />
        <path
          d="M3.4 15.4h13.2"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.45"
        />
      </svg>
    )
  }
  if (tool === 'rake') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M10 3.4v3.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.72"
        />
        <path
          d="M3.2 6.8h13.6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.82"
        />
        <path
          d="M4.5 6.9v4.2M7.25 6.9v5M10 6.9v5.6M12.75 6.9v5M15.5 6.9v4.2"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.78"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <path
        d="M3 15.1c2.4.1 3.1-2.7 5.3-2.7 1.8 0 2.2 1.6 4 1.6 1.8 0 2.3-2.3 4.4-2.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.8"
      />
      <path
        d="m12.4 4.2 3.4 3.4-1.7 1.7-3.4-3.4z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        opacity="0.78"
      />
      <path
        d="m10.7 5.9 3.4 3.4"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.5"
      />
    </svg>
  )
}

interface SandDebugState {
  scenario: SandScenario
  settled: boolean
  active: number
  steps: number
  elapsedMs: number
  cols: number
  rows: number
  mass: number
  min: number
  max: number
  mean: number
  slopeLimit: number
  maxExcess: number
  unstable: number
  loop: boolean
  reducedMotion: boolean
  interacting: boolean
  /* 当前工具：拨沙 / 抚沙 / 沙耙 / 画纹 */
  tool: SandTool
  brushOpacity: number
  strokes: number
  stamps: number
  displaceStrokes: number
  smoothStrokes: number
  smoothStamps: number
  rakeStrokes: number
  rakeStamps: number
  patternStrokes: number
  patternStamps: number
  rakeTeeth: number
  rakeToothSpacing: number
  rakeToothRadius: number
  rakeDir: { x: number; y: number }
  pointer: { x: number; y: number }
  brushRadius: number
  /* 诊断：高度场版本 / Canvas 实际绘制的版本 / 最近帧最大高度变化 / 最近绘制时刻 */
  heightVersion: number
  drawnVersion: number
  frameMaxDelta: number
  renders: number
  lastDrawAgoMs: number
  /* 当前模拟是否正在推进（有活跃格且最近一步确实发生了转移） */
  simMovedLast: boolean
}

interface SandDebugApi {
  loadScenario: (name: SandScenario, animate?: boolean) => boolean
  resume: () => void
  state: () => SandDebugState | null
  scenarios: () => readonly SandScenario[]
  sampleHeight: (x: number, y: number) => number
  gridStats: () => SandGridStats
}

export default function SandTrayToy() {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [tool, setTool] = useState<SandTool>('displace')
  /* 由挂载 effect 绑定：切换工具时同步清理上一个工具的指针/笔刷状态 */
  const switchToolRef = useRef<((next: SandTool) => void) | null>(null)

  const handleToolChange = (next: SandTool) => {
    if (next === tool) return
    switchToolRef.current?.(next)
    setTool(next)
  }

  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return

    const renderer = createSandRenderer(canvas)
    if (!renderer) {
      /* 环境不支持 2D 上下文时只保留容器底色，不阻塞页面。 */
      stage.setAttribute('data-sand-unsupported', 'true')
      return
    }

    let disposed = false
    let rafId: number | null = null
    let renderCount = 0
    let dirty = true
    let scenario: SandScenario = 'default'
    let grid = createSandGrid(1, 1)
    let sim = createSandSimulation(grid)

    /* ------------------------- 开发环境诊断状态（不参与生产） ------------------------- */
    const diagnosticsEnabled = import.meta.env.DEV
    let heightVersion = 0
    let drawnVersion = 0
    let lastDrawAt = 0
    let frameMaxDelta = 0
    let simMovedLast = false
    let diagPrevHeights = new Float32Array(0)
    let diagElement: HTMLDivElement | null = null
    let diagTimer: number | null = null

    /* 固定步长累加器与单次模拟运行统计 */
    let accumulator = 0
    let lastFrameTime = 0
    let runStartTime = 0
    let stepsRun = 0
    let settleElapsedMs = 0
    let pausedByDebug = false

    let reducedMotion = false
    let inView = true
    let pageVisible = document.visibilityState !== 'hidden'
    const sizeRef = { width: 0, height: 0, dpr: 0 }

    /* 指针交互状态：只允许一个活跃指针；坐标均为沙面网格的 CSS 像素 */
    let activeTool: SandTool = 'displace'
    let activePointerId: number | null = null
    let pointerX = 0
    let pointerY = 0
    let brushX = 0
    let brushY = 0
    let brushOpacity = 0
    let strokeCount = 0
    let totalStamps = 0
    let displaceStrokes = 0
    let smoothStrokes = 0
    let smoothStamps = 0
    let rakeStrokes = 0
    let rakeStamps = 0
    let patternStrokes = 0
    let patternStamps = 0
    const brushRadiusFor = (nextTool: SandTool) =>
      nextTool === 'smooth'
        ? SMOOTH_BRUSH_RADIUS_PX
        : nextTool === 'rake'
          ? RAKE_BRUSH_RADIUS_PX
          : nextTool === 'pattern'
            ? PATTERN_BRUSH_RADIUS_PX
            : DISPLACE_BRUSH_RADIUS_PX
    const rakeOverlay = {
      toothCount: SAND_RAKE_DEFAULTS.toothCount,
      toothSpacing: SAND_RAKE_DEFAULTS.toothSpacingPx,
      toothRadius: SAND_RAKE_DEFAULTS.toothRadiusPx,
      dirX: 1,
      dirY: 0,
    }
    const brushOverlay: SandBrushOverlay = {
      x: 0,
      y: 0,
      radius: DISPLACE_BRUSH_RADIUS_PX,
      opacity: 0,
      rake: null,
    }
    const strokeFrom = { x: 0, y: 0 }
    const strokeTo = { x: 0, y: 0 }

    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotion = media.matches
    stage.setAttribute('data-sand-reduced-motion', reducedMotion ? 'true' : 'false')

    const syncLoopFlag = () => {
      stage.setAttribute('data-sand-loop', rafId !== null ? 'running' : 'stopped')
    }

    const syncInteractionAttributes = () => {
      stage.setAttribute('data-sand-tool', activeTool)
      stage.setAttribute('data-sand-interacting', activePointerId !== null ? 'true' : 'false')
      stage.setAttribute('data-sand-strokes', String(strokeCount))
      stage.setAttribute('data-sand-brush', brushOpacity.toFixed(2))
    }

    const writeSimAttributes = () => {
      stage.setAttribute('data-sand-scenario', scenario)
      stage.setAttribute('data-sand-settled', sim.countA === 0 ? 'true' : 'false')
      stage.setAttribute('data-sand-active', String(sim.countA))
      stage.setAttribute('data-sand-steps', String(stepsRun))
      stage.setAttribute('data-sand-elapsed-ms', settleElapsedMs.toFixed(1))
    }

    /* 正常模式、未暂停、页面可见、画布在视口内时才允许 rAF 循环。 */
    const canAnimate = () => !reducedMotion && !pausedByDebug && pageVisible && inView
    /* 还有物理未稳定、指针正按下、或笔刷正在淡出时，才需要继续跑循环。 */
    const hasWork = () =>
      sim.countA > 0 || activePointerId !== null || brushOpacity > 0.004

    const renderNow = () => {
      if (disposed) return
      if (renderer.width <= 0 || renderer.height <= 0) return
      let overlay = null
      if (brushOpacity > 0.004) {
        brushOverlay.x = brushX
        brushOverlay.y = brushY
        brushOverlay.radius = brushRadiusFor(activeTool)
        brushOverlay.opacity = brushOpacity
        if (activeTool === 'rake') {
          const dir = getSandRakeDirection(sim)
          rakeOverlay.dirX = dir.x
          rakeOverlay.dirY = dir.y
          brushOverlay.rake = rakeOverlay
        } else {
          brushOverlay.rake = null
        }
        overlay = brushOverlay
      }
      drawBaseSand(renderer, grid, overlay)
      stage.setAttribute('data-sand-brush', brushOpacity.toFixed(2))
      dirty = false
      renderCount += 1
      stage.setAttribute('data-sand-rendered', String(renderCount))
      if (diagnosticsEnabled) {
        /* 记录本次绘制消耗的高度场版本，以及相对上一绘制帧的最大高度变化（诊断用） */
        const heights = grid.heights
        if (diagPrevHeights.length !== heights.length) {
          diagPrevHeights = new Float32Array(heights.length)
          diagPrevHeights.set(heights)
          frameMaxDelta = 0
        } else {
          let maxDelta = 0
          for (let i = 0; i < heights.length; i += 1) {
            const delta = Math.abs(heights[i] - diagPrevHeights[i])
            if (delta > maxDelta) maxDelta = delta
          }
          frameMaxDelta = maxDelta
          diagPrevHeights.set(heights)
        }
        drawnVersion = heightVersion
        lastDrawAt = performance.now()
      }
    }

    /* 同步把当前沙面收敛到稳定并绘制（reduced-motion / 测试使用），期间不启动 rAF。 */
    const settleSynchronously = () => {
      if (disposed) return
      if (sim.countA > 0) {
        const startedAt = performance.now()
        const steps = settleSandSimulation(sim)
        stepsRun += steps
        if (steps > 0) {
          heightVersion += 1
          simMovedLast = steps > 0
        }
        settleElapsedMs += performance.now() - startedAt
      }
      accumulator = 0
      dirty = true
      writeSimAttributes()
      renderNow()
      syncLoopFlag()
    }

    const tick = (now: number) => {
      rafId = null
      if (disposed) return
      if (!hasWork()) {
        accumulator = 0
        lastFrameTime = 0
        syncLoopFlag()
        return
      }
      if (!canAnimate()) {
        if (reducedMotion) settleSynchronously()
        syncLoopFlag()
        return
      }

      if (lastFrameTime === 0) lastFrameTime = now
      const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000))
      lastFrameTime = now

      /* 松开指针后笔刷提示逐渐淡出 */
      if (activePointerId === null && brushOpacity > 0) {
        const next = Math.max(0, brushOpacity - dt / BRUSH_FADE_SECONDS)
        if (next !== brushOpacity) {
          brushOpacity = next
          dirty = true
        }
      }

      if (sim.countA > 0) {
        if (runStartTime === 0) runStartTime = now
        accumulator += dt
        let executed = 0
        let movedAny = false
        while (
          accumulator >= SAND_FIXED_STEP_SECONDS &&
          executed < SAND_MAX_STEPS_PER_FRAME &&
          sim.countA > 0
        ) {
          if (stepSandSimulation(sim)) {
            movedAny = true
            heightVersion += 1
          } else {
            simMovedLast = false
          }
          accumulator -= SAND_FIXED_STEP_SECONDS
          executed += 1
          stepsRun += 1
        }
        if (movedAny) simMovedLast = true
        /* 单帧追不上时丢弃多余时间，避免卡顿后一次性补太多步 */
        if (accumulator > SAND_FIXED_STEP_SECONDS) accumulator = 0

        if (executed > 0 && movedAny) dirty = true

        if (sim.countA === 0) {
          accumulator = 0
          settleElapsedMs = Math.max(0, now - runStartTime)
          runStartTime = 0
          dirty = true
        }
      } else {
        accumulator = 0
        runStartTime = 0
      }

      if (dirty) renderNow()
      writeSimAttributes()

      if (hasWork() && canAnimate()) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        accumulator = 0
      }
      syncLoopFlag()
    }

    const startLoop = () => {
      if (disposed) return
      if (reducedMotion) {
        if (sim.countA > 0 && !pausedByDebug) settleSynchronously()
        syncLoopFlag()
        return
      }
      if (!hasWork() || !canAnimate()) {
        syncLoopFlag()
        return
      }
      if (rafId === null) {
        lastFrameTime = 0
        rafId = window.requestAnimationFrame(tick)
        syncLoopFlag()
      }
    }

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      lastFrameTime = 0
      syncLoopFlag()
    }

    /* 从暂停状态恢复：离屏回来 / 页面重新可见 / reduced-motion 关闭。 */
    const resumeSimulation = () => {
      if (disposed || !hasWork()) return
      if (reducedMotion) {
        if (sim.countA > 0) settleSynchronously()
        return
      }
      startLoop()
    }

    /* 清空当前指针交互状态（尺寸重建 / 场景切换 / 卸载时调用）。 */
    const clearPointerState = () => {
      if (activePointerId !== null) {
        const id = activePointerId
        activePointerId = null
        try {
          if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id)
        } catch {
          /* 某些环境不支持指针捕获，忽略即可 */
        }
      }
      brushOpacity = 0
      syncInteractionAttributes()
    }

    /* 开始一轮新的模拟：重置计时，先画一帧当前状态；需要时启动 rAF 或同步收敛。 */
    const beginSimulation = (animate: boolean) => {
      accumulator = 0
      lastFrameTime = 0
      runStartTime = 0
      stepsRun = 0
      settleElapsedMs = 0
      dirty = true
      writeSimAttributes()
      renderNow()

      if (sim.countA === 0) return

      if (reducedMotion && !pausedByDebug) {
        settleSynchronously()
        return
      }
      if (animate && !pausedByDebug) startLoop()
    }

    /* 读取容器实际显示尺寸与当前 DPR，重建网格、模拟状态与 Canvas 缓冲。 */
    const syncSize = () => {
      if (disposed) return
      const rect = stage.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return

      const width = Math.round(rect.width * 100) / 100
      const height = Math.round(rect.height * 100) / 100
      const dpr = clampSandDpr(window.devicePixelRatio || 1)

      if (
        Math.abs(width - sizeRef.width) < 0.5 &&
        Math.abs(height - sizeRef.height) < 0.5 &&
        Math.abs(dpr - sizeRef.dpr) < 0.001
      ) {
        return
      }

      stopLoop()
      clearPointerState()
      sizeRef.width = width
      sizeRef.height = height
      sizeRef.dpr = dpr

      disposeSandSimulation(sim)
      disposeSandGrid(grid)
      grid = createSandGrid(width, height, { cellSize: SAND_CELL_SIZE, scenario })
      sim = createSandSimulation(grid)
      heightVersion += 1
      simMovedLast = false
      resizeSandRenderer(renderer, width, height, dpr)

      stage.setAttribute('data-sand-cols', String(grid.cols))
      stage.setAttribute('data-sand-rows', String(grid.rows))
      stage.setAttribute('data-sand-dpr', dpr.toFixed(2))
      stage.setAttribute('data-sand-backing', `${canvas.width}x${canvas.height}`)

      beginSimulation(true)
    }

    /* 切换确定性测试场景（开发调试入口使用，不暴露给最终用户）。 */
    const loadScenario = (nextScenario: SandScenario, animate = true): boolean => {
      if (disposed) return false
      if (!SAND_SCENARIOS.includes(nextScenario)) return false
      const width = sizeRef.width
      const height = sizeRef.height
      if (width < 1 || height < 1) return false

      stopLoop()
      clearPointerState()
      scenario = nextScenario
      pausedByDebug = !animate

      disposeSandSimulation(sim)
      disposeSandGrid(grid)
      grid = createSandGrid(width, height, { cellSize: SAND_CELL_SIZE, scenario })
      sim = createSandSimulation(grid)
      heightVersion += 1
      simMovedLast = false

      stage.setAttribute('data-sand-cols', String(grid.cols))
      stage.setAttribute('data-sand-rows', String(grid.rows))
      stage.setAttribute('data-sand-backing', `${canvas.width}x${canvas.height}`)

      beginSimulation(animate)
      return true
    }

    /* ------------------------------ 指针拨沙 ------------------------------ */

    const pointerToStage = (clientX: number, clientY: number, rect: DOMRect) => {
      const sx = rect.width > 0 ? grid.width / rect.width : 1
      const sy = rect.height > 0 ? grid.height / rect.height : 1
      return {
        x: (clientX - rect.left) * sx,
        y: (clientY - rect.top) * sy,
      }
    }

    const isInsideStage = (x: number, y: number) =>
      x >= 0 && y >= 0 && x <= grid.width && y <= grid.height

    const finishStroke = (pointerId: number, releaseCapture: boolean) => {
      if (activePointerId !== pointerId) return
      activePointerId = null
      if (releaseCapture) {
        try {
          if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId)
        } catch {
          /* 忽略不支持捕获的环境 */
        }
      }
      if (activeTool === 'rake') {
        const tail = finishSandRakeStroke(sim, undefined, { x: pointerX, y: pointerY })
        if (tail.stamps > 0) rakeStamps += tail.stamps
        if (tail.moved) {
          heightVersion += 1
          simMovedLast = true
          dirty = true
        }
      } else if (activeTool === 'pattern') {
        const tail = finishSandPatternStroke(sim, undefined, { x: pointerX, y: pointerY })
        if (tail.stamps > 0) patternStamps += tail.stamps
        if (tail.moved) {
          heightVersion += 1
          simMovedLast = true
          dirty = true
        }
      }
      stage.setAttribute('data-sand-interacting', 'false')

      if (reducedMotion) {
        brushOpacity = 0
        dirty = true
        settleSynchronously()
        return
      }
      if (hasWork()) startLoop()
    }

    /* 切换工具：结束当前指针按压与笔刷提示，重置路径相位，并把新工具状态同步到舞台。
       拨沙/抚沙只共用高度场与 Canvas，互不共享半截笔迹；新工具在下一次 pointerdown 重新开始。 */
    const applyToolSwitch = (nextTool: SandTool) => {
      if (disposed || nextTool === activeTool) return
      if (activePointerId !== null) {
        const pointerId = activePointerId
        activePointerId = null
        try {
          if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId)
        } catch {
          /* 忽略不支持捕获的环境 */
        }
      }
      if (activeTool === 'rake') {
        const tail = finishSandRakeStroke(sim, undefined, { x: pointerX, y: pointerY })
        if (tail.stamps > 0) rakeStamps += tail.stamps
        if (tail.moved) {
          heightVersion += 1
          simMovedLast = true
        }
      } else if (activeTool === 'pattern') {
        const tail = finishSandPatternStroke(sim, undefined, { x: pointerX, y: pointerY })
        if (tail.stamps > 0) patternStamps += tail.stamps
        if (tail.moved) {
          heightVersion += 1
          simMovedLast = true
        }
      }
      activeTool = nextTool
      brushOpacity = 0
      sim.strokePhasePx = 0
      sim.smoothPhasePx = 0
      sim.rakePhasePx = 0
      sim.rakeAngle = 0
      sim.rakeHasAngle = false
      sim.rakeCtrlCount = 0
      sim.rakePathActive = false
      brushOverlay.rake = null
      dirty = true
      syncInteractionAttributes()
      if (reducedMotion) {
        if (sim.countA > 0) settleSynchronously()
        else {
          renderNow()
          syncLoopFlag()
        }
        return
      }
      if (hasWork()) {
        startLoop()
      } else {
        renderNow()
        syncLoopFlag()
      }
    }
    switchToolRef.current = applyToolSwitch

    const handlePointerDown = (event: PointerEvent) => {
      if (disposed) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      if (activePointerId !== null) return
      if (grid.cols < 2 || grid.rows < 2 || renderer.width <= 0) return

      const rect = stage.getBoundingClientRect()
      const pos = pointerToStage(event.clientX, event.clientY, rect)
      if (!isInsideStage(pos.x, pos.y)) return

      event.preventDefault()
      /* 调试暂停状态下用户仍可直接拨沙：交互会解除暂停。 */
      pausedByDebug = false
      activePointerId = event.pointerId
      try {
        stage.setPointerCapture(event.pointerId)
      } catch {
        /* 指针捕获失败时仍可按普通事件继续交互 */
      }

      pointerX = pos.x
      pointerY = pos.y
      brushX = pos.x
      brushY = pos.y
      brushOpacity = 1
      strokeCount += 1
      if (activeTool === 'smooth') {
        smoothStrokes += 1
        beginSandSmoothStroke(sim)
      } else if (activeTool === 'rake') {
        rakeStrokes += 1
        beginSandRakeStroke(sim, { x: pos.x, y: pos.y })
      } else if (activeTool === 'pattern') {
        patternStrokes += 1
        beginSandPatternStroke(sim, { x: pos.x, y: pos.y })
      } else {
        displaceStrokes += 1
        beginSandStroke(sim)
      }
      dirty = true
      syncInteractionAttributes()

      if (reducedMotion) renderNow()
      else startLoop()
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return
      if (grid.cols < 2 || grid.rows < 2) return
      event.preventDefault()

      const rect = stage.getBoundingClientRect()
      let moved = false
      let leftStage = false

      const processSample = (clientX: number, clientY: number) => {
        if (leftStage) return
        const pos = pointerToStage(clientX, clientY, rect)
        if (!isInsideStage(pos.x, pos.y)) {
          leftStage = true
          return
        }
        const dx = pos.x - pointerX
        const dy = pos.y - pointerY
        if (Math.abs(dx) + Math.abs(dy) < POINTER_MIN_MOVE) return
        strokeFrom.x = pointerX
        strokeFrom.y = pointerY
        strokeTo.x = pos.x
        strokeTo.y = pos.y
        if (activeTool === 'smooth') {
          const result = smoothSand(sim, strokeFrom, strokeTo)
          if (result.stamps > 0) {
            smoothStamps += result.stamps
            moved = true
          }
          if (result.changed) {
            heightVersion += 1
            simMovedLast = true
          }
        } else if (activeTool === 'rake') {
          const result = rakeSand(sim, strokeFrom, strokeTo)
          if (result.stamps > 0) {
            rakeStamps += result.stamps
            moved = true
          }
          if (result.moved) {
            heightVersion += 1
            simMovedLast = true
          }
        } else if (activeTool === 'pattern') {
          const result = drawSandPattern(sim, strokeFrom, strokeTo)
          if (result.stamps > 0) {
            patternStamps += result.stamps
            moved = true
          }
          if (result.moved) {
            heightVersion += 1
            simMovedLast = true
          }
        } else {
          const result = displaceSand(sim, strokeFrom, strokeTo)
          if (result.stamps > 0) {
            totalStamps += result.stamps
            moved = true
          }
          if (result.moved) {
            heightVersion += 1
            simMovedLast = true
          }
        }
        pointerX = pos.x
        pointerY = pos.y
      }

      /* 浏览器合并的高频采样点逐段处理，快速滑动也不会出现断层 */
      if (typeof event.getCoalescedEvents === 'function') {
        const coalesced = event.getCoalescedEvents()
        for (let i = 0; i < coalesced.length; i += 1) {
          const sample = coalesced[i]
          processSample(sample.clientX, sample.clientY)
        }
      }
      processSample(event.clientX, event.clientY)

      if (leftStage) {
        /* 离开画布：结束本次拨沙并释放捕获 */
        finishStroke(activePointerId, true)
        return
      }

      brushX = pointerX
      brushY = pointerY
      dirty = true

      if (reducedMotion) {
        if (moved) settleSynchronously()
        else renderNow()
      } else {
        startLoop()
      }
    }

    const handlePointerUp = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      finishStroke(event.pointerId, false)
    }

    const handlePointerCancel = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      finishStroke(event.pointerId, false)
    }

    const handleLostPointerCapture = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      finishStroke(event.pointerId, false)
    }

    const handleContextMenu = (event: Event) => {
      event.preventDefault()
    }

    const debugApi: SandDebugApi | null = import.meta.env.DEV
      ? {
          loadScenario,
          resume: () => {
            if (disposed) return
            pausedByDebug = false
            if (!hasWork()) {
              syncLoopFlag()
              return
            }
            if (reducedMotion) settleSynchronously()
            else startLoop()
          },
          state: () => {
            if (disposed) return null
            const stats = getSandGridStats(grid)
            return {
              scenario,
              settled: sim.countA === 0,
              active: sim.countA,
              steps: stepsRun,
              elapsedMs: Number(settleElapsedMs.toFixed(2)),
              cols: grid.cols,
              rows: grid.rows,
              mass: stats.total,
              min: stats.min,
              max: stats.max,
              mean: stats.mean,
              slopeLimit: getSandCriticalSlope(sim),
              maxExcess: getMaxSlopeExcess(sim),
              unstable: countUnstableCells(sim),
              loop: rafId !== null,
              reducedMotion,
              interacting: activePointerId !== null,
              tool: activeTool,
              brushOpacity: Number(brushOpacity.toFixed(3)),
              strokes: strokeCount,
              stamps: totalStamps,
              displaceStrokes,
              smoothStrokes,
              smoothStamps,
              rakeStrokes,
              rakeStamps,
              patternStrokes,
              patternStamps,
              rakeTeeth: SAND_RAKE_DEFAULTS.toothCount,
              rakeToothSpacing: SAND_RAKE_DEFAULTS.toothSpacingPx,
              rakeToothRadius: SAND_RAKE_DEFAULTS.toothRadiusPx,
              rakeDir: (() => {
                const dir = getSandRakeDirection(sim)
                return { x: Number(dir.x.toFixed(3)), y: Number(dir.y.toFixed(3)) }
              })(),
              pointer: { x: Number(pointerX.toFixed(2)), y: Number(pointerY.toFixed(2)) },
              brushRadius: brushRadiusFor(activeTool),
              heightVersion,
              drawnVersion,
              frameMaxDelta: Number(frameMaxDelta.toFixed(5)),
              renders: renderCount,
              lastDrawAgoMs: lastDrawAt > 0 ? Number((performance.now() - lastDrawAt).toFixed(1)) : -1,
              simMovedLast,
            }
          },
          scenarios: () => SAND_SCENARIOS,
          sampleHeight: (x: number, y: number) => sampleSandHeight(grid, x, y),
          gridStats: () => getSandGridStats(grid),
        }
      : null

    if (debugApi) {
      ;(window as unknown as { __sandDebug?: SandDebugApi }).__sandDebug = debugApi
    }

    stage.addEventListener('pointerdown', handlePointerDown)
    stage.addEventListener('pointermove', handlePointerMove)
    stage.addEventListener('pointerup', handlePointerUp)
    stage.addEventListener('pointercancel', handlePointerCancel)
    stage.addEventListener('lostpointercapture', handleLostPointerCapture)
    stage.addEventListener('contextmenu', handleContextMenu)

    /* 容器尺寸变化：窗口缩放、切换设备方向、栅格布局调整都会触发。 */
    const resizeObserver = new ResizeObserver(() => {
      syncSize()
    })
    resizeObserver.observe(stage)

    /* 滚出视口时暂停循环，回到视口再恢复。 */
    let intersectionObserver: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1]
          if (!entry) return
          inView = entry.isIntersecting
          if (inView) resumeSimulation()
          else stopLoop()
        },
        { threshold: 0 },
      )
      intersectionObserver.observe(stage)
    }

    /* 标签页切到后台时停止循环，回到前台恢复。 */
    const handleVisibilityChange = () => {
      pageVisible = document.visibilityState !== 'hidden'
      if (pageVisible) resumeSimulation()
      else stopLoop()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    /* 系统「减少动态效果」切换：开启时停止循环并同步收敛到稳定，关闭时不主动补动画。 */
    const handleMediaChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches
      stage.setAttribute('data-sand-reduced-motion', reducedMotion ? 'true' : 'false')
      if (reducedMotion) {
        stopLoop()
        if (activePointerId === null) brushOpacity = 0
        if (sim.countA > 0 && !pausedByDebug) settleSynchronously()
        else {
          dirty = true
          renderNow()
        }
      } else if (hasWork()) {
        startLoop()
      }
    }
    media.addEventListener('change', handleMediaChange)

    /* 跨屏拖动 / 浏览器缩放的兜底：窗口 resize 时重新核对尺寸与 DPR。 */
    const handleWindowResize = () => {
      syncSize()
    }
    window.addEventListener('resize', handleWindowResize)

    /* ------------------------- 开发环境临时诊断面板 -------------------------
       仅在 import.meta.env.DEV 下创建，挂到 body 右下角、不拦截事件；
       每 120ms 读取一次当前状态，不依赖 rAF 是否仍在运行，便于观察模拟是否停止、绘制是否跟上。 */
    if (diagnosticsEnabled) {
      const panel = document.createElement('div')
      panel.setAttribute('data-sand-diag', 'true')
      panel.style.cssText = [
        'position:fixed',
        'left:10px',
        'bottom:10px',
        'z-index:2147483000',
        'max-width:min(430px,calc(100vw - 20px))',
        'padding:8px 10px',
        'border-radius:10px',
        'background:rgba(28,24,18,0.86)',
        'color:#f6ecd8',
        'font:11px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
        'white-space:pre-wrap',
        'pointer-events:none',
        'letter-spacing:0.01em',
      ].join(';')
      document.body.appendChild(panel)
      diagElement = panel
      const updatePanel = () => {
        if (disposed || !diagElement) return
        const stats = getSandGridStats(grid)
        const unstable = countUnstableCells(sim)
        const simRunning = sim.countA > 0
        const ago = lastDrawAt > 0 ? performance.now() - lastDrawAt : -1
        const toolLabel =
          activeTool === 'smooth'
            ? '抚沙'
            : activeTool === 'rake'
              ? '沙耙'
              : activeTool === 'pattern'
                ? '画纹'
                : '拨沙'
        const actionLabel =
          activePointerId === null
            ? '未交互'
            : activeTool === 'smooth'
              ? '抚沙中'
              : activeTool === 'rake'
                ? '沙耙中'
                : activeTool === 'pattern'
                  ? '画纹中'
                  : '拨沙中'
        diagElement.textContent = [
          `[SandTray dev diag] ${actionLabel} | 工具:${toolLabel} | rAF:${rafId !== null ? '运行' : '停止'} | 模拟:${simRunning ? '有活跃格' : '稳定'}`,
          `活跃格 ${sim.countA} | 不稳定格 ${unstable} | 步数 ${stepsRun} | 转移最近:${simMovedLast ? '是' : '否'}`,
          `高度 min ${stats.min.toFixed(4)} max ${stats.max.toFixed(4)} | 本帧最大Δh ${(frameMaxDelta * 90).toFixed(3)}px (${frameMaxDelta.toFixed(4)})`,
          `高度场版本 ${heightVersion} → 已绘制版本 ${drawnVersion} | 绘制 ${renderCount} 次`,
          `Canvas 最近绘制 ${ago < 0 ? '—' : `${ago.toFixed(0)}ms 前`} | 拨沙 ${displaceStrokes}笔/${totalStamps}枚 | 抚沙 ${smoothStrokes}笔/${smoothStamps}枚 | 沙耙 ${rakeStrokes}笔/${rakeStamps}枚 | 画纹 ${patternStrokes}笔/${patternStamps}枚`,
        ].join('\n')
      }
      updatePanel()
      diagTimer = window.setInterval(updatePanel, 120)
    }

    /* 立即完成一次尺寸同步与首帧绘制；默认沙面稳定，因此不会启动 rAF。 */
    syncSize()
    syncInteractionAttributes()

    return () => {
      disposed = true
      switchToolRef.current = null
      stopLoop()
      clearPointerState()
      stage.removeEventListener('pointerdown', handlePointerDown)
      stage.removeEventListener('pointermove', handlePointerMove)
      stage.removeEventListener('pointerup', handlePointerUp)
      stage.removeEventListener('pointercancel', handlePointerCancel)
      stage.removeEventListener('lostpointercapture', handleLostPointerCapture)
      stage.removeEventListener('contextmenu', handleContextMenu)
      resizeObserver.disconnect()
      intersectionObserver?.disconnect()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      media.removeEventListener('change', handleMediaChange)
      window.removeEventListener('resize', handleWindowResize)
      if (diagTimer !== null) {
        window.clearInterval(diagTimer)
        diagTimer = null
      }
      if (diagElement) {
        diagElement.remove()
        diagElement = null
      }
      if (debugApi) {
        const win = window as unknown as { __sandDebug?: SandDebugApi }
        if (win.__sandDebug === debugApi) delete win.__sandDebug
      }
      disposeSandSimulation(sim)
      disposeSandGrid(grid)
      disposeSandRenderer(renderer)
    }
  }, [])

  /* 工具状态变化时同步进挂载 effect；点击按钮时已立即切换一次，这里兜底其他状态变更路径。 */
  useEffect(() => {
    switchToolRef.current?.(tool)
  }, [tool])

  return (
    <section
      aria-labelledby="sand-tray-heading"
      className="sand-card relative mx-auto w-full max-w-4xl rounded-[2rem] border border-white/70 bg-white/60 p-3 shadow-[0_30px_60px_-45px_rgba(91,85,99,0.45)] backdrop-blur-sm sm:p-6 lg:p-8"
      data-sand-toy
    >
      <div className="flex items-center gap-2.5 px-1 sm:px-0">
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f3e4c9]"
        >
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-[#b48e58]" aria-hidden="true">
            <path
              d="M4 16.5c2.4-3.4 4.2-4.6 6.4-2.7 1.9 1.6 3.1 1.4 4.5-.6 1.4-2 3-2.3 5.1.3v3.1H4v-.1Z"
              fill="currentColor"
              opacity="0.85"
            />
            <circle cx="9" cy="9.4" r="1" fill="currentColor" opacity="0.7" />
            <circle cx="14.8" cy="7.8" r="0.8" fill="currentColor" opacity="0.55" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2
            id="sand-tray-heading"
            className="text-[15px] font-medium tracking-tight text-ink sm:text-base"
          >
            细沙沙盘
          </h2>
          <p className="text-xs leading-snug text-ink-soft">
            拨一拨、抚一抚、耙一耙、画一画，让细沙流成自己的形状
          </p>
        </div>
      </div>

      {/* 工具选项 + 当前工具提示：位于沙盘正上方，默认「拨沙」 */}
      <div className="relative mt-4 flex flex-col gap-2.5 sm:mt-5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <div
          role="group"
          aria-label="选择沙盘工具"
          data-sand-tools
          className="inline-flex w-full items-center gap-0.5 self-start rounded-full border border-white/80 bg-white/60 p-1 shadow-[0_14px_30px_-24px_rgba(91,85,99,0.45)] backdrop-blur-sm sm:w-auto sm:gap-1"
        >
          {SAND_TOOL_OPTIONS.map((option) => {
            const active = tool === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                data-sand-tool-switch={option.id}
                onClick={() => handleToolChange(option.id)}
                className={[
                  'inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium transition-[background-color,color,box-shadow] duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 sm:flex-none sm:gap-1.5 sm:px-5 sm:text-sm',
                  active
                    ? 'bg-[#f6e7d0] text-[#6b4a22] shadow-[inset_0_0_0_1px_rgba(190,150,96,0.28),0_8px_18px_-12px_rgba(139,101,55,0.5)]'
                    : 'text-ink-soft hover:text-ink',
                ].join(' ')}
              >
                <SandToolIcon tool={option.id} />
                {option.label}
              </button>
            )
          })}
        </div>
        <p
          id={SAND_HINT_ID}
          className="relative inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/65 px-4 py-1.5 text-xs leading-relaxed text-ink-soft sm:text-sm"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d9b77e]" />
          {SAND_TOOL_COPY[tool].hint}
        </p>
      </div>

      <div
        data-sand-stage-area
        className="sand-stage relative mt-4 overflow-hidden rounded-[1.75rem] border border-white/70 sm:mt-5"
      >
        {/* 舞台暖光与沙点装饰：纯装饰，不参与交互与读屏 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-[5%] top-[10%] h-32 w-32 rounded-full bg-[#fff3df]/60 blur-3xl sm:h-48 sm:w-48" />
          <div className="absolute right-[4%] top-[16%] h-28 w-28 rounded-full bg-[#f2dfc2]/55 blur-3xl sm:h-40 sm:w-40" />
          <span className="sand-speck left-[8%] top-[15%] h-1.5 w-1.5 bg-[#d9b77e]/70" />
          <span className="sand-speck right-[9%] top-[12%] h-1 w-1 bg-[#c9a373]/65" />
          <span className="sand-speck left-[14%] top-[82%] h-1 w-1 bg-[#e0c69d]/80" />
          <span className="sand-speck right-[12%] top-[80%] h-1.5 w-1.5 bg-[#d9b77e]/60" />
        </div>

        <div className="relative px-1 pb-1 pt-4 sm:px-6 sm:pb-2 sm:pt-5">
          <div
            ref={stageRef}
            role="img"
            aria-label={SAND_ARIA_LABEL}
            aria-describedby={SAND_HINT_ID}
            className="sand-surface relative z-10 mx-auto"
            data-sand-stage
            data-sand-tool="displace"
            data-sand-loop="stopped"
            data-sand-reduced-motion="false"
            data-sand-scenario="default"
            data-sand-settled="true"
            data-sand-active="0"
            data-sand-steps="0"
            data-sand-elapsed-ms="0.0"
            data-sand-cols="0"
            data-sand-rows="0"
            data-sand-dpr="1"
            data-sand-backing="0x0"
            data-sand-rendered="0"
            data-sand-interacting="false"
            data-sand-brush="0.00"
            data-sand-strokes="0"
          >
            <canvas ref={canvasRef} className="sand-canvas" aria-hidden="true" data-sand-canvas />
            <div aria-hidden="true" className="sand-rim" />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 px-1 sm:mt-5 sm:px-0">
        <p className="text-xs leading-relaxed text-ink-soft">{SAND_TOOL_COPY[tool].footer}</p>
      </div>
    </section>
  )
}
