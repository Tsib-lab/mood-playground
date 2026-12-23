import { Link } from 'react-router-dom'
import { Balloon, Cloud, Star } from '../decor/Decor'

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden">
      {/* 背景柔和渐层光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div className="absolute -left-24 top-4 h-72 w-72 rounded-full bg-blush/50 blur-3xl" />
        <div className="absolute right-0 top-24 h-80 w-80 rounded-full bg-cloud/50 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-lilac/40 blur-3xl" />
      </div>

      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-7 px-5 pb-10 pt-10 sm:gap-10 sm:px-8 sm:pb-16 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pb-16">
        {/* 文案与按钮 */}
        <div className="relative z-10 text-center lg:text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-4 py-1.5 text-xs text-ink-soft">
            <span className="h-1.5 w-1.5 rounded-full bg-mint-deep" />
            一处安放心情的温柔角落
          </span>

          <h1 className="mt-5 text-4xl font-medium leading-[1.15] tracking-tight text-ink sm:mt-6 sm:text-5xl lg:text-[3.4rem]">
            给心情留一点
            <br className="hidden sm:block" />
            <span className="relative inline-block">
              小小的空间。
              <span
                aria-hidden="true"
                className="absolute -bottom-1 left-0 h-2 w-full rounded-full bg-blush-deep/40"
              />
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-ink-soft sm:mt-5 sm:text-lg lg:mx-0">
            把沉重的烦恼放走，把小小的快乐留下。
          </p>

          <div className="mt-6 flex flex-col items-center gap-3 sm:mt-8 sm:flex-row sm:justify-center lg:justify-start">
            <Link
              to="/let-it-go"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-all duration-300 hover:-translate-y-0.5 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 active:translate-y-0 sm:w-auto"
            >
              <Balloon className="h-4 w-4 text-blush-deep transition-transform duration-300 group-hover:-rotate-6" />
              释放烦恼
            </Link>
            <Link
              to="/happy-moments"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink/12 bg-white/70 px-7 py-3.5 text-sm font-medium text-ink transition-all duration-300 hover:-translate-y-0.5 hover:border-ink/20 hover:bg-white active:translate-y-0 sm:w-auto"
            >
              <Star className="h-3.5 w-3.5 text-lilac-deep" />
              收藏一件小快乐
            </Link>
          </div>
        </div>

        {/* 漂浮装饰视觉区 */}
        <div className="relative mx-auto h-[280px] w-full max-w-md sm:h-[360px] lg:h-[420px] lg:max-w-none">
          <Cloud className="animate-drift absolute left-2 top-6 w-36 text-cloud sm:w-44" />
          <Cloud
            className="animate-float-soft absolute bottom-10 right-0 w-28 text-lilac/80 sm:w-36"
            style={{ animationDelay: '1.2s' }}
          />

          <Balloon
            className="animate-float absolute left-1/2 top-10 h-32 -translate-x-10 text-blush-deep sm:h-40"
            style={{ animationDelay: '0.4s' }}
          />
          <Balloon
            className="animate-float absolute left-1/2 top-16 h-24 translate-x-8 text-cloud-deep sm:h-28"
            style={{ animationDelay: '1.8s' }}
          />
          <Balloon
            className="animate-float absolute left-1/2 top-24 h-20 -translate-x-24 text-mint-deep sm:h-24"
            style={{ animationDelay: '2.6s' }}
          />

          <Star className="animate-twinkle absolute right-10 top-4 h-5 w-5 text-lilac-deep" />
          <Star
            className="animate-twinkle absolute left-8 top-40 h-4 w-4 text-blush-deep"
            style={{ animationDelay: '1.4s' }}
          />
          <Star
            className="animate-twinkle absolute bottom-16 left-1/2 h-6 w-6 text-cloud-deep"
            style={{ animationDelay: '2.2s' }}
          />
        </div>
      </div>
    </section>
  )
}
