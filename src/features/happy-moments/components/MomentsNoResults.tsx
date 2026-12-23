import { Star } from '../../../components/decor/Decor'

interface MomentsNoResultsProps {
  onClear: () => void
}

/* 数据库里有记录、但当前搜索或时间筛选没有匹配项时的独立状态。
   与「数据库为空」的空状态区分：不提示新增，而是引导调整条件或一键恢复全部。 */
export default function MomentsNoResults({ onClear }: MomentsNoResultsProps) {
  return (
    <div
      data-moments-no-results=""
      aria-labelledby="moments-no-results-title"
      className="relative overflow-hidden rounded-[30px] border border-white/75 bg-white/50 px-5 py-12 text-center shadow-[0_24px_60px_-42px_rgba(91,85,99,0.35)] sm:px-10 sm:py-14"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-12 top-2 h-40 w-40 rounded-full bg-cloud/50 blur-3xl" />
        <div className="absolute -right-10 top-6 h-40 w-40 rounded-full bg-lilac/40 blur-3xl" />
        <div className="absolute -bottom-16 left-1/2 h-36 w-36 -translate-x-1/2 rounded-full bg-blush/35 blur-3xl" />
      </div>

      <div className="relative">
        {/* 放大镜里的小纸条：表达「找了一圈，暂时没遇到」，与空状态叠放纸条区分 */}
        <div
          aria-hidden="true"
          className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-[26px] border border-white/85 bg-white/75 shadow-[0_14px_30px_-20px_rgba(91,85,99,0.35)]"
        >
          <span className="absolute -left-2 -top-1.5 h-8 w-8 rounded-full bg-cloud/80 blur-lg" />
          <span className="absolute -bottom-2 -right-1.5 h-8 w-8 rounded-full bg-lilac/75 blur-lg" />
          <svg viewBox="0 0 48 48" className="relative h-11 w-11" fill="none" aria-hidden="true">
            <circle cx="21" cy="21" r="11" className="fill-cloud/30 stroke-ink/45" strokeWidth="1.8" />
            <path
              d="m29.4 29.4 7.8 7.8"
              className="stroke-ink/45"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M16.5 18.6h9M16.5 22.2h6.2"
              className="stroke-ink/35"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="25.6" cy="26.2" r="1.05" className="fill-blush-ink" />
          </svg>
          <Star className="absolute right-3 top-3 h-3.5 w-3.5 text-blush-ink" />
        </div>

        <h3
          id="moments-no-results-title"
          className="text-xl font-medium tracking-tight text-ink sm:text-2xl"
        >
          没有找到符合条件的快乐。
        </h3>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft sm:text-[15px]">
          换个关键词，或者试试其他时间范围吧。
        </p>

        <button
          type="button"
          data-clear-filters=""
          onClick={onClear}
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-full border border-ink/12 bg-white/80 px-6 py-3 text-sm font-medium text-ink transition-[transform,box-shadow,border-color,background-color] duration-300 hover:border-ink/20 hover:bg-white hover:shadow-[0_16px_30px_-22px_rgba(91,85,99,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] motion-reduce:transition-none"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
            <path
              d="M13 8a5 5 0 1 1-1.46-3.54M13 3.2v2.6h-2.6"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          清除搜索和筛选
        </button>
      </div>
    </div>
  )
}
