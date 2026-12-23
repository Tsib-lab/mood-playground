import { Link } from 'react-router-dom'
import { Cloud, Star } from '../components/decor/Decor'
import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'

const QUICK_LINKS = [
  { to: '/let-it-go', label: '释放烦恼' },
  { to: '/happy-moments', label: '快乐收藏' },
  { to: '/playroom', label: '放松空间' },
]

/**
 * 未匹配路由的 404 页面：延续奶油白与柔光装饰，给出明确的返回首页入口。
 */
export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream" data-not-found-page>
      <SiteHeader />

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-5 py-14 sm:px-8 sm:py-20">
        {/* 与首页一致的柔光背景 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-blush/50 blur-3xl" />
          <div className="absolute -right-20 top-16 h-80 w-80 rounded-full bg-cloud/50 blur-3xl" />
          <div className="absolute -bottom-16 left-1/4 h-72 w-72 rounded-full bg-lilac/40 blur-3xl" />
          <div className="absolute bottom-8 right-1/4 h-56 w-56 rounded-full bg-mint/45 blur-3xl" />
        </div>

        <section className="relative w-full max-w-xl text-center">
          {/* 柔和的 404 大字，周围点缀云朵与星芒 */}
          <div className="relative mx-auto flex h-32 w-full max-w-sm items-center justify-center sm:h-40">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <Cloud className="animate-drift absolute left-0 top-3 w-20 text-cloud sm:w-24" />
              <Cloud
                className="animate-float-soft absolute bottom-2 right-0 w-14 text-lilac/85 sm:w-16"
                style={{ animationDelay: '1.2s' }}
              />
              <Star className="animate-twinkle absolute bottom-5 left-[14%] h-4 w-4 text-blush-ink/70" />
              <Star
                className="animate-twinkle absolute right-[15%] top-1 h-4 w-4 text-lilac-ink/70"
                style={{ animationDelay: '1.5s' }}
              />
              <Star
                className="animate-twinkle absolute bottom-1 left-1/2 h-3 w-3 text-mint-ink/70"
                style={{ animationDelay: '2.2s' }}
              />
            </div>
            <span className="relative bg-gradient-to-br from-blush-ink via-lilac-ink to-cloud-ink bg-clip-text text-[5rem] font-medium leading-none tracking-[0.06em] text-transparent tabular-nums sm:text-[6.5rem]">
              404
            </span>
          </div>

          <span className="mt-5 inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-4 py-1.5 text-xs text-ink-soft">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-deep" />
            这页小角落走丢了
          </span>

          <h1 className="mt-4 text-2xl font-medium leading-snug tracking-tight text-ink sm:text-3xl">
            好像没有找到这一页。
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink-soft sm:text-base">
            地址可能写错了，或者这页已经悄悄搬走。没关系，回到首页，还有几处温柔的小地方等你。
          </p>

          <div className="mt-7 flex justify-center">
            <Link
              to="/"
              data-not-found-home
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-[background-color,box-shadow,transform] duration-300 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/50 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-reduce:transition-none sm:w-auto"
            >
              <svg
                viewBox="0 0 16 16"
                className="h-4 w-4"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2.5 7.2 8 2.8l5.5 4.4M4 6.4v6.1c0 .6.5 1.1 1.1 1.1h5.8c.6 0 1.1-.5 1.1-1.1V6.4"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              返回首页
            </Link>
          </div>

          <nav
            aria-label="也可以去这些页面看看"
            className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-ink-soft"
          >
            {QUICK_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="inline-flex items-center rounded-full px-2 py-1 underline decoration-ink/20 underline-offset-4 transition-colors duration-200 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-reduce:transition-none"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
