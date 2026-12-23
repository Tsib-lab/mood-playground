import { useMemo, useState, type CSSProperties } from 'react'
import type { BalloonColorOption, ReleaseTool } from '../types'
import { MalletFx } from './screenFx/MalletFx'
import { PinFx } from './screenFx/PinFx'
import { WandFx } from './screenFx/WandFx'
import type { FxContext, FxDirector } from './screenFx/ctx'

export type { ScreenPhase } from './screenFx/ctx'

interface ScreenBurstProps {
  tool: ReleaseTool
  color: BalloonColorOption
  /* 释放演出阶段；尚未开始（idle）时不设 data-phase，所有全屏元素保持透明待命。 */
  phase: 'windup' | 'burst' | 'afterglow' | 'idle'
  /* 气球命中点在视口坐标系中的位置（px），三套导演共同的爆破起点。 */
  origin: { x: number; y: number }
}

type ScreenStyle = CSSProperties & Record<`--${string}`, string>

/* 共享舞台，三套独立视觉导演：外壳只负责视口/坐标/阶段与分发，不包含任何工具专属的粒子或动画分支。 */
const DIRECTORS: Record<ReleaseTool, FxDirector> = {
  mallet: MalletFx,
  pin: PinFx,
  wand: WandFx,
}

/**
 * 全屏冲击层外壳：通过 portal 挂到 body，脱离 main 的 overflow-hidden 与舞台坐标系，
 * 以气球命中点的视口坐标 (origin) 为原点铺满整个视口。
 * 仅在 windup/burst/afterglow 期间存在；进入 collapse 时随演出层一起卸载，画面彻底清空。
 */
export function ScreenBurst({ tool, color, phase, origin }: ScreenBurstProps) {
  const [viewport] = useState(() => ({
    w: typeof window === 'undefined' ? 1440 : window.innerWidth,
    h: typeof window === 'undefined' ? 900 : window.innerHeight,
  }))
  const { w, h } = viewport

  // 冲击波/光环需要覆盖离原点最远的视口角落，并留出越过边缘的余量。
  const maxCorner = useMemo(
    () =>
      Math.max(
        Math.hypot(origin.x, origin.y),
        Math.hypot(w - origin.x, origin.y),
        Math.hypot(origin.x, h - origin.y),
        Math.hypot(w - origin.x, h - origin.y),
      ),
    [origin.x, origin.y, w, h],
  )
  const sizeScale = Math.min(1.08, Math.max(0.7, Math.min(w, h) / 820))
  const biasScale = Math.min(1.12, Math.max(0.62, Math.min(w, h) / 900))

  const ctx = useMemo<FxContext>(
    () => ({ tool, color, phase, origin, viewport, maxCorner, sizeScale, biasScale }),
    [tool, color, phase, origin, viewport, maxCorner, sizeScale, biasScale],
  )
  const Director = DIRECTORS[tool]
  const screenStyle: ScreenStyle = {
    '--lp-ox': `${origin.x.toFixed(1)}px`,
    '--lp-oy': `${origin.y.toFixed(1)}px`,
    '--lp-accent': color.shade,
  }

  return (
    <div
      aria-hidden="true"
      className="lp-screen pointer-events-none fixed inset-0 overflow-hidden"
      data-tool={tool}
      data-phase={phase === 'idle' ? undefined : phase}
      style={screenStyle}
    >
      <Director ctx={ctx} />
    </div>
  )
}
