import type { CSSProperties } from 'react'

interface DecorProps {
  className?: string
  style?: CSSProperties
}

/* 气球：使用 currentColor 作为主色，内部用高光与绳线增加体积感。 */
export function Balloon({ className, style }: DecorProps) {
  return (
    <svg viewBox="0 0 80 124" className={className} style={style} aria-hidden="true">
      <ellipse cx="40" cy="42" rx="26" ry="30" fill="currentColor" />
      <ellipse cx="32" cy="32" rx="9" ry="13" fill="#ffffff" opacity="0.45" />
      <path d="M40 72 L34 80 H46 Z" fill="currentColor" />
      <path
        d="M40 80 C46 92 34 100 40 116"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/* 云朵：三个圆 + 底部圆角矩形拼合成蓬松轮廓。 */
export function Cloud({ className, style }: DecorProps) {
  return (
    <svg viewBox="0 0 140 80" className={className} style={style} aria-hidden="true">
      <g fill="currentColor">
        <circle cx="40" cy="46" r="20" />
        <circle cx="70" cy="34" r="27" />
        <circle cx="100" cy="46" r="20" />
        <rect x="22" y="46" width="98" height="24" rx="12" />
      </g>
    </svg>
  )
}

/* 星芒：四角柔光星形，用于零星点缀。 */
export function Star({ className, style }: DecorProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true">
      <path
        d="M12 0 C13 7 17 11 24 12 C17 13 13 17 12 24 C11 17 7 13 0 12 C7 11 11 7 12 0 Z"
        fill="currentColor"
      />
    </svg>
  )
}

/* 品牌标记：三枚柔和圆点，与 favicon 呼应。 */
export function BrandMark({ className }: DecorProps) {
  return (
    <svg viewBox="0 0 44 16" className={className} aria-hidden="true">
      <circle cx="7" cy="8" r="6" fill="#efd2cd" />
      <circle cx="22" cy="8" r="6" fill="#d9cfea" />
      <circle cx="37" cy="8" r="6" fill="#bfe3cf" />
    </svg>
  )
}
