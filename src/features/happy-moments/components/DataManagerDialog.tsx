import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Star } from '../../../components/decor/Decor'
import type { ExportMomentBackupResult } from '../backupFile'
import { exportMomentBackupFile } from '../backupFile'
import { MomentStorageError } from '../repository'
import { momentPrimaryButtonClass, momentSecondaryButtonClass } from './dialogStyles'

interface DataManagerDialogProps {
  /* 打开数据管理的「数据管理」按钮；弹层关闭后把焦点还给它。 */
  returnFocusTo: HTMLElement | null
  onClose: () => void
  /* 用户选择「导入备份」时由页面关闭本弹层并打开独立的导入弹层。 */
  onImportRequest: () => void
}

const TITLE_ID = 'backup-manager-title'
const DESCRIPTION_ID = 'backup-manager-description'
const EXPORT_FALLBACK_MESSAGE = '导出备份失败，请稍后再试。'
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const closeButtonClass =
  'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white/70 text-ink-soft transition-[background-color,border-color,color,transform] duration-200 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:active:scale-95 motion-reduce:transition-none'

/* 「数据管理」弹层：只提供两个入口——导出备份与导入备份。
   - 导出在弹层内完成并提示文件名；失败时就地说明，不关闭弹层。
   - 导入会切换到独立的导入弹层，先校验与预览，确认后才写入。 */
export default function DataManagerDialog({
  returnFocusTo,
  onClose,
  onImportRequest,
}: DataManagerDialogProps) {
  const [exporting, setExporting] = useState(false)
  const [exportResult, setExportResult] = useState<ExportMomentBackupResult | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [visibleViewport, setVisibleViewport] = useState<{
    height: number
    offsetTop: number
  } | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const exportingRef = useRef(false)
  const aliveRef = useRef(true)
  const pointerDownOnOverlayRef = useRef(false)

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

  // 锁定背景滚动并让背景不可交互；关闭时恢复样式与滚动位置，再把焦点还给「数据管理」按钮。
  useEffect(() => {
    aliveRef.current = true
    const root = document.getElementById('root')
    const { body, documentElement } = document
    const previousOverflow = body.style.overflow
    const previousPaddingRight = body.style.paddingRight
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth

    body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`
    root?.setAttribute('inert', '')

    return () => {
      aliveRef.current = false
      body.style.overflow = previousOverflow
      body.style.paddingRight = previousPaddingRight
      root?.removeAttribute('inert')

      const fallback = document.querySelector<HTMLElement>('[data-moments-data-manager-trigger]')
      const target = returnFocusTo?.isConnected ? returnFocusTo : fallback
      target?.focus({ preventScroll: true })
    }
  }, [returnFocusTo])

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [])

  const handleCloseRequest = () => {
    if (exportingRef.current) return
    onClose()
  }

  const handleExport = async () => {
    if (exportingRef.current) return

    exportingRef.current = true
    setExporting(true)
    setExportError(null)
    setExportResult(null)

    try {
      const result = await exportMomentBackupFile()
      if (!aliveRef.current) return
      setExportResult(result)
    } catch (error) {
      if (!aliveRef.current) return
      setExportError(
        error instanceof MomentStorageError ? error.message : EXPORT_FALLBACK_MESSAGE,
      )
    } finally {
      exportingRef.current = false
      if (aliveRef.current) setExporting(false)
    }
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
      handleCloseRequest()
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
      data-backup-manager-backdrop=""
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
        data-backup-manager-dialog=""
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className="hm-dialog-panel relative flex max-h-[calc(100%-0.5rem)] w-full max-w-[600px] flex-col overflow-hidden rounded-t-[30px] border border-white/80 bg-cream text-ink shadow-[0_40px_90px_-30px_rgba(91,85,99,0.5)] outline-none sm:max-h-full sm:rounded-[34px]"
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
              快乐收藏 · 数据管理
            </p>
            <h2
              id={TITLE_ID}
              className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
            >
              把快乐好好收着
            </h2>
            <p
              id={DESCRIPTION_ID}
              className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft"
            >
              备份只留在这台设备上：可以导出成文件，也可以在需要时带回来。
            </p>
          </div>

          <button
            type="button"
            onClick={handleCloseRequest}
            disabled={exporting}
            aria-label="关闭数据管理弹层"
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
          <div className="space-y-3">
            {/* 导出备份 */}
            <section
              data-backup-export-section=""
              aria-labelledby="backup-export-heading"
              className="rounded-[24px] border border-white/80 bg-white/55 p-4 shadow-[0_16px_40px_-34px_rgba(91,85,99,0.42)] sm:p-5"
            >
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blush/70 text-[#8d4f47] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]"
                >
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none">
                    <path
                      d="M10 3.4v8.4M6.6 8.6 10 12l3.4-3.4M4 13.6v1.6a1.4 1.4 0 0 0 1.4 1.4h9.2a1.4 1.4 0 0 0 1.4-1.4v-1.6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <h3
                    id="backup-export-heading"
                    className="text-[15px] font-medium tracking-tight text-ink sm:text-base"
                  >
                    导出备份
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-soft sm:text-sm">
                    把现在的全部快乐记录保存成一个 JSON 文件，方便自己留存。
                  </p>
                  <div className="mt-3">
                    <button
                      type="button"
                      data-backup-export-button=""
                      onClick={handleExport}
                      disabled={exporting}
                      aria-busy={exporting}
                      className={momentPrimaryButtonClass}
                    >
                      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                        <path
                          d="M8 2.8v6.6M5.3 6.8 8 9.5l2.7-2.7M3.4 11.2v1.2c0 .6.5 1.1 1.1 1.1h7c.6 0 1.1-.5 1.1-1.1v-1.2"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {exporting ? '正在整理备份……' : '导出备份'}
                    </button>
                  </div>

                  {exportResult && (
                    <p
                      role="status"
                      data-backup-export-status=""
                      className="mt-3 flex items-start gap-2 rounded-2xl border border-mint-deep/60 bg-mint/55 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink/85"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#3a7f5d]"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
                        <path
                          d="m5.2 8.2 1.9 1.9 3.7-3.9"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="min-w-0">
                        备份文件已下载：
                        <span className="break-all font-medium text-ink">
                          {exportResult.fileName}
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-soft">
                          共 {exportResult.count} 件快乐，收好后想回来时再用它导入。
                        </span>
                      </span>
                    </p>
                  )}

                  {exportError && (
                    <p
                      role="alert"
                      data-backup-export-error=""
                      className="mt-3 flex items-start gap-2 rounded-2xl border border-blush-deep/80 bg-blush/55 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#8d4f47]"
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
                      <span className="min-w-0">
                        {exportError}
                        <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                          收藏里的记录没有受到影响，可以稍后再试一次。
                        </span>
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* 导入备份 */}
            <section
              data-backup-import-section=""
              aria-labelledby="backup-import-heading"
              className="rounded-[24px] border border-white/80 bg-white/55 p-4 shadow-[0_16px_40px_-34px_rgba(91,85,99,0.42)] sm:p-5"
            >
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lilac/65 text-[#6c52a6] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]"
                >
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none">
                    <path
                      d="M10 11.4V3M6.6 6.4 10 3l3.4 3.4M4 13.6v1.6a1.4 1.4 0 0 0 1.4 1.4h9.2a1.4 1.4 0 0 0 1.4-1.4v-1.6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <h3
                    id="backup-import-heading"
                    className="text-[15px] font-medium tracking-tight text-ink sm:text-base"
                  >
                    导入备份
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-soft sm:text-sm">
                    选择之前导出的 JSON 备份，先检查内容，再确认导入。已有的记录不会被覆盖。
                  </p>
                  <div className="mt-3">
                    <button
                      type="button"
                      data-backup-import-button=""
                      onClick={onImportRequest}
                      disabled={exporting}
                      aria-haspopup="dialog"
                      className={momentSecondaryButtonClass}
                    >
                      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                        <path
                          d="M8 8.6V2.4M5.5 4.7 8 2.2l2.5 2.5M3.2 10v1.8c0 .6.5 1.1 1.1 1.1h7.4c.6 0 1.1-.5 1.1-1.1V10"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      导入备份
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <p className="mt-4 flex items-start gap-2 px-1 text-xs leading-relaxed text-ink-soft">
            <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lilac-deep" />
            <span>备份文件只在这台设备上读取和保存，不会上传到任何地方。</span>
          </p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
