/* 「随机回顾」纯计算工具：抽取一张纸条、格式化完整收藏日期。
   只做只读计算，不读写存储，也不修改传入的记录。 */

import { formatMomentDate, formatMomentTime } from '../date'
import type { Moment } from '../types'

const WEEKDAY_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'] as const

export interface MomentArchiveDate {
  /* 完整中文日期，例如 2026年12月15日（本地时区）。 */
  date: string
  /* 中文星期，例如 星期二。 */
  weekday: string
  /* 24 小时制收藏时间，例如 09:35（本地时区）。 */
  time: string
}

/* 运行时兜底校验：只接受字段完整的真实记录，避免抽到 undefined、空对象或无效数据。 */
function isUsableMoment(value: unknown): value is Moment {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<Moment>
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.content === 'string' &&
    typeof candidate.createdAt === 'number' &&
    Number.isFinite(candidate.createdAt) &&
    !Number.isNaN(new Date(candidate.createdAt).getTime())
  )
}

/* 从候选集合均匀随机抽取一条：
   - 候选为空返回 null，不产生任何假记录；
   - 只有一条时直接返回这一条（允许反复抽中）；
   - 多于一条时先排除上一次抽中的 id，再在剩余记录里均匀随机，保证连续两次不重复；
   - random 可注入，默认使用 Math.random，不依赖任何随机算法库。 */
export function pickRandomMoment(
  candidates: readonly Moment[],
  previousId: string | null = null,
  random: () => number = Math.random,
): Moment | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null

  const usable = candidates.filter(isUsableMoment)
  if (usable.length === 0) return null
  if (usable.length === 1) return usable[0]

  const remaining = previousId === null ? usable : usable.filter((moment) => moment.id !== previousId)
  const pool = remaining.length > 0 ? remaining : usable

  const raw = random()
  const normalizedRandom = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0
  const index = Math.floor(normalizedRandom * pool.length)
  return pool[index] ?? pool[0]
}

/* 按设备本地时区格式化原始收藏时间：完整年月日、星期与具体时间。
   formatMomentDate / formatMomentTime 都基于本地 getter，不使用 UTC 切日。 */
export function formatMomentArchiveDate(timestamp: number): MomentArchiveDate {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('无效的时间戳。')
  }
  return {
    date: formatMomentDate(timestamp),
    weekday: WEEKDAY_LABELS[date.getDay()],
    time: formatMomentTime(timestamp),
  }
}
