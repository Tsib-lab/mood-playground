import { Link } from 'react-router-dom'
import { Balloon, Cloud, Star } from '../decor/Decor'

interface FeatureCardProps {
  to: string
  eyebrow: string
  title: string
  description: string
  accent: 'blush' | 'lilac' | 'mint'
  illustration: React.ReactNode
}

const accentStyles: Record<
  FeatureCardProps['accent'],
  { tile: string; ring: string; badge: string }
> = {
  blush: {
    tile: 'bg-blush',
    ring: 'group-hover:ring-blush-deep',
    badge: 'text-blush-deep',
  },
  lilac: {
    tile: 'bg-lilac',
    ring: 'group-hover:ring-lilac-deep',
    badge: 'text-lilac-deep',
  },
  mint: {
    tile: 'bg-mint',
    ring: 'group-hover:ring-mint-deep',
    badge: 'text-mint-deep',
  },
}

function FeatureCard({
  to,
  eyebrow,
  title,
  description,
  accent,
  illustration,
}: FeatureCardProps) {
  const styles = accentStyles[accent]
  return (
    <Link
      to={to}
      className={`group relative flex flex-col rounded-3xl border border-ink/5 bg-white/60 p-6 ring-1 ring-transparent transition-all duration-300 hover:-translate-y-1.5 hover:bg-white/90 hover:shadow-xl hover:shadow-ink/10 ${styles.ring}`}
    >
      <div
        className={`relative flex h-32 items-center justify-center overflow-hidden rounded-2xl ${styles.tile}`}
      >
        {illustration}
      </div>
      <span
        className={`mt-5 text-xs font-medium tracking-wide uppercase ${styles.badge}`}
      >
        {eyebrow}
      </span>
      <h3 className="mt-1.5 text-lg font-medium text-ink">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{description}</p>
        <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink/80 transition-colors group-hover:text-ink">
        进入
        <svg
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 8h9M9 4.5 12.5 8 9 11.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </Link>
  )
}

export default function FeatureCards() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:pt-10 sm:pb-12">
      <div className="mb-8 flex flex-col gap-2 sm:mb-10">
        <h2 className="text-2xl font-medium tracking-tight text-ink sm:text-3xl">
          三种让心情变轻的小方式
        </h2>
        <p className="max-w-md text-sm text-ink-soft sm:text-base">
          今天心里需要什么，就选什么。没有催促，只有一点温柔的空间。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <FeatureCard
          to="/let-it-go"
          eyebrow="释放"
          title="释放烦恼"
          description="把烦恼装进气球里，看着它慢慢飘远，轻轻消失在视线里。"
          accent="blush"
          illustration={
            <div className="relative h-full w-full">
              <Cloud className="animate-float-soft absolute right-4 top-4 w-16 text-white/80" />
              <Balloon className="animate-float absolute bottom-2 left-8 h-24 text-blush-ink" />
              <Balloon
                className="animate-float absolute bottom-4 left-20 h-16 text-white"
                style={{ animationDelay: '1.4s' }}
              />
              <Star className="animate-twinkle absolute left-5 top-5 h-4 w-4 text-white" />
            </div>
          }
        />

        <FeatureCard
          to="/happy-moments"
          eyebrow="收藏"
          title="快乐收藏"
          description="把让你嘴角上扬的小事留下来，攒成一只可以慢慢回看的快乐罐。"
          accent="lilac"
          illustration={
            <div className="relative flex h-full w-full items-center justify-center">
              {/* 简约玻璃罐 */}
              <div className="relative">
                <div className="absolute -top-2 left-1/2 h-2 w-9 -translate-x-1/2 rounded-full bg-white" />
                <div className="h-20 w-16 rounded-b-2xl rounded-t-lg border border-white/90 bg-white/55 backdrop-blur-sm" />
                <Star className="animate-twinkle absolute left-3 top-6 h-3.5 w-3.5 text-lilac-ink" />
                <Star
                  className="animate-twinkle absolute right-3 top-10 h-3 w-3 text-white"
                  style={{ animationDelay: '1s' }}
                />
                <Star
                  className="animate-twinkle absolute left-6 top-12 h-2.5 w-2.5 text-lilac-ink"
                  style={{ animationDelay: '1.8s' }}
                />
              </div>
            </div>
          }
        />

        <FeatureCard
          to="/playroom"
          eyebrow="放松"
          title="放松空间"
          description="捏一捏软乎乎的云朵，拨一拨细细的沙，让紧绷的思绪慢慢松下来。"
          accent="mint"
          illustration={
            <div className="relative flex h-full w-full items-center justify-center gap-2">
              <span className="animate-float h-10 w-10 rounded-full border border-white bg-white/60" />
              <span
                className="animate-float-soft h-14 w-14 rounded-full border border-white bg-mint-ink/70"
                style={{ animationDelay: '0.8s' }}
              />
              <span
                className="animate-float h-8 w-8 rounded-full border border-white bg-white/50"
                style={{ animationDelay: '1.6s' }}
              />
            </div>
          }
        />
      </div>
    </section>
  )
}
