import type { MouseEvent } from 'react'
import { Star } from '../../../components/decor/Decor'

interface MomentsEmptyStateProps {
  onCreateClick: (event: MouseEvent<HTMLButtonElement>) => void
}

/* 无记录时的温柔空状态；按钮会打开新增弹层，写下第一件小快乐。 */
export default function MomentsEmptyState({ onCreateClick }: MomentsEmptyStateProps) {
  return (
    <div className="relative overflow-hidden rounded-[30px] border border-white/75 bg-white/55 px-5 py-12 text-center shadow-[0_24px_60px_-42px_rgba(91,85,99,0.35)] sm:px-10 sm:py-16">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-12 top-2 h-40 w-40 rounded-full bg-blush/50 blur-3xl" />
        <div className="absolute -right-10 top-10 h-44 w-44 rounded-full bg-lilac/45 blur-3xl" />
        <div className="absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-mint/45 blur-3xl" />
      </div>

      <div className="relative">
        {/* 三张叠放的小纸条插画 */}
        <div aria-hidden="true" className="relative mx-auto mb-6 h-20 w-24">
          <span className="absolute left-2 top-2 h-14 w-14 -rotate-6 rounded-2xl bg-blush/85" />
          <span className="absolute right-2 top-3 h-14 w-14 rotate-6 rounded-2xl bg-lilac/85" />
          <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border border-white/90 bg-white/95 shadow-[0_12px_26px_-16px_rgba(91,85,99,0.35)]">
            <Star className="h-5 w-5 text-lilac-deep" />
          </span>
        </div>

        <h3 className="text-xl font-medium tracking-tight text-ink sm:text-2xl">
          这里还空着，等一件小快乐。
        </h3>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft sm:text-[15px]">
          今天的一杯好喝的咖啡、一段喜欢的音乐，
          <br className="sm:hidden" />
          都值得被留下。
        </p>

        <div className="mt-7 flex flex-col items-center">
          <button
            type="button"
            onClick={onCreateClick}
            data-moment-create-trigger="empty"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-[transform,box-shadow,background-color] duration-300 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] motion-reduce:transition-none"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M8 3.2v9.6M3.2 8h9.6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            记一件开心事
          </button>
        </div>
      </div>
    </div>
  )
}
