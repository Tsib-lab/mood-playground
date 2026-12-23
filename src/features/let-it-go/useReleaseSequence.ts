import { useEffect, useState } from 'react'
import {
  REDUCED_RELEASE_TIMELINE,
  toolOption,
  type ReleasePhase,
  type ReleaseTimeline,
  type ReleaseTool,
  type Step,
} from './types'

const NEXT_PHASE: Record<Exclude<ReleasePhase, 'idle' | 'done'>, ReleasePhase> = {
  windup: 'burst',
  burst: 'afterglow',
  afterglow: 'collapse',
  collapse: 'reveal',
  reveal: 'done',
}

function phaseDurationMs(
  phase: Exclude<ReleasePhase, 'idle' | 'done'>,
  timeline: ReleaseTimeline,
): number {
  switch (phase) {
    case 'windup':
      return timeline.windupMs
    case 'burst':
      return timeline.burstMs
    case 'afterglow':
      return timeline.afterglowMs
    case 'collapse':
      return timeline.collapseMs
    case 'reveal':
      return timeline.revealMs
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return reduced
}

export interface ReleaseSequence {
  /* 当前视觉演出阶段；非 result 步骤固定为 idle。 */
  phase: ReleasePhase
  /* 当前演出使用的时间轴；非 result 步骤为 null。 */
  timeline: ReleaseTimeline | null
  reducedMotion: boolean
  /* reveal 阶段起才允许挂载结果卡。 */
  resultVisible: boolean
  /* reveal 结束后（done）才把焦点交给结果标题。 */
  resultReady: boolean
}

/**
 * 逻辑步骤仍是四步 Step：点击释放时 POP 立刻清空 worry 并进入 result，
 * 这里只负责 result 之后的视觉演出时序，不改动 useLetItGo 的业务状态。
 */
export function useReleaseSequence(step: Step, tool: ReleaseTool | null): ReleaseSequence {
  const reducedMotion = usePrefersReducedMotion()
  const [phase, setPhase] = useState<ReleasePhase>('idle')

  const active = step === 'result' && tool !== null
  const timeline: ReleaseTimeline | null = active
    ? reducedMotion
      ? REDUCED_RELEASE_TIMELINE
      : toolOption(tool).timeline
    : null

  // 点击释放后的第一帧就按 windup 渲染，避免在副作用同步前先闪出 idle。
  const currentPhase: ReleasePhase = active
    ? phase === 'idle'
      ? 'windup'
      : phase
    : 'idle'

  // 步骤进入 result 时从 windup 开始；离开 result（重置、返回等）立即回到 idle。
  useEffect(() => {
    if (step === 'result' && tool !== null) {
      setPhase((current) => (current === 'windup' ? current : 'windup'))
    } else {
      setPhase((current) => (current === 'idle' ? current : 'idle'))
    }
  }, [step, tool])

  // 每次只挂一个阶段定时器：阶段变化、组件卸载、重置或离开 result 都会清理。
  useEffect(() => {
    if (!active || !timeline) return
    if (currentPhase === 'idle' || currentPhase === 'done') return

    const nextPhase = NEXT_PHASE[currentPhase]
    const timer = window.setTimeout(() => {
      setPhase(nextPhase)
    }, phaseDurationMs(currentPhase, timeline))

    return () => window.clearTimeout(timer)
  }, [active, currentPhase, timeline])

  return {
    phase: currentPhase,
    timeline,
    reducedMotion,
    resultVisible: active && (currentPhase === 'reveal' || currentPhase === 'done'),
    resultReady: active && currentPhase === 'done',
  }
}
