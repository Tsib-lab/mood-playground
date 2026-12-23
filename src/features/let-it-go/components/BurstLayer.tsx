import type { CSSProperties } from 'react'
import type { BalloonColorOption, ReleaseTool } from '../types'
import { STAR_PATH } from './burstShapes'
import { ToolIcon } from './ToolIcons'

interface BurstLayerProps {
  tool: ReleaseTool
  color: BalloonColorOption
}

type ConvergeStyle = CSSProperties & Partial<Record<'--sx' | '--sy', string>>
type LayerStyle = CSSProperties & Record<`--${string}`, string>

function convergeStyle(
  size: number,
  delay: number,
  sx: number,
  sy: number,
): ConvergeStyle {
  return {
    width: size,
    height: size,
    marginLeft: -size / 2,
    marginTop: -size / 2,
    animationDelay: `${delay}s`,
    '--sx': `${sx}px`,
    '--sy': `${sy}px`,
  }
}

/* 魔法棒：先有 5 颗星沿弧线收拢到气球上（蓄力阶段，属于局部接触反馈）。 */
const CONVERGE_SPARKS = [
  { sx: -100, sy: -50 },
  { sx: -38, sy: -122 },
  { sx: 46, sy: -116 },
  { sx: 108, sy: -46 },
  { sx: 78, sy: 44 },
]

/**
 * 局部演出层：与气球同处 .lp-float 坐标系（随漂浮冻结、命中点用同一组 CSS 变量），
 * 只负责工具入场与挥击、接触闪光与近景反馈（木槌近景环/柔烟、小针涟漪/气流、魔法棒星点收拢）。
 * 冲击波、长尾碎片与全屏扩散全部交给 ScreenBurst 的三套独立导演，避免局部与全屏重复叠加。
 */
export function BurstLayer({ tool, color }: BurstLayerProps) {
  const layerStyle: LayerStyle = { '--lp-accent': color.shade }
  return (
    <div
      aria-hidden="true"
      className="lp-fx pointer-events-none absolute inset-0"
      data-tool={tool}
      style={layerStyle}
    >
      <div className="lp-tool-rig" data-tool={tool}>
        <div className="lp-tool-enter">
          <div className="lp-tool-strike">
            <div className="lp-tool-follow">
              <ToolIcon tool={tool} className="h-full w-full" />
            </div>
          </div>
        </div>
      </div>

      <span className="lp-impact-flash" />

      {tool === 'mallet' && (
        <>
          <span
            className="lp-particle lp-ring"
            style={{
              width: 120,
              height: 120,
              marginLeft: -60,
              marginTop: -60,
              color: color.shade,
            }}
          />
          <span
            className="lp-particle lp-puff"
            style={{
              width: 88,
              height: 88,
              marginLeft: -44,
              marginTop: -44,
            }}
          />
        </>
      )}

      {tool === 'pin' && (
        <>
          <span
            className="lp-particle lp-ripple"
            style={{
              width: 96,
              height: 96,
              marginLeft: -48,
              marginTop: -48,
              color: color.shade,
            }}
          />
          <span
            className="lp-particle lp-jet"
            style={{
              width: 38,
              height: 2.2,
              marginTop: -1.1,
              color: color.shade,
            }}
          />
        </>
      )}

      {tool === 'wand' &&
        CONVERGE_SPARKS.map((spark, index) => (
          <svg
            key={`c${index}`}
            viewBox="0 0 24 24"
            className="lp-particle lp-converge text-lilac-ink"
            style={convergeStyle(10 + (index % 3) * 3, 0.04 + index * 0.05, spark.sx, spark.sy)}
          >
            <path d={STAR_PATH} fill="currentColor" />
          </svg>
        ))}
    </div>
  )
}
