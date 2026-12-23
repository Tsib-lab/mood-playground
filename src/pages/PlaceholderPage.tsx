import { Link } from 'react-router-dom'
import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'

interface PlaceholderPageProps {
  title: string
}

/**
 * 预留功能的占位页：明确告知功能尚未开放，不伪装成已完成。
 */
export default function PlaceholderPage({ title }: PlaceholderPageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <SiteHeader />
      <main className="flex flex-1 items-center justify-center px-6 py-20">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-ink/15 bg-white/60">
            <span className="h-2 w-2 rounded-full bg-lilac-deep" />
          </div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            This little room is still being prepared. Come back soon — it will
            be ready to hold your feelings gently.
          </p>
          <Link
            to="/"
            className="mt-7 inline-flex items-center gap-2 rounded-full border border-ink/12 bg-white/70 px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-white"
          >
            Back to home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
