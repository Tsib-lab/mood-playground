import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getLocalDayRange } from '../../features/happy-moments/date'
import { db } from '../../features/happy-moments/db'
import { listMoments } from '../../features/happy-moments/repository'
import { Star } from '../decor/Decor'

type TodayState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; todayCount: number; totalCount: number }

interface TodayCopy {
  title: string
  description: string
  linkLabel: string
  hint: string
}

/* 按状态挑选首页文案：加载中、读取失败、有今日记录、只有历史记录、完全没有记录。 */
function getTodayCopy(state: TodayState): TodayCopy {
  if (state.status === 'loading') {
    return {
      title: '正在翻开今天的快乐罐',
      description: '稍等一下，正在看看今天收下了哪些小快乐。',
      linkLabel: '打开快乐收藏',
      hint: '正在读取今天的记录……',
    }
  }

  if (state.status === 'error') {
    return {
      title: '今天的快乐罐暂时没打开',
      description: '读取本地收藏时遇到了一点小状况。可以再试一次，或者稍后再回来看看。',
      linkLabel: '打开快乐收藏',
      hint: '',
    }
  }

  if (state.todayCount > 0) {
    return {
      title: '今天的小快乐，已经收好了',
      description: '今天收下的这些小事，会在以后的某个时刻，悄悄甜你一下。',
      linkLabel: '打开快乐收藏',
      hint: '今天的小快乐，都在快乐收藏里等着你。',
    }
  }

  if (state.totalCount > 0) {
    return {
      title: '今天，还在等一件小快乐',
      description:
        '今天还没有新的快乐被收进来。过去的日子都已经好好收着了，今天遇到什么开心的小事，也随时记下来吧。',
      linkLabel: '去记下今天的快乐',
      hint: '以前的小快乐，也都好好收在快乐收藏里。',
    }
  }

  return {
    title: '温柔的一页，正等着你来写',
    description:
      '这里还空着，没关系。今天哪怕只有一件小事让你嘴角上扬，都可以把它留在这里，等以后的你回来发现。',
    linkLabel: '记下第一件小快乐',
    hint: '在快乐收藏里，写下今天让你开心的小事。',
  }
}

function getLiveMessage(state: TodayState): string {
  if (state.status === 'loading') return '正在读取今天的快乐记录。'
  if (state.status === 'error') return '读取今天的快乐记录失败，可以再试一次。'
  return `今天已收藏 ${state.todayCount} 件小快乐。`
}

export default function TodayMoments() {
  const [state, setState] = useState<TodayState>({ status: 'loading' })
  const [refreshKey, setRefreshKey] = useState(0)

  // 只从本地 IndexedDB 读取，沿用快乐收藏现有的 listMoments()，不改动数据结构。
  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        // 与快乐收藏页一致：先确保 Dexie 连接可用，失败后「再试一次」才能真正重开数据库。
        await db.open()
        const moments = await listMoments()
        if (cancelled) return

        const { start, end } = getLocalDayRange(Date.now())
        let todayCount = 0
        for (const moment of moments) {
          if (
            Number.isFinite(moment.createdAt) &&
            moment.createdAt >= start &&
            moment.createdAt <= end
          ) {
            todayCount += 1
          }
        }

        setState({ status: 'ready', todayCount, totalCount: moments.length })
      } catch {
        if (!cancelled) setState({ status: 'error' })
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [refreshKey])

  // 从其他页面返回、切回标签页或浏览器从缓存恢复页面时重新读取，保证今日数量及时更新。
  useEffect(() => {
    let active = true

    const refresh = () => {
      if (!active) return
      setState((previous) => (previous.status === 'error' ? { status: 'loading' } : previous))
      setRefreshKey((key) => key + 1)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh()
    }

    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)

    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  // 页面停留跨过本地零点时自动重新统计，避免「今天」仍停留在昨天。
  useEffect(() => {
    let timer: number | undefined

    const scheduleNextMidnight = () => {
      const now = new Date()
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      ).getTime()
      // 多等 200ms，确保触发时已经跨过零点，不会再次落回旧的一天。
      timer = window.setTimeout(() => {
        setState((previous) => (previous.status === 'error' ? { status: 'loading' } : previous))
        setRefreshKey((key) => key + 1)
        scheduleNextMidnight()
      }, nextMidnight - now.getTime() + 200)
    }

    scheduleNextMidnight()

    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])

  const handleRetry = () => {
    setState({ status: 'loading' })
    setRefreshKey((key) => key + 1)
  }

  const copy = getTodayCopy(state)
  const hasToday = state.status === 'ready' && state.todayCount > 0
  const isLoading = state.status === 'loading'
  const countText = isLoading
    ? '…'
    : state.status === 'error'
      ? '—'
      : String(state.todayCount)

  return (
    <section
      aria-labelledby="today-moments-title"
      data-today-moments=""
      data-today-state={state.status}
      className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12"
    >
      <div className="relative overflow-hidden rounded-3xl border border-ink/5 bg-gradient-to-br from-white/80 to-cream-deep/60 p-7 sm:p-10">
        {/* 背景装饰 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-lilac/40 blur-2xl" />
          <div className="absolute -bottom-12 right-16 h-36 w-36 rounded-full bg-mint/50 blur-2xl" />
        </div>

        <p
          aria-live={state.status === 'error' ? 'assertive' : 'polite'}
          aria-atomic="true"
          className="sr-only"
        >
          {getLiveMessage(state)}
        </p>

        <div className="relative flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-md">
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-lilac-deep" />
              今天的小快乐
            </div>
            <h2
              id="today-moments-title"
              className="mt-3 text-2xl font-medium tracking-tight text-ink sm:text-3xl"
            >
              {copy.title}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">{copy.description}</p>
          </div>

          {/* 今日数量 + 收藏罐小图形 */}
          <div aria-busy={isLoading} className="flex shrink-0 items-center gap-6">
            <div className="text-center">
              <div
                className={[
                  'flex items-baseline justify-center gap-0.5 text-4xl font-medium tracking-tight tabular-nums sm:text-5xl',
                  hasToday
                    ? 'text-ink'
                    : state.status === 'ready'
                      ? 'text-ink/30'
                      : 'text-ink/25',
                ].join(' ')}
              >
                <span
                  data-today-count={state.status === 'ready' ? state.todayCount : undefined}
                  className={isLoading ? 'motion-safe:animate-pulse' : undefined}
                >
                  {countText}
                </span>
                {state.status === 'ready' && (
                  <span className="text-sm font-normal text-ink-soft sm:text-base">件</span>
                )}
              </div>
              <div className="mt-1 text-xs text-ink-soft">今天已收藏</div>
            </div>
            <div
              aria-hidden="true"
              className={[
                'relative flex h-20 w-20 items-center justify-center rounded-2xl border transition-colors duration-300 motion-reduce:transition-none',
                hasToday
                  ? 'border-white bg-white/75 shadow-[0_14px_30px_-20px_rgba(91,85,99,0.35)]'
                  : 'border-dashed border-ink/15 bg-white/50',
              ].join(' ')}
            >
              <Star
                className={[
                  'h-7 w-7 transition-colors duration-300 motion-reduce:transition-none',
                  hasToday ? 'text-lilac-deep' : 'text-lilac-deep/50',
                ].join(' ')}
              />
            </div>
          </div>
        </div>

        <div className="relative mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          {state.status === 'error' ? (
            <>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink shadow-sm shadow-ink/10 transition-all duration-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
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
              <Link
                to="/happy-moments"
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm text-ink-soft underline decoration-ink/20 underline-offset-4 transition-colors duration-200 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-reduce:transition-none"
              >
                {copy.linkLabel}
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/happy-moments"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink shadow-sm shadow-ink/10 transition-all duration-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
              >
                <Star className="h-3.5 w-3.5 text-lilac-deep" />
                {copy.linkLabel}
              </Link>
              <span className="text-xs text-ink-soft/80">{copy.hint}</span>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
