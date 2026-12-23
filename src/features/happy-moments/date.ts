/* 「快乐收藏」的本地日期工具。
   所有边界都按用户设备所在时区的自然日（00:00:00.000 – 23:59:59.999）计算，
   不使用 UTC 切日，避免深夜或清晨写入的记录被分到错误的日期。 */

export type DateInput = Date | number

export interface LocalDayRange {
  /* 当天 00:00:00.000 的毫秒时间戳。 */
  start: number
  /* 当天 23:59:59.999 的毫秒时间戳。 */
  end: number
}

const WEEKDAY_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

function toValidDate(input: DateInput): Date {
  const date = input instanceof Date ? new Date(input.getTime()) : new Date(input)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('无效的日期或时间戳。')
  }
  return date
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function formatMonthDay(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function formatFullDate(date: Date): string {
  return `${date.getFullYear()}年${formatMonthDay(date)}`
}

/* 判断 date 相对 reference 是「今天」「昨天」还是更早。 */
function resolveDayRelation(date: Date, reference: Date): 'today' | 'yesterday' | null {
  const dateKey = toLocalDateKey(date)

  if (dateKey === toLocalDateKey(reference)) {
    return 'today'
  }

  const yesterday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() - 1,
  )
  if (dateKey === toLocalDateKey(yesterday)) {
    return 'yesterday'
  }

  return null
}

/* 本地自然日 00:00:00.000 的时间戳。 */
export function startOfLocalDay(input: DateInput = new Date()): number {
  const date = toValidDate(input)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/* 本地自然日 23:59:59.999 的时间戳。 */
export function endOfLocalDay(input: DateInput = new Date()): number {
  const date = toValidDate(input)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - 1
}

/* 一次返回某个本地自然日的起止时间戳，便于直接用于时间筛选。 */
export function getLocalDayRange(input: DateInput = new Date()): LocalDayRange {
  const date = toValidDate(input)
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()

  return {
    start: new Date(year, month, day).getTime(),
    end: new Date(year, month, day + 1).getTime() - 1,
  }
}

/* 本地日期键，例如 2026-12-15。用于按自然日分组，不做展示。 */
export function toLocalDateKey(input: DateInput = new Date()): string {
  const date = toValidDate(input)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function isSameLocalDay(a: DateInput, b: DateInput): boolean {
  return toLocalDateKey(a) === toLocalDateKey(b)
}

export function isWithinLocalDay(timestamp: number, input: DateInput = new Date()): boolean {
  if (!Number.isFinite(timestamp)) {
    throw new RangeError('无效的时间戳。')
  }
  const { start, end } = getLocalDayRange(input)
  return timestamp >= start && timestamp <= end
}

/* 24 小时制时间，例如 15:20。 */
export function formatMomentTime(input: DateInput): string {
  return formatTime(toValidDate(input))
}

/* 完整中文日期，例如 2026年12月15日。 */
export function formatMomentDate(input: DateInput): string {
  return formatFullDate(toValidDate(input))
}

/* 完整中文日期与时间，例如 2026年12月15日 15:20。 */
export function formatMomentDateTime(input: DateInput): string {
  const date = toValidDate(input)
  return `${formatFullDate(date)} ${formatTime(date)}`
}

/* 列表用的日期分组标题：今天 / 昨天 / 12月14日 星期一 / 2025年12月14日 星期日。 */
export function formatMomentDayLabel(
  input: DateInput,
  reference: DateInput = new Date(),
): string {
  const date = toValidDate(input)
  const now = toValidDate(reference)
  const weekday = WEEKDAY_LABELS[date.getDay()]
  const relation = resolveDayRelation(date, now)

  if (relation === 'today') return '今天'
  if (relation === 'yesterday') return '昨天'

  if (date.getFullYear() === now.getFullYear()) {
    return `${formatMonthDay(date)} ${weekday}`
  }
  return `${formatFullDate(date)} ${weekday}`
}

/* 卡片与详情用的时间标签：
   今天 15:20 / 昨天 09:05 / 12月14日 09:05 / 2025年12月14日 09:05。 */
export function formatMomentDateLabel(
  input: DateInput,
  reference: DateInput = new Date(),
): string {
  const date = toValidDate(input)
  const now = toValidDate(reference)
  const time = formatTime(date)
  const relation = resolveDayRelation(date, now)

  if (relation === 'today') return `今天 ${time}`
  if (relation === 'yesterday') return `昨天 ${time}`

  if (date.getFullYear() === now.getFullYear()) {
    return `${formatMonthDay(date)} ${time}`
  }
  return `${formatFullDate(date)} ${time}`
}
