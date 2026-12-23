import type { MomentMotif as MomentMotifId } from '../types'

interface MomentMotifProps {
  motif: MomentMotifId
  className?: string
}

/* 卡片装饰图案：小星星 / 云朵 / 小太阳 / 嫩芽，使用 currentColor 取对应卡片重音色。 */
export default function MomentMotif({ motif, className }: MomentMotifProps) {
  if (motif === 'cloud') {
    return (
      <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true" focusable="false">
        <g fill="currentColor">
          <circle cx="10.5" cy="19.5" r="5.2" />
          <circle cx="16.2" cy="15.2" r="6.6" />
          <circle cx="22" cy="19.5" r="5.2" />
          <rect x="7" y="19" width="18.5" height="6.2" rx="3.1" />
        </g>
        <path
          d="M12.2 13.7a4 4 0 0 1 3-2.4"
          stroke="#ffffff"
          strokeOpacity="0.5"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  if (motif === 'sun') {
    return (
      <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true" focusable="false">
        <circle cx="16" cy="16" r="5.6" fill="currentColor" />
        <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M16 3v2.6M16 26.4V29M3 16h2.6M26.4 16H29M6.8 6.8l1.9 1.9M23.3 23.3l1.9 1.9M25.2 6.8l-1.9 1.9M8.7 23.3l-1.9 1.9" />
        </g>
        <circle cx="14" cy="14" r="1.6" fill="#ffffff" fillOpacity="0.5" />
      </svg>
    )
  }

  if (motif === 'sprout') {
    return (
      <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true" focusable="false">
        <path d="M16 27V13.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path
          d="M16 17.4c-5.3.2-8.4-2.4-8.9-7.1 5.1-.3 8.4 2.2 8.9 7.1Z"
          fill="currentColor"
        />
        <path
          d="M16 13.2c.5-5 3.6-7.6 8.6-7.3-.3 4.7-3.2 7.4-8.6 7.3Z"
          fill="currentColor"
        />
        <path
          d="M10 27h12"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true" focusable="false">
      <path
        d="M16 4.6l3.4 6.9 7.6 1.1-5.5 5.4 1.3 7.6L16 22l-6.8 3.6 1.3-7.6L5 12.6l7.6-1.1L16 4.6Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="13.4" cy="13.2" r="1.5" fill="#ffffff" fillOpacity="0.45" />
    </svg>
  )
}
