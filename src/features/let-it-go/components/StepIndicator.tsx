import { STEP_LABELS, type Step } from '../types'

const ORDER: Exclude<Step, 'result'>[] = ['write', 'prepare', 'release']

export function StepIndicator({ step }: { step: Step }) {
  if (step === 'result') return null
  const activeIndex = ORDER.indexOf(step)

  return (
    <ol className="flex items-center gap-2" aria-label="步骤进度">
      {ORDER.map((key, index) => {
        const done = index < activeIndex
        const current = index === activeIndex
        return (
          <li
            key={key}
            className="flex flex-1 flex-col gap-1.5"
            aria-current={current ? 'step' : undefined}
          >
            <span
              className={[
                'h-[3px] w-full rounded-full transition-colors duration-300',
                current ? 'bg-ink' : done ? 'bg-ink/30' : 'bg-ink/10',
              ].join(' ')}
            />
            <span
              className={[
                'text-[11px] tracking-wide transition-colors duration-300',
                current ? 'text-ink' : 'text-ink-soft/70',
              ].join(' ')}
            >
              {STEP_LABELS[key]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
