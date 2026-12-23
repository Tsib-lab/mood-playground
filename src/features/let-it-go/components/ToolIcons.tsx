import type { ReleaseTool } from '../types'

interface IconProps {
  className?: string
}

/* 小木槌：槌头略倾，手柄落向右下。 */
function MalletIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect
        x="3.2"
        y="2.6"
        width="10.4"
        height="7.2"
        rx="2.2"
        transform="rotate(-22 8.4 6.2)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M12.2 9.6 18.6 17.8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

/* 小针：细针斜置，右上带圆头。 */
function PinIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M6 18.4 15.6 8.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="17.2" cy="7.2" r="2.3" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17.2" cy="7.2" r="0.7" fill="currentColor" />
    </svg>
  )
}

/* 魔法棒：细杆末端一颗四角星。 */
function WandIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M4.6 19.4 14.6 9.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17.6 3.2l1.15 3.05L21.8 7.4l-3.05 1.15L17.6 11.6l-1.15-3.05L13.4 7.4l3.05-1.15z"
        fill="currentColor"
      />
      <circle cx="10.2" cy="5.6" r="0.9" fill="currentColor" />
    </svg>
  )
}

const ICONS = {
  mallet: MalletIcon,
  pin: PinIcon,
  wand: WandIcon,
} as const

export function ToolIcon({
  tool,
  className,
}: {
  tool: ReleaseTool
  className?: string
}) {
  const Icon = ICONS[tool]
  return <Icon className={className} />
}
