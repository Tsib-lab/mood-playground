import type { RefObject } from 'react'
import { MOMENT_TIME_FILTERS, type MomentTimeFilter } from '../filter'

interface MomentToolbarProps {
  query: string
  timeFilter: MomentTimeFilter
  /* 全部记录数，不受搜索与筛选影响。 */
  total: number
  /* 当前搜索与筛选同时作用后的匹配数量。 */
  matched: number
  /* 是否启用了搜索或非「全部」的时间筛选。 */
  isFiltering: boolean
  searchInputRef: RefObject<HTMLInputElement | null>
  onQueryChange: (value: string) => void
  onTimeFilterChange: (filter: MomentTimeFilter) => void
}

/* 快乐收藏工具栏：实时搜索（大小写不敏感、忽略首尾空白）、本地自然日时间筛选与数量提示。
   搜索与筛选都直接在当前已加载的记录上做前端过滤，不重新查询 IndexedDB。 */
export default function MomentToolbar({
  query,
  timeFilter,
  total,
  matched,
  isFiltering,
  searchInputRef,
  onQueryChange,
  onTimeFilterChange,
}: MomentToolbarProps) {
  const hasQuery = query.length > 0

  const handleClearQuery = () => {
    onQueryChange('')
    searchInputRef.current?.focus()
  }

  return (
    <div className="rounded-[26px] border border-ink/5 bg-white/55 p-4 shadow-[0_18px_44px_-36px_rgba(91,85,99,0.4)] backdrop-blur-sm sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="group relative w-full sm:w-60 lg:w-72">
            <label htmlFor="moment-search" className="sr-only">
              搜索快乐瞬间
            </label>
            <svg
              viewBox="0 0 16 16"
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft/55 transition-colors duration-200 group-focus-within:text-ink/70 motion-reduce:transition-none"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="4.4" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="m10.4 10.4 3 3"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <input
              id="moment-search"
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="搜索快乐瞬间……"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              className="hm-search-input block w-full rounded-full border border-ink/8 bg-cream/55 py-2.5 pl-10 pr-10 text-sm text-ink transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-ink-soft/60 hover:border-ink/14 focus:border-ink/25 focus:bg-white/85 focus:outline-none focus:ring-4 focus:ring-lilac/45 motion-reduce:transition-none"
            />
            {hasQuery && (
              <button
                type="button"
                data-clear-search=""
                onClick={handleClearQuery}
                aria-label="清除搜索关键词"
                title="清除搜索关键词"
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft transition-[color,background-color,transform] duration-200 hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:active:scale-95 motion-reduce:transition-none"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path
                    d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="按时间筛选"
            className="grid w-full grid-cols-4 gap-1 rounded-full border border-ink/8 bg-white/55 p-1 sm:inline-flex sm:w-auto"
          >
            {MOMENT_TIME_FILTERS.map((option) => {
              const isActive = timeFilter === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  data-time-filter={option.id}
                  aria-pressed={isActive}
                  onClick={() => onTimeFilterChange(option.id)}
                  className={[
                    'whitespace-nowrap rounded-full px-1.5 py-1.5 text-center text-xs transition-[background-color,color,box-shadow,transform] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:active:scale-[0.97] motion-reduce:transition-none sm:px-3.5 sm:text-[13px]',
                    isActive
                      ? 'bg-ink font-medium text-cream shadow-[0_8px_18px_-12px_rgba(91,85,99,0.7)]'
                      : 'text-ink-soft hover:bg-white/75 hover:text-ink',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>

        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-moment-count=""
          className="text-[13px] text-ink-soft lg:whitespace-nowrap"
        >
          {isFiltering ? (
            <>
              找到 <span className="mx-0.5 text-base font-medium text-ink">{matched}</span> 件，共{' '}
              <span className="mx-0.5 text-base font-medium text-ink">{total}</span> 件
            </>
          ) : (
            <>
              共 <span className="mx-0.5 text-base font-medium text-ink">{total}</span> 件快乐
            </>
          )}
        </p>
      </div>
    </div>
  )
}
