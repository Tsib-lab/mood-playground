import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Star } from '../../../components/decor/Decor'
import {
  BACKUP_RECORD_FIELD_LABELS,
  MOMENT_BACKUP_MAX_FILE_BYTES,
  buildMomentImportPlan,
  parseMomentBackup,
  type BackupRecordIssue,
  type MomentImportResult,
} from '../backup'
import { importBackupMoments } from '../backupRepository'
import { formatMomentDateTime } from '../date'
import { MomentStorageError } from '../repository'
import type { Moment } from '../types'
import { momentPrimaryButtonClass, momentSecondaryButtonClass } from './dialogStyles'

interface ImportBackupDialogProps {
  /* 当前数据库里的全部快乐记录（不受搜索与筛选影响），用于预览重复与可新增数量。 */
  existingMoments: readonly Moment[]
  /* 打开数据管理的「数据管理」按钮；弹层关闭后把焦点还给它。 */
  returnFocusTo: HTMLElement | null
  onClose: () => void
  /* 导入成功（事务已提交）后通知页面重新读取记录并更新玻璃罐统计。 */
  onImported: (result: MomentImportResult) => void
}

type ImportStep = 'select' | 'preview' | 'invalid' | 'importing' | 'result'

interface ValidBackupState {
  moments: Moment[]
  total: number
  exportedAt: string | null
  fileName: string
}

type InvalidState =
  | { kind: 'file'; message: string }
  | {
      kind: 'records'
      total: number
      validCount: number
      invalidCount: number
      issues: BackupRecordIssue[]
    }

const TITLE_ID = 'import-backup-title'
const DESCRIPTION_ID = 'import-backup-description'
const IMPORT_FALLBACK_MESSAGE = '导入备份失败，这次没有写入任何记录。'
const READ_FALLBACK_MESSAGE = '读取备份文件时出了点问题，请重新选择。'
const MAX_VISIBLE_ISSUES = 6
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const closeButtonClass =
  'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white/70 text-ink-soft transition-[background-color,border-color,color,transform] duration-200 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:active:scale-95 motion-reduce:transition-none'

const alertBoxClass =
  'flex items-start gap-2.5 rounded-2xl border border-blush-deep/80 bg-blush/55 px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-[#8d4f47]'

function AlertIcon() {
  return (
    <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 4.8v3.8M8 11v.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/* 「导入备份」弹层：选择文件 → 检查校验 → 预览统计 → 确认导入 → 导入结果。
   - 校验不通过（含任一条无效记录或文件内重复 id）时整份都不写入；
   - 只新增数据库中不存在的 id，重复记录跳过，不覆盖已有记录；
   - 导入与返回结果不重新查询数据库，确认时由数据层在单个事务内再次检查并原子写入。 */
export default function ImportBackupDialog({
  existingMoments,
  returnFocusTo,
  onClose,
  onImported,
}: ImportBackupDialogProps) {
  const [step, setStep] = useState<ImportStep>('select')
  const [reading, setReading] = useState(false)
  const [validBackup, setValidBackup] = useState<ValidBackupState | null>(null)
  const [invalid, setInvalid] = useState<InvalidState | null>(null)
  const [result, setResult] = useState<MomentImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [visibleViewport, setVisibleViewport] = useState<{
    height: number
    offsetTop: number
  } | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importingRef = useRef(false)
  const readingRef = useRef(false)
  const aliveRef = useRef(true)
  const pointerDownOnOverlayRef = useRef(false)

  const existingIds = useMemo(
    () => new Set(existingMoments.map((moment) => moment.id)),
    [existingMoments],
  )
  const plan = useMemo(
    () => (validBackup ? buildMomentImportPlan(validBackup.moments, existingIds) : null),
    [validBackup, existingIds],
  )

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

  // 每次切换步骤都把焦点移到弹层本身，既不自动触发新步骤的主按钮，也让读屏重新读出当前标题。
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [step])

  const handleCloseRequest = () => {
    if (importingRef.current) return
    onClose()
  }

  const handleSelectClick = () => {
    if (readingRef.current || importingRef.current) return
    fileInputRef.current?.click()
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0] ?? null
    // 立即清空，确保重新选择同一个文件时仍然会触发 change。
    input.value = ''
    if (!file || readingRef.current || importingRef.current) return

    readingRef.current = true
    setReading(true)
    setImportError(null)
    setInvalid(null)
    setValidBackup(null)
    setResult(null)

    try {
      if (file.size > MOMENT_BACKUP_MAX_FILE_BYTES) {
        if (!aliveRef.current) return
        setInvalid({
          kind: 'file',
          message: '这个文件太大了，不是有效的备份文件。请确认选择了由 Mood Playground 导出的 JSON 文件。',
        })
        setStep('invalid')
        return
      }

      let text: string
      try {
        text = await file.text()
      } catch {
        if (!aliveRef.current) return
        setInvalid({ kind: 'file', message: '读取文件失败，请重新选择备份文件。' })
        setStep('invalid')
        return
      }

      const parsed = parseMomentBackup(text)
      if (!aliveRef.current) return

      if (parsed.status === 'valid') {
        setValidBackup({
          moments: parsed.moments,
          total: parsed.total,
          exportedAt: parsed.exportedAt,
          fileName: file.name,
        })
        setStep('preview')
        return
      }

      if (parsed.status === 'invalid-records') {
        setInvalid({
          kind: 'records',
          total: parsed.total,
          validCount: parsed.validCount,
          invalidCount: parsed.invalidCount,
          issues: parsed.issues,
        })
        setStep('invalid')
        return
      }

      setInvalid({ kind: 'file', message: parsed.message })
      setStep('invalid')
    } catch {
      if (!aliveRef.current) return
      setInvalid({ kind: 'file', message: READ_FALLBACK_MESSAGE })
      setStep('invalid')
    } finally {
      readingRef.current = false
      if (aliveRef.current) setReading(false)
    }
  }

  // 回到选择步骤：清空上一次的文件与校验结果，可以重新挑选文件；不改动任何数据库内容。
  const handleReselect = () => {
    if (importingRef.current || readingRef.current) return
    setStep('select')
    setValidBackup(null)
    setInvalid(null)
    setResult(null)
    setImportError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleConfirmImport = async () => {
    if (!validBackup || importingRef.current) return
    // 预览之后数据可能发生变化：没有任何可新增记录时不执行无意义的写入。
    if (buildMomentImportPlan(validBackup.moments, existingIds).toAdd.length === 0) return

    importingRef.current = true
    setImportError(null)
    setStep('importing')

    try {
      const imported = await importBackupMoments(validBackup.moments)
      importingRef.current = false
      if (!aliveRef.current) return
      setResult(imported)
      setStep('result')
      onImported(imported)
    } catch (error) {
      importingRef.current = false
      if (!aliveRef.current) return
      setImportError(error instanceof MomentStorageError ? error.message : IMPORT_FALLBACK_MESSAGE)
      setStep('preview')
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

  const addedCount = result?.added.length ?? 0
  const skippedCount = result?.skippedIds.length ?? 0
  const isImporting = step === 'importing'

  const title =
    step === 'select'
      ? '把备份带回来'
      : step === 'preview'
        ? '先看看这份备份'
        : step === 'invalid'
          ? '这份备份还不能导入'
          : step === 'importing'
            ? '正在把快乐收进来'
            : addedCount > 0
              ? '备份导入完成'
              : '没有新增的快乐'

  const description =
    step === 'select'
      ? '选择之前导出的 JSON 备份文件，先检查内容，再决定要不要收进来。'
      : step === 'preview'
        ? '下面是这份备份的检查结果，确认后只会新增收藏里还没有的记录。'
        : step === 'invalid'
          ? '为了不破坏现在的收藏，这份文件里的记录一条也不会写入。'
          : step === 'importing'
            ? '正在把备份里的新记录写进本地收藏，请稍候。'
            : addedCount > 0
              ? `新增了 ${addedCount} 件快乐${skippedCount > 0 ? `，另有 ${skippedCount} 件重复记录已跳过` : ''}。`
              : '备份里的记录都已经存在于收藏里，这次没有写入任何内容。'

  const exportedAtLabel =
    validBackup?.exportedAt && !Number.isNaN(Date.parse(validBackup.exportedAt))
      ? formatMomentDateTime(Date.parse(validBackup.exportedAt))
      : null

  const previewNotice =
    plan === null
      ? ''
      : plan.total === 0
        ? '这份备份是空的，没有可以导入的记录。'
        : plan.toAdd.length === 0
          ? '备份里的记录都已经在收藏里了，没有需要新增的内容。'
          : plan.skippedCount > 0
            ? `有 ${plan.skippedCount} 件重复的记录会跳过，不会覆盖收藏里已有的内容；其余 ${plan.toAdd.length} 件会作为新的快乐加入收藏。`
            : `这 ${plan.toAdd.length} 件快乐会作为新记录加入收藏，原有的记录不会改变。`

  return createPortal(
    <div
      data-backup-import-backdrop=""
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
        data-import-dialog=""
        data-import-step={step}
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
        className="hm-dialog-panel relative flex max-h-[calc(100%-0.5rem)] w-full max-w-[600px] flex-col overflow-hidden rounded-t-[30px] border border-white/80 bg-cream text-ink shadow-[0_40px_90px_-30px_rgba(91,85,99,0.5)] outline-none sm:max-h-full sm:rounded-[34px]"
      >
        <div className="relative flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-8 sm:pb-5 sm:pt-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-lilac/45 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 top-0 h-32 w-32 rounded-full bg-mint/40 blur-2xl"
          />
          <div className="relative min-w-0">
            <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-lilac-ink" />
              快乐收藏 · 导入备份
            </p>
            <h2
              id={TITLE_ID}
              className="mt-2 text-xl font-medium tracking-tight text-ink sm:text-2xl"
            >
              {title}
            </h2>
            <p
              id={DESCRIPTION_ID}
              className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft"
            >
              {description}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCloseRequest}
            disabled={isImporting}
            aria-label="关闭导入备份弹层"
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
          {step === 'select' && (
            <>
              <input
                ref={fileInputRef}
                data-import-file-input=""
                type="file"
                accept=".json,application/json"
                className="hidden"
                tabIndex={-1}
                onChange={handleFileChange}
              />
              <div className="rounded-[26px] border border-dashed border-ink/14 bg-white/50 px-5 py-8 text-center sm:py-10">
                <span
                  aria-hidden="true"
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blush/55 text-[#8d4f47] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]"
                >
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none">
                    <path
                      d="M7 3.8h6.2L17.8 8v10.8a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M13 3.9V8h4.1M9 12.6h5.6M9 15.6h3.6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <p className="mt-3.5 text-sm text-ink sm:text-[15px]">
                  {reading ? '正在检查备份文件……' : '还没有选择备份文件'}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                  支持当前版本导出的 .json 文件，文件只在这台设备上读取。
                </p>
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    data-import-select-button=""
                    onClick={handleSelectClick}
                    disabled={reading}
                    aria-busy={reading}
                    className={momentPrimaryButtonClass}
                  >
                    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                      <path
                        d="M2.8 4.4c0-.6.5-1.1 1.1-1.1h2.4l1.2 1.4h4.6c.6 0 1.1.5 1.1 1.1v5.8c0 .6-.5 1.1-1.1 1.1H3.9c-.6 0-1.1-.5-1.1-1.1V4.4Z"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {reading ? '正在检查……' : '选择 JSON 文件'}
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 'preview' && validBackup && plan && (
            <>
              <div
                data-import-file-summary=""
                className="flex items-start gap-3 rounded-[22px] border border-white/80 bg-white/55 px-4 py-3.5"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-lilac/55 text-[#6c52a6]"
                >
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none">
                    <path
                      d="M6 3.2h5.2L15.2 7v9.2c0 .6-.5 1.1-1.1 1.1H6c-.6 0-1.1-.5-1.1-1.1V4.3c0-.6.5-1.1 1.1-1.1Z"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M11 3.3V7.2h3.9"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="break-all text-[13px] font-medium text-ink sm:text-sm">
                    {validBackup.fileName}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                    已通过检查
                    {exportedAtLabel ? ` · 导出于 ${exportedAtLabel}` : ''}
                  </p>
                </div>
              </div>

              <dl className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div
                  data-import-stat="total"
                  className="rounded-[20px] border border-white/80 bg-white/55 px-3.5 py-3"
                >
                  <dt className="text-xs text-ink-soft">备份记录数</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-ink">
                    {plan.total}
                  </dd>
                </div>
                <div
                  data-import-stat="addable"
                  className="rounded-[20px] border border-lilac-deep/35 bg-lilac/45 px-3.5 py-3"
                >
                  <dt className="text-xs text-ink-soft">可以新增</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-[#5a438f]">
                    {plan.toAdd.length}
                  </dd>
                </div>
                <div
                  data-import-stat="skipped"
                  className="rounded-[20px] border border-white/80 bg-white/55 px-3.5 py-3"
                >
                  <dt className="text-xs text-ink-soft">重复跳过</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-ink">
                    {plan.skippedCount}
                  </dd>
                </div>
                <div
                  data-import-stat="invalid"
                  className="rounded-[20px] border border-white/80 bg-white/55 px-3.5 py-3"
                >
                  <dt className="text-xs text-ink-soft">无效记录</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-ink">
                    {plan.invalidCount}
                  </dd>
                </div>
              </dl>

              <p
                data-import-notice=""
                className={[
                  'mt-3.5 flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed',
                  plan.toAdd.length === 0
                    ? 'border border-lilac-deep/40 bg-lilac/40 text-ink/85'
                    : 'border border-white/80 bg-white/50 text-ink-soft',
                ].join(' ')}
              >
                <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lilac-deep" />
                <span className="min-w-0">{previewNotice}</span>
              </p>

              {importError && (
                <div role="alert" data-import-error="" className={`mt-3.5 ${alertBoxClass}`}>
                  <AlertIcon />
                  <p className="min-w-0">
                    <span className="font-medium">{importError}</span>
                    <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                      这次没有写入任何记录，现在的收藏没有变化。可以再试一次。
                    </span>
                  </p>
                </div>
              )}
            </>
          )}

          {step === 'invalid' && invalid && (
            <>
              {invalid.kind === 'file' ? (
                <div role="alert" data-import-invalid-message="" className={alertBoxClass}>
                  <AlertIcon />
                  <p className="min-w-0">
                    <span className="font-medium">{invalid.message}</span>
                    <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                      请重新选择由当前版本 Mood Playground 导出的备份文件。
                    </span>
                  </p>
                </div>
              ) : (
                <>
                  <div role="alert" data-import-invalid-message="" className={alertBoxClass}>
                    <AlertIcon />
                    <p className="min-w-0">
                      <span className="font-medium">
                        备份里有 {invalid.invalidCount} 条记录不符合要求，整份备份都无法导入。
                      </span>
                      <span className="mt-0.5 block text-xs text-[#8d4f47]/85">
                        共有 {invalid.total} 条记录，其中 {invalid.validCount} 条有效；为了不破坏现有收藏，这次一条也不会写入。
                      </span>
                    </p>
                  </div>

                  <div
                    data-import-invalid-stats=""
                    className="mt-3.5 grid grid-cols-2 gap-2.5"
                  >
                    <div className="rounded-[20px] border border-white/80 bg-white/55 px-3.5 py-3">
                      <p className="text-xs text-ink-soft">备份记录数</p>
                      <p className="mt-1 text-xl font-medium tabular-nums text-ink">
                        {invalid.total}
                      </p>
                    </div>
                    <div className="rounded-[20px] border border-blush-deep/35 bg-blush/45 px-3.5 py-3">
                      <p className="text-xs text-ink-soft">无效记录</p>
                      <p className="mt-1 text-xl font-medium tabular-nums text-[#8d4f47]">
                        {invalid.invalidCount}
                      </p>
                    </div>
                  </div>

                  <ul
                    data-import-issues=""
                    className="mt-3.5 space-y-1.5 rounded-[20px] border border-white/80 bg-white/55 px-4 py-3 text-[13px] leading-relaxed text-ink/80"
                  >
                    {invalid.issues.slice(0, MAX_VISIBLE_ISSUES).map((issue, index) => (
                      <li
                        key={`${issue.position}-${issue.field}-${index}`}
                        className="flex items-start gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1 w-1 shrink-0 rounded-full bg-blush-ink"
                        />
                        <span className="min-w-0 break-words">
                          第 {issue.position} 条 · {BACKUP_RECORD_FIELD_LABELS[issue.field]}：
                          {issue.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {invalid.issues.length > MAX_VISIBLE_ISSUES && (
                    <p className="mt-2 px-1 text-xs text-ink-soft">
                      还有 {invalid.issues.length - MAX_VISIBLE_ISSUES} 处问题没有列出。
                    </p>
                  )}
                  <p className="mt-3 px-1 text-xs leading-relaxed text-ink-soft">
                    请修正备份文件，或者重新选择一份有效的备份。现有的快乐记录没有受到任何影响。
                  </p>
                </>
              )}
            </>
          )}

          {step === 'importing' && (
            <div className="flex flex-col items-center rounded-[26px] border border-white/80 bg-white/55 px-5 py-10 text-center">
              <span
                aria-hidden="true"
                className="hm-backup-pulse flex h-14 w-14 items-center justify-center rounded-full bg-lilac/55 text-[#6c52a6]"
              >
                <svg viewBox="0 0 20 20" className="h-6 w-6" fill="none">
                  <path
                    d="M10 11.4V3M6.6 6.4 10 3l3.4 3.4M4 13.6v1.6a1.4 1.4 0 0 0 1.4 1.4h9.2a1.4 1.4 0 0 0 1.4-1.4v-1.6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <p className="mt-4 text-[15px] font-medium text-ink">正在写入本地收藏……</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                请不要关闭这个窗口，很快就好。
              </p>
            </div>
          )}

          {step === 'result' && result && (
            <div
              role="status"
              data-import-result-panel=""
              className="rounded-[26px] border border-white/80 bg-white/55 px-5 py-7 text-center sm:px-6"
            >
              <span
                aria-hidden="true"
                className={[
                  'mx-auto flex h-14 w-14 items-center justify-center rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]',
                  addedCount > 0 ? 'bg-mint text-[#3a7f5d]' : 'bg-cloud text-[#3f7392]',
                ].join(' ')}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none">
                  <path
                    d="m6.4 12.4 3.6 3.6 7.6-8"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <h3 className="mt-4 text-base font-medium tracking-tight text-ink sm:text-lg">
                {addedCount > 0 ? '备份里的快乐已经收好了' : '没有需要新增的快乐'}
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-soft">
                {addedCount > 0
                  ? '这次导入已经完成，收藏里原有的记录都没有改变。'
                  : '备份里的记录都已经存在于收藏里，这次没有写入任何内容。'}
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-2.5 text-left">
                <div
                  data-import-result="added"
                  className="rounded-[20px] border border-mint-deep/40 bg-mint/45 px-4 py-3"
                >
                  <dt className="text-xs text-ink-soft">新增快乐</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-[#2f6c4f]">
                    {addedCount} 件
                  </dd>
                </div>
                <div
                  data-import-result="skipped"
                  className="rounded-[20px] border border-white/80 bg-white/65 px-4 py-3"
                >
                  <dt className="text-xs text-ink-soft">重复跳过</dt>
                  <dd className="mt-1 text-xl font-medium tabular-nums text-ink">
                    {skippedCount} 件
                  </dd>
                </div>
              </dl>

              {skippedCount > 0 && (
                <p className="mt-3.5 text-xs leading-relaxed text-ink-soft">
                  重复的记录按原样跳过，没有覆盖收藏里已有的内容。
                </p>
              )}
            </div>
          )}
        </div>

        <div className="relative border-t border-ink/8 bg-cream/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6 sm:pt-5">
          {step === 'select' && (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                data-import-cancel=""
                onClick={handleCloseRequest}
                className={momentSecondaryButtonClass}
              >
                取消
              </button>
            </div>
          )}

          {step === 'preview' && plan && (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                data-import-reselect=""
                onClick={handleReselect}
                className={momentSecondaryButtonClass}
              >
                重新选择文件
              </button>
              {plan.toAdd.length > 0 ? (
                <button
                  type="button"
                  data-import-confirm=""
                  onClick={handleConfirmImport}
                  className={momentPrimaryButtonClass}
                >
                  <Star className="h-3.5 w-3.5 text-lilac" />
                  确认导入 {plan.toAdd.length} 件
                </button>
              ) : (
                <button
                  type="button"
                  data-import-close=""
                  onClick={onClose}
                  className={momentPrimaryButtonClass}
                >
                  关闭
                </button>
              )}
            </div>
          )}

          {step === 'invalid' && (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                data-import-close=""
                onClick={onClose}
                className={momentSecondaryButtonClass}
              >
                关闭
              </button>
              <button
                type="button"
                data-import-reselect=""
                onClick={handleReselect}
                className={momentPrimaryButtonClass}
              >
                重新选择文件
              </button>
            </div>
          )}

          {step === 'importing' && (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <button type="button" disabled className={momentSecondaryButtonClass}>
                重新选择文件
              </button>
              <button
                type="button"
                disabled
                aria-busy="true"
                data-import-confirm=""
                className={momentPrimaryButtonClass}
              >
                正在导入……
              </button>
            </div>
          )}

          {step === 'result' && (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                data-import-done=""
                onClick={onClose}
                className={momentPrimaryButtonClass}
              >
                完成
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
