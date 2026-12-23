import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Star } from '../../../components/decor/Decor'
import { formatMomentDateLabel, formatMomentDateTime } from '../date'
import {
  MomentNotFoundError,
  MomentStorageError,
  deleteMoment,
  updateMoment,
} from '../repository'
import {
  MOMENT_COLORS,
  MOMENT_CONTENT_MAX_LENGTH,
  MOMENT_MOTIFS,
  MomentValidationError,
  normalizeMomentContent,
  type Moment,
  type MomentColor,
  type MomentMotif as MomentMotifId,
} from '../types'
import {
  momentPrimaryButtonClass,
  momentSecondaryButtonClass,
  momentSolidDangerButtonClass,
  momentSubtleDangerButtonClass,
} from './dialogStyles'
import MomentFormFields from './MomentFormFields'
import MomentMotif from './MomentMotif'

type DetailMode = 'view' | 'edit' | 'confirmDelete' | 'confirmDiscard'
type DiscardIntent = 'cancel' | 'close'

interface MomentDetailDialogProps {
  moment: Moment
  /* 打开详情的卡片；卡片仍在时焦点回到原处，已删除时改由首页新增按钮兜底。 */
  returnFocusTo: HTMLElement | null
  onClose: () => void
  onUpdated: (moment: Moment) => void
  onDeleted: (momentId: string) => void
}

const TITLE_ID = 'moment-detail-title'
const DESCRIPTION_ID = 'moment-detail-description'
const UPDATE_FALLBACK_MESSAGE = '保存修改失败，请稍后再试。'
const DELETE_FALLBACK_MESSAGE = '删除快乐记录失败，请稍后再试。'
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const closeButtonClass =
  'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white/70 text-ink-soft transition-[background-color,border-color,color,transform] duration-200 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:active:scale-95 motion-reduce:transition-none'

interface ConfirmPanelProps {
  title: string
  description: string
  error?: string | null
  children: ReactNode
}

/* 二次确认（删除 / 放弃修改）共用的居中版式，延续 P2 新增确认的视觉与滚动处理。 */
function ConfirmPanel({ title, description, error, children }: ConfirmPanelProps) {
  return (
    <div className="relative flex min-h-0 flex-col items-center overflow-y-auto overscroll-contain px-6 py-10 text-center sm:px-10 sm:py-14">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-0 h-44 w-44 -translate-x-1/2 rounded-full bg-blush/45 blur-3xl" />
        <div className="absolute bottom-0 right-8 h-32 w-32 rounded-full bg-lilac/45 blur-3xl" />
      </div>

      <div className="relative w-full">
        <div aria-hidden="true" className="relative mx-auto mb-6 h-20 w-24">
          <span className="absolute left-2 top-2 h-14 w-14 -rotate-6 rounded-2xl bg-blush/85" />
          <span className="absolute right-2 top-3 h-14 w-14 rotate-6 rounded-2xl bg-lilac/85" />
          <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border border-white/90 bg-white/95 shadow-[0_12px_26px_-16px_rgba(91,85,99,0.35)]">
            <Star className="h-5 w-5 text-lilac-deep" />
          </span>
        </div>

        <h2 id={TITLE_ID} className="text-xl font-medium tracking-tight text-ink sm:text-2xl">
          {title}
        </h2>
        <p
          id={DESCRIPTION_ID}
          className="mx-auto mt-2.5 max-w-sm text-sm leading-relaxed text-ink-soft"
        >
          {description}
        </p>

        {error && (
          <div
            role="alert"
            className="mx-auto mt-5 flex max-w-sm items-start gap-2.5 rounded-2xl border border-blush-deep/80 bg-blush/55 px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-[#8d4f47]"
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
            <p className="min-w-0">{error}</p>
          </div>
        )}

        <div className="mt-7 flex flex-col-reverse items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
          {children}
        </div>
      </div>
    </div>
  )
}

/* 「快乐收藏」详情弹层：查看 → 编辑 / 删除二次确认，全部在同一个弹层内完成。
   - 编辑复用 MomentFormFields（与新增弹层同一套表单与实时预览），保存只调用 updateMoment()；
   - 删除必须先经过二次确认，只有「确认删除」才调用 deleteMoment()；
   - 编辑有未保存改动时，取消 / Escape 回到查看、关闭按钮 / 遮罩关闭都会先做轻量确认。 */
export default function MomentDetailDialog({
  moment,
  returnFocusTo,
  onClose,
  onUpdated,
  onDeleted,
}: MomentDetailDialogProps) {
  const [mode, setMode] = useState<DetailMode>('view')
  const [discardIntent, setDiscardIntent] = useState<DiscardIntent>('cancel')
  const [draftContent, setDraftContent] = useState(moment.content)
  const [draftColor, setDraftColor] = useState<MomentColor>(moment.color)
  const [draftMotif, setDraftMotif] = useState<MomentMotifId>(moment.motif)
  const [contentError, setContentError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [visibleViewport, setVisibleViewport] = useState<{
    height: number
    offsetTop: number
  } | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const deleteButtonRef = useRef<HTMLButtonElement>(null)
  const keepButtonRef = useRef<HTMLButtonElement>(null)
  const confirmDeleteButtonRef = useRef<HTMLButtonElement>(null)
  const continueEditRef = useRef<HTMLButtonElement>(null)
  const savingRef = useRef(false)
  const deletingRef = useRef(false)
  const pointerDownOnOverlayRef = useRef(false)
  const previousModeRef = useRef<DetailMode | null>(null)

  const colorOption = MOMENT_COLORS.find((option) => option.id === moment.color) ?? MOMENT_COLORS[0]
  const motifOption = MOMENT_MOTIFS.find((option) => option.id === moment.motif) ?? MOMENT_MOTIFS[0]
  const isEdited = moment.updatedAt > moment.createdAt
  const isDirty =
    draftContent.trim() !== moment.content ||
    draftColor !== moment.color ||
    draftMotif !== moment.motif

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

  // 锁定背景滚动并让背景不可交互；关闭时恢复样式，再把焦点还给触发卡片（已删除则兜底到首页新增按钮）。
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
    }
  }, [returnFocusTo])

  // 按模式流转安置焦点：打开时聚焦弹层，进入编辑聚焦输入框，进入确认聚焦安全按钮。
  // 开发态 StrictMode 会重放 effect：此时模式未变，但焦点可能已被上一轮清理还给触发卡片（且随 #root inert 落回 body）；
  // 若焦点不在弹层内就重新聚焦弹层，保证键盘 Escape / Tab 始终作用在弹层上。
  useEffect(() => {
    const previous = previousModeRef.current
    previousModeRef.current = mode
    if (previous === null || previous === mode) {
      const panel = panelRef.current
      if (panel && !panel.contains(document.activeElement)) {
        panel.focus({ preventScroll: true })
      }
      return
    }

    if (mode === 'edit') {
      textareaRef.current?.focus({ preventScroll: true })
      return
    }
    if (mode === 'confirmDelete') {
      keepButtonRef.current?.focus({ preventScroll: true })
      return
    }
    if (mode === 'confirmDiscard') {
      continueEditRef.current?.focus({ preventScroll: true })
      return
    }
    if (previous === 'confirmDelete') {
      deleteButtonRef.current?.focus({ preventScroll: true })
      return
    }
    editButtonRef.current?.focus({ preventScroll: true })
  }, [mode])

  const resetErrors = () => {
    setContentError(null)
    setActionError(null)
  }

  const handleEnterEdit = () => {
    setDraftContent(moment.content)
    setDraftColor(moment.color)
    setDraftMotif(moment.motif)
    resetErrors()
    setMode('edit')
  }

  // 「取消修改」按钮与编辑态 Escape：无改动直接回详情，有改动先确认。
  const handleCancelEditRequest = () => {
    if (savingRef.current) return
    if (isDirty) {
      setDiscardIntent('cancel')
      setActionError(null)
      setMode('confirmDiscard')
      return
    }
    resetErrors()
    setMode('view')
  }

  const handleContinueEdit = () => {
    if (savingRef.current) return
    setMode('edit')
  }

  const handleDiscardChanges = () => {
    if (savingRef.current) return
    resetErrors()
    if (discardIntent === 'close') {
      onClose()
      return
    }
    setMode('view')
  }

  // 关闭按钮 / 遮罩 / 查看态 Escape 的统一入口，按当前模式做安全分流。
  const handleCloseRequest = () => {
    if (savingRef.current || deletingRef.current) return
    if (mode === 'edit') {
      if (isDirty) {
        setDiscardIntent('close')
        setActionError(null)
        setMode('confirmDiscard')
      } else {
        onClose()
      }
      return
    }
    if (mode === 'confirmDiscard') {
      handleContinueEdit()
      return
    }
    if (mode === 'confirmDelete') {
      handleKeepMoment()
      return
    }
    onClose()
  }

  const handleRequestDelete = () => {
    if (savingRef.current || deletingRef.current) return
    setActionError(null)
    setMode('confirmDelete')
  }

  const handleKeepMoment = () => {
    if (deletingRef.current) return
    setActionError(null)
    setMode('view')
  }

  const handleOverlayMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    pointerDownOnOverlayRef.current = event.target === event.currentTarget
  }

  const handleOverlayClick = (event: MouseEvent<HTMLDivElement>) => {
    const startedOnOverlay = pointerDownOnOverlayRef.current
    pointerDownOnOverlayRef.current = false
    if (startedOnOverlay && event.target === event.currentTarget) handleCloseRequest()
  }

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (savingRef.current || deletingRef.current) return
      if (mode === 'edit') {
        handleCancelEditRequest()
        return
      }
      if (mode === 'confirmDiscard') {
        handleContinueEdit()
        return
      }
      if (mode === 'confirmDelete') {
        handleKeepMoment()
        return
      }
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

  const handleContentChange = (value: string) => {
    setDraftContent(value)
    setContentError(null)
    setActionError(null)
  }

  const handleColorChange = (next: MomentColor) => {
    setDraftColor(next)
    setActionError(null)
  }

  const handleMotifChange = (next: MomentMotifId) => {
    setDraftMotif(next)
    setActionError(null)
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

  const handleEditSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current || deletingRef.current) return

    let normalized: string
    try {
      normalized = normalizeMomentContent(draftContent)
    } catch (error) {
      setContentError(
        error instanceof MomentValidationError
          ? error.message
          : `快乐内容最多 ${MOMENT_CONTENT_MAX_LENGTH} 个字。`,
      )
      setActionError(null)
      textareaRef.current?.focus({ preventScroll: true })
      return
    }

    savingRef.current = true
    setSaving(true)
    setContentError(null)
    setActionError(null)

    try {
      const updated = await updateMoment(moment.id, {
        content: normalized,
        color: draftColor,
        motif: draftMotif,
      })
      savingRef.current = false
      setSaving(false)
      setMode('view')
      onUpdated(updated)
    } catch (error) {
      savingRef.current = false
      setSaving(false)
      if (error instanceof MomentValidationError) {
        setContentError(error.message)
        textareaRef.current?.focus({ preventScroll: true })
        return
      }
      if (error instanceof MomentNotFoundError) {
        setActionError('这条快乐记录可能已经被删除了，修改的内容还留在输入框里。')
        return
      }
      setActionError(
        error instanceof MomentStorageError ? error.message : UPDATE_FALLBACK_MESSAGE,
      )
    }
  }

  const handleConfirmDelete = async () => {
    if (deletingRef.current || savingRef.current) return

    deletingRef.current = true
    setDeleting(true)
    setActionError(null)

    try {
      await deleteMoment(moment.id)
      deletingRef.current = false
      setDeleting(false)
      onDeleted(moment.id)
    } catch (error) {
      deletingRef.current = false
      setDeleting(false)
      if (error instanceof MomentStorageError || error instanceof MomentNotFoundError) {
        setActionError(error.message)
      } else {
        setActionError(DELETE_FALLBACK_MESSAGE)
      }
      window.requestAnimationFrame(() => {
        confirmDeleteButtonRef.current?.focus({ preventScroll: true })
      })
    }
  }

  const panelWidthClass = mode === 'edit' ? 'max-w-[940px]' : 'max-w-[600px]'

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
        aria-describedby={mode === 'view' ? undefined : DESCRIPTION_ID}
        data-moment-detail-dialog=""
        data-moment-detail-mode={mode}
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className={[
          'hm-dialog-panel relative flex max-h-[calc(100%-0.5rem)] w-full flex-col overflow-hidden rounded-t-[30px] border border-white/80 bg-cream text-ink shadow-[0_40px_90px_-30px_rgba(91,85,99,0.5)] outline-none sm:max-h-full sm:rounded-[34px]',
          panelWidthClass,
        ].join(' ')}
      >
        {mode === 'confirmDelete' && (
          <ConfirmPanel
            title="要把这份快乐删除吗？"
            description="删除后，这条记录就无法在这里找回了。"
            error={actionError}
          >
            <button
              ref={confirmDeleteButtonRef}
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              aria-busy={deleting}
              className={momentSolidDangerButtonClass}
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                <path
                  d="M3.2 4.6h9.6M6.4 4.6V3.4h3.2v1.2M4.6 4.6l.6 7.6h5.6l.6-7.6M6.8 7v3.2M9.2 7v3.2"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {deleting ? '正在删除……' : '确认删除'}
            </button>
            <button
              ref={keepButtonRef}
              type="button"
              onClick={handleKeepMoment}
              disabled={deleting}
              className={momentPrimaryButtonClass}
            >
              再想一想
            </button>
          </ConfirmPanel>
        )}

        {mode === 'confirmDiscard' && (
          <ConfirmPanel
            title={discardIntent === 'close' ? '要放下这次的修改吗？' : '要放弃这次的修改吗？'}
            description={
              discardIntent === 'close'
                ? '刚才改动的内容还没有保存，关闭后不会留下来。'
                : '刚才改动的内容不会保存，这张纸条会保持原来的样子。'
            }
          >
            <button
              type="button"
              onClick={handleDiscardChanges}
              disabled={saving}
              className={momentSecondaryButtonClass}
            >
              {discardIntent === 'close' ? '放弃并关闭' : '放弃修改'}
            </button>
            <button
              ref={continueEditRef}
              type="button"
              onClick={handleContinueEdit}
              className={momentPrimaryButtonClass}
            >
              继续修改
            </button>
          </ConfirmPanel>
        )}

        {mode === 'edit' && (
          <>
            <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pb-5 sm:pt-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-lilac/45 blur-2xl"
              />
              <div className="relative">
                <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-lilac-ink" />
                  快乐收藏 · 修改纸条
                </p>
                <h2
                  id={TITLE_ID}
                  className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
                >
                  修改这份快乐
                </h2>
                <p
                  id={DESCRIPTION_ID}
                  className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft"
                >
                  把想调整的地方改一改，这份快乐还在原来的日子等你。
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseRequest}
                disabled={saving}
                aria-label="关闭修改弹层"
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

            <form onSubmit={handleEditSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-8 sm:pb-7">
                <MomentFormFields
                  content={draftContent}
                  onContentChange={handleContentChange}
                  color={draftColor}
                  onColorChange={handleColorChange}
                  motif={draftMotif}
                  onMotifChange={handleMotifChange}
                  contentError={contentError}
                  textareaRef={textareaRef}
                  onTextareaKeyDown={handleTextareaKeyDown}
                  previewTime={moment.createdAt}
                  previewCaption="保存后就是这个样子"
                  contentLabel="这一刻有什么值得开心的？"
                />
              </div>

              <div className="relative border-t border-ink/8 bg-cream/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6 sm:pt-5">
                {actionError && (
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
                      <span className="font-medium">{actionError}</span>
                      <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                        修改的内容都还在，没有丢。
                      </span>
                    </p>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={handleCancelEditRequest}
                    disabled={saving}
                    className={momentSecondaryButtonClass}
                  >
                    取消修改
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    aria-busy={saving}
                    className={momentPrimaryButtonClass}
                  >
                    <Star className="h-3.5 w-3.5 text-lilac" />
                    {saving ? '正在保存……' : '保存修改'}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}

        {mode === 'view' && (
          <>
            <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pb-5 sm:pt-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-blush/50 blur-2xl"
              />
              <div className="relative">
                <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
                  快乐收藏 · 一张纸条
                </p>
                <h2
                  id={TITLE_ID}
                  className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
                >
                  这一刻的小快乐
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseRequest}
                aria-label="关闭详情弹层"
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

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-8 sm:pb-7">
              <div className="relative mx-auto w-full max-w-[480px]">
                <article
                  className="relative overflow-hidden rounded-[26px] border border-white/80 p-5 shadow-[0_20px_44px_-28px_rgba(91,85,99,0.42)] sm:p-6"
                  style={{ backgroundColor: colorOption.background }}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]"
                  >
                    <span className="absolute inset-0 bg-gradient-to-br from-white/35 via-white/5 to-transparent" />
                    <span className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/40 blur-2xl" />
                  </span>

                  <span
                    aria-hidden="true"
                    className="absolute -top-2.5 left-1/2 h-5 w-14 -translate-x-1/2 -rotate-2 rounded-[4px] bg-white/55 shadow-[0_2px_6px_rgba(91,85,99,0.08)]"
                  />

                  <div className="relative flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs tracking-wide text-ink/55">
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
                        <path
                          d="M8 4.8V8l2.1 1.4"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {formatMomentDateLabel(moment.createdAt)}
                    </span>

                    <span
                      aria-hidden="true"
                      style={{ color: colorOption.accent }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]"
                    >
                      <MomentMotif motif={moment.motif} className="h-[18px] w-[18px]" />
                    </span>
                  </div>

                  <p
                    data-moment-detail-content=""
                    className="relative mt-4 whitespace-pre-wrap break-words text-[15px] leading-[1.9] text-ink/90 [overflow-wrap:anywhere] sm:text-base"
                  >
                    {moment.content}
                  </p>

                  <div className="relative mt-5 flex items-center gap-2 text-[11px] tracking-wide text-ink-soft">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: colorOption.accent }}
                    />
                    <span>
                      {colorOption.label} · {motifOption.label}
                    </span>
                  </div>
                </article>

                <dl className="mt-5 space-y-2.5 rounded-[22px] border border-white/75 bg-white/55 px-4 py-3.5 text-sm sm:px-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="shrink-0 text-ink-soft">创建时间</dt>
                    <dd className="text-right text-ink/85">
                      <time dateTime={new Date(moment.createdAt).toISOString()}>
                        {formatMomentDateTime(moment.createdAt)}
                      </time>
                    </dd>
                  </div>
                  {isEdited && (
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="shrink-0 text-ink-soft">最近更新</dt>
                      <dd className="text-right text-ink/85">
                        <time dateTime={new Date(moment.updatedAt).toISOString()}>
                          {formatMomentDateTime(moment.updatedAt)}
                        </time>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>

            <div className="relative border-t border-ink/8 bg-cream/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6 sm:pt-5">
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  ref={deleteButtonRef}
                  type="button"
                  onClick={handleRequestDelete}
                  className={momentSubtleDangerButtonClass}
                >
                  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                    <path
                      d="M3.2 4.6h9.6M6.4 4.6V3.4h3.2v1.2M4.6 4.6l.6 7.6h5.6l.6-7.6M6.8 7v3.2M9.2 7v3.2"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  删除
                </button>
                <button
                  ref={editButtonRef}
                  type="button"
                  onClick={handleEnterEdit}
                  className={momentPrimaryButtonClass}
                >
                  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                    <path
                      d="M10.8 3.1l2.1 2.1-6.6 6.6-2.7.6.6-2.7 6.6-6.6ZM9.5 4.4l2.1 2.1"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  编辑
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
