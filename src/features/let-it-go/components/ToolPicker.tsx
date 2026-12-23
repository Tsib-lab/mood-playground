import { useEffect, useRef, useState } from 'react'
import { RELEASE_TOOLS, type ReleaseTool } from '../types'
import { ToolIcon } from './ToolIcons'

interface ToolPickerProps {
  value: ReleaseTool | null
  onArm: (tool: ReleaseTool) => void
}

/* 轻轻下压回弹的确认时长：让「选中」被看见，再进入释放步骤。 */
const ARM_DELAY = 240

const TONES: Record<ReleaseTool, { tile: string; ring: string }> = {
  mallet: { tile: 'bg-blush', ring: 'ring-blush-ink/50' },
  pin: { tile: 'bg-cloud', ring: 'ring-cloud-ink/60' },
  wand: { tile: 'bg-lilac', ring: 'ring-lilac-ink/50' },
}

export function ToolPicker({ value, onArm }: ToolPickerProps) {
  const [pending, setPending] = useState<ReleaseTool | null>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const handlePick = (tool: ReleaseTool) => {
    if (pending) return
    setPending(tool)
    timerRef.current = window.setTimeout(() => onArm(tool), ARM_DELAY)
  }

  return (
    <div>
      <p
        id="lp-tool-label"
        className="text-xs font-medium tracking-wide text-ink-soft uppercase"
      >
        用什么释放
      </p>
      <div
        role="radiogroup"
        aria-labelledby="lp-tool-label"
        className="mt-3 grid grid-cols-3 gap-2.5 sm:gap-3"
      >
        {RELEASE_TOOLS.map((item) => {
          const selected = value === item.id || pending === item.id
          const tone = TONES[item.id]
          const pressing = pending === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={value === item.id}
              onClick={() => handlePick(item.id)}
              className={[
                'group flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3.5 text-center transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                selected
                  ? `border-transparent bg-white shadow-[0_10px_24px_rgba(91,85,99,0.08)] ring-1 ${tone.ring} ${pressing ? 'scale-[0.97]' : '-translate-y-0.5'}`
                  : 'border-ink/8 bg-white/55 hover:-translate-y-0.5 hover:bg-white/85',
              ].join(' ')}
            >
              <span
                className={[
                  'flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-200',
                  tone.tile,
                  pressing ? 'scale-95' : 'group-hover:scale-105',
                ].join(' ')}
              >
                <ToolIcon tool={item.id} className="h-6 w-6 text-ink/70" />
              </span>
              <span className="text-[12px] leading-tight font-medium text-ink sm:text-[13px]">
                {item.label}
              </span>
              <span className="text-[11px] leading-none text-ink-soft">
                {item.caption}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
