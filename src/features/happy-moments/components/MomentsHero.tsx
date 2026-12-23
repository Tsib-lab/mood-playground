import type { MouseEvent } from 'react'
import { Star } from '../../../components/decor/Decor'
import type { Moment } from '../types'
import MomentJarOverview from './MomentJar'

type HeroStatus = 'loading' | 'ready' | 'error'

/* 随机回顾不可用的原因：空收藏 / 当前搜索与筛选没有匹配结果。 */
export type RandomUnavailableReason = 'empty-collection' | 'no-matches' | null

interface MomentsHeroProps {
  status: HeroStatus
  moments: Moment[]
  todayCount: number
  randomUnavailableReason: RandomUnavailableReason
  onCreateClick: (event: MouseEvent<HTMLButtonElement>) => void
  onRandomClick: (event: MouseEvent<HTMLButtonElement>) => void
}

const PRIVACY_HINT = '写下的每一件小事，只保存在这台设备的浏览器里。'
const EMPTY_COLLECTION_HINT = '还没有收藏快乐，先留下一件吧。'
const NO_MATCHES_HINT = '当前条件下没有可回顾的快乐。'
const HERO_HINT_ID = 'moments-hero-hint'

export default function MomentsHero({
  status,
  moments,
  todayCount,
  randomUnavailableReason,
  onCreateClick,
  onRandomClick,
}: MomentsHeroProps) {
  const isReady = status === 'ready'
  const randomDisabled = !isReady || randomUnavailableReason !== null
  const randomHint =
    randomUnavailableReason === 'empty-collection'
      ? EMPTY_COLLECTION_HINT
      : randomUnavailableReason === 'no-matches'
        ? NO_MATCHES_HINT
        : null

  return (
    <section
      aria-labelledby="moments-hero-title"
      className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-5 pb-8 pt-10 sm:gap-12 sm:px-8 sm:pb-10 sm:pt-14 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10 lg:pb-12 lg:pt-16"
    >
      <div className="relative z-10 text-center lg:text-left">
        <span className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-4 py-1.5 text-xs text-ink-soft">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
          快乐收藏
        </span>

        <h1
          id="moments-hero-title"
          className="mt-5 text-[2rem] font-medium leading-[1.24] tracking-tight text-ink sm:mt-6 sm:text-[2.75rem] lg:text-[3.25rem]"
        >
          把小小的快乐，
          <br />
          <span className="relative inline-block">
            留在这里。
            <span
              aria-hidden="true"
              className="absolute -bottom-1.5 left-0 h-2.5 w-full rounded-full bg-blush-deep/55 sm:h-3"
            />
          </span>
        </h1>

        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft sm:mt-5 sm:text-base lg:mx-0 lg:text-[17px]">
          那些值得记住的瞬间，都可以在这里慢慢收藏。
        </p>

        <div className="mt-7 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:items-center sm:justify-center lg:justify-start">
          {/* 打开「收藏一件小快乐」新增弹层 */}
          <button
            type="button"
            onClick={onCreateClick}
            data-moment-create-trigger="hero"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-6 py-3.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-[transform,box-shadow,background-color] duration-300 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto"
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

          {/* 打开随机回顾弹层：没有收藏或当前条件下没有匹配记录时禁用，并在下方就近说明 */}
          <button
            type="button"
            onClick={onRandomClick}
            disabled={randomDisabled}
            data-moment-random-trigger="hero"
            aria-haspopup={randomDisabled ? undefined : 'dialog'}
            aria-describedby={randomHint ? HERO_HINT_ID : undefined}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink/12 bg-white/70 px-6 py-3.5 text-sm font-medium text-ink transition-[transform,box-shadow,border-color,background-color,opacity] duration-300 enabled:hover:border-ink/20 enabled:hover:bg-white enabled:hover:shadow-[0_16px_30px_-22px_rgba(91,85,99,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 disabled:cursor-not-allowed disabled:border-ink/8 disabled:bg-white/45 disabled:text-ink-soft disabled:opacity-75 motion-safe:enabled:hover:-translate-y-0.5 motion-safe:enabled:active:scale-[0.98] motion-reduce:transition-none sm:w-auto"
          >
            <Star className="h-3.5 w-3.5 text-lilac-deep" />
            随机回顾
          </button>
        </div>

        {/* 默认显示本地保存说明；随机回顾不可用时就地说明原因 */}
        <p
          id={HERO_HINT_ID}
          role="status"
          aria-live="polite"
          className={[
            'mx-auto mt-5 inline-flex min-h-[2.25rem] max-w-md items-start gap-2 rounded-2xl px-3.5 py-2 text-left text-xs leading-relaxed sm:text-[13px] lg:mx-0',
            randomHint
              ? 'border border-white/85 bg-white/70 text-ink/80 shadow-[0_10px_26px_-20px_rgba(91,85,99,0.45)]'
              : 'border border-transparent text-ink-soft',
          ].join(' ')}
        >
          {randomHint ? (
            <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lilac-deep" />
          ) : (
            <svg
              viewBox="0 0 16 16"
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft/80"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="3.2"
                y="7"
                width="9.6"
                height="6.3"
                rx="2"
                stroke="currentColor"
                strokeWidth="1.3"
              />
              <path
                d="M5.5 7V5.4a2.5 2.5 0 0 1 5 0V7"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          )}
          <span>{randomHint ?? PRIVACY_HINT}</span>
        </p>
      </div>

      <MomentJarOverview status={status} moments={moments} todayCount={todayCount} />
    </section>
  )
}
