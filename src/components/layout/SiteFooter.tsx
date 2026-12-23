import { BrandMark } from '../decor/Decor'

export default function SiteFooter() {
  return (
    <footer className="border-t border-ink/5">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 sm:flex-row sm:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-4 w-9" />
          <span className="text-sm font-medium text-ink">Mood Playground</span>
        </div>
        <p className="text-center text-xs text-ink-soft sm:text-right">
          温柔一点，你已经做得很好了。
        </p>
      </div>
    </footer>
  )
}
