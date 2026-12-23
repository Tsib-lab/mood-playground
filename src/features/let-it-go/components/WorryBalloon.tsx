import type { MouseEvent as ReactMouseEvent } from 'react'
import {
  clampHitPoint,
  defaultHitPoint,
  type BalloonColorOption,
  type HitPoint,
  type ReleaseTool,
} from '../types'
import { ToolIcon } from './ToolIcons'

interface WorryBalloonProps {
  color: BalloonColorOption
  text: string
  tool: ReleaseTool | null
  hit: HitPoint
  armed: boolean
  dying: ReleaseTool | null
  onPop?: (point: HitPoint) => void
}

const BODY_PATH =
  'M120 10 C 62 10 32 54 32 110 C 32 168 76 210 112 222 C 116 224 118 226 120 230 C 122 226 124 224 128 222 C 164 210 208 168 208 110 C 208 54 178 10 120 10 Z'

const STRING_PATH =
  'M120 246 C 112 260 130 274 121 290 C 115 302 124 312 120 332'

function textSize(length: number) {
  if (length > 48) return 'text-[10px] sm:text-[11px] lg:text-[12px]'
  if (length > 28) return 'text-[11px] sm:text-[12px] lg:text-[13px]'
  return 'text-[12px] sm:text-[14px] lg:text-[16px]'
}

/**
 * 气球本体：外形用 SVG（支持颜色过渡、形变与局部凹陷），文字回声用叠在形状上的
 * 真实文本，换行与截断交给 CSS，不依赖 foreignObject。
 */
export function WorryBalloon({
  color,
  text,
  tool,
  hit,
  armed,
  dying,
  onPop,
}: WorryBalloonProps) {
  const aimTool: ReleaseTool = tool ?? 'mallet'
  const hitX = hit.u * 240
  const hitY = hit.v * 340
  // 针尖压出的凹口略偏向气球外缘，形成被顶进去的缺口而不是内部破洞。
  const dentX = hitX + 9

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const keyboard =
      event.detail === 0 || (event.clientX === 0 && event.clientY === 0)
    const raw = keyboard
      ? defaultHitPoint(aimTool)
      : {
          u: (event.clientX - rect.left) / rect.width,
          v: (event.clientY - rect.top) / rect.height,
        }
    onPop?.(clampHitPoint(aimTool, raw.u, raw.v))
  }

  const shape = (
    <span
      data-dying={dying ?? undefined}
      className="lp-balloon pointer-events-none relative block h-[220px] w-[155px] sm:h-[280px] sm:w-[198px] lg:h-[360px] lg:w-[254px]"
    >
      <span className="lp-tense">
        <svg
          viewBox="0 0 240 340"
          className="lp-shape h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="lp-balloon-sheen" cx="34%" cy="26%" r="64%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="lp-balloon-dent-shade" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={color.shade} stopOpacity="0.65" />
              <stop offset="62%" stopColor={color.shade} stopOpacity="0.3" />
              <stop offset="100%" stopColor={color.shade} stopOpacity="0" />
            </radialGradient>
            <clipPath id="lp-balloon-clip">
              <path d={BODY_PATH} />
            </clipPath>
            <mask
              id="lp-balloon-dent"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="240"
              height="340"
            >
              <rect x="0" y="0" width="240" height="340" fill="#ffffff" />
              <g transform={`translate(${dentX.toFixed(2)} ${hitY.toFixed(2)})`}>
                <circle className="lp-dent-hole" cx="0" cy="0" r="0" fill="#000000" />
              </g>
            </mask>
          </defs>

          {/* 垂绳：随气球轻轻摆动 */}
          <path
            className="lp-string"
            d={STRING_PATH}
            fill="none"
            stroke="#5b5563"
            strokeOpacity="0.22"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* 主体：小针接触时被遮罩咬出局部凹陷 */}
          <g mask={dying === 'pin' ? 'url(#lp-balloon-dent)' : undefined}>
            <path className="lp-body" d={BODY_PATH} style={{ fill: color.body }} />

            {/* 暗部与柔光，裁切在轮廓内 */}
            <g clipPath="url(#lp-balloon-clip)">
              <ellipse
                cx="170"
                cy="198"
                rx="76"
                ry="54"
                style={{ fill: color.shade }}
                opacity="0.36"
              />
              <rect
                x="20"
                y="0"
                width="200"
                height="240"
                fill="url(#lp-balloon-sheen)"
              />
              {dying === 'pin' && (
                <ellipse
                  className="lp-dent-shade"
                  cx={dentX - 8}
                  cy={hitY}
                  rx="27"
                  ry="46"
                  fill="url(#lp-balloon-dent-shade)"
                />
              )}
            </g>
          </g>

          {/* 结扣 */}
          <path
            d="M110 229 L130 229 L124 244 L116 244 Z"
            style={{ fill: color.shade }}
          />

          {/* 高光 */}
          <ellipse
            cx="86"
            cy="74"
            rx="20"
            ry="30"
            fill="#ffffff"
            opacity="0.5"
            transform="rotate(-18 86 74)"
          />
          <circle cx="69" cy="47" r="5" fill="#ffffff" opacity="0.6" />
        </svg>

        {/* 小针：针尖刺入期间的接触点集中高亮（仅在 windup 的刺入/停顿段可见） */}
        {dying === 'pin' && (
          <span
            aria-hidden="true"
            className="lp-pierce-glow pointer-events-none"
          />
        )}

        {!dying && (
          <span
            className={[
              'lp-text pointer-events-none absolute inset-x-[21%] top-[16%] flex h-[38%] items-center justify-center px-1 text-center leading-snug text-ink/85',
              textSize(text.length),
            ].join(' ')}
          >
            {text ? (
              <span className="line-clamp-3 break-words">{text}</span>
            ) : (
              <span className="tracking-[0.3em] text-ink/25">···</span>
            )}
          </span>
        )}

        {dying === 'wand' && (
          <span
            aria-hidden="true"
            className="lp-glow pointer-events-none absolute inset-[6%]"
          />
        )}
      </span>
    </span>
  )

  if (dying) {
    return (
      <div className="relative" aria-hidden="true">
        {shape}
      </div>
    )
  }

  if (armed) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label="放飞这个气球"
        className="lp-inflate lp-balloon-btn group relative block cursor-pointer appearance-none rounded-[46%] bg-transparent p-0 transition-transform duration-300 hover:scale-[1.035] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-cream focus-visible:outline-none"
      >
        {shape}
        <span aria-hidden="true" className="lp-aim" data-tool={aimTool}>
          <ToolIcon tool={aimTool} className="h-full w-full" />
        </span>
        <span aria-hidden="true" className="lp-aim-ring" data-tool={aimTool} />
      </button>
    )
  }

  return <div className="relative">{shape}</div>
}
