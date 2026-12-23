/* 快乐收藏弹层共用按钮样式：新增、编辑、删除确认保持同一种胶囊按钮语言。 */

export const momentPrimaryButtonClass =
  'inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-[transform,box-shadow,background-color] duration-300 hover:bg-ink/90 hover:shadow-xl hover:shadow-ink/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 disabled:shadow-none motion-reduce:transition-none sm:w-auto'

export const momentSecondaryButtonClass =
  'inline-flex w-full items-center justify-center rounded-full border border-ink/12 bg-white/70 px-5 py-3 text-sm font-medium text-ink transition-[transform,box-shadow,border-color,background-color] duration-300 hover:border-ink/20 hover:bg-white hover:shadow-[0_16px_30px_-22px_rgba(91,85,99,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/30 disabled:cursor-not-allowed disabled:opacity-60 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto'

/* 详情页里较安静的删除入口：柔和浅粉描边，不抢「编辑」的主按钮位置。 */
export const momentSubtleDangerButtonClass =
  'inline-flex w-full items-center justify-center gap-2 rounded-full border border-blush-deep/70 bg-white/70 px-5 py-3 text-sm font-medium text-[#8d4f47] transition-[transform,box-shadow,border-color,background-color] duration-300 hover:border-blush-deep hover:bg-blush/60 hover:shadow-[0_16px_30px_-22px_rgba(141,79,71,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8d4f47] disabled:cursor-not-allowed disabled:opacity-60 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto'

/* 二次确认里的「确认删除」：明确的暖玫瑰色实心按钮，但仍保持柔和。 */
export const momentSolidDangerButtonClass =
  'inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#b4746b] px-6 py-3 text-sm font-medium text-white shadow-[0_14px_28px_-16px_rgba(180,116,107,0.55)] transition-[transform,box-shadow,background-color] duration-300 hover:bg-[#a7685f] hover:shadow-[0_18px_32px_-16px_rgba(180,116,107,0.55)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b4746b] disabled:cursor-not-allowed disabled:opacity-70 disabled:shadow-none motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:w-auto'
