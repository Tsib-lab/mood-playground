import { Link } from 'react-router-dom'
import type { ReleaseToolOption } from '../types'

interface ReleaseFeedbackProps {
  tool: ReleaseToolOption
  onReset: () => void
}

export function ReleaseFeedback({ tool, onReset }: ReleaseFeedbackProps) {
  return (
    <section aria-label="释放完成">
      <h2
        data-step-heading
        tabIndex={-1}
        className="text-2xl font-medium tracking-tight text-ink outline-none sm:text-3xl"
      >
        {tool.headline}
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-[15px]">
        你不必一下子扛下所有。什么时候需要一个喘息的角落，这里都在。
      </p>

      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-all duration-300 hover:-translate-y-0.5 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 active:translate-y-0 sm:w-auto"
        >
          重新开始
        </button>
        <Link
          to="/"
          className="inline-flex w-full items-center justify-center rounded-full border border-ink/12 bg-white/70 px-7 py-3.5 text-sm font-medium text-ink transition-all duration-300 hover:-translate-y-0.5 hover:border-ink/20 hover:bg-white active:translate-y-0 sm:w-auto"
        >
          返回首页
        </Link>
      </div>

      <p className="mt-6 text-xs leading-relaxed text-ink-soft/80">
        什么都没有保存，离开这一页，它就会被忘掉。
      </p>
    </section>
  )
}
