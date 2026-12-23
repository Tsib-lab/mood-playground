import { toolOption, type ReleaseTool } from '../types'
import { ToolIcon } from './ToolIcons'

interface ToolBadgeProps {
  tool: ReleaseTool | null
  active: boolean
}

/* 舞台右下角的工具徽章：未选工具时留一个虚线圆占位。 */
export function ToolBadge({ tool, active }: ToolBadgeProps) {
  if (!tool) {
    return (
      <div
        role="img"
        aria-label="还没有选择工具"
        className="pointer-events-none absolute right-0 bottom-0 flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-ink/20 bg-white/40"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-ink/20" />
      </div>
    )
  }

  const item = toolOption(tool)

  return (
    <div
      className={[
        'pointer-events-none absolute right-0 bottom-0 inline-flex items-center gap-2 rounded-full border border-ink/8 bg-white/80 px-3 py-1.5 shadow-[0_6px_18px_rgba(91,85,99,0.08)] backdrop-blur-sm',
        active ? 'lp-badge-sway' : '',
      ].join(' ')}
    >
      <ToolIcon tool={tool} className="h-4 w-4 text-ink/70" />
      <span className="text-[11px] font-medium text-ink/80">{item.label}</span>
    </div>
  )
}
