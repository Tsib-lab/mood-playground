interface MomentsToastProps {
  toast: { key: number; message: string } | null
}

/* 保存成功后的轻提示：live region 常驻，仅在有消息时渲染可见的胶囊。 */
export default function MomentsToast({ toast }: MomentsToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-[70] flex justify-center px-4 sm:bottom-7"
    >
      {toast && (
        <div
          key={toast.key}
          data-moment-toast=""
          className="hm-toast inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/85 bg-white/90 px-5 py-3 text-sm text-ink shadow-[0_22px_50px_-24px_rgba(91,85,99,0.55)] backdrop-blur-sm"
        >
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-mint text-ink/75"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none">
              <path
                d="m3.4 8.3 2.9 2.9 6.3-6.4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}
    </div>
  )
}
