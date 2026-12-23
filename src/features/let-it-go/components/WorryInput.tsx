import { useEffect, useRef } from 'react'
import { MAX_WORRY_LENGTH } from '../types'

interface WorryInputProps {
  value: string
  onChange: (value: string) => void
  onContinue: () => void
}

const MAX_HEIGHT = 160

/**
 * 一张没有边框线的软卡片，不是传统表单：
 * 不用 <form>、不设 name、关闭自动填充，内容只回传给页面内存状态。
 */
export function WorryInput({ value, onChange, onContinue }: WorryInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`
    // 仅桌面端自动聚焦；移动端不主动唤起键盘。
    if (window.matchMedia('(min-width: 1024px)').matches) {
      el.focus()
    }
  }, [])

  const handleChange = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`
    onChange(el.value)
  }

  const canContinue = value.trim().length > 0

  return (
    <div className="mt-6">
      <div className="rounded-3xl border border-ink/8 bg-white/70 p-4 shadow-[0_10px_30px_rgba(91,85,99,0.05)] backdrop-blur-sm transition-[border-color,box-shadow] duration-300 focus-within:border-blush-deep focus-within:shadow-[0_10px_30px_rgba(227,172,164,0.2)] sm:p-5">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => handleChange(event.target)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              onContinue()
            }
          }}
          rows={2}
          maxLength={MAX_WORRY_LENGTH}
          placeholder="写下来吧，只给自己看…"
          autoComplete="off"
          aria-label="心里装着什么事？"
          style={{ minHeight: 56, maxHeight: MAX_HEIGHT }}
          className="block w-full resize-none bg-transparent text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-soft/60"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="hidden text-[11px] text-ink-soft/70 sm:inline">
            Enter 换行 · Ctrl / ⌘ + Enter 继续
          </span>
          <span className="ml-auto text-[11px] tabular-nums text-ink-soft/70">
            {value.length} / {MAX_WORRY_LENGTH}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onContinue}
        disabled={!canContinue}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-cream shadow-lg shadow-ink/15 transition-all duration-300 enabled:hover:-translate-y-0.5 enabled:hover:bg-ink/90 enabled:hover:shadow-xl enabled:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-35 sm:w-auto"
      >
        下一步
        <svg
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  )
}
