import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Star } from '../../../components/decor/Decor'
import { MOMENT_COLORS, MOMENT_MOTIFS, type Moment } from '../types'
import { momentPrimaryButtonClass, momentSecondaryButtonClass } from './dialogStyles'
import MomentMotif from './MomentMotif'
import { formatMomentArchiveDate, pickRandomMoment } from './randomReview'

interface RandomMomentDialogProps {
  /* 当前页面搜索 + 时间筛选后的候选记录；只读，不重新查询 IndexedDB。 */
  candidates: readonly Moment[]
  /* 打开随机回顾的 Hero 按钮；弹层关闭后把焦点还给它。 */
  returnFocusTo: HTMLElement | null
  onClose: () => void
}

interface DrawState {
  id: string | null
  key: number
}

interface OutgoingPaper {
  moment: Moment
  key: number
}

interface Announcement {
  key: number
  text: string
}

const TITLE_ID = 'random-moment-title'
const DESCRIPTION_ID = 'random-moment-description'
const LEAVING_DURATION = 220
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const closeButtonClass =
  'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white/70 text-ink-soft transition-[background-color,border-color,color,transform] duration-200 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:active:scale-95 motion-reduce:transition-none'

/* 日期在各自纸条底色上的柔和重音色，保证大字号日期清晰可读。 */
const DATE_TEXT_COLORS: Record<Moment['color'], string> = {
  blush: '#9c564d',
  lilac: '#6c52a6',
  cloud: '#3f7392',
  mint: '#3a7f5d',
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function buildAnnouncement(moment: Moment): string {
  const archive = formatMomentArchiveDate(moment.createdAt)
  return `抽到一份回忆：${archive.date} ${archive.weekday}，${archive.time} 收藏。${moment.content}`
}

interface ArchivePaperProps {
  moment: Moment
  /* 正在淡出的上一张纸条：不重复动画、不参与无障碍树。 */
  leaving?: boolean
}

/* 随机回顾的纸条主体：完整日期最醒目，正文是视觉主体，颜色与装饰来自记录本身。 */
function ArchivePaper({ moment, leaving = false }: ArchivePaperProps) {
  const color = MOMENT_COLORS.find((option) => option.id === moment.color) ?? MOMENT_COLORS[0]
  const motif = MOMENT_MOTIFS.find((option) => option.id === moment.motif) ?? MOMENT_MOTIFS[0]
  const archive = formatMomentArchiveDate(moment.createdAt)
  const createdIso = new Date(moment.createdAt).toISOString()
  const dateColor = DATE_TEXT_COLORS[color.id]

  return (
    <article
      data-random-paper=""
      data-random-moment-id={leaving ? undefined : moment.id}
      data-random-color={color.id}
      data-random-motif={motif.id}
      data-random-leaving={leaving ? '' : undefined}
      aria-hidden={leaving || undefined}
      className={[
        'relative overflow-hidden rounded-[28px] border border-white/80 p-5 shadow-[0_24px_54px_-30px_rgba(91,85,99,0.45)] sm:rounded-[30px] sm:p-8',
        leaving ? 'hm-random-paper-leaving' : 'hm-random-paper',
      ].join(' ')}
      style={{ backgroundColor: color.background }}
    >
      {/* 纸感高光与角落柔光 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px] sm:rounded-[30px]"
      >
        <span className="absolute inset-0 bg-gradient-to-br from-white/40 via-white/5 to-transparent" />
        <span className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/45 blur-2xl" />
        <span className="absolute -bottom-10 -left-8 h-28 w-28 rounded-full bg-white/35 blur-2xl" />
      </span>

      {/* 顶部半透明胶带 */}
      <span
        aria-hidden="true"
        className="absolute -top-2.5 left-1/2 h-5 w-14 -translate-x-1/2 -rotate-2 rounded-[4px] bg-white/60 shadow-[0_2px_6px_rgba(91,85,99,0.08)]"
      />

      {/* 少量轻柔闪烁的星芒：纯装饰，读屏不可见 */}
      {!leaving && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0">
          <span
            className="hm-random-twinkle absolute left-4 top-16 text-white/85 sm:left-7 sm:top-20"
            style={{ animationDelay: '0.2s' }}
          >
            <Star className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <span
            className="hm-random-twinkle absolute right-5 top-28 sm:right-8 sm:top-32"
            style={{ animationDelay: '1.1s' }}
          >
            <Star className="h-3 w-3 text-white/80 sm:h-3.5 sm:w-3.5" />
          </span>
          <span
            className="hm-random-twinkle absolute bottom-24 left-6 hidden sm:block"
            style={{ animationDelay: '1.9s' }}
          >
            <Star className="h-3 w-3 text-white/75" />
          </span>
        </span>
      )}

      <div className="relative flex flex-col items-center text-center">
        {/* 1. 小标识 */}
        <p
          data-random-label=""
          className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/50 px-3.5 py-1.5 text-[11px] tracking-wide text-ink/65 sm:text-xs"
        >
          <Star className="h-3 w-3" style={{ color: color.accent }} />
          一份来自过去的回忆
        </p>

        {/* 2 & 3. 完整收藏日期、星期与具体收藏时间（全部来自 createdAt，本地时区） */}
        <div className={leaving ? 'mt-5 w-full' : 'hm-random-date mt-5 w-full'}>
          <time
            dateTime={createdIso}
            data-random-date=""
            className="block text-[1.5rem] font-medium leading-tight tracking-tight sm:text-[1.95rem]"
            style={{ color: dateColor }}
          >
            {archive.date}
          </time>
          <p className="mt-2.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-sm text-ink/70 sm:text-[15px]">
            <span data-random-weekday="">{archive.weekday}</span>
            <span
              aria-hidden="true"
              className="h-1 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: color.accent }}
            />
            <span data-random-time="">
              <time dateTime={createdIso}>{archive.time}</time> 收藏
            </span>
          </p>
        </div>

        {/* 4. 装饰图案 */}
        <span
          aria-hidden="true"
          style={{ color: color.accent }}
          className="mt-5 flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_26px_-18px_rgba(91,85,99,0.35)] sm:mt-6 sm:h-16 sm:w-16"
        >
          <MomentMotif motif={moment.motif} className="h-8 w-8 sm:h-9 sm:w-9" />
        </span>

        {/* 5. 完整正文（不截断，多行保留，长串可换行，超高时由弹层内部滚动） */}
        <div className={leaving ? 'mt-5 w-full sm:mt-6' : 'hm-random-body mt-5 w-full sm:mt-6'}>
          <div aria-hidden="true" className="mx-auto mb-5 flex items-center justify-center gap-2">
            <span className="h-px w-10 bg-ink/10" />
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: color.accent }}
            />
            <span className="h-px w-10 bg-ink/10" />
          </div>
          <p
            data-random-content=""
            className="whitespace-pre-wrap break-words text-left text-[15px] leading-[1.95] text-ink/90 [overflow-wrap:anywhere] sm:text-base"
          >
            {moment.content}
          </p>
        </div>

        {/* 6. 对应颜色名称和装饰名称 */}
        <div className="mt-6 flex w-full items-center justify-center gap-2 border-t border-ink/8 pt-4 text-[11px] tracking-wide text-ink-soft sm:mt-7 sm:text-xs">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: color.accent }}
          />
          <span data-random-meta="">
            {color.label} · {motif.label}
          </span>
        </div>
      </div>
    </article>
  )
}

/* 「随机回顾」弹层：从当前过滤结果中随机抽一张旧纸条，像从玻璃罐里取出回忆。
   - 只读取页面传入的 candidates，不调用任何写入接口，也不重新查询 IndexedDB；
   - 当前记录失效（不在最新候选集合中）时自动重新抽取，无候选时展示空状态并允许关闭；
   - 关闭不需要确认，关闭后焦点回到打开它的 Hero 按钮。 */
export default function RandomMomentDialog({
  candidates,
  returnFocusTo,
  onClose,
}: RandomMomentDialogProps) {
  const [draw, setDraw] = useState<DrawState>(() => {
    const first = pickRandomMoment(candidates)
    return { id: first?.id ?? null, key: 0 }
  })
  const [outgoing, setOutgoing] = useState<OutgoingPaper | null>(null)
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)
  const [visibleViewport, setVisibleViewport] = useState<{
    height: number
    offsetTop: number
  } | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const pointerDownOnOverlayRef = useRef(false)
  const announcementKeyRef = useRef(0)

  const currentMoment =
    draw.id === null ? null : (candidates.find((moment) => moment.id === draw.id) ?? null)

  // 跟随可视视口（软键盘弹出、小屏横屏）：弹层始终完整落在可见区域内，超高时内部滚动。
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return

    const update = () => {
      setVisibleViewport({ height: viewport.height, offsetTop: viewport.offsetTop })
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  // 锁定背景滚动并让背景不可交互；关闭时恢复样式与滚动位置，再把焦点还给打开随机回顾的 Hero 按钮。
  useEffect(() => {
    const root = document.getElementById('root')
    const { body, documentElement } = document
    const previousOverflow = body.style.overflow
    const previousPaddingRight = body.style.paddingRight
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth

    body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`
    root?.setAttribute('inert', '')

    return () => {
      body.style.overflow = previousOverflow
      body.style.paddingRight = previousPaddingRight
      root?.removeAttribute('inert')

      const fallback = document.querySelector<HTMLElement>('[data-moment-random-trigger="hero"]')
      const target = returnFocusTo?.isConnected ? returnFocusTo : fallback
      target?.focus({ preventScroll: true })
    }
  }, [returnFocusTo])

  // 打开时把焦点移入弹层（不触发页面滚动）。
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [])

  // 弹层打开期间候选集合变化：当前记录仍有效就保持不动（内容取最新记录），
  // 已失效或尚无可显示记录时从最新候选安全重抽；彻底没有候选则回到空状态。
  useEffect(() => {
    if (draw.id !== null && candidates.some((moment) => moment.id === draw.id)) return
    const next = pickRandomMoment(candidates)
    if ((next?.id ?? null) === draw.id) return

    setDraw((previous) => ({ id: next?.id ?? null, key: previous.key + 1 }))
    if (next) {
      announcementKeyRef.current += 1
      setAnnouncement({ key: announcementKeyRef.current, text: buildAnnouncement(next) })
    } else {
      setAnnouncement(null)
    }
  }, [candidates, draw.id])

  // 淡出的旧纸条只保留一小会儿，随后从 DOM 移除。
  useEffect(() => {
    if (!outgoing) return
    const timer = window.setTimeout(() => setOutgoing(null), LEAVING_DURATION)
    return () => window.clearTimeout(timer)
  }, [outgoing])

  const handleRedraw = () => {
    if (candidates.length === 0) return
    const next = pickRandomMoment(candidates, draw.id)
    if (!next) return

    // 正常动效下让上一张纸条叠在上方轻轻淡出；减少动态效果时直接即时替换。
    if (currentMoment && !prefersReducedMotion()) {
      setOutgoing({ moment: currentMoment, key: draw.key })
    }
    setDraw((previous) => ({ id: next.id, key: previous.key + 1 }))
    announcementKeyRef.current += 1
    setAnnouncement({ key: announcementKeyRef.current, text: buildAnnouncement(next) })
  }

  const handleOverlayMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    pointerDownOnOverlayRef.current = event.target === event.currentTarget
  }

  const handleOverlayClick = (event: MouseEvent<HTMLDivElement>) => {
    const startedOnOverlay = pointerDownOnOverlayRef.current
    pointerDownOnOverlayRef.current = false
    if (startedOnOverlay && event.target === event.currentTarget) onClose()
  }

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key !== 'Tab') return

    const panel = panelRef.current
    if (!panel) return

    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    if (focusable.length === 0) {
      event.preventDefault()
      panel.focus()
      return
    }

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const active = document.activeElement
    const isAtBoundary = active === panel || !panel.contains(active)

    if (event.shiftKey) {
      if (active === first || isAtBoundary) {
        event.preventDefault()
        last.focus()
      }
    } else if (active === last || isAtBoundary) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      data-moment-dialog-backdrop=""
      className="hm-dialog-backdrop fixed inset-x-0 top-0 z-50 flex h-dvh items-end justify-center bg-ink/30 backdrop-blur-[3px] sm:items-center sm:p-6"
      style={
        visibleViewport
          ? { height: `${visibleViewport.height}px`, top: `${visibleViewport.offsetTop}px` }
          : undefined
      }
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        aria-describedby={DESCRIPTION_ID}
        data-moment-random-dialog=""
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className="hm-dialog-panel relative flex max-h-[calc(100%-0.5rem)] w-full max-w-[620px] flex-col overflow-hidden rounded-t-[30px] border border-white/80 bg-cream text-ink shadow-[0_40px_90px_-30px_rgba(91,85,99,0.5)] outline-none sm:max-h-full sm:rounded-[34px]"
      >
        <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pb-5 sm:pt-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-blush/50 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 top-0 h-32 w-32 rounded-full bg-lilac/35 blur-2xl"
          />
          <div className="relative">
            <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
              快乐收藏 · 随机回顾
            </p>
            <h2
              id={TITLE_ID}
              className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
            >
              今天，想起哪一件小快乐？
            </h2>
            <p
              id={DESCRIPTION_ID}
              className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft"
            >
              从你收藏的时光里，重新遇见一个美好瞬间。
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭随机回顾弹层"
            title="关闭"
            className={closeButtonClass}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="m4 4 8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div
          data-random-stage=""
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-8 sm:pb-7"
        >
          <div className="relative mx-auto w-full max-w-[500px] pt-2 sm:pt-3">
            {currentMoment ? (
              <>
                <ArchivePaper key={`current-${draw.key}`} moment={currentMoment} />
                {outgoing && (
                  <div
                    key={`outgoing-${draw.key}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-2 sm:top-3"
                  >
                    <ArchivePaper moment={outgoing.moment} leaving />
                  </div>
                )}
              </>
            ) : (
              <div
                data-random-empty=""
                className="flex min-h-[260px] flex-col items-center justify-center rounded-[28px] border border-white/80 bg-white/45 px-6 py-10 text-center sm:min-h-[300px]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-white/75 text-ink-soft/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
                >
                  <Star className="h-6 w-6" />
                </span>
                <p className="mt-4 text-[15px] font-medium text-ink sm:text-base">
                  此刻没有可以回顾的纸条。
                </p>
                <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ink-soft">
                  可以关掉这里，回到收藏里再看看吧。
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="relative border-t border-ink/8 bg-cream/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6 sm:pt-5">
          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              data-random-close=""
              onClick={onClose}
              className={momentSecondaryButtonClass}
            >
              收好这份回忆
            </button>
            <button
              type="button"
              data-random-redraw=""
              onClick={handleRedraw}
              disabled={!currentMoment}
              className={momentPrimaryButtonClass}
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                <path
                  d="M13.2 8a5.2 5.2 0 1 1-1.6-3.7M13.2 2.8v2.6h-2.6"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              再抽一张
            </button>
          </div>
        </div>

        {/* 每次重新抽取后播报新纸条的日期与正文；首次打开由对话框标题与描述承担。 */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement && (
            <span key={announcement.key} data-random-announcement="">
              {announcement.text}
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
