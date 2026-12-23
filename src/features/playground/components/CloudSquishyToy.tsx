import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { Star } from '../../../components/decor/Decor'
import {
  BOUNCE_MATERIAL_POINTS,
  CLOUD_CENTER,
  CLOUD_OUTLINE_PATH,
  CLOUD_VIEWBOX,
  GLOSS_MATERIAL_POINTS,
  MAX_EFFECTIVE_PRESSURE,
  MAX_STRETCH,
  SURFACE_DENT_HEIGHT,
  SURFACE_RING_HEIGHT,
  buildSmoothClosedPath,
  deformCloudOutline,
  isPointWithinCloudBounds,
  sampleSurfaceLobes,
  shapeResponse,
  warpCloudMaterialPoints,
} from '../cloudSquishy'
import {
  disposeSquishySound,
  playSquishyPress,
  playSquishyRelease,
  prepareSquishySound,
  setSquishySoundEnabled,
} from '../sound'

/* 手感参数（统一力度模型，按力度区间设计）：
   原始力度 0–约 1.2 经 softenPressure 与 shapeResponse（p^0.6）映射为响应力度，
   轻触（0.10–0.25）、轻按（0.25–0.45）、中按（0.45–0.75）、深按（0.75–1.0+）
   都有连续且可区分的 dent / swell / squash 与材质变化。
   按下：接触瞬间给一个柔和向下初速度（不跳变、起点为 0），由软弹簧
   （k=175, c=25.5，接近临界阻尼）推向按时间递增的目标：
   0.30 + 0.74·(1 − e^(−t/0.85s))，拖动时再加压最多 0.16。
   约 80ms 力度 0.17（轻触），250ms 0.36（轻按），700ms 0.63（中按），
   1.6s 0.88、2s 0.94（深按），按住期间持续缓慢加深、不会自动回落。
   松开：同一条双指数粘弹松弛曲线从当前力度直接衰减，全程不过零、不反向；
   约 150–200ms 恢复 50%、300ms 约 66%、500ms 约 77%、1s 约 88%、2.3–2.45s 归零。
   外轮廓（形状）用同一条双指数形式、稍快的快段先恢复形状，凹坑慢段收尾。 */
const PRESS_START_VELOCITY = 3
const PRESS_BASE = 0.3
const PRESS_RAMP = 0.74
const PRESS_RAMP_TIME = 0.85
const PRESS_STIFFNESS = 175
const PRESS_DAMPING = 25.5
const DRAG_PRESSURE_GAIN = 0.9
const DRAG_PRESSURE_MAX = 0.16

const RELEASE_FAST_SHARE = 0.58
const RELEASE_FAST_TAU = 0.12
const RELEASE_SLOW_TAU = 0.78
const OUTLINE_RELEASE_FAST_SHARE = 0.64
const OUTLINE_RELEASE_FAST_TAU = 0.1
const OUTLINE_RELEASE_SLOW_TAU = 0.6
const RELEASE_TIME_BASE = 0.95
const RELEASE_TIME_DEPTH_GAIN = 0.08
const RELEASE_SETTLE_LEVEL = 0.02
const OUTLINE_FOLLOW_RATE = 26

const POSITION_FOLLOW_RATE = 13
const DRAG_STRETCH_DIVISOR = 145
const STRETCH_FOLLOW_RATE = 14
const STRETCH_RECOVERY_TAU = 0.45

const SOUND_UNSUPPORTED_NOTICE = '当前浏览器不支持音效，云朵仍然可以正常揉捏。'
const LIVE_KEY_PRESS = '云朵被轻轻按下了。'
const LIVE_KEY_RELEASE = '云朵慢慢回弹，恢复到了原本蓬松的样子。'
const LIVE_RESET = '云朵已经恢复成原本蓬松的样子。'

const CLOUD_ARIA_LABEL =
  '云朵软捏捏。按住云朵并拖动可以揉捏它，松开后会慢慢回弹。也可以按空格键或回车键轻轻捏一下。'

const PRIMARY_BUTTON =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-[transform,box-shadow,background-color] duration-300 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto'

const SECONDARY_BUTTON =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border px-5 py-2.5 text-sm font-medium transition-[transform,box-shadow,border-color,background-color,color] duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto'

interface PressPoint {
  x: number
  y: number
  targetX: number
  targetY: number
}

type PressSource = 'pointer' | 'keyboard'

const GLOSS_BASE_PATH = buildSmoothClosedPath(GLOSS_MATERIAL_POINTS)
const BOUNCE_BASE_PATH = buildSmoothClosedPath(BOUNCE_MATERIAL_POINTS)
/* 表面光照层槽位：前 2 个为背光柔影核（受光谷），后 2 个为迎光柔光核（受光峰）。 */
const LIGHT_LOBE_SLOTS = 4
/* 云朵体内的白色小星点（第一版的“内星”，材质空间坐标）：
   每帧随同一受力场轻微流动，并被形变后的轮廓裁剪。 */
const INNER_SPARKLES: ReadonlyArray<{ x: number; y: number; r: number; opacity: number }> = [
  { x: 194, y: 168, r: 4.2, opacity: 0.9 },
  { x: 449, y: 151, r: 3.6, opacity: 0.8 },
  { x: 238, y: 259, r: 4.6, opacity: 0.85 },
  { x: 369, y: 259, r: 4.0, opacity: 0.9 },
  { x: 490, y: 220, r: 3.4, opacity: 0.75 },
]

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/* 两段式恢复曲线：快段先明显回一口，慢段慢慢鼓回饱满；单调不过零。 */
function releaseRemaining(t: number): number {
  if (t <= 0) return 1
  return (
    RELEASE_FAST_SHARE * Math.exp(-t / RELEASE_FAST_TAU) +
    (1 - RELEASE_FAST_SHARE) * Math.exp(-t / RELEASE_SLOW_TAU)
  )
}

/* 形状（轮廓）恢复曲线：同样的双指数形式，快段更多、慢段更短，先于凹坑回形。 */
function outlineRemaining(t: number): number {
  if (t <= 0) return 1
  return (
    OUTLINE_RELEASE_FAST_SHARE * Math.exp(-t / OUTLINE_RELEASE_FAST_TAU) +
    (1 - OUTLINE_RELEASE_FAST_SHARE) * Math.exp(-t / OUTLINE_RELEASE_SLOW_TAU)
  )
}

export default function CloudSquishyToy() {
  const rawId = useId()
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'cloud'

  /* 仅少量低频状态触发 React 渲染；高频形变与时间参数全部留在 ref 中。 */
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [soundNotice, setSoundNotice] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const stageRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const cloudPathRef = useRef<SVGPathElement>(null)
  const clipPathRef = useRef<SVGPathElement>(null)
  const glossPatchRef = useRef<SVGPathElement>(null)
  const bouncePatchRef = useRef<SVGPathElement>(null)
  const shadePathRef = useRef<SVGPathElement>(null)
  const strokePathRef = useRef<SVGPathElement>(null)
  const innerSparkleRefs = useRef<Array<SVGCircleElement | null>>([])
  const lightLobeRefs = useRef<Array<SVGPathElement | null>>([])
  const lightLobeGradientRefs = useRef<Array<SVGRadialGradientElement | null>>([])
  const softShadowRef = useRef<SVGEllipseElement>(null)
  const contactShadowRef = useRef<SVGEllipseElement>(null)

  /* 统一力度 depth（原始 0–约 1.3）→ softenPressure → 同时驱动 squash / dent / swell。
     outline 是同一力度的平滑跟随（约 67ms 滞后），松开后按稍快曲线先回形状。 */
  const depthRef = useRef(0)
  const depthVelocityRef = useRef(0)
  const outlineRef = useRef(0)
  const pressStartTimeRef = useRef(0)
  const pressBaseRef = useRef(PRESS_BASE)
  const pressRampRef = useRef(PRESS_RAMP)
  const pressedRef = useRef(false)
  const pressSourceRef = useRef<PressSource | null>(null)

  const releaseStartTimeRef = useRef(0)
  const releaseStartDepthRef = useRef(0)
  const releaseStartOutlineRef = useRef(0)
  const releaseTimeScaleRef = useRef(1)
  const releaseStartStretchRef = useRef(0)

  const pointRef = useRef<PressPoint>({
    x: CLOUD_CENTER.x,
    y: CLOUD_CENTER.y,
    targetX: CLOUD_CENTER.x,
    targetY: CLOUD_CENTER.y,
  })
  const stretchRef = useRef(0)
  const dragAngleRef = useRef(0)
  const keyboardActiveRef = useRef(false)
  const activePointerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastFrameRef = useRef(0)
  const stepRef = useRef<(now: number) => void>(() => {})
  const mediaQueryRef = useRef<MediaQueryList | null>(null)
  const reducedMotionRef = useRef(false)
  const soundEnabledRef = useRef(false)

  const syncReducedMotion = useCallback(() => {
    const query = mediaQueryRef.current
    if (query) reducedMotionRef.current = query.matches
    return reducedMotionRef.current
  }, [])

  /* 每帧只写 SVG 属性：轮廓路径、材质光斑（主高光/反光/表面光照核）与两层底部投影，不触发 React 重渲染。 */
  const draw = useCallback(
    (
      depth: number,
      outline: number,
      pressX: number,
      pressY: number,
      stretch: number,
      dragAngle: number,
    ) => {
      const response = shapeResponse(depth)
      const outlineResponse = shapeResponse(outline)
      const activeStretch = clamp(stretch, 0, MAX_STRETCH)
      const responseCap = shapeResponse(MAX_EFFECTIVE_PRESSURE)
      const outlineQ = clamp(outlineResponse / responseCap, 0, 1)

      const pathData = buildSmoothClosedPath(
        deformCloudOutline(pressX, pressY, outline, activeStretch, dragAngle),
      )

      cloudPathRef.current?.setAttribute('d', pathData)
      clipPathRef.current?.setAttribute('d', pathData)
      shadePathRef.current?.setAttribute('d', pathData)
      strokePathRef.current?.setAttribute('d', pathData)

      /* 整体挤压时底部阴影略加重，让整朵云都参与受力；轻按也有细微材质变化。 */
      if (shadePathRef.current) {
        shadePathRef.current.setAttribute(
          'opacity',
          Math.min(1, 0.82 + 0.26 * outlineQ).toFixed(3),
        )
      }

      /* 材质空间高光与反光：锚点由统一受力场推动，随压扁、拖动与按点附近的表面流动一起变形，
         不再是以指针为中心的独立贴片。 */
      if (glossPatchRef.current) {
        glossPatchRef.current.setAttribute(
          'd',
          buildSmoothClosedPath(
            warpCloudMaterialPoints(
              GLOSS_MATERIAL_POINTS,
              pressX,
              pressY,
              outline,
              activeStretch,
              dragAngle,
            ),
          ),
        )
        glossPatchRef.current.setAttribute(
          'opacity',
          Math.max(0, 0.95 - 0.06 * outlineQ).toFixed(3),
        )
      }
      if (bouncePatchRef.current) {
        bouncePatchRef.current.setAttribute(
          'd',
          buildSmoothClosedPath(
            warpCloudMaterialPoints(
              BOUNCE_MATERIAL_POINTS,
              pressX,
              pressY,
              outline,
              activeStretch,
              dragAngle,
            ),
          ),
        )
        bouncePatchRef.current.setAttribute(
          'opacity',
          Math.max(0, 0.95 - 0.06 * outlineQ).toFixed(3),
        )
      }

      /* 内星：小星点跟随同一受力场轻微流动，仍被形变后的轮廓裁剪。 */
      const sparkles = warpCloudMaterialPoints(
        INNER_SPARKLES,
        pressX,
        pressY,
        outline,
        activeStretch,
        dragAngle,
      )
      for (let index = 0; index < INNER_SPARKLES.length; index += 1) {
        const dot = innerSparkleRefs.current[index]
        if (!dot) continue
        dot.setAttribute('cx', sparkles[index].x.toFixed(2))
        dot.setAttribute('cy', sparkles[index].y.toFixed(2))
      }

      /* 表面光照：对云朵材质空间的受光斜率场（lightTilt = −∇h · L）整片取样，找出背光谷与迎光峰，
         在极值处由 Hessian 主轴量出等值瓣形状并生成材质空间柔影核/柔光核（锚点再由同一受力场推动）。
         位置、形状、朝向、透明度全部由高度场梯度导出，随按压位置、力度与表面流动变化；
         整片表面至多叠 4 枚柔和渐变层，零力度时全部隐藏，不留固定椭圆贴片。 */
      const lobes = outlineResponse < 1e-4
        ? []
        : sampleSurfaceLobes(pressX, pressY, outline, activeStretch, dragAngle)
      const shadeHalf = LIGHT_LOBE_SLOTS / 2
      let shadeUsed = 0
      let lightUsed = 0
      for (let slot = 0; slot < LIGHT_LOBE_SLOTS; slot += 1) {
        lightLobeRefs.current[slot]?.setAttribute('opacity', '0')
      }
      for (const lobe of lobes) {
        const slot = lobe.kind === 'shade' ? shadeUsed++ : shadeHalf + lightUsed++
        if (slot >= LIGHT_LOBE_SLOTS) continue
        const lobePatch = lightLobeRefs.current[slot]
        if (!lobePatch) continue
        lobePatch.setAttribute('d', buildSmoothClosedPath(lobe.points))
        lobePatch.setAttribute('opacity', lobe.opacity.toFixed(3))
        /* 渐变发射椭圆随材质一起形变：用同一受力场映射后的中心与两条主轴构造仿射矩阵。 */
        const emitter = lobe.emitter
        lightLobeGradientRefs.current[slot]?.setAttribute(
          'gradientTransform',
          `matrix(${emitter.ux.toFixed(3)} ${emitter.uy.toFixed(3)} ${emitter.vx.toFixed(3)} ${emitter.vy.toFixed(3)} ${emitter.x.toFixed(2)} ${emitter.y.toFixed(2)})`,
        )
      }

      /* 底部投影：压扁摊开时接触影更紧更深、扩散影略铺开变淡；拖动时轻微跟随重心。 */
      const lift = outlineQ
      const drift = (pressX - CLOUD_CENTER.x) * 0.08 * lift
      const soft = softShadowRef.current
      if (soft) {
        soft.setAttribute(
          'transform',
          `translate(${drift.toFixed(2)} 0) translate(300 386) scale(${(1 + lift * 0.08 + activeStretch * 0.02).toFixed(3)} ${(1 - lift * 0.05).toFixed(3)}) translate(-300 -386)`,
        )
        soft.setAttribute('opacity', (0.92 - lift * 0.05).toFixed(3))
      }
      const contact = contactShadowRef.current
      if (contact) {
        contact.setAttribute(
          'transform',
          `translate(${(drift * 0.6).toFixed(2)} 0) translate(300 372) scale(${(1 + lift * 0.06 + activeStretch * 0.015).toFixed(3)} ${(1 - lift * 0.1).toFixed(3)}) translate(-300 -372)`,
        )
        contact.setAttribute('opacity', Math.min(1, 0.88 + lift * 0.16).toFixed(3))
      }

      const stage = stageRef.current
      if (stage) {
        stage.setAttribute('data-squishy-force', depth.toFixed(3))
        stage.setAttribute('data-squishy-response', response.toFixed(3))
        /* 高度场在按压中心的峰值（viewBox 等价单位）：凹陷深度与环形隆起高度。
           它们与轮廓位移、表面流动、光照来自同一份 sampleSurface 高度场，不再有独立阴影半径。 */
        stage.setAttribute(
          'data-squishy-indent',
          (SURFACE_DENT_HEIGHT * outlineResponse).toFixed(2),
        )
        stage.setAttribute(
          'data-squishy-bulge',
          (SURFACE_RING_HEIGHT * outlineResponse).toFixed(2),
        )
        stage.setAttribute('data-squishy-outline', outlineResponse.toFixed(3))
        stage.setAttribute('data-squishy-stretch', activeStretch.toFixed(3))
      }
    },
    [],
  )

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    lastFrameRef.current = 0
  }, [])

  const startLoop = useCallback(() => {
    if (rafRef.current !== null) return
    lastFrameRef.current = 0
    rafRef.current = requestAnimationFrame(stepRef.current)
  }, [])

  /* 单一 rAF 驱动：stepRef 始终指向最新 step，保证同一时刻只有一个动画帧请求。 */
  stepRef.current = (now: number) => {
    rafRef.current = null
    const last = lastFrameRef.current
    const dt =
      last === 0 ? 1 / 60 : Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    lastFrameRef.current = now

    const point = pointRef.current
    let depth = depthRef.current
    let velocity = depthVelocityRef.current
    let outline = outlineRef.current

    if (pressedRef.current) {
      /* 按压点滞后跟随手指，产生揉捏的拖拽感。 */
      const follow = 1 - Math.exp(-POSITION_FOLLOW_RATE * dt)
      point.x += (point.targetX - point.x) * follow
      point.y += (point.targetY - point.y) * follow

      const lagX = point.targetX - point.x
      const lagY = point.targetY - point.y
      const lag = Math.hypot(lagX, lagY)
      const targetStretch = Math.min(MAX_STRETCH, lag / DRAG_STRETCH_DIVISOR)
      if (lag > 1.2) {
        const targetAngle = Math.atan2(lagY, lagX)
        let diff = targetAngle - dragAngleRef.current
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        dragAngleRef.current += diff * (1 - Math.exp(-12 * dt))
      }
      stretchRef.current +=
        (targetStretch - stretchRef.current) * (1 - Math.exp(-STRETCH_FOLLOW_RATE * dt))
      if (stretchRef.current < 0.0005) stretchRef.current = 0

      /* 按压弹簧 + 按住递增加压 + 拖动加压，统一成同一个力度目标。 */
      const holdSeconds = Math.max(0, (now - pressStartTimeRef.current) / 1000)
      const ramp =
        pressRampRef.current * (1 - Math.exp(-holdSeconds / PRESS_RAMP_TIME))
      const dragPressure = Math.min(
        DRAG_PRESSURE_MAX,
        stretchRef.current * DRAG_PRESSURE_GAIN,
      )
      const target = pressBaseRef.current + ramp + dragPressure
      const acceleration = PRESS_STIFFNESS * (target - depth) - PRESS_DAMPING * velocity
      velocity += acceleration * dt
      depth = clamp(depth + velocity * dt, 0, 1.35)

      /* 轮廓平滑跟随同一力度，先陷下、再把周围撑开。 */
      outline += (depth - outline) * (1 - Math.exp(-OUTLINE_FOLLOW_RATE * dt))
    } else {
      /* 松开后的时间直接用帧时间戳与松开时刻的差值，保证总时长稳定。 */
      const elapsed = Math.max(0, (now - releaseStartTimeRef.current) / 1000)
      const tau = elapsed / releaseTimeScaleRef.current
      depth = releaseStartDepthRef.current * releaseRemaining(tau)
      outline = releaseStartOutlineRef.current * outlineRemaining(tau)

      stretchRef.current =
        releaseStartStretchRef.current * Math.exp(-elapsed / STRETCH_RECOVERY_TAU)
      if (stretchRef.current < 0.0005) stretchRef.current = 0

      if (
        releaseRemaining(tau) < RELEASE_SETTLE_LEVEL &&
        outlineRemaining(tau) < RELEASE_SETTLE_LEVEL
      ) {
        depthRef.current = 0
        depthVelocityRef.current = 0
        outlineRef.current = 0
        stretchRef.current = 0
        lastFrameRef.current = 0
        draw(0, 0, point.x, point.y, 0, dragAngleRef.current)
        return
      }
    }

    depthRef.current = depth
    depthVelocityRef.current = velocity
    outlineRef.current = outline
    draw(depth, outline, point.x, point.y, stretchRef.current, dragAngleRef.current)
    rafRef.current = requestAnimationFrame(stepRef.current)
  }

  const setPressedAttribute = (pressed: boolean) => {
    const stage = stageRef.current
    if (!stage) return
    stage.setAttribute('data-pressed', pressed ? 'true' : 'false')
    stage.setAttribute('aria-pressed', pressed ? 'true' : 'false')
  }

  const beginPress = (x: number, y: number, source: PressSource) => {
    const point = pointRef.current
    point.x = x
    point.y = y
    point.targetX = x
    point.targetY = y
    pressedRef.current = true
    pressSourceRef.current = source
    pressStartTimeRef.current = performance.now()
    stretchRef.current = 0
    setPressedAttribute(true)

    if (syncReducedMotion()) {
      depthRef.current = MAX_EFFECTIVE_PRESSURE
      outlineRef.current = MAX_EFFECTIVE_PRESSURE
      depthVelocityRef.current = 0
      stopLoop()
      draw(
        MAX_EFFECTIVE_PRESSURE,
        MAX_EFFECTIVE_PRESSURE,
        x,
        y,
        0,
        dragAngleRef.current,
      )
      return
    }

    /* 从当前状态平滑进入按压：静止时给一个柔和的向下初速度，起点为 0 不跳变；
       回弹途中重新按下则从当前深度直接接管，目标下限不低于当前深度。 */
    const currentDepth = depthRef.current
    pressBaseRef.current = Math.max(PRESS_BASE, Math.min(1, currentDepth))
    pressRampRef.current = Math.max(
      0.08,
      PRESS_BASE + PRESS_RAMP - pressBaseRef.current,
    )
    depthVelocityRef.current = currentDepth < 0.05 ? PRESS_START_VELOCITY : 0
    draw(currentDepth, outlineRef.current, x, y, 0, dragAngleRef.current)
    startLoop()
  }

  const endPress = (source: PressSource) => {
    if (!pressedRef.current || pressSourceRef.current !== source) return
    pressedRef.current = false
    pressSourceRef.current = null
    setPressedAttribute(false)

    if (syncReducedMotion()) {
      depthRef.current = 0
      depthVelocityRef.current = 0
      outlineRef.current = 0
      stretchRef.current = 0
      stopLoop()
      const point = pointRef.current
      draw(0, 0, point.x, point.y, 0, dragAngleRef.current)
      return
    }

    /* 从当前力度与轮廓状态直接进入两段式松弛，不重建弹簧、不反向。 */
    releaseStartTimeRef.current = performance.now()
    releaseStartDepthRef.current = depthRef.current
    releaseStartOutlineRef.current = outlineRef.current
    releaseTimeScaleRef.current =
      RELEASE_TIME_BASE +
      RELEASE_TIME_DEPTH_GAIN * Math.min(1.2, depthRef.current)
    releaseStartStretchRef.current = stretchRef.current
    depthVelocityRef.current = 0
    if (rafRef.current === null) startLoop()
  }

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    mediaQueryRef.current = media
    reducedMotionRef.current = media.matches
    draw(0, 0, CLOUD_CENTER.x, CLOUD_CENTER.y, 0, 0)

    const handleChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches
      const point = pointRef.current
      if (event.matches) {
        stopLoop()
        stretchRef.current = 0
        depthVelocityRef.current = 0
        if (pressedRef.current) {
          point.x = point.targetX
          point.y = point.targetY
          depthRef.current = MAX_EFFECTIVE_PRESSURE
          outlineRef.current = MAX_EFFECTIVE_PRESSURE
          draw(
            MAX_EFFECTIVE_PRESSURE,
            MAX_EFFECTIVE_PRESSURE,
            point.x,
            point.y,
            0,
            dragAngleRef.current,
          )
        } else {
          depthRef.current = 0
          outlineRef.current = 0
          draw(0, 0, point.x, point.y, 0, dragAngleRef.current)
        }
      } else if (pressedRef.current) {
        startLoop()
      }
    }

    media.addEventListener('change', handleChange)

    return () => {
      media.removeEventListener('change', handleChange)
      if (mediaQueryRef.current === media) mediaQueryRef.current = null
      stopLoop()
      activePointerRef.current = null
      pressedRef.current = false
      pressSourceRef.current = null
      keyboardActiveRef.current = false
      stretchRef.current = 0
      depthRef.current = 0
      depthVelocityRef.current = 0
      outlineRef.current = 0
      soundEnabledRef.current = false
      disposeSquishySound()
    }
  }, [draw, startLoop, stopLoop])

  const clientToCloudPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const scale = Math.min(
      rect.width / CLOUD_VIEWBOX.width,
      rect.height / CLOUD_VIEWBOX.height,
    )
    if (scale <= 0) return null
    const offsetX = rect.left + (rect.width - CLOUD_VIEWBOX.width * scale) / 2
    const offsetY = rect.top + (rect.height - CLOUD_VIEWBOX.height * scale) / 2
    return {
      x: (clientX - offsetX) / scale,
      y: (clientY - offsetY) / scale,
    }
  }

  const releasePointerCapture = (pointerId: number) => {
    try {
      stageRef.current?.releasePointerCapture(pointerId)
    } catch {
      /* 指针已结束或未捕获时忽略 */
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (activePointerRef.current !== null) return

    const mapped = clientToCloudPoint(event.clientX, event.clientY)
    if (!mapped || !isPointWithinCloudBounds(mapped.x, mapped.y)) return

    event.preventDefault()
    activePointerRef.current = event.pointerId
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* 某些环境不支持指针捕获时仍可按住操作 */
    }

    beginPress(mapped.x, mapped.y, 'pointer')
    if (soundEnabledRef.current) playSquishyPress()
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== activePointerRef.current) return

    const mapped = clientToCloudPoint(event.clientX, event.clientY)
    if (!mapped || !isPointWithinCloudBounds(mapped.x, mapped.y)) {
      /* 拖出有效区域：结束当前按压并正常回弹，不让云朵停在变形状态。 */
      cancelPointerPress(event.pointerId)
      return
    }

    const point = pointRef.current
    point.targetX = mapped.x
    point.targetY = mapped.y

    if (syncReducedMotion()) {
      point.x = mapped.x
      point.y = mapped.y
      depthRef.current = MAX_EFFECTIVE_PRESSURE
      outlineRef.current = MAX_EFFECTIVE_PRESSURE
      draw(
        MAX_EFFECTIVE_PRESSURE,
        MAX_EFFECTIVE_PRESSURE,
        point.x,
        point.y,
        0,
        dragAngleRef.current,
      )
    } else if (pressedRef.current && rafRef.current === null) {
      lastFrameRef.current = 0
      startLoop()
    }
  }

  const cancelPointerPress = (pointerId: number) => {
    if (activePointerRef.current !== pointerId) return
    activePointerRef.current = null
    releasePointerCapture(pointerId)
    endPress('pointer')
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== activePointerRef.current) return
    activePointerRef.current = null
    releasePointerCapture(event.pointerId)
    const wasPressed = pressedRef.current && pressSourceRef.current === 'pointer'
    endPress('pointer')
    if (wasPressed && soundEnabledRef.current) playSquishyRelease()
  }

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== activePointerRef.current) return
    activePointerRef.current = null
    releasePointerCapture(event.pointerId)
    endPress('pointer')
  }

  const handleLostPointerCapture = (event: PointerEvent<HTMLDivElement>) => {
    /* 浏览器意外夺走指针捕获时的兜底：正常结束按压并回弹。 */
    if (event.pointerId !== activePointerRef.current) return
    activePointerRef.current = null
    endPress('pointer')
  }

  const isActivationKey = (key: string) =>
    key === ' ' || key === 'Enter' || key === 'Spacebar'

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isActivationKey(event.key)) return
    event.preventDefault()
    if (event.repeat) return
    if (keyboardActiveRef.current || pressedRef.current) return

    keyboardActiveRef.current = true
    beginPress(CLOUD_CENTER.x, CLOUD_CENTER.y, 'keyboard')
    if (soundEnabledRef.current) playSquishyPress()
    setAnnouncement(LIVE_KEY_PRESS)
  }

  const releaseKeyboardPress = (announce: boolean) => {
    if (!keyboardActiveRef.current) return
    keyboardActiveRef.current = false
    const wasPressed = pressedRef.current && pressSourceRef.current === 'keyboard'
    endPress('keyboard')
    if (wasPressed && soundEnabledRef.current) playSquishyRelease()
    if (wasPressed && announce) setAnnouncement(LIVE_KEY_RELEASE)
  }

  const handleKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isActivationKey(event.key)) return
    if (!keyboardActiveRef.current) return
    event.preventDefault()
    releaseKeyboardPress(true)
  }

  const handleBlur = () => {
    releaseKeyboardPress(false)
  }

  const handleReset = () => {
    const pointerId = activePointerRef.current
    activePointerRef.current = null
    if (pointerId !== null) releasePointerCapture(pointerId)

    pressedRef.current = false
    pressSourceRef.current = null
    keyboardActiveRef.current = false
    depthRef.current = 0
    depthVelocityRef.current = 0
    outlineRef.current = 0
    stretchRef.current = 0
    const point = pointRef.current
    point.x = CLOUD_CENTER.x
    point.y = CLOUD_CENTER.y
    point.targetX = CLOUD_CENTER.x
    point.targetY = CLOUD_CENTER.y
    setPressedAttribute(false)
    stopLoop()
    draw(0, 0, point.x, point.y, 0, dragAngleRef.current)
    setAnnouncement(LIVE_RESET)
  }

  const handleToggleSound = () => {
    if (soundEnabledRef.current) {
      soundEnabledRef.current = false
      setSoundEnabled(false)
      setSquishySoundEnabled(false)
      return
    }

    /* 必须在用户手势内创建音频上下文；失败时保持关闭并给出温柔提示，不影响揉捏。 */
    if (!prepareSquishySound()) {
      soundEnabledRef.current = false
      setSoundEnabled(false)
      setSoundNotice(SOUND_UNSUPPORTED_NOTICE)
      return
    }

    soundEnabledRef.current = true
    setSoundEnabled(true)
    setSoundNotice(null)
    setSquishySoundEnabled(true)
  }

  return (
    <section
      aria-labelledby="squishy-toy-heading"
      className="cs-card relative mx-auto w-full max-w-4xl rounded-[2rem] border border-white/70 bg-white/60 p-3 shadow-[0_30px_60px_-45px_rgba(91,85,99,0.45)] backdrop-blur-sm sm:p-6 lg:p-8"
      data-squishy-toy
    >
      <div className="flex items-center gap-2.5 px-1 sm:px-0">
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lilac/80"
        >
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-lilac-ink" aria-hidden="true">
            <path
              d="M7 18.5h10.2a4 4 0 0 0 .6-7.95A5.4 5.4 0 0 0 7.7 9.3 4.6 4.6 0 0 0 7 18.5Z"
              fill="currentColor"
              opacity="0.85"
            />
            <circle cx="9.4" cy="12.6" r="1" fill="#ffffff" opacity="0.85" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2
            id="squishy-toy-heading"
            className="text-[15px] font-medium tracking-tight text-ink sm:text-base"
          >
            云朵软捏捏
          </h2>
          <p className="text-xs leading-snug text-ink-soft">
            不用用力，慢慢按下去，再轻轻松开
          </p>
        </div>
      </div>

      <p
        id="squishy-hint"
        data-squishy-hint
        className="relative mt-4 inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/65 px-4 py-1.5 text-xs leading-relaxed text-ink-soft sm:mt-5 sm:text-sm"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
        按住云朵，试着揉揉它。
      </p>

      {soundNotice && (
        <p
          role="status"
          data-squishy-sound-notice
          className="mt-3 rounded-2xl border border-blush-deep/70 bg-blush/50 px-3.5 py-2 text-xs leading-relaxed text-ink"
        >
          {soundNotice}
        </p>
      )}

      <div
        data-squishy-stage-area
        className="cs-stage relative mt-4 overflow-hidden rounded-[1.75rem] border border-white/70 sm:mt-5"
      >
        {/* 舞台背景与星芒：第一版的粉紫蓝柔光 + 四角星、圆点点缀，不参与交互与读屏 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-[4%] top-[8%] h-36 w-36 rounded-full bg-[#f9e4e7]/45 blur-3xl sm:h-52 sm:w-52" />
          <div className="absolute right-[2%] top-[14%] h-36 w-36 rounded-full bg-[#dfeaf8]/45 blur-3xl sm:h-52 sm:w-52" />
          <div className="absolute bottom-[2%] left-1/2 h-32 w-72 -translate-x-1/2 rounded-full bg-[#e8e1f6]/45 blur-3xl sm:h-40 sm:w-96" />

          <Star className="cs-decor-breathe absolute left-[9%] top-[14%] h-4 w-4 text-blush-ink sm:h-5 sm:w-5" />
          <span className="cs-spark absolute left-[20%] top-[11.5%] h-1.5 w-1.5 rounded-full bg-blush-ink/75 [animation-delay:1.4s]" />
          <Star className="cs-decor-breathe absolute right-[8%] top-[11%] h-3.5 w-3.5 text-lilac-ink [animation-delay:0.8s] sm:h-4 sm:w-4" />
          <span className="cs-spark absolute left-[12.5%] top-[79%] h-2 w-2 rounded-full bg-cloud-ink/80 [animation-delay:2.1s]" />
          <Star className="cs-decor-breathe absolute right-[8%] top-[78%] h-3.5 w-3.5 text-mint-ink [animation-delay:1.8s] sm:h-4 sm:w-4" />
        </div>

        <div className="relative px-1 pb-1 pt-4 sm:px-6 sm:pb-2 sm:pt-5">
          <div
            ref={stageRef}
            role="button"
            tabIndex={0}
            aria-label={CLOUD_ARIA_LABEL}
            aria-describedby="squishy-hint"
            aria-keyshortcuts="Space Enter"
            data-squishy-stage
            data-pressed="false"
            data-squishy-force="0.000"
            data-squishy-response="0.000"
            data-squishy-indent="0.00"
            data-squishy-bulge="0.00"
            data-squishy-outline="0.000"
            data-squishy-stretch="0.000"
            aria-pressed="false"
            className="cs-cloud-wrap relative z-10 mx-auto"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onLostPointerCapture={handleLostPointerCapture}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onBlur={handleBlur}
            onContextMenu={(event) => event.preventDefault()}
          >
            <svg
              ref={svgRef}
              viewBox="0 0 600 420"
              className="cs-cloud-svg cs-float"
              aria-hidden="true"
              focusable="false"
              data-squishy-svg
            >
              <defs>
                {/* 第一版的云朵身体：奶白左上 → 浅粉 → 淡紫右下 */}
                <linearGradient id={`${uid}-body`} x1="20%" y1="2%" x2="76%" y2="100%">
                  <stop offset="0%" stopColor="#fffdfb" />
                  <stop offset="28%" stopColor="#fef6f5" />
                  <stop offset="52%" stopColor="#f8eef5" />
                  <stop offset="76%" stopColor="#ecdef2" />
                  <stop offset="100%" stopColor="#d8caeb" />
                </linearGradient>
                {/* 材质空间主高光（左上）与柔和反光（右下）：路径每帧由统一受力场推动，
                    渐变半径收在形状内部，边缘自然衰减到 0。 */}
                <radialGradient id={`${uid}-gloss`} cx="46%" cy="46%" r="44%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                  <stop offset="36%" stopColor="#fffbfe" stopOpacity="0.4" />
                  <stop offset="68%" stopColor="#fdf2fb" stopOpacity="0.12" />
                  <stop offset="100%" stopColor="#faeaf9" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={`${uid}-shade`} x1="50%" y1="40%" x2="50%" y2="102%">
                  <stop offset="0%" stopColor="#c0b0df" stopOpacity="0" />
                  <stop offset="58%" stopColor="#b4a2d6" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#a08bc9" stopOpacity="0.34" />
                </linearGradient>
                <radialGradient id={`${uid}-bounce`} cx="50%" cy="50%" r="44%">
                  <stop offset="0%" stopColor="#fffafd" stopOpacity="0.42" />
                  <stop offset="55%" stopColor="#f2e8ff" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#e6d9fb" stopOpacity="0" />
                </radialGradient>
                {/* 表面光照层的柔光核/柔影核渐变：定义在 userSpaceOnUse 单位圆上，每帧由
                    gradientTransform 的仿射矩阵拉成随材质形变、旋转的椭圆；中心最亮，向边缘分四段平滑衰减到 0。
                    渐变椭圆比光斑轮廓略小，所以轮廓内就已衰减为 0，没有描边和硬边。
                    颜色由中心向外渐淡：白 = 迎光面，淡紫灰 = 背光面（第一版凹面暗部 #8a7aa6 同色系）。 */}
                {Array.from({ length: LIGHT_LOBE_SLOTS }, (_, slot) => {
                  const isShade = slot < LIGHT_LOBE_SLOTS / 2
                  return (
                    <radialGradient
                      key={slot}
                      ref={(element) => {
                        lightLobeGradientRefs.current[slot] = element
                      }}
                      id={`${uid}-lobe-${slot}`}
                      gradientUnits="userSpaceOnUse"
                      cx="0"
                      cy="0"
                      r="1"
                      gradientTransform="matrix(0 0 0 0 300 226)"
                    >
                      {isShade ? (
                        <>
                          <stop offset="0%" stopColor="#8b7ca8" stopOpacity="1" />
                          <stop offset="21%" stopColor="#9889b4" stopOpacity="0.88" />
                          <stop offset="45%" stopColor="#a898c3" stopOpacity="0.57" />
                          <stop offset="72%" stopColor="#bfb2d0" stopOpacity="0.23" />
                          <stop offset="100%" stopColor="#d4cade" stopOpacity="0" />
                        </>
                      ) : (
                        <>
                          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                          <stop offset="25%" stopColor="#fffbfe" stopOpacity="0.93" />
                          <stop offset="50%" stopColor="#fff2fb" stopOpacity="0.66" />
                          <stop offset="75%" stopColor="#f7e9fb" stopOpacity="0.33" />
                          <stop offset="100%" stopColor="#f0e0f8" stopOpacity="0" />
                        </>
                      )}
                    </radialGradient>
                  )
                })}
                {/* 底部投影：低饱和的灰紫色（第一版的冷调柔影） */}
                <radialGradient id={`${uid}-soft-shadow`} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#9187a6" stopOpacity="0.26" />
                  <stop offset="55%" stopColor="#ada4bf" stopOpacity="0.11" />
                  <stop offset="100%" stopColor="#cbc4d8" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${uid}-contact-shadow`} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#847a99" stopOpacity="0.28" />
                  <stop offset="60%" stopColor="#a095b5" stopOpacity="0.13" />
                  <stop offset="100%" stopColor="#bfb6ce" stopOpacity="0" />
                </radialGradient>
                <clipPath id={`${uid}-clip`}>
                  <path ref={clipPathRef} d={CLOUD_OUTLINE_PATH} />
                </clipPath>
              </defs>

              {/* 底部两层柔和投影：外层扩散 + 贴近云朵的接触影 */}
              <ellipse
                ref={softShadowRef}
                data-squishy-shadow
                cx="300"
                cy="386"
                rx="228"
                ry="30"
                fill={`url(#${uid}-soft-shadow)`}
                opacity="0.92"
              />
              <ellipse
                ref={contactShadowRef}
                data-squishy-contact-shadow
                cx="300"
                cy="372"
                rx="190"
                ry="17"
                fill={`url(#${uid}-contact-shadow)`}
                opacity="0.88"
              />

              {/* 云朵主体：无硬描边，d 由每帧形变结果直接更新 */}
              <path
                ref={cloudPathRef}
                data-squishy-cloud-path
                d={CLOUD_OUTLINE_PATH}
                fill={`url(#${uid}-body)`}
              />

              {/* 底部淡紫形体阴影：与主体共用变形后的轮廓路径，渐变贴合材质包围盒。 */}
              <path
                ref={shadePathRef}
                data-squishy-shade
                d={CLOUD_OUTLINE_PATH}
                fill={`url(#${uid}-shade)`}
                opacity="0.82"
              />

              {/* 裁剪在变形轮廓内：材质空间反光、主高光与由高度场受光斜率场极值瓣导出的表面光照层。
                  没有独立椭圆 dent 贴片；所有表面明暗都由同一受力场逐帧计算。 */}
              <g clipPath={`url(#${uid}-clip)`}>
                <path
                  ref={bouncePatchRef}
                  data-squishy-bounce
                  d={BOUNCE_BASE_PATH}
                  fill={`url(#${uid}-bounce)`}
                  opacity="0.95"
                />
                <path
                  ref={glossPatchRef}
                  data-squishy-gloss
                  d={GLOSS_BASE_PATH}
                  fill={`url(#${uid}-gloss)`}
                  opacity="0.95"
                />
                {/* 内星：第一版云朵体内的白色小星点，位置每帧由统一受力场轻微推动，仍被轮廓裁剪。 */}
                <g data-squishy-inner-sparkles>
                  {INNER_SPARKLES.map((sparkle, index) => (
                    <circle
                      key={index}
                      ref={(element) => {
                        innerSparkleRefs.current[index] = element
                      }}
                      cx={sparkle.x}
                      cy={sparkle.y}
                      r={sparkle.r}
                      fill="#ffffff"
                      opacity={sparkle.opacity}
                    />
                  ))}
                </g>
                {/* 表面光照层：由同一受光斜率场极值导出的至多 4 枚材质光斑（前 2 枚背光、后 2 枚迎光）。
                    形状、位置与透明度每帧由 sampleSurfaceLobes 写入；径向渐变贴合每个光斑的包围盒，
                    边缘自然衰减到 0，无硬边。零力度时全部透明度为 0。 */}
                <g data-squishy-surface-light style={{ pointerEvents: 'none' }}>
                  {Array.from({ length: LIGHT_LOBE_SLOTS }, (_, slot) => {
                    const isShade = slot < LIGHT_LOBE_SLOTS / 2
                    return (
                      <path
                        key={slot}
                        ref={(element) => {
                          lightLobeRefs.current[slot] = element
                        }}
                        data-squishy-light-lobe={isShade ? 'shade' : 'light'}
                        data-squishy-lobe-slot={slot}
                        d=""
                        fill={`url(#${uid}-lobe-${slot})`}
                        opacity="0"
                      />
                    )
                  })}
                </g>
              </g>

              {/* 第一版的白色柔光描边：跟随形变后的轮廓，压在所有填充之上，让云朵边缘保持干净。 */}
              <path
                ref={strokePathRef}
                data-squishy-stroke
                d={CLOUD_OUTLINE_PATH}
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeLinejoin="round"
                strokeOpacity="0.95"
              />
            </svg>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 px-1 sm:mt-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-0">
        <p className="text-xs leading-relaxed text-ink-soft">
          慢一点也没关系，它会慢慢回到原来的样子。
        </p>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          <button
            type="button"
            data-squishy-sound-toggle
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? '关闭云朵音效' : '开启云朵音效'}
            onClick={handleToggleSound}
            className={[
              SECONDARY_BUTTON,
              soundEnabled
                ? 'border-blush-deep/80 bg-blush/75 text-ink'
                : 'border-ink/12 bg-white/70 text-ink-soft hover:border-ink/20 hover:bg-white hover:text-ink',
            ].join(' ')}
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M4 8.2h2.6L10 5.3v9.4l-3.4-2.9H4a.8.8 0 0 0-.8.8V9a.8.8 0 0 1 .8-.8Z"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
              {soundEnabled ? (
                <path
                  d="M12.6 7.4c1 .9 1 4.3 0 5.2M14.6 5.6c2 1.8 2 7 0 8.8"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M12.8 8.2l3.4 3.6M16.2 8.2l-3.4 3.6"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              )}
            </svg>
            音效：{soundEnabled ? '开' : '关'}
          </button>

          <button
            type="button"
            data-squishy-reset
            onClick={handleReset}
            className={PRIMARY_BUTTON}
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M4.2 10a5.8 5.8 0 0 1 10.2-3.8M15.8 10a5.8 5.8 0 0 1-10.2 3.8"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <path
                d="M14.6 3.8v2.8h-2.8M5.4 16.2v-2.8h2.8"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            恢复云朵
          </button>
        </div>
      </div>

      {/* 只在键盘捏压与恢复时播报，指针拖动不逐次打断读屏 */}
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-squishy-live
      >
        {announcement}
      </p>
    </section>
  )
}
