import { BALLOON_COLORS, type BalloonColor } from '../types'

interface ColorPickerProps {
  value: BalloonColor
  onChange: (value: BalloonColor) => void
}

export function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <div>
      <p
        id="lp-color-label"
        className="text-xs font-medium tracking-wide text-ink-soft uppercase"
      >
        气球颜色
      </p>
      <div
        role="radiogroup"
        aria-labelledby="lp-color-label"
        className="mt-3 flex items-center gap-3.5"
      >
        {BALLOON_COLORS.map((item) => {
          const selected = item.id === value
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={item.label}
              onClick={() => onChange(item.id)}
              style={{ backgroundColor: item.body }}
              className={[
                'relative h-9 w-9 rounded-full transition-all duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-cream active:scale-95',
                selected
                  ? 'ring-2 ring-ink/35 ring-offset-2 ring-offset-cream'
                  : 'ring-1 ring-ink/10',
              ].join(' ')}
            >
              {selected && (
                <span
                  className="absolute inset-0 m-auto h-1.5 w-1.5 rounded-full bg-white"
                  aria-hidden="true"
                />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
