import { formatMomentDateLabel } from '../date'
import {
  MOMENT_COLORS,
  MOMENT_MOTIFS,
  type MomentColor,
  type MomentMotif as MomentMotifId,
} from '../types'
import MomentMotif from './MomentMotif'

interface MomentPreviewProps {
  content: string
  color: MomentColor
  motif: MomentMotifId
  previewTime: number
  /* 时间标签的参照时刻：新增时与 previewTime 相同（今天），编辑时用当前时间以显示记录原本的日期。 */
  referenceTime?: number
  caption?: string
}

const PREVIEW_PLACEHOLDER = '今天的小快乐，会写在这里。'

/* 新增 / 编辑共用的实时预览纸条：沿用列表卡片的纸条语言（底色、胶带、装饰徽章、色名），
   固定高度 + 行数截断 + 溢出裁切，保证再长的内容也不会撑破卡片。 */
export default function MomentPreview({
  content,
  color,
  motif,
  previewTime,
  referenceTime = Date.now(),
  caption = '收藏后就是这个样子',
}: MomentPreviewProps) {
  const colorOption = MOMENT_COLORS.find((option) => option.id === color) ?? MOMENT_COLORS[0]
  const motifOption = MOMENT_MOTIFS.find((option) => option.id === motif) ?? MOMENT_MOTIFS[0]
  const trimmedContent = content.trim()

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-lilac-ink" />
          实时预览
        </p>
        <span className="text-[11px] tracking-wide text-ink-soft/75">{caption}</span>
      </div>

      {/* 预览内容与表单选择重复，读屏用户只需听到一句当前摘要 */}
      <p className="sr-only">
        当前纸条预览：{colorOption.label}底色，{motifOption.label}装饰。
      </p>

      <div aria-hidden="true" className="relative mx-auto w-full max-w-[360px] px-1 pt-3">
        <div
          data-moment-preview=""
          className="relative flex min-h-[258px] flex-col overflow-hidden rounded-[26px] border border-white/80 p-5 shadow-[0_20px_44px_-28px_rgba(91,85,99,0.42)] transition-[background-color] duration-300 motion-reduce:transition-none sm:p-6"
          style={{ backgroundColor: colorOption.background }}
        >
          {/* 纸感高光与角落柔光 */}
          <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]">
            <span className="absolute inset-0 bg-gradient-to-br from-white/35 via-white/5 to-transparent" />
            <span className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/40 blur-2xl" />
          </span>

          {/* 顶部半透明胶带 */}
          <span className="absolute -top-2.5 left-1/2 h-5 w-14 -translate-x-1/2 -rotate-2 rounded-[4px] bg-white/55 shadow-[0_2px_6px_rgba(91,85,99,0.08)]" />

          <div className="relative flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs tracking-wide text-ink/55">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
                <path
                  d="M8 4.8V8l2.1 1.4"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {formatMomentDateLabel(previewTime, referenceTime)}
            </span>

            <span
              data-preview-motif=""
              style={{ color: colorOption.accent }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] transition-colors duration-300 motion-reduce:transition-none"
            >
              <MomentMotif motif={motif} className="h-[18px] w-[18px]" />
            </span>
          </div>

          {/* 正文：空内容显示温柔占位；最多 5 行，超出省略，绝不溢出纸条 */}
          <div className="relative mt-4 min-h-[6.5rem] flex-1 overflow-hidden">
            {trimmedContent ? (
              <p
                data-preview-content=""
                className="line-clamp-5 break-words text-[15px] leading-[1.8] text-ink/90 [overflow-wrap:anywhere] sm:text-base"
              >
                {trimmedContent}
              </p>
            ) : (
              <p data-preview-placeholder="" className="text-[15px] leading-[1.8] text-ink/40 sm:text-base">
                {PREVIEW_PLACEHOLDER}
              </p>
            )}
          </div>

          <div className="relative mt-4 flex items-center gap-2 text-[11px] tracking-wide text-ink-soft">
            <span
              data-preview-dot=""
              className="h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300 motion-reduce:transition-none"
              style={{ backgroundColor: colorOption.accent }}
            />
            <span data-preview-label="">
              {colorOption.label} · {motifOption.label}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
