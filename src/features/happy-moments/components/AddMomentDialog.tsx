import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Star } from '../../../components/decor/Decor'
import { MomentStorageError, createMoment } from '../repository'
import {
  DEFAULT_MOMENT_COLOR,
  DEFAULT_MOMENT_MOTIF,
  MOMENT_CONTENT_MAX_LENGTH,
  MomentValidationError,
  normalizeMomentContent,
  type Moment,
  type MomentColor,
  type MomentMotif as MomentMotifId,
} from '../types'
import {
  momentPrimaryButtonClass,
  momentSecondaryButtonClass,
} from './dialogStyles'
import MomentFormFields from './MomentFormFields'

interface AddMomentDialogProps {
  /* 打开弹层的按钮；保存成功导致原按钮卸载时，焦点改由首页主按钮兜底。 */
  returnFocusTo: HTMLElement | null
  onClose: () => void
  onCreated: (moment: Moment) => void
}

const TITLE_ID = 'add-moment-title'
const DESCRIPTION_ID = 'add-moment-description'
const CONFIRM_TITLE_ID = 'add-moment-confirm-title'
const CONFIRM_DESCRIPTION_ID = 'add-moment-confirm-description'
const SAVE_FALLBACK_MESSAGE = '保存快乐记录失败，请稍后再试。'
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/* 「收藏一件小快乐」新增弹层：
   - 桌面端左表单右实时预览，移动端单栏、预览在表单下方；
   - 校验复用 P0 的 normalizeMomentContent / countMomentContentLength；
   - 写入只通过 P0 的 createMoment()，保存失败时保留全部输入；
   - 有未保存内容时关闭（按钮 / Escape / 遮罩）先进入弹层内的轻量确认。 */
export default function AddMomentDialog({
  returnFocusTo,
  onClose,
  onCreated,
}: AddMomentDialogProps) {
  const [content, setContent] = useState('')
  const [color, setColor] = useState<MomentColor>(DEFAULT_MOMENT_COLOR)
  const [motif, setMotif] = useState<MomentMotifId>(DEFAULT_MOMENT_MOTIF)
  const [contentError, setContentError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmingClose, setConfirmingClose] = useState(false)
  const [previewTime] = useState(() => Date.now())
  const [visibleViewport, setVisibleViewport] = useState<{
    height: number
    offsetTop: number
  } | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const continueButtonRef = useRef<HTMLButtonElement>(null)
  const savingRef = useRef(false)
  const pointerDownOnOverlayRef = useRef(false)
  const restoreFocusRef = useRef(false)

  const trimmedContent = content.trim()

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

  // 锁定背景滚动并让背景不可交互；关闭时恢复样式，再把焦点还给触发按钮。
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

      const fallback = document.querySelector<HTMLElement>('[data-moment-create-trigger="hero"]')
      const target = returnFocusTo?.isConnected ? returnFocusTo : fallback
      target?.focus({ preventScroll: true })

      // 从空状态按钮打开并新增成功时，列表出现后空状态按钮会被卸载，焦点会随之掉回 body。
      // 短暂观察这次卸载，若焦点因此丢失，就交给首页主按钮兜底。
      if (target && target !== fallback) {
        let timer = 0
        const observer = new MutationObserver(() => {
          if (target.isConnected) return
          observer.disconnect()
          window.clearTimeout(timer)
          if (!document.activeElement || document.activeElement === document.body) {
            fallback?.focus({ preventScroll: true })
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
        timer = window.setTimeout(() => observer.disconnect(), 2500)
      }
    }
  }, [returnFocusTo])

  // 打开弹层后把焦点放进输入区域。
  useEffect(() => {
    textareaRef.current?.focus({ preventScroll: true })
  }, [])

  // 关闭确认出现时聚焦「继续写」（最安全的默认选择）；选择继续写后回到输入框。
  useEffect(() => {
    if (confirmingClose) {
      continueButtonRef.current?.focus()
      return
    }
    if (restoreFocusRef.current) {
      restoreFocusRef.current = false
      textareaRef.current?.focus({ preventScroll: true })
    }
  }, [confirmingClose])

  const requestClose = () => {
    if (savingRef.current) return
    if (trimmedContent.length > 0) {
      setConfirmingClose(true)
      return
    }
    onClose()
  }

  const handleContinueWriting = () => {
    restoreFocusRef.current = true
    setConfirmingClose(false)
  }

  // 只有按下与抬起都发生在遮罩本身时才视为点击遮罩，避免在输入框里拖选文字时误触关闭。
  const handleOverlayMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    pointerDownOnOverlayRef.current = event.target === event.currentTarget
  }

  const handleOverlayClick = (event: MouseEvent<HTMLDivElement>) => {
    const startedOnOverlay = pointerDownOnOverlayRef.current
    pointerDownOnOverlayRef.current = false
    if (startedOnOverlay && event.target === event.currentTarget) requestClose()
  }

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (confirmingClose) {
        handleContinueWriting()
        return
      }
      requestClose()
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

  const handleContentChange = (value: string) => {
    setContent(value)
    setContentError(null)
    setSaveError(null)
  }

  const handleColorChange = (next: MomentColor) => {
    setColor(next)
    setSaveError(null)
  }

  const handleMotifChange = (next: MomentMotifId) => {
    setMotif(next)
    setSaveError(null)
  }

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return

    let normalized: string
    try {
      normalized = normalizeMomentContent(content)
    } catch (error) {
      setContentError(
        error instanceof MomentValidationError
          ? error.message
          : `快乐内容最多 ${MOMENT_CONTENT_MAX_LENGTH} 个字。`,
      )
      setSaveError(null)
      textareaRef.current?.focus({ preventScroll: true })
      return
    }

    savingRef.current = true
    setSaving(true)
    setContentError(null)
    setSaveError(null)

    try {
      const created = await createMoment({ content: normalized, color, motif })
      savingRef.current = false
      setSaving(false)
      onCreated(created)
    } catch (error) {
      savingRef.current = false
      setSaving(false)
      if (error instanceof MomentValidationError) {
        setContentError(error.message)
        textareaRef.current?.focus({ preventScroll: true })
        return
      }
      setSaveError(error instanceof MomentStorageError ? error.message : SAVE_FALLBACK_MESSAGE)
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
        aria-labelledby={confirmingClose ? CONFIRM_TITLE_ID : TITLE_ID}
        aria-describedby={confirmingClose ? CONFIRM_DESCRIPTION_ID : DESCRIPTION_ID}
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className="hm-dialog-panel relative flex max-h-[calc(100%-0.5rem)] w-full max-w-[940px] flex-col overflow-hidden rounded-t-[30px] border border-white/80 bg-cream text-ink shadow-[0_40px_90px_-30px_rgba(91,85,99,0.5)] outline-none sm:max-h-full sm:rounded-[34px]"
      >
        {confirmingClose ? (
          <div className="relative flex flex-col items-center px-6 py-10 text-center sm:px-10 sm:py-14">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute left-1/2 top-0 h-44 w-44 -translate-x-1/2 rounded-full bg-blush/45 blur-3xl" />
              <div className="absolute bottom-0 right-8 h-32 w-32 rounded-full bg-lilac/45 blur-3xl" />
            </div>

            <div className="relative">
              <div aria-hidden="true" className="relative mx-auto mb-6 h-20 w-24">
                <span className="absolute left-2 top-2 h-14 w-14 -rotate-6 rounded-2xl bg-blush/85" />
                <span className="absolute right-2 top-3 h-14 w-14 rotate-6 rounded-2xl bg-lilac/85" />
                <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border border-white/90 bg-white/95 shadow-[0_12px_26px_-16px_rgba(91,85,99,0.35)]">
                  <Star className="h-5 w-5 text-lilac-deep" />
                </span>
              </div>

              <h2
                id={CONFIRM_TITLE_ID}
                className="text-xl font-medium tracking-tight text-ink sm:text-2xl"
              >
                要先放下这件小快乐吗？
              </h2>
              <p
                id={CONFIRM_DESCRIPTION_ID}
                className="mx-auto mt-2.5 max-w-sm text-sm leading-relaxed text-ink-soft"
              >
                写下的话还没有收藏，关闭后就不会留下来了。
              </p>

              <div className="mt-7 flex flex-col-reverse items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
                <button type="button" onClick={onClose} className={momentSecondaryButtonClass}>
                  放下并关闭
                </button>
                <button
                  ref={continueButtonRef}
                  type="button"
                  onClick={handleContinueWriting}
                  className={momentPrimaryButtonClass}
                >
                  继续写
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pb-5 sm:pt-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-blush/50 blur-2xl"
              />
              <div className="relative">
                <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
                  快乐收藏 · 新纸条
                </p>
                <h2
                  id={TITLE_ID}
                  className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
                >
                  收藏一件小快乐
                </h2>
                <p
                  id={DESCRIPTION_ID}
                  className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft"
                >
                  不需要多么特别，只要它让你觉得开心。
                </p>
              </div>

              <button
                type="button"
                onClick={requestClose}
                aria-label="关闭新增弹层"
                title="关闭"
                className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white/70 text-ink-soft transition-[background-color,border-color,color,transform] duration-200 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:active:scale-95 motion-reduce:transition-none"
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

            <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-8 sm:pb-7">
                <MomentFormFields
                  content={content}
                  onContentChange={handleContentChange}
                  color={color}
                  onColorChange={handleColorChange}
                  motif={motif}
                  onMotifChange={handleMotifChange}
                  contentError={contentError}
                  textareaRef={textareaRef}
                  onTextareaKeyDown={handleTextareaKeyDown}
                  previewTime={previewTime}
                />
              </div>

              <div className="relative border-t border-ink/8 bg-cream/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6 sm:pt-5">
                {saveError && (
                  <div
                    role="alert"
                    className="mb-3 flex items-start gap-2.5 rounded-2xl border border-blush-deep/80 bg-blush/55 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#8d4f47]"
                  >
                    <svg
                      viewBox="0 0 16 16"
                      className="mt-0.5 h-4 w-4 shrink-0"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
                      <path
                        d="M8 4.8v3.8M8 11v.2"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    <p className="min-w-0">
                      <span className="font-medium">{saveError}</span>
                      <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                        写下的内容都还在，可以直接再试一次。
                      </span>
                    </p>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={requestClose}
                    disabled={saving}
                    className={momentSecondaryButtonClass}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    aria-busy={saving}
                    className={momentPrimaryButtonClass}
                  >
                    <Star className="h-3.5 w-3.5 text-blush" />
                    {saving ? '正在收藏……' : '收藏这份快乐'}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
