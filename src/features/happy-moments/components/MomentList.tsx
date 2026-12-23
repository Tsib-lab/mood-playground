import { formatMomentDayLabel, toLocalDateKey } from '../date'
import type { Moment } from '../types'
import MomentCard from './MomentCard'

interface MomentListProps {
  /* 已由 listMoments() 按 createdAt 倒序排列。 */
  moments: Moment[]
  referenceTime: number
  onSelectMoment: (moment: Moment, trigger: HTMLElement) => void
}

interface MomentDayGroup {
  key: string
  label: string
  moments: Moment[]
}

/* 按本地自然日分组，保持传入的倒序；跨月、跨年由本地日期键自然区分。 */
function groupMomentsByLocalDay(moments: Moment[], referenceTime: number): MomentDayGroup[] {
  const groups: MomentDayGroup[] = []
  const groupByKey = new Map<string, MomentDayGroup>()

  for (const moment of moments) {
    const key = toLocalDateKey(moment.createdAt)
    let group = groupByKey.get(key)
    if (!group) {
      group = {
        key,
        label: formatMomentDayLabel(moment.createdAt, referenceTime),
        moments: [],
      }
      groupByKey.set(key, group)
      groups.push(group)
    }
    group.moments.push(moment)
  }

  return groups
}

export default function MomentList({
  moments,
  referenceTime,
  onSelectMoment,
}: MomentListProps) {
  const groups = groupMomentsByLocalDay(moments, referenceTime)

  return (
    <div className="space-y-10 sm:space-y-12">
      {groups.map((group) => {
        const headingId = `moment-day-${group.key}`
        return (
          <section key={group.key} aria-labelledby={headingId}>
            <div className="mb-5 flex items-center gap-3 sm:mb-6">
              <h3
                id={headingId}
                className="text-lg font-medium tracking-tight text-ink sm:text-xl"
              >
                {group.label}
              </h3>
              <span className="rounded-full border border-ink/8 bg-white/60 px-2.5 py-0.5 text-[11px] text-ink-soft">
                {group.moments.length} 件
              </span>
              <span
                aria-hidden="true"
                className="h-px flex-1 bg-gradient-to-r from-ink/10 to-transparent"
              />
            </div>

            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {group.moments.map((moment) => (
                <li key={moment.id} className="h-full">
                  <MomentCard moment={moment} onSelect={onSelectMoment} />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
