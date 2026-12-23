import { useMemo, type CSSProperties } from 'react'
import { STAR_PATH, STAR_TONES, WEDGE_CLIP } from '../burstShapes'
import { TAU, floor2, lerp, mulberry32, rayToEdge, round1, type FxContext } from './ctx'

/**
 * 魔法棒 · 魔法型全屏导演
 * - 冲击方式：能量核（上浮 18px 后收回）+ 两次柔和紫白 bloom（间隔 0.28s）
 *   + 两圈带发光的呼吸光环（透明度三次呼吸）+ 12 条缓慢旋转的星芒楔形光束；不做整屏震荡。
 * - 粒子：10 颗星沿弧线螺旋外扩并持续上浮、闪烁淡出；10 个柔光点从能量环上浮现后
 *   左右轻摆着向上飘走；14 粒闪屑在能量场中原地闪现。全部无直线高速喷射、无重力下坠。
 */

type FxStyle = CSSProperties & Record<`--${string}`, string | number>

const SEED = 20261223
const END_STAR = 2.4
const END_ORB = 2.4
const END_TWINKLE = 1.5
const END_WEDGE = 1.26

interface Star {
  size: number
  x1: number
  y1: number
  x2: number
  y2: number
  x3: number
  y3: number
  rot1: number
  rot2: number
  rot3: number
  delay: number
  dur: number
}

interface Orb {
  size: number
  x0: number
  y0: number
  mx1: number
  my1: number
  mx2: number
  my2: number
  mx3: number
  my3: number
  ex: number
  ey: number
  delay: number
  dur: number
}

interface Twinkle {
  size: number
  x: number
  y: number
  delay: number
  dur: number
}

interface Wedge {
  angle: number
  aMid: number
  aMid2: number
  aEnd: number
  len: number
  root: number
  delay: number
  dur: number
  op: number
}

const HALOS = [
  { dur: 1.15, delay: 0, stroke: 2.4, color: 'rgba(240, 232, 255, 0.96)', op: 0.9 },
  { dur: 1.5, delay: 0.16, stroke: 1.6, color: 'rgba(182, 163, 221, 0.92)', op: 0.76 },
]

function buildStars(ox: number, oy: number, w: number, h: number, sizeScale: number, biasScale: number): Star[] {
  const rng = mulberry32(SEED)
  const list: Star[] = []
  for (let i = 0; i < 10; i += 1) {
    const angle = -0.12 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.3) / 10) * TAU
    const edge = rayToEdge(ox, oy, Math.cos(angle), Math.sin(angle), w, h)
    const r1 = edge * lerp(0.6, 0.8, rng())
    const swing = lerp(25, 45, rng()) * (Math.PI / 180) * (rng() < 0.5 ? -1 : 1)
    const theta1 = angle + swing
    const r2 = r1 + edge * lerp(0.08, 0.12, rng())
    const theta2 = theta1 + swing * 0.45
    const lift = lerp(40, 150, rng()) * biasScale
    const sway = (rng() - 0.5) * 2 * 18 * biasScale
    const spin = rng() < 0.5 ? -1 : 1
    const delay = floor2(rng() * 0.08)
    const dur = Math.min(floor2(lerp(1.9, 2.4, rng())), END_STAR - delay)
    const bx2 = Math.cos(theta2) * r2
    const by2 = Math.sin(theta2) * r2
    list.push({
      size: round1(lerp(7, 20, rng()) * Math.max(0.72, sizeScale)),
      x1: round1(Math.cos(theta1) * r1),
      y1: round1(Math.sin(theta1) * r1),
      x2: round1(bx2 + sway * 0.5),
      y2: round1(by2 - lift * 0.45),
      x3: round1(bx2 + sway),
      y3: round1(by2 - lift),
      rot1: round1(spin * lerp(20, 50, rng())),
      rot2: round1(spin * lerp(60, 100, rng())),
      rot3: round1(spin * lerp(90, 140, rng())),
      delay,
      dur,
    })
  }
  return list
}

function buildOrbs(ox: number, oy: number, w: number, h: number, sizeScale: number, biasScale: number): Orb[] {
  const rng = mulberry32(SEED + 7)
  const list: Orb[] = []
  for (let i = 0; i < 10; i += 1) {
    const angle = 0.18 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.28) / 10) * TAU
    const edge = rayToEdge(ox, oy, Math.cos(angle), Math.sin(angle), w, h)
    const r0 = edge * lerp(0.35, 0.85, rng())
    const x0 = Math.cos(angle) * r0
    const y0 = Math.sin(angle) * r0
    const rise = lerp(80, 220, rng()) * biasScale
    const sway = (rng() - 0.5) * 2 * 24 * biasScale
    const delay = floor2(lerp(0.08, 0.4, rng()))
    const dur = Math.min(floor2(lerp(1.85, 2.4, rng())), END_ORB - delay)
    list.push({
      size: round1(lerp(5, 10, rng()) * Math.max(0.8, sizeScale)),
      x0: round1(x0),
      y0: round1(y0),
      mx1: round1(x0 + sway * 0.6),
      my1: round1(y0 - rise * 0.3),
      mx2: round1(x0 + sway),
      my2: round1(y0 - rise * 0.5),
      mx3: round1(x0 + sway * 0.2),
      my3: round1(y0 - rise * 0.78),
      ex: round1(x0),
      ey: round1(y0 - rise),
      delay,
      dur,
    })
  }
  return list
}

function buildTwinkles(ox: number, oy: number, w: number, h: number, sizeScale: number): Twinkle[] {
  const rng = mulberry32(SEED + 13)
  const list: Twinkle[] = []
  for (let i = 0; i < 14; i += 1) {
    const angle = 0.1 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.3) / 14) * TAU
    const edge = rayToEdge(ox, oy, Math.cos(angle), Math.sin(angle), w, h)
    const r = edge * lerp(0.3, 0.75, rng())
    const delay = floor2(lerp(0.1, 0.45, rng()))
    const dur = Math.min(floor2(lerp(0.6, 1.0, rng())), END_TWINKLE - delay)
    list.push({
      size: round1(lerp(2, 3.5, rng()) * Math.max(0.86, sizeScale)),
      x: round1(Math.cos(angle) * r),
      y: round1(Math.sin(angle) * r),
      delay,
      dur,
    })
  }
  return list
}

function buildWedges(maxCorner: number, sizeScale: number): Wedge[] {
  const rng = mulberry32(SEED + 19)
  const list: Wedge[] = []
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * 360 + (rng() - 0.5) * 10
    const turn = (rng() < 0.5 ? -1 : 1) * lerp(10, 16, rng())
    list.push({
      angle: round1(angle),
      aMid: round1(angle + turn * 0.4),
      aMid2: round1(angle + turn * 0.7),
      aEnd: round1(angle + turn),
      len: Math.round(maxCorner * lerp(0.75, 1.05, rng())),
      root: round1(lerp(16, 30, rng()) * sizeScale),
      delay: floor2(lerp(0.02, 0.09, rng())),
      dur: Math.min(floor2(lerp(0.85, 1.15, rng())), END_WEDGE - 0.09),
      op: Math.round(lerp(0.6, 0.74, rng()) * 100) / 100,
    })
  }
  return list
}

export function WandFx({ ctx }: { ctx: FxContext }) {
  const { origin, viewport, maxCorner, sizeScale, biasScale, color } = ctx
  const { x: ox, y: oy } = origin
  const { w, h } = viewport

  const stars = useMemo(
    () => buildStars(ox, oy, w, h, sizeScale, biasScale),
    [ox, oy, w, h, sizeScale, biasScale],
  )
  const orbs = useMemo(
    () => buildOrbs(ox, oy, w, h, sizeScale, biasScale),
    [ox, oy, w, h, sizeScale, biasScale],
  )
  const twinkles = useMemo(
    () => buildTwinkles(ox, oy, w, h, sizeScale),
    [ox, oy, w, h, sizeScale],
  )
  const wedges = useMemo(() => buildWedges(maxCorner, sizeScale), [maxCorner, sizeScale])
  const haloScale = ((maxCorner + 160) / 50).toFixed(2)

  return (
    <>
      <div className="lp-w-flash lp-fxn" />
      <span className="lp-w-core lp-fxn" />

      {HALOS.map((halo, index) => (
        <svg
          key={`halo${index}`}
          className="lp-w-halo lp-fxn"
          viewBox="0 0 100 100"
          style={
            {
              color: halo.color,
              '--lp-w-h-dur': `${halo.dur}s`,
              '--lp-w-h-delay': `${halo.delay}s`,
              '--lp-w-h-op': halo.op,
              '--lp-w-h-scale': haloScale,
            } as FxStyle
          }
        >
          {/* 宽而淡的柔光带 + 清晰亮环：用两层描边模拟发光，避免 drop-shadow 滤镜在大尺寸缩放时的重绘开销 */}
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.22"
            strokeWidth={halo.stroke * 4.5}
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke="currentColor"
            strokeWidth={halo.stroke}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}

      {wedges.map((wedge, index) => (
        <span
          key={`w${index}`}
          className={`lp-w-wedge lp-fxn${index % 2 === 0 ? '' : ' lp-w-wedge--lilac'}`}
          style={
            {
              width: wedge.len,
              height: wedge.root,
              marginTop: -wedge.root / 2,
              clipPath: WEDGE_CLIP,
              animationDelay: `${wedge.delay}s`,
              animationDuration: `${wedge.dur}s`,
              '--lp-w-a': `${wedge.angle}deg`,
              '--lp-w-a-mid': `${wedge.aMid}deg`,
              '--lp-w-a-mid2': `${wedge.aMid2}deg`,
              '--lp-w-a-end': `${wedge.aEnd}deg`,
              '--lp-w-op': wedge.op,
            } as FxStyle
          }
        />
      ))}

      {twinkles.map((twinkle, index) => (
        <span
          key={`t${index}`}
          className="lp-w-twinkle lp-fxn"
          style={
            {
              width: twinkle.size,
              height: twinkle.size,
              marginLeft: -twinkle.size / 2,
              marginTop: -twinkle.size / 2,
              backgroundColor: index % 3 === 0 ? color.shade : index % 3 === 1 ? '#fffaf2' : STAR_TONES[0],
              animationDelay: `${twinkle.delay}s`,
              animationDuration: `${twinkle.dur}s`,
              '--lp-w-x': `${twinkle.x}px`,
              '--lp-w-y': `${twinkle.y}px`,
            } as FxStyle
          }
        />
      ))}

      {orbs.map((orb, index) => (
        <span
          key={`o${index}`}
          className="lp-w-orb lp-fxn"
          style={
            {
              width: orb.size,
              height: orb.size,
              marginLeft: -orb.size / 2,
              marginTop: -orb.size / 2,
              '--lp-w-orb-tint': index % 2 === 0 ? color.shade : color.body,
              animationDelay: `${orb.delay}s`,
              animationDuration: `${orb.dur}s`,
              '--lp-w-x0': `${orb.x0}px`,
              '--lp-w-y0': `${orb.y0}px`,
              '--lp-w-mx1': `${orb.mx1}px`,
              '--lp-w-my1': `${orb.my1}px`,
              '--lp-w-mx2': `${orb.mx2}px`,
              '--lp-w-my2': `${orb.my2}px`,
              '--lp-w-mx3': `${orb.mx3}px`,
              '--lp-w-my3': `${orb.my3}px`,
              '--lp-w-ex': `${orb.ex}px`,
              '--lp-w-ey': `${orb.ey}px`,
            } as FxStyle
          }
        />
      ))}

      {stars.map((star, index) => (
        <svg
          key={`s${index}`}
          viewBox="0 0 24 24"
          className="lp-w-star lp-fxn"
          style={
            {
              width: star.size,
              height: star.size,
              marginLeft: -star.size / 2,
              marginTop: -star.size / 2,
              color: index % 4 === 0 ? color.shade : STAR_TONES[index % STAR_TONES.length],
              animationDelay: `${star.delay}s`,
              animationDuration: `${star.dur}s`,
              '--lp-w-x1': `${star.x1}px`,
              '--lp-w-y1': `${star.y1}px`,
              '--lp-w-x2': `${star.x2}px`,
              '--lp-w-y2': `${star.y2}px`,
              '--lp-w-x3': `${star.x3}px`,
              '--lp-w-y3': `${star.y3}px`,
              '--lp-w-rot1': `${star.rot1}deg`,
              '--lp-w-rot2': `${star.rot2}deg`,
              '--lp-w-rot3': `${star.rot3}deg`,
            } as FxStyle
          }
        >
          <path d={STAR_PATH} fill="currentColor" />
        </svg>
      ))}
    </>
  )
}
