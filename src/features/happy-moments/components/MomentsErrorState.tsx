import { Cloud, Star } from '../../../components/decor/Decor'

interface MomentsErrorStateProps {
  onRetry: () => void
}

/* 读取失败时的独立错误状态：不伪装成空状态，并提供真实的重新读取按钮。 */
export default function MomentsErrorState({ onRetry }: MomentsErrorStateProps) {
  return (
    <div
      role="alert"
      className="relative overflow-hidden rounded-[30px] border border-white/75 bg-white/60 px-5 py-12 text-center shadow-[0_24px_60px_-42px_rgba(91,85,99,0.35)] sm:px-10 sm:py-14"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-12 top-0 h-40 w-40 rounded-full bg-blush/50 blur-3xl" />
        <div className="absolute -right-10 bottom-0 h-44 w-44 rounded-full bg-cloud/45 blur-3xl" />
      </div>

      <div className="relative">
        <div
          aria-hidden="true"
          className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-[26px] border border-white/85 bg-white/75 shadow-[0_14px_30px_-20px_rgba(91,85,99,0.35)]"
        >
          <Cloud className="h-9 w-16 text-blush-deep/85" />
          <Star className="absolute -right-1.5 -top-1.5 h-4 w-4 text-lilac-deep/70" />
        </div>

        <h3 className="text-xl font-medium tracking-tight text-ink sm:text-2xl">
          快乐罐暂时打不开。
        </h3>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft sm:text-[15px]">
          读取本地收藏时遇到了一点小状况。
          <br className="hidden sm:inline" />
          可以再试一次，或者稍后再回来看看。
        </p>

        <button
          type="button"
          onClick={onRetry}
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-full border border-ink/12 bg-white/80 px-6 py-3 text-sm font-medium text-ink transition-[transform,box-shadow,border-color,background-color] duration-300 hover:border-ink/20 hover:bg-white hover:shadow-[0_16px_30px_-22px_rgba(91,85,99,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] motion-reduce:transition-none"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
            <path
              d="M13 8a5 5 0 1 1-1.46-3.54M13 3.2v2.6h-2.6"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          再试一次
        </button>
      </div>
    </div>
  )
}
