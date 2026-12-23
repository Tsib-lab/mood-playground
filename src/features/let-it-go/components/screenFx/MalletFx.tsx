import { useMemo, type CSSProperties } from 'react'
import { MALLET_CHUNK_CLIPS, SPLINTER_CLIPS } from '../burstShapes'
import { TAU, floor2, lerp, mulberry32, rayToEdge, round1, type FxContext } from './ctx'

/**
 * 小木槌 · 力量型全屏导演
 * - 冲击方式：三道厚重压力锋（宽半透明带 + 清晰前沿）向全屏扩散，中心随扩散略微下沉；
 * - 屏幕反馈：仅木槌触发整层震荡 lp-screen-jolt（0.40s，±10px / ±0.5° 衰减到 0）；
 * - 粒子：12 块钝角重块（快速喷发后受重力下坠、翻滚）+ 8 片尖角碎屑（快速坠灭）
 *   + 8 团柔边尘雾（缓慢扩散下沉，最后消散）。无星形、无上浮。
 */

type FxStyle = CSSProperties & Record<`--${string}`, string | number>
type Tone = FxContext['color']

const SEED = 20261221
const END_CHUNK = 1.8
const END_SPLINTER = 1.24
const END_PUFF = 2.26

const FRONTS = [
  { dur: 0.42, delay: 0, band: 12, edgeW: 2.6, bandColor: 'rgba(255, 247, 235, 0.95)', edgeColor: 'rgba(255, 251, 242, 0.98)', op: 0.9, sink: 12 },
  { dur: 0.54, delay: 0.06, band: 9, edgeW: 2.1, bandColor: 'rgba(240, 205, 196, 0.9)', edgeColor: 'rgba(255, 236, 226, 0.95)', op: 0.78, sink: 10 },
  { dur: 0.68, delay: 0.14, band: 6, edgeW: 1.6, bandColor: 'rgba(255, 238, 214, 0.9)', edgeColor: 'rgba(255, 244, 228, 0.94)', op: 0.6, sink: 8 },
]

interface Chunk {
  size: number
  fx: number
  fy: number
  ex: number
  ey: number
  dx: number
  dy: number
  rot: number
  rotMid: number
  rotEnd: number
  delay: number
  dur: number
}

interface Puff {
  size: number
  fx: number
  fy: number
  dx: number
  dy: number
  op: number
  delay: number
  dur: number
}

function buildChunks(ox: number, oy: number, w: number, h: number, sizeScale: number, biasScale: number): Chunk[] {
  const rng = mulberry32(SEED)
  const list: Chunk[] = []
  for (let i = 0; i < 12; i += 1) {
    const angle = -0.35 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.28) / 12) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const edge = rayToEdge(ox, oy, ux, uy, w, h)
    // 先冲到视口边缘附近并略微越界，再受重力下坠：重块在 1s 之后仍沿屏幕边缘可见地坠落。
    const total = edge * lerp(0.86, 1.0, rng()) + lerp(10, 50, rng())
    const flyFrac = lerp(0.6, 0.78, rng())
    const fall = lerp(90, 240, rng()) * biasScale
    const side = (rng() - 0.5) * 2 * lerp(10, 34, rng()) * biasScale
    const bx = ux * total
    const by = uy * total
    const spin = rng() < 0.5 ? -1 : 1
    const rot = round1(spin * (70 + rng() * 120))
    const rotEnd = round1(rot + spin * (120 + rng() * 180))
    const delay = floor2(rng() * 0.05)
    const dur = Math.min(floor2(lerp(1.25, 1.75, rng())), END_CHUNK - delay)
    list.push({
      size: round1(lerp(14, 30, rng()) * sizeScale),
      fx: round1(bx * flyFrac),
      fy: round1(by * flyFrac),
      ex: round1(bx + side * 0.15),
      ey: round1(by + fall * 0.18),
      dx: round1(bx + side),
      dy: round1(by + fall),
      rot,
      rotMid: round1(rot + (rotEnd - rot) * 0.55),
      rotEnd,
      delay,
      dur,
    })
  }
  return list
}

function buildSplinters(ox: number, oy: number, w: number, h: number, sizeScale: number, biasScale: number): Chunk[] {
  const rng = mulberry32(SEED + 7)
  const list: Chunk[] = []
  for (let i = 0; i < 8; i += 1) {
    const angle = 0.4 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.3) / 8) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const edge = rayToEdge(ox, oy, ux, uy, w, h)
    const total = edge * lerp(0.9, 1.02, rng()) + lerp(8, 36, rng())
    const flyFrac = lerp(0.66, 0.86, rng())
    const fall = lerp(60, 140, rng()) * biasScale
    const side = (rng() - 0.5) * 2 * lerp(8, 26, rng()) * biasScale
    const bx = ux * total
    const by = uy * total
    const spin = rng() < 0.5 ? -1 : 1
    const rot = round1(spin * (100 + rng() * 140))
    const rotEnd = round1(rot + spin * (80 + rng() * 160))
    const delay = floor2(rng() * 0.04)
    const dur = Math.min(floor2(lerp(0.85, 1.2, rng())), END_SPLINTER - delay)
    list.push({
      size: round1(lerp(5, 9, rng()) * Math.max(0.82, sizeScale)),
      fx: round1(bx * flyFrac),
      fy: round1(by * flyFrac),
      ex: round1(bx + side * 0.2),
      ey: round1(by + fall * 0.22),
      dx: round1(bx + side),
      dy: round1(by + fall),
      rot,
      rotMid: round1(rot + (rotEnd - rot) * 0.55),
      rotEnd,
      delay,
      dur,
    })
  }
  return list
}

function buildPuffs(ox: number, oy: number, w: number, h: number, sizeScale: number, biasScale: number): Puff[] {
  const rng = mulberry32(SEED + 13)
  const list: Puff[] = []
  for (let i = 0; i < 8; i += 1) {
    const angle = 0.1 + ((i + 0.5 + (rng() - 0.5) * 2 * 0.3) / 8) * TAU
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const edge = rayToEdge(ox, oy, ux, uy, w, h)
    const reach = edge * lerp(0.5, 0.75, rng())
    const sink = lerp(60, 140, rng()) * biasScale
    const side = (rng() - 0.5) * 2 * 22 * biasScale
    const delay = floor2(0.06 + rng() * 0.12)
    const dur = Math.min(floor2(lerp(1.95, 2.25, rng())), END_PUFF - delay)
    list.push({
      size: round1(lerp(26, 48, rng()) * Math.max(0.78, sizeScale)),
      fx: round1(ux * reach),
      fy: round1(uy * reach + sink * 0.35),
      dx: round1(ux * reach + side),
      dy: round1(uy * reach + sink),
      op: Math.round(lerp(0.2, 0.32, rng()) * 100) / 100,
      delay,
      dur,
    })
  }
  return list
}

function chunkStyle(c: Chunk, index: number, color: Tone, clips: string[]): FxStyle {
  return {
    width: c.size,
    height: c.size,
    marginLeft: -c.size / 2,
    marginTop: -c.size / 2,
    backgroundColor: index % 4 === 0 ? color.body : color.shade,
    clipPath: clips[index % clips.length],
    animationDelay: `${c.delay}s`,
    animationDuration: `${c.dur}s`,
    '--lp-m-fx': `${c.fx}px`,
    '--lp-m-fy': `${c.fy}px`,
    '--lp-m-ex': `${c.ex}px`,
    '--lp-m-ey': `${c.ey}px`,
    '--lp-m-dx': `${c.dx}px`,
    '--lp-m-dy': `${c.dy}px`,
    '--lp-m-rot': `${c.rot}deg`,
    '--lp-m-rot-mid': `${c.rotMid}deg`,
    '--lp-m-rot-end': `${c.rotEnd}deg`,
  }
}

function puffStyle(p: Puff, index: number, color: Tone): FxStyle {
  return {
    width: p.size,
    height: p.size,
    marginLeft: -p.size / 2,
    marginTop: -p.size / 2,
    animationDelay: `${p.delay}s`,
    animationDuration: `${p.dur}s`,
    '--lp-m-fx': `${p.fx}px`,
    '--lp-m-fy': `${p.fy}px`,
    '--lp-m-dx': `${p.dx}px`,
    '--lp-m-dy': `${p.dy}px`,
    '--lp-m-op': p.op,
    '--lp-m-tint': index % 3 === 0 ? color.body : color.shade,
  }
}

export function MalletFx({ ctx }: { ctx: FxContext }) {
  const { origin, viewport, maxCorner, sizeScale, biasScale, color } = ctx
  const { x: ox, y: oy } = origin
  const { w, h } = viewport

  const chunks = useMemo(
    () => buildChunks(ox, oy, w, h, sizeScale, biasScale),
    [ox, oy, w, h, sizeScale, biasScale],
  )
  const splinters = useMemo(
    () => buildSplinters(ox, oy, w, h, sizeScale, biasScale),
    [ox, oy, w, h, sizeScale, biasScale],
  )
  const puffs = useMemo(
    () => buildPuffs(ox, oy, w, h, sizeScale, biasScale),
    [ox, oy, w, h, sizeScale, biasScale],
  )
  const waveScale = ((maxCorner + 180) / 50).toFixed(2)

  return (
    <>
      <div className="lp-m-flash lp-fxn" />
      <span className="lp-m-core lp-fxn" />

      {FRONTS.map((front, index) => (
        <svg
          key={`front${index}`}
          className="lp-m-front lp-fxn"
          viewBox="0 0 100 100"
          style={
            {
              '--lp-m-w-dur': `${front.dur}s`,
              '--lp-m-w-delay': `${front.delay}s`,
              '--lp-m-w-op': front.op,
              '--lp-m-w-scale': waveScale,
              '--lp-m-sink': `${front.sink}px`,
            } as FxStyle
          }
        >
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke={front.bandColor}
            strokeWidth={front.band}
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke={front.edgeColor}
            strokeWidth={front.edgeW}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}

      {puffs.map((puff, index) => (
        <span key={`p${index}`} className="lp-m-puff lp-fxn" style={puffStyle(puff, index, color)} />
      ))}
      {splinters.map((piece, index) => (
        <span
          key={`s${index}`}
          className="lp-m-splinter lp-fxn"
          style={chunkStyle(piece, index, color, SPLINTER_CLIPS)}
        />
      ))}
      {chunks.map((chunk, index) => (
        <span
          key={`c${index}`}
          className="lp-m-chunk lp-fxn"
          style={chunkStyle(chunk, index, color, MALLET_CHUNK_CLIPS)}
        />
      ))}
    </>
  )
}
