import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { formatMomentDate, formatMomentTime } from '../date'
import { MOMENT_COLORS, type Moment } from '../types'
import MomentMotif from './MomentMotif'

interface MomentCardProps {
  moment: Moment
  onSelect: (moment: Moment, trigger: HTMLElement) => void
}

type EnvelopeState = 'idle' | 'opening' | 'open'

/* 拆信动画时长：与 happy-moments.css 中 hm-env-* 关键帧（560ms）保持一致。 */
const OPEN_DURATION_MS = 560

/* 同一时刻只允许一封信正在拆开：避免 560ms 窗口内连点两张卡片，先后触发两次打开。 */
let activeOpening: symbol | null = null

/* 把记录底色与白色按比例混合，给信封口袋 / 封口翻盖生成不透明的同色系层次色（保证底部信纸被完全遮住）。 */
function mixHex(hex: string, weight: number): string {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16))
  if (channels.some((value) => !Number.isFinite(value))) return hex
  return `#${channels
    .map((value) => Math.round(value + (255 - value) * weight).toString(16).padStart(2, '0'))
    .join('')}`
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/* 「快乐来信」信封式收藏卡片：
   - 未拆开时，卡片上只有信封、封口贴纸（记录原有的颜色与装饰主题）、「一封快乐来信」、收藏日期 / 时间与「点击拆开」；
     正文完全不在卡片 DOM 中出现，只有拆开后才由 MomentDetailDialog 展示完整内容。
   - 点击（或键盘 Enter / Space）后播放 560ms 拆信动画：信封轻微上浮 → 封口翻开、贴纸淡出 → 纸张升起；
     动画结束后调用 onSelect(moment, button)，由页面打开原有详情弹层。
   - prefers-reduced-motion 下跳过动画直接打开；拆信期间的重复点击被忽略；
     组件卸载（筛选变化、删除、路由切换）时清理计时器与全局占位，避免动画结束后仍打开弹层。 */
export default function MomentCard({ moment, onSelect }: MomentCardProps) {
  const color = MOMENT_COLORS.find((option) => option.id === moment.color) ?? MOMENT_COLORS[0]
  const createdIso = new Date(moment.createdAt).toISOString()
  const dateLabel = formatMomentDate(moment.createdAt)
  const timeLabel = formatMomentTime(moment.createdAt)

  const [envelopeState, setEnvelopeState] = useState<EnvelopeState>('idle')
  const stateRef = useRef<EnvelopeState>('idle')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef<number | null>(null)
  const tokenRef = useRef<symbol | null>(null)

  const updateState = (next: EnvelopeState) => {
    stateRef.current = next
    setEnvelopeState(next)
  }

  // 卸载时取消尚未结束的拆信，并释放全局占位。
  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (tokenRef.current !== null && activeOpening === tokenRef.current) {
        activeOpening = null
      }
      tokenRef.current = null
    },
    [],
  )

  const openDetail = () => {
    const trigger = buttonRef.current
    if (trigger) onSelect(moment, trigger)
  }

  // 拆信完成：保持「已打开」姿态（纸张露出、封口翻开），弹层关闭后焦点回到本卡片时再复位。
  const finishOpening = () => {
    timerRef.current = null
    const token = tokenRef.current
    if (token === null) return
    tokenRef.current = null
    if (activeOpening === token) activeOpening = null
    updateState('open')
    openDetail()
  }

  const handleClick = () => {
    if (stateRef.current === 'opening') return
    if (stateRef.current === 'open') {
      openDetail()
      return
    }
    if (prefersReducedMotion()) {
      openDetail()
      return
    }
    if (activeOpening !== null) return

    const token = Symbol('hm-env-opening')
    activeOpening = token
    tokenRef.current = token
    updateState('opening')
    timerRef.current = window.setTimeout(finishOpening, OPEN_DURATION_MS)
  }

  const style = {
    '--hm-env-bg': color.background,
    '--hm-env-accent': color.accent,
    '--hm-env-pocket': mixHex(color.background, 0.16),
    '--hm-env-flap': mixHex(color.background, 0.46),
  } as CSSProperties

  return (
    <button
      ref={buttonRef}
      type="button"
      data-moment-id={moment.id}
      data-state={envelopeState}
      aria-haspopup="dialog"
      aria-label={`拆开 ${dateLabel} ${timeLabel} 收藏的快乐来信`}
      aria-busy={envelopeState === 'opening' || undefined}
      onClick={handleClick}
      onFocus={() => {
        // 详情弹层关闭、焦点回到本卡片时复位为未拆开；弹层仍挂载（含开发态 effect 重放）时保持展开姿态。
        if (
          stateRef.current === 'open' &&
          !document.querySelector('[data-moment-detail-dialog]')
        ) {
          updateState('idle')
        }
      }}
      className="hm-env"
      style={style}
    >
      {/* 信封底：记录原色 + 柔光 */}
      <span aria-hidden="true" className="hm-env-back" />

      {/* 信封里的信纸：只放装饰与占位线条，绝不包含正文或摘要 */}
      <span aria-hidden="true" className="hm-env-paper">
        <span
          className="hm-env-paper-badge"
          style={{ backgroundColor: color.background, color: color.accent }}
        >
          <MomentMotif motif={moment.motif} />
        </span>
        <span className="hm-env-paper-lines" style={{ color: color.accent }}>
          <span className="hm-env-paper-line" />
          <span className="hm-env-paper-line" />
          <span className="hm-env-paper-line" />
        </span>
      </span>

      {/* 信封正面口袋（底部两角圆润，顶部是 V 形折线） */}
      <svg
        className="hm-env-pocket"
        viewBox="0 0 320 224"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="hm-env-pocket-fill"
          d="M1 96 L160 136 L319 96 L319 196 Q319 222 293 222 L27 222 Q1 222 1 196 Z"
          stroke="rgba(255,255,255,0.86)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>

      {/* 封口翻盖 + 封口贴纸（记录装饰主题），点击后绕顶边向上翻开 */}
      <span className="hm-env-flap-group" aria-hidden="true">
        <svg
          className="hm-env-flap-shape"
          viewBox="0 0 320 224"
          preserveAspectRatio="none"
          focusable="false"
        >
          <path
            className="hm-env-flap-fill"
            d="M2 28 Q2 2 28 2 L292 2 Q318 2 318 28 L170.5 102 Q160 109.5 149.5 102 Z"
            stroke="rgba(255,255,255,0.94)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
        <span className="hm-env-seal" style={{ color: color.accent }}>
          <MomentMotif motif={moment.motif} />
        </span>
      </span>

      {/* 信封正面的文案：标题、收藏日期 / 时间、拆开提示 */}
      <span className="hm-env-copy">
        <span className="hm-env-title">一封快乐来信</span>
      </span>
      <span className="hm-env-footer">
        <span className="hm-env-when">
          <time className="hm-env-date" dateTime={createdIso}>
            {dateLabel}
          </time>
          <span className="hm-env-time">{timeLabel} 收藏</span>
        </span>
        <span className="hm-env-hint">
          点击拆开
          <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false">
            <path
              d="m4.4 2.6 3.5 3.4-3.5 3.4"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
    </button>
  )
}
