import { useState } from 'react'
import { Cloud, Star } from '../components/decor/Decor'
import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'
import CloudSquishyToy from '../features/playground/components/CloudSquishyToy'
import SandTrayToy from '../features/playground/components/SandTrayToy'
import '../features/playground/playground.css'

type ToyId = 'cloud' | 'sand'

/* 每个玩具各自的一句引导文案：切换时标题、说明与徽章一起切换，
   云朵保留原有文案不变。 */
const TOY_COPY: Record<ToyId, { badge: string; title: string; description: string }> = {
  cloud: {
    badge: '放松空间 · Cloud Squishy',
    title: '捏一捏，让心情软下来',
    description: '不需要着急，轻轻按下，再慢慢松开。',
  },
  sand: {
    badge: '放松空间 · 细沙沙盘',
    title: '拨一拨细沙，让思绪慢下来',
    description: '不用刻意思考形状，轻轻划过沙面，看它慢慢流成自己的样子。',
  },
}

const TOY_OPTIONS: ReadonlyArray<{ id: ToyId; label: string }> = [
  { id: 'cloud', label: '云朵软捏捏' },
  { id: 'sand', label: '细沙沙盘' },
]

function ToyIcon({ toy }: { toy: ToyId }) {
  if (toy === 'cloud') {
    return (
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" fill="none" aria-hidden="true">
        <path
          d="M5.6 15h9.1a3.2 3.2 0 0 0 .5-6.36A4.4 4.4 0 0 0 6.4 7.8 3.7 3.7 0 0 0 5.6 15Z"
          fill="currentColor"
          opacity="0.82"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" fill="none" aria-hidden="true">
      <path
        d="M3 14.2c2.2-2.8 3.8-3.7 5.7-2.1 1.6 1.3 2.7 1.1 3.9-.5 1.2-1.6 2.7-1.8 4.4.3v2.4H3v-.1Z"
        fill="currentColor"
        opacity="0.82"
      />
      <circle cx="7.2" cy="7.6" r="1" fill="currentColor" opacity="0.7" />
      <circle cx="12.4" cy="6.2" r="0.8" fill="currentColor" opacity="0.55" />
    </svg>
  )
}

export default function PlaygroundPage() {
  const [toy, setToy] = useState<ToyId>('cloud')
  const copy = TOY_COPY[toy]

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <SiteHeader />

      <main className="relative flex-1 overflow-hidden">
        {/* 与首页一致的柔光背景 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-blush/45 blur-3xl" />
          <div className="absolute top-24 -right-20 h-80 w-80 rounded-full bg-cloud/50 blur-3xl" />
          <div className="absolute -bottom-16 left-1/4 h-72 w-72 rounded-full bg-lilac/40 blur-3xl" />
          <div className="absolute right-1/4 bottom-10 h-56 w-56 rounded-full bg-mint/40 blur-3xl" />
        </div>

        <section className="relative mx-auto w-full max-w-5xl px-4 pt-9 pb-14 sm:px-8 sm:pt-12 sm:pb-20">
          <header className="relative mx-auto max-w-2xl text-center">
            {/* 云朵与星芒：纯装饰，不参与读屏与交互 */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <Cloud className="animate-float-soft absolute -left-44 -top-1 hidden w-40 text-blush-ink/30 lg:block" />
              <Cloud className="animate-float absolute -right-48 top-8 hidden w-44 text-cloud-ink/35 lg:block" />
              <Star className="animate-twinkle absolute left-[6%] top-2 h-4 w-4 text-blush-ink/55 sm:left-[12%]" />
              <Star className="animate-twinkle absolute right-[8%] top-12 h-3 w-3 text-lilac-ink/55 [animation-delay:1.2s] sm:right-[14%]" />
              <Star className="animate-twinkle absolute right-[4%] -top-1 h-4 w-4 text-mint-ink/50 [animation-delay:2.1s] sm:right-[8%]" />
            </div>

            <div className="relative" data-toy-copy={toy}>
              <span className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-4 py-1.5 text-xs text-ink-soft">
                <span
                  aria-hidden="true"
                  className={[
                    'h-1.5 w-1.5 rounded-full transition-colors duration-300',
                    toy === 'sand' ? 'bg-[#d9b77e]' : 'bg-lilac-ink',
                  ].join(' ')}
                />
                {copy.badge}
              </span>
              <h1 className="mt-5 text-3xl font-medium tracking-tight text-ink sm:text-4xl lg:text-[2.6rem] lg:leading-tight">
                {copy.title}
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft sm:text-base">
                {copy.description}
              </p>
            </div>
          </header>

          {/* 玩具切换：移动端两个按钮等宽占满容器且不溢出，桌面端居中胶囊 */}
          <div className="mt-7 flex justify-center sm:mt-8">
            <div
              role="group"
              aria-label="选择解压玩具"
              className="inline-flex w-full max-w-sm items-center gap-1 rounded-full border border-white/75 bg-white/60 p-1 shadow-[0_16px_36px_-28px_rgba(91,85,99,0.45)] backdrop-blur-sm sm:w-auto"
            >
              {TOY_OPTIONS.map((option) => {
                const active = toy === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    data-toy-switch={option.id}
                    onClick={() => setToy(option.id)}
                    className={[
                      'inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-[background-color,color,box-shadow] duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 sm:flex-none sm:px-5 sm:text-sm',
                      active
                        ? 'bg-white text-ink shadow-[0_8px_18px_-12px_rgba(91,85,99,0.5)]'
                        : 'text-ink-soft hover:text-ink',
                    ].join(' ')}
                  >
                    <ToyIcon toy={option.id} />
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 一次只挂载当前玩具：切换时另一个组件彻底卸载，避免双画布 / 双循环 */}
          <div className="relative mt-6 sm:mt-8" data-toy-panel={toy}>
            {toy === 'cloud' ? <CloudSquishyToy /> : <SandTrayToy />}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
