/* 「快乐收藏」前端搜索与时间筛选：只做纯计算，不读写存储，也不修改传入的记录。
   时间范围一律按用户本地自然日计算，跨月、跨年与夏令时切换都由本地日历推算。 */

import { getLocalDayRange, type DateInput, type LocalDayRange } from './date'
import type { Moment } from './types'

export type MomentTimeFilter = 'all' | 'today' | 'last7' | 'last30'

export interface MomentTimeFilterOption {
  id: MomentTimeFilter
  label: string
}

export const MOMENT_TIME_FILTERS: readonly MomentTimeFilterOption[] = [
  { id: 'all', label: '全部' },
  { id: 'today', label: '今天' },
  { id: 'last7', label: '近 7 天' },
  { id: 'last30', label: '近 30 天' },
]

/* 每个筛选覆盖的本地自然日数量：今天 1 天，近 7 天 = 今天 + 此前 6 天，近 30 天 = 今天 + 此前 29 天。 */
const FILTER_SPAN_DAYS: Record<Exclude<MomentTimeFilter, 'all'>, number> = {
  today: 1,
  last7: 7,
  last30: 30,
}

/* 去除关键词首尾空白；空白关键词表示未启用搜索。 */
export function normalizeMomentSearchQuery(query: string): string {
  return query.trim()
}

/* 是否启用了搜索或非「全部」的时间筛选（纯空白关键词不算启用搜索）。 */
export function hasActiveMomentFilters(query: string, timeFilter: MomentTimeFilter): boolean {
  return normalizeMomentSearchQuery(query).length > 0 || timeFilter !== 'all'
}

/* 计算时间筛选对应的本地自然日边界；「全部」返回 null 表示不限制。
   起始日通过 new Date(年, 月, 日 - 偏移) 得到，由运行时按本地时区还原零点，
   因此跨月、跨年以及夏令时切换日（23 或 25 小时）都不会偏移。 */
export function getMomentTimeFilterRange(
  filter: MomentTimeFilter,
  reference: DateInput = Date.now(),
): LocalDayRange | null {
  if (filter === 'all') return null

  const referenceDate = reference instanceof Date ? new Date(reference.getTime()) : new Date(reference)
  if (Number.isNaN(referenceDate.getTime())) {
    throw new RangeError('无效的日期或时间戳。')
  }

  const todayRange = getLocalDayRange(referenceDate)
  const span = FILTER_SPAN_DAYS[filter]
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - (span - 1),
  ).getTime()

  return { start, end: todayRange.end }
}

export interface MomentFilterCriteria {
  query: string
  timeFilter: MomentTimeFilter
  referenceTime?: DateInput
}

/* 按关键词与时间范围同时过滤（AND），保持传入顺序（listMoments() 已按 createdAt 倒序）。
   - 搜索完整正文，英文不区分大小写；空白关键词不参与匹配。
   - 关键词只做首尾去空白，不会改动记录本身，也不会写入 IndexedDB。 */
export function filterMoments(
  moments: readonly Moment[],
  criteria: MomentFilterCriteria,
): Moment[] {
  const keyword = normalizeMomentSearchQuery(criteria.query).toLowerCase()
  const range = getMomentTimeFilterRange(
    criteria.timeFilter,
    criteria.referenceTime ?? Date.now(),
  )

  return moments.filter((moment) => {
    if (range && (moment.createdAt < range.start || moment.createdAt > range.end)) {
      return false
    }
    if (keyword.length > 0 && !moment.content.toLowerCase().includes(keyword)) {
      return false
    }
    return true
  })
}
