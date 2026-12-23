import type { KeyboardEvent, RefObject } from 'react'
import {
  MOMENT_COLORS,
  MOMENT_CONTENT_MAX_LENGTH,
  MOMENT_MOTIFS,
  countMomentContentLength,
  type MomentColor,
  type MomentMotif as MomentMotifId,
} from '../types'
import MomentMotif from './MomentMotif'
import MomentPreview from './MomentPreview'

interface MomentFormFieldsProps {
  content: string
  onContentChange: (value: string) => void
  color: MomentColor
  onColorChange: (color: MomentColor) => void
  motif: MomentMotifId
  onMotifChange: (motif: MomentMotifId) => void
  contentError: string | null
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onTextareaKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  previewTime: number
  previewReferenceTime?: number
  previewCaption?: string
  contentLabel?: string
}

const OVER_LIMIT_HINT = `已经超过 ${MOMENT_CONTENT_MAX_LENGTH} 个字了，删减一点就能收藏啦。`

const checkboxOptionBaseClass =
  'relative flex min-w-0 cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2.5 text-[13px] transition-[border-color,background-color,box-shadow,transform] duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink/40 motion-safe:active:scale-[0.98] motion-reduce:transition-none'

/* 快乐纸条表单：正文输入 + 四色 + 四装饰 + 实时预览。
   新增弹层与详情编辑模式共用这一套字段和校验计数，避免维护两份表单。 */
export default function MomentFormFields({
  content,
  onContentChange,
  color,
  onColorChange,
  motif,
  onMotifChange,
  contentError,
  textareaRef,
  onTextareaKeyDown,
  previewTime,
  previewReferenceTime,
  previewCaption,
  contentLabel = '今天有什么值得开心的？',
}: MomentFormFieldsProps) {
  const trimmedContent = content.trim()
  const contentLength = countMomentContentLength(trimmedContent)
  const isOverLimit = contentLength > MOMENT_CONTENT_MAX_LENGTH
  const selectedColor = MOMENT_COLORS.find((option) => option.id === color) ?? MOMENT_COLORS[0]

  const contentDescribedBy = [
    'moment-content-counter',
    contentError ? 'moment-content-error' : null,
    !contentError && isOverLimit ? 'moment-content-limit' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start lg:gap-8">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        {/* 内容输入 */}
        <div>
          <label htmlFor="moment-content" className="mb-2.5 block text-sm font-medium text-ink">
            {contentLabel}
          </label>
          <textarea
            id="moment-content"
            ref={textareaRef}
            value={content}
            onChange={(event) => onContentChange(event.target.value)}
            onKeyDown={onTextareaKeyDown}
            rows={5}
            placeholder="写下这一刻……"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={contentError ? true : undefined}
            aria-describedby={contentDescribedBy}
            className={[
              'block w-full resize-none rounded-[22px] border bg-white/80 px-4 py-3.5 text-[15px] leading-[1.8] text-ink shadow-[inset_0_1px_2px_rgba(91,85,99,0.04)] transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-ink-soft/55 focus:bg-white focus:outline-none motion-reduce:transition-none',
              contentError || isOverLimit
                ? 'border-[#d9a7a0] focus:border-[#cf948c] focus:ring-4 focus:ring-blush/60'
                : 'border-ink/10 focus:border-ink/25 focus:ring-4 focus:ring-lilac/50',
            ].join(' ')}
          />

          <div className="mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 text-xs leading-relaxed">
              {contentError ? (
                <p id="moment-content-error" role="alert" className="text-[#9a534b]">
                  {contentError}
                </p>
              ) : isOverLimit ? (
                <p id="moment-content-limit" className="text-[#9a534b]">
                  {OVER_LIMIT_HINT}
                </p>
              ) : (
                <p className="text-ink-soft/80">保存时会自动去掉首尾空白。</p>
              )}
            </div>
            <p
              id="moment-content-counter"
              className={[
                'shrink-0 whitespace-nowrap text-xs tabular-nums',
                isOverLimit ? 'font-medium text-[#9a534b]' : 'text-ink-soft',
              ].join(' ')}
            >
              {contentLength} / {MOMENT_CONTENT_MAX_LENGTH}
            </p>
          </div>
        </div>

        {/* 颜色选择 */}
        <fieldset className="min-w-0">
          <legend className="mb-2.5 text-sm font-medium text-ink">纸条颜色</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
            {MOMENT_COLORS.map((option) => {
              const checked = color === option.id
              return (
                <label
                  key={option.id}
                  className={[
                    checkboxOptionBaseClass,
                    checked
                      ? 'border-ink/25 bg-white text-ink shadow-[0_10px_22px_-18px_rgba(91,85,99,0.5)]'
                      : 'border-ink/8 bg-white/55 text-ink-soft hover:border-ink/16 hover:bg-white/80',
                  ].join(' ')}
                >
                  <input
                    type="radio"
                    name="moment-color"
                    value={option.id}
                    checked={checked}
                    onChange={() => onColorChange(option.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/90 shadow-[inset_0_1px_2px_rgba(255,255,255,0.8)]"
                    style={{ backgroundColor: option.background }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: option.accent }}
                    />
                  </span>
                  <span className="whitespace-nowrap">{option.label}</span>
                  <svg
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    className={[
                      'ml-auto h-3.5 w-3.5 shrink-0 text-ink transition-opacity duration-200 motion-reduce:transition-none',
                      checked ? 'opacity-100' : 'opacity-0',
                    ].join(' ')}
                    fill="none"
                  >
                    <path
                      d="m3.4 8.3 2.9 2.9 6.3-6.4"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </label>
              )
            })}
          </div>
        </fieldset>

        {/* 装饰选择 */}
        <fieldset className="min-w-0">
          <legend className="mb-2.5 text-sm font-medium text-ink">纸条装饰</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
            {MOMENT_MOTIFS.map((option) => {
              const checked = motif === option.id
              return (
                <label
                  key={option.id}
                  className={[
                    checkboxOptionBaseClass,
                    checked
                      ? 'border-ink/25 bg-white text-ink shadow-[0_10px_22px_-18px_rgba(91,85,99,0.5)]'
                      : 'border-ink/8 bg-white/55 text-ink-soft hover:border-ink/16 hover:bg-white/80',
                  ].join(' ')}
                >
                  <input
                    type="radio"
                    name="moment-motif"
                    value={option.id}
                    checked={checked}
                    onChange={() => onMotifChange(option.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    style={{ color: selectedColor.accent }}
                    className="flex h-5 w-5 shrink-0 items-center justify-center"
                  >
                    <MomentMotif motif={option.id} className="h-[18px] w-[18px]" />
                  </span>
                  <span className="whitespace-nowrap">{option.label}</span>
                  <svg
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    className={[
                      'ml-auto h-3.5 w-3.5 shrink-0 text-ink transition-opacity duration-200 motion-reduce:transition-none',
                      checked ? 'opacity-100' : 'opacity-0',
                    ].join(' ')}
                    fill="none"
                  >
                    <path
                      d="m3.4 8.3 2.9 2.9 6.3-6.4"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </label>
              )
            })}
          </div>
        </fieldset>
      </div>

      {/* 实时预览 */}
      <div className="min-w-0">
        <div className="relative overflow-hidden rounded-[28px] border border-white/75 bg-white/45 p-4 shadow-[0_20px_50px_-40px_rgba(91,85,99,0.4)] sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -left-10 -top-10 h-32 w-32 rounded-full bg-lilac/55 blur-2xl" />
            <div className="absolute -bottom-12 -right-8 h-36 w-36 rounded-full bg-blush/55 blur-2xl" />
          </div>
          <div className="relative">
            <MomentPreview
              content={content}
              color={color}
              motif={motif}
              previewTime={previewTime}
              referenceTime={previewReferenceTime}
              caption={previewCaption}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
