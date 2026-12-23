import { useEffect, useRef } from 'react'
import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'
import { BalloonStage } from '../features/let-it-go/components/BalloonStage'
import { ColorPicker } from '../features/let-it-go/components/ColorPicker'
import { ReleaseFeedback } from '../features/let-it-go/components/ReleaseFeedback'
import { StepIndicator } from '../features/let-it-go/components/StepIndicator'
import { ToolIcon } from '../features/let-it-go/components/ToolIcons'
import { ToolPicker } from '../features/let-it-go/components/ToolPicker'
import { WorryInput } from '../features/let-it-go/components/WorryInput'
import { colorOption, toolOption } from '../features/let-it-go/types'
import { useLetItGo } from '../features/let-it-go/useLetItGo'
import { useReleaseSequence } from '../features/let-it-go/useReleaseSequence'
import '../features/let-it-go/let-it-go.css'

export default function LetItGoPage() {
  const game = useLetItGo()
  const sequence = useReleaseSequence(game.step, game.tool)
  const panelRef = useRef<HTMLDivElement>(null)
  const lastStep = useRef(game.step)
  const resultFocused = useRef(false)

  // 普通步骤切换照旧聚焦新标题；result 步骤要等 reveal 演出结束（done）后才聚焦，
  // 避免气球还没完全释放，读屏与键盘焦点就提前进入结果标题。
  useEffect(() => {
    const stepChanged = lastStep.current !== game.step
    if (stepChanged) {
      lastStep.current = game.step
      if (game.step === 'result') resultFocused.current = false
    }

    const focusHeading = () => {
      panelRef.current
        ?.querySelector<HTMLElement>('[data-step-heading]')
        ?.focus({ preventScroll: true })
    }

    if (game.step === 'result') {
      if (!sequence.resultReady || resultFocused.current) return
      resultFocused.current = true
      focusHeading()
      return
    }

    if (!stepChanged) return
    focusHeading()
  }, [game.step, sequence.resultReady])

  const color = colorOption(game.color)
  const tool = game.tool ? toolOption(game.tool) : null
  const ghostRelease = game.step === 'result' && !sequence.resultVisible

  // 释放页正文在正常 release 与演出占位（ghost）中共用，保证面板高度完全一致。
  const releasePanel = (interactive: boolean) => (
    <>
      <h2
        data-step-heading={interactive ? true : undefined}
        tabIndex={interactive ? -1 : undefined}
        className="text-2xl font-medium tracking-tight text-ink outline-none sm:text-3xl"
      >
        先轻轻吸一口气。
      </h2>
      <p className="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-[15px]">
        准备好时，轻点气球就好。它不会被存在任何地方。
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3 py-1.5 text-xs text-ink-soft">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: color.body }}
          />
          {color.label}
        </span>
        {tool && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/70 px-3 py-1.5 text-xs text-ink-soft">
            <ToolIcon
              tool={tool.id}
              className="h-3.5 w-3.5 text-ink/70"
            />
            {tool.label}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={interactive ? game.backToPrepare : undefined}
        disabled={!interactive}
        tabIndex={interactive ? undefined : -1}
        className="mt-4 text-xs text-ink-soft underline-offset-4 transition-colors duration-200 hover:text-ink hover:underline"
      >
        换颜色或工具
      </button>
    </>
  )

  return (
    <div
      className="flex min-h-screen flex-col bg-cream"
      data-release-step={game.step}
      data-release-phase={sequence.phase}
    >
      <SiteHeader />

      <main className="relative flex flex-1 flex-col justify-center overflow-hidden">
        {/* 与首页一致的柔光背景 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-blush/45 blur-3xl" />
          <div className="absolute top-20 -right-16 h-80 w-80 rounded-full bg-cloud/50 blur-3xl" />
          <div className="absolute -bottom-12 left-1/3 h-72 w-72 rounded-full bg-lilac/40 blur-3xl" />
        </div>

        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-6 px-5 pt-6 pb-10 sm:gap-8 sm:px-8 sm:pt-10 sm:pb-14 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:gap-12 lg:pt-14 lg:pb-20">
          {/* 舞台在 DOM 里排第一：移动端在上，桌面端用 order 放到右侧 */}
          <div className="lg:order-2">
            <BalloonStage
              step={game.step}
              worry={game.worry}
              color={color}
              tool={game.tool}
              phase={sequence.phase}
              timeline={sequence.timeline}
              reducedMotion={sequence.reducedMotion}
              onPop={game.pop}
            />
          </div>

          <div
            ref={panelRef}
            className="mx-auto w-full max-w-md lg:order-1 lg:mx-0 lg:max-w-[420px]"
          >
            {ghostRelease ? (
              // 演出期间只保留释放页的布局占位：不可见、不可读、不可交互。
              <div
                data-release-ghost="true"
                aria-hidden="true"
                inert
                className="pointer-events-none opacity-0 select-none"
              >
                <StepIndicator step="release" />
                <div className="mt-5 sm:mt-6">{releasePanel(false)}</div>
              </div>
            ) : (
              <>
                {game.step !== 'result' && <StepIndicator step={game.step} />}

                <div key={game.step} className="lp-panel-in mt-5 sm:mt-6">
                  {game.step === 'write' && (
                    <>
                      <h2
                        data-step-heading
                        tabIndex={-1}
                        className="text-2xl font-medium tracking-tight text-ink outline-none sm:text-3xl"
                      >
                        心里装着什么事？
                      </h2>
                      <p className="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-[15px]">
                        没有人会看到，它只留在这一页上。
                      </p>
                      <WorryInput
                        value={game.worry}
                        onChange={game.setWorry}
                        onContinue={game.goPrepare}
                      />
                    </>
                  )}

                  {game.step === 'prepare' && (
                    <>
                      <button
                        type="button"
                        onClick={game.backToWrite}
                        className="mb-4 inline-flex items-center gap-1.5 text-xs text-ink-soft transition-colors duration-200 hover:text-ink"
                      >
                        <svg
                          viewBox="0 0 16 16"
                          className="h-3.5 w-3.5"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M9.5 4 5.5 8l4 4"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        上一步
                      </button>
                      <h2
                        data-step-heading
                        tabIndex={-1}
                        className="text-2xl font-medium tracking-tight text-ink outline-none sm:text-3xl"
                      >
                        想让它怎么离开？
                      </h2>
                      <p className="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-[15px]">
                        挑一个颜色，再选一种释放的方式。
                      </p>
                      <div className="mt-6 space-y-5">
                        <ColorPicker
                          value={game.color}
                          onChange={game.setColor}
                        />
                        <ToolPicker value={game.tool} onArm={game.arm} />
                      </div>
                    </>
                  )}

                  {game.step === 'release' && releasePanel(true)}

                  {game.step === 'result' && sequence.resultVisible && tool && (
                    <ReleaseFeedback tool={tool} onReset={game.reset} />
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  )
}
