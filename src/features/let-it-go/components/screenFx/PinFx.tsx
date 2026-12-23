import { useMemo, type CSSProperties } from 'react'
import { TAU, floor2, lerp, mulberry32, rayToEdge, round1, type FxContext } from './ctx'

/**
 * 小针 · 精准型全屏导演（第六轮强化：刺入感 / 穿透感 / 爆发力度）
 * - 瞬间：针尖处短促白热核 `.lp-p-core` + 收紧环 `.lp-p-pinch` + 十字细芒 `.lp-p-flare`；
 *   沿刺入方向（向左下）两条「穿透长矛」`.lp-p-lance` 从命中点贯出，只在命中点附近重叠一次，
 *   不环绕、不上浮。
 * - 扩散：两道发丝细环 + 12 条锐利放射线（先极快绷满全屏再回缩消失）。
 * - 粒子：22 根细长碎屑沿径向高速射出、钉在屏幕边缘短暂停留再原地收缩；6 根更长的细长碎屑
 *   高速飞掠并在飞行中收窄淡出；10 粒微粒贴边淡出；最后 5 颗冷光点停在边缘缓慢自然消散。
 *   全部直线径向、不旋转、不上浮、不做任何全屏震荡。
 */

type FxStyle = CSSProperties & Record<`--${string}`, string | number>
type Tone = FxContext['color']

const SEED = 20261222
const STRIP_COUNT = 22
const SLIVER_COUNT = 6
const DOT_COUNT = 10
const GLINT_COUNT = 5
const END_STRIP = 1.52
const END_SLIVER = 1.3
const END_DOT = 1.08
const END_GLINT = 2.04

interface Strip {
  angle: number
  len: number
  thick: number
  dist: number
  delay: number
  dur: number
  color: string
}

interface Sliver {
  angle: number
  len: number
  thick: number
  dist: number
  delay: number
  dur: number
  color: string
}

interface Dot {
  size: number
  dx: number
  dy: number
  delay: number
  dur: number
  color: string
}

interface Glint {
  size: number
  dx: number
  dy: number
  delay: number
  dur: number
  tint: string
}

interface Ray {
  angle: number
  turn: number
  len: number
  width: number
  delay: number
  dur: number
  op: number
  color: string
}

interface Lance {
  angle: number
  len: number
  width: number
  delay: number
  dur: number
}

const HAIRS = [
  { dur: 0.26, delay: 0, stroke: 1.1, color: 'rgba(255, 255, 255, 0.98)', op: 0.95 },
  { dur: 0.34, delay: 0.03, stroke: 1.2, color: 'rgba(140, 190, 218, 0.98)', op: 0.85 },
]

const STRIP_COLORS = ['#6fa8c8', '#a9d6ea', '#5f9ec0', '#d8eef9']

function pickStripColor(i: number, color: Tone) {
  return i % 4 === 2 ? color.shade : STRIP_COLORS[i % 4]
}

/* 细长碎屑（钉边冻结）：每 3 根中有 1 根明显更长，长短交错形成「针雨」节奏。
   落点让碎屑「骑在屏幕边缘上」：亮头越出视口 12–36px，尾身留在屏内 13–52px，
   冻结时沿四条边形成一圈可辨认的细针须（而不是整根飞到视口外看不见）。 */
function buildStrips(ox: number, oy: number, w: number, h: number, sizeScale: number, color: Tone): Strip[] {
  const rng = mulberry32(SEED)
  const list: Strip[] = []
  for (let i = 0; i < STRIP_COUNT; i += 1) {
    const angle = 0.18 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.26) / STRIP_COUNT) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const long = i % 3 === 0
    const len = round1((long ? lerp(28, 52, rng()) : lerp(13, 24, rng())) * Math.max(0.86, sizeScale))
    /* 亮头只越出边缘一小截（≤ 38% 长度），保证至少六成针身留在屏内可辨认。 */
    const over = Math.min(len * 0.38, lerp(4, 30, rng()))
    const dist = Math.max(24, rayToEdge(ox, oy, ux, uy, w, h) + over - len)
    const delay = floor2(rng() * 0.05)
    const dur = Math.min(floor2(lerp(0.95, 1.5, rng())), END_STRIP - delay)
    list.push({
      angle: round1((angle * 180) / Math.PI),
      len,
      thick: round1((long ? lerp(1.6, 2.3, rng()) : lerp(1.2, 1.8, rng())) * Math.max(0.86, sizeScale)),
      dist: round1(dist),
      delay,
      dur,
      color: pickStripColor(i, color),
    })
  }
  return list
}

/* 细长碎屑（飞掠）：更长、更快、不冻结，抵达边缘前后收窄淡出。 */
function buildSlivers(ox: number, oy: number, w: number, h: number, sizeScale: number, color: Tone): Sliver[] {
  const rng = mulberry32(SEED + 3)
  const list: Sliver[] = []
  for (let i = 0; i < SLIVER_COUNT; i += 1) {
    const angle = 0.34 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.34) / SLIVER_COUNT) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const len = round1(lerp(26, 62, rng()) * Math.max(0.82, sizeScale))
    const dist = Math.max(28, rayToEdge(ox, oy, ux, uy, w, h) + lerp(10, 44, rng()) - len * 0.45)
    const delay = floor2(rng() * 0.05)
    const dur = Math.min(floor2(lerp(0.75, 1.2, rng())), END_SLIVER - delay)
    list.push({
      angle: round1((angle * 180) / Math.PI),
      len,
      thick: round1(lerp(1.3, 2.2, rng()) * Math.max(0.86, sizeScale)),
      dist: round1(dist),
      delay,
      dur,
      color: i % 3 === 0 ? color.shade : i % 3 === 1 ? '#6fa8c8' : '#a9d6ea',
    })
  }
  return list
}

function buildDots(ox: number, oy: number, w: number, h: number, sizeScale: number, color: Tone): Dot[] {
  const rng = mulberry32(SEED + 5)
  const list: Dot[] = []
  for (let i = 0; i < DOT_COUNT; i += 1) {
    const angle = 0.05 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.26) / DOT_COUNT) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const total = rayToEdge(ox, oy, ux, uy, w, h) + lerp(0, 22, rng())
    const delay = floor2(rng() * 0.05)
    const dur = Math.min(floor2(lerp(0.52, 1.0, rng())), END_DOT - delay)
    list.push({
      size: round1(lerp(1.5, 3.2, rng()) * Math.max(0.86, sizeScale)),
      dx: round1(ux * total),
      dy: round1(uy * total),
      delay,
      dur,
      color: i % 3 === 0 ? '#d8eef9' : i % 3 === 1 ? '#7fb6d4' : color.shade,
    })
  }
  return list
}

function buildGlints(ox: number, oy: number, w: number, h: number, sizeScale: number, color: Tone): Glint[] {
  const rng = mulberry32(SEED + 11)
  const list: Glint[] = []
  for (let i = 0; i < GLINT_COUNT; i += 1) {
    const angle = 0.42 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.22) / GLINT_COUNT) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const reach = rayToEdge(ox, oy, ux, uy, w, h) * lerp(0.62, 0.9, rng())
    const delay = floor2(lerp(0.05, 0.2, rng()))
    const dur = Math.min(floor2(lerp(1.62, 2.0, rng())), END_GLINT - delay)
    list.push({
      size: round1(lerp(2.8, 4.6, rng()) * Math.max(0.86, sizeScale)),
      dx: round1(ux * reach),
      dy: round1(uy * reach),
      delay,
      dur,
      tint: i % 3 === 0 ? '#bfe2f2' : i % 3 === 1 ? '#9fd0e8' : color.shade,
    })
  }
  return list
}

/* 12 条锐利放射线：8 长（贴近到越过最远视口角）+ 4 短（中段），细而亮，前 36% 内绷满全屏。 */
function buildRays(maxCorner: number): Ray[] {
  const rng = mulberry32(SEED + 17)
  const list: Ray[] = []
  for (let i = 0; i < 12; i += 1) {
    const long = i % 3 !== 2
    const angle = (i / 12) * 360 + (rng() - 0.5) * 14
    const len = long ? maxCorner * lerp(0.97, 1.1, rng()) : maxCorner * lerp(0.52, 0.72, rng())
    list.push({
      angle: round1(angle),
      turn: round1((rng() < 0.5 ? -1 : 1) * lerp(0.3, 1.0, rng())),
      len: Math.round(len),
      width: round1(long ? lerp(1.2, 1.7, rng()) : lerp(0.9, 1.2, rng())),
      delay: floor2(rng() * 0.04),
      dur: floor2(long ? lerp(0.15, 0.23, rng()) : lerp(0.11, 0.16, rng())),
      op: long ? 0.95 : 0.82,
      color: i % 3 === 0 ? 'rgba(150, 198, 228, 0.96)' : 'rgba(255, 255, 255, 0.97)',
    })
  }
  return list
}

/* 穿透长矛：沿针的刺入方向（向右下→穿透为左下 133°）从命中点贯出，主矛越过屏幕边缘，副矛更细更短。 */
function buildLances(ox: number, oy: number, w: number, h: number): Lance[] {
  const axis = 133
  const mk = (angle: number, width: number, extra: number, frac: number, delay: number, dur: number): Lance => {
    const rad = (angle * Math.PI) / 180
    const edge = rayToEdge(ox, oy, Math.cos(rad), Math.sin(rad), w, h)
    return { angle, len: Math.round(edge * frac + extra), width, delay, dur }
  }
  return [mk(axis, 2.2, 90, 1, 0, 0.44), mk(axis + 8, 1.2, 26, 0.64, 0.015, 0.34)]
}

const LANCE_BG =
  'linear-gradient(90deg, rgba(255, 255, 255, 0.96) 0%, #ffffff 16%, rgba(226, 245, 255, 0.94) 56%, rgba(190, 226, 246, 0.55) 84%, transparent 100%)'

export function PinFx({ ctx }: { ctx: FxContext }) {
  const { origin, viewport, maxCorner, sizeScale, color } = ctx
  const { x: ox, y: oy } = origin
  const { w, h } = viewport

  const strips = useMemo(
    () => buildStrips(ox, oy, w, h, sizeScale, color),
    [ox, oy, w, h, sizeScale, color],
  )
  const slivers = useMemo(
    () => buildSlivers(ox, oy, w, h, sizeScale, color),
    [ox, oy, w, h, sizeScale, color],
  )
  const dots = useMemo(
    () => buildDots(ox, oy, w, h, sizeScale, color),
    [ox, oy, w, h, sizeScale, color],
  )
  const glints = useMemo(
    () => buildGlints(ox, oy, w, h, sizeScale, color),
    [ox, oy, w, h, sizeScale, color],
  )
  const rays = useMemo(() => buildRays(maxCorner), [maxCorner])
  const lances = useMemo(() => buildLances(ox, oy, w, h), [ox, oy, w, h])
  const hairScale = ((maxCorner + 120) / 50).toFixed(2)

  return (
    <>
      <div className="lp-p-flash lp-fxn" />
      <span className="lp-p-core lp-fxn" />

      <span className="lp-p-pinch lp-fxn" />
      <span className="lp-p-pinch lp-p-pinch--b lp-fxn" />

      <span className="lp-p-flare lp-p-flare--h lp-fxn" />
      <span className="lp-p-flare lp-p-flare--v lp-fxn" />

      {lances.map((lance, index) => (
        <span
          key={`l${index}`}
          className="lp-p-lance lp-fxn"
          style={
            {
              width: lance.len,
              height: lance.width,
              marginTop: -lance.width / 2,
              background: LANCE_BG,
              animationDelay: `${lance.delay}s`,
              animationDuration: `${lance.dur}s`,
              '--lp-p-l-a': `${lance.angle}deg`,
            } as FxStyle
          }
        />
      ))}

      {HAIRS.map((hair, index) => (
        <svg
          key={`h${index}`}
          className="lp-p-hair lp-fxn"
          viewBox="0 0 100 100"
          style={
            {
              color: hair.color,
              '--lp-p-h-dur': `${hair.dur}s`,
              '--lp-p-h-delay': `${hair.delay}s`,
              '--lp-p-h-op': hair.op,
              '--lp-p-h-scale': hairScale,
            } as FxStyle
          }
        >
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke="currentColor"
            strokeWidth={hair.stroke}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}

      {rays.map((ray, index) => (
        <span
          key={`r${index}`}
          className="lp-p-ray lp-fxn"
          style={
            {
              left: ox,
              top: oy,
              width: ray.len,
              height: ray.width,
              marginTop: -ray.width / 2,
              color: ray.color,
              animationDelay: `${ray.delay}s`,
              animationDuration: `${ray.dur}s`,
              '--lp-p-r-a': `${ray.angle}deg`,
              '--lp-p-r-a-end': `${ray.angle + ray.turn}deg`,
              '--lp-p-r-op': ray.op,
            } as FxStyle
          }
        />
      ))}

      {glints.map((glint, index) => (
        <span
          key={`g${index}`}
          className="lp-p-glint lp-fxn"
          style={
            {
              width: glint.size,
              height: glint.size,
              marginLeft: -glint.size / 2,
              marginTop: -glint.size / 2,
              background: `radial-gradient(circle, #ffffff 0%, ${glint.tint} 46%, transparent 74%)`,
              animationDelay: `${glint.delay}s`,
              animationDuration: `${glint.dur}s`,
              '--lp-p-dx': `${glint.dx}px`,
              '--lp-p-dy': `${glint.dy}px`,
            } as FxStyle
          }
        />
      ))}

      {dots.map((dot, index) => (
        <span
          key={`d${index}`}
          className="lp-p-dot lp-fxn"
          style={
            {
              width: dot.size,
              height: dot.size,
              marginLeft: -dot.size / 2,
              marginTop: -dot.size / 2,
              backgroundColor: dot.color,
              animationDelay: `${dot.delay}s`,
              animationDuration: `${dot.dur}s`,
              '--lp-p-dx': `${dot.dx}px`,
              '--lp-p-dy': `${dot.dy}px`,
            } as FxStyle
          }
        />
      ))}

      {strips.map((strip, index) => (
        <span
          key={`s${index}`}
          className="lp-p-strip lp-fxn"
          style={
            {
              width: strip.len,
              height: strip.thick,
              marginTop: -strip.thick / 2,
              color: strip.color,
              animationDelay: `${strip.delay}s`,
              animationDuration: `${strip.dur}s`,
              '--lp-p-a': `${strip.angle}deg`,
              '--lp-p-d': `${strip.dist}px`,
            } as FxStyle
          }
        />
      ))}

      {slivers.map((sliver, index) => (
        <span
          key={`v${index}`}
          className="lp-p-sliver lp-fxn"
          style={
            {
              width: sliver.len,
              height: sliver.thick,
              marginTop: -sliver.thick / 2,
              color: sliver.color,
              animationDelay: `${sliver.delay}s`,
              animationDuration: `${sliver.dur}s`,
              '--lp-p-a': `${sliver.angle}deg`,
              '--lp-p-d': `${sliver.dist}px`,
            } as FxStyle
          }
        />
      ))}
    </>
  )
}
