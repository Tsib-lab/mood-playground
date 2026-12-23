import { useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  defaultHitPoint,
  holdMs,
  type BalloonColorOption,
  type HitPoint,
  type ReleasePhase,
  type ReleaseTimeline,
  type ReleaseTool,
  type Step,
} from '../types'
import { BurstLayer } from './BurstLayer'
import { ScreenBurst } from './ScreenBurst'
import { ToolBadge } from './ToolBadge'
import { WorryBalloon } from './WorryBalloon'

interface BalloonStageProps {
  step: Step
  worry: string
  color: BalloonColorOption
  tool: ReleaseTool | null
  phase: ReleasePhase
  timeline: ReleaseTimeline | null
  reducedMotion: boolean
  onPop: () => void
}

type FxPhase = 'windup' | 'burst' | 'afterglow'

type StageVars = CSSProperties & Record<`--${string}`, string | number>

/* 全屏层在释放步骤就预先挂载（透明待命），点击前使用视口外的临时原点。 */
const OFFSCREEN_ORIGIN = { x: -2400, y: -2400 }

const HINTS: Record<Step, string> = {
  write: '它只停在这一页里。',
  prepare: '选一种让它离开的方式。',
  release: '轻点气球，让它离开。',
  result: '',
}

function fxPhaseOf(phase: ReleasePhase): FxPhase | null {
  if (phase === 'windup' || phase === 'burst' || phase === 'afterglow') {
    return phase
  }
  return null
}

export function BalloonStage({
  step,
  worry,
  color,
  tool,
  phase,
  timeline,
  reducedMotion,
  onPop,
}: BalloonStageProps) {
  // 用户点击气球的位置换算成归一化命中点，蓄力、接触与爆裂都以它为中心。
  const [hit, setHit] = useState<HitPoint | null>(null)
  const activeTool: ReleaseTool = tool ?? 'mallet'
  const hitPoint = hit ?? defaultHitPoint(activeTool)
  const floatRef = useRef<HTMLDivElement>(null)
  // 全屏冲击层以命中点的视口坐标为原点：点击瞬间从冻结中的漂浮层测量一次（与 windup 冻结位置一致）。
  const [screenOrigin, setScreenOrigin] = useState<{ x: number; y: number } | null>(null)

  const handlePop = (point: HitPoint) => {
    const el = floatRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      setScreenOrigin({
        x: rect.left + rect.width * point.u,
        y: rect.top + rect.height * point.v,
      })
    }
    setHit(point)
    onPop()
  }

  // 演出期间沿用高质量爆裂层，直到 afterglow 结束；collapse 起只收起舞台高度。
  const inReleaseFx =
    step === 'result' &&
    tool !== null &&
    (phase === 'idle' ||
      phase === 'windup' ||
      phase === 'burst' ||
      phase === 'afterglow')
  const dying = inReleaseFx
  const fxPhase = dying ? fxPhaseOf(phase) ?? 'windup' : null
  const collapsed =
    step === 'result' &&
    (phase === 'collapse' || phase === 'reveal' || phase === 'done')
  const armed = step === 'release'
  const showBalloon = step !== 'result' || dying
  const hint = HINTS[step]

  // 所有时间与命中点通过 CSS 变量下发给动画，CSS 与阶段状态机共用一份时间轴。
  const floatVars: StageVars = {
    '--lp-hit-x': `${(hitPoint.u * 100).toFixed(2)}%`,
    '--lp-hit-y': `${(hitPoint.v * 100).toFixed(2)}%`,
  }
  if (timeline) {
    floatVars['--lp-enter'] = `${timeline.enterMs}ms`
    floatVars['--lp-press'] = `${timeline.pressMs}ms`
    floatVars['--lp-hold'] = `${holdMs(timeline)}ms`
    floatVars['--lp-windup'] = `${timeline.windupMs}ms`
    floatVars['--lp-burst'] = `${timeline.burstMs}ms`
  }

  const collapseMs = timeline?.collapseMs ?? 0

  return (
    <>
    <div
      role="group"
      aria-label="气球舞台"
      className="relative mx-auto w-full max-w-md lg:max-w-none"
    >
      <div
        className={[
          'relative transition-[height] ease-out',
          collapsed ? 'h-0' : 'h-[292px] sm:h-[352px] lg:h-[448px]',
        ].join(' ')}
        style={{ transitionDuration: `${collapseMs}ms` }}
      >
        <div className="absolute inset-x-0 top-4 flex justify-center sm:top-5 lg:top-6">
          {showBalloon && (
            <div
              className="lp-shake"
              data-shake={fxPhase === 'burst' && !reducedMotion ? tool ?? undefined : undefined}
            >
              <div
                ref={floatRef}
                className="lp-float"
                data-tool={activeTool}
                data-phase={fxPhase ?? undefined}
                data-tense={fxPhase === 'windup' ? tool ?? undefined : undefined}
                style={floatVars}
              >
                <WorryBalloon
                  color={color}
                  text={worry}
                  tool={tool}
                  hit={hitPoint}
                  armed={armed}
                  dying={dying ? tool : null}
                  onPop={handlePop}
                />
                {dying && tool && !reducedMotion && (
                  <BurstLayer tool={tool} color={color} />
                )}
              </div>
            </div>
          )}
        </div>

        {hint && (
          <p
            className={[
              'absolute bottom-2 left-0 text-xs transition-colors duration-300 sm:bottom-3',
              armed ? 'text-ink/70' : 'text-ink-soft/70',
            ].join(' ')}
          >
            {hint}
          </p>
        )}

        {step !== 'result' && <ToolBadge tool={tool} active={armed} />}
      </div>
    </div>

    {step === 'release' &&
      tool &&
      !reducedMotion &&
      createPortal(
        <ScreenBurst
          tool={tool}
          color={color}
          phase="idle"
          origin={OFFSCREEN_ORIGIN}
        />,
        document.body,
      )}
    {dying &&
      tool &&
      !reducedMotion &&
      screenOrigin &&
      createPortal(
        <ScreenBurst
          tool={tool}
          color={color}
          phase={fxPhase ?? 'idle'}
          origin={screenOrigin}
        />,
        document.body,
      )}
    </>
  )
}
