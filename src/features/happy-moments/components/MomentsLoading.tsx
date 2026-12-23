/* 读取 IndexedDB 期间的骨架占位，结构与工具栏、日期分组和卡片一致。 */
export default function MomentsLoading() {
  return (
    <div aria-busy="true" aria-live="polite" aria-label="正在读取快乐收藏">
      <span className="sr-only">正在读取快乐收藏……</span>

      <div
        aria-hidden="true"
        className="rounded-[26px] border border-ink/5 bg-white/50 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span className="hm-skeleton h-10 w-full rounded-full sm:w-60 lg:w-72" />
            <span className="hm-skeleton h-10 w-full rounded-full sm:w-64" />
          </div>
          <span className="hm-skeleton h-5 w-24 rounded-full" />
        </div>
      </div>

      <div aria-hidden="true" className="mt-9 sm:mt-11">
        <div className="mb-5 flex items-center gap-3 sm:mb-6">
          <span className="hm-skeleton h-6 w-24 rounded-full" />
          <span className="hm-skeleton h-4 w-10 rounded-full" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="rounded-[26px] border border-white/70 bg-white/45 p-5 shadow-[0_16px_36px_-30px_rgba(91,85,99,0.3)] sm:min-h-[190px] sm:p-6"
            >
              <div className="flex items-center justify-between">
                <span className="hm-skeleton h-3.5 w-14 rounded-full" />
                <span className="hm-skeleton h-9 w-9 rounded-full" />
              </div>
              <div className="mt-5 space-y-2.5">
                <span className="hm-skeleton block h-3.5 w-full rounded-full" />
                <span className="hm-skeleton block h-3.5 w-11/12 rounded-full" />
                <span className="hm-skeleton block h-3.5 w-2/3 rounded-full" />
              </div>
              <span className="hm-skeleton mt-7 block h-3 w-20 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
