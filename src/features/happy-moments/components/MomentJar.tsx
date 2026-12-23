import { Star } from '../../../components/decor/Decor'
import { MOMENT_COLORS, type Moment } from '../types'

type JarStatus = 'loading' | 'ready' | 'error'

interface MomentJarOverviewProps {
  status: JarStatus
  moments: Moment[]
  todayCount: number
}

interface JarDotSlot {
  x: number
  y: number
  r: number
}

const MAX_JAR_DOTS = 12

/* 玻璃罐外轮廓：罐口收窄、肩部圆润、底部厚实，所有圆点都落在内壁安全范围内。 */
const JAR_BODY_PATH =
  'M84 58 H156 C182 66 202 86 202 116 V202 C202 227 184 246 160 246 H80 C56 246 38 227 38 202 V116 C38 86 58 66 84 58 Z'

/* 12 个圆点从罐底往上逐层落位；不足 12 条记录时只在底部显示对应数量。 */
const JAR_DOT_SLOTS: readonly JarDotSlot[] = [
  { x: 72, y: 216, r: 11.5 },
  { x: 98, y: 218, r: 10 },
  { x: 124, y: 216, r: 12.5 },
  { x: 152, y: 217, r: 10.5 },
  { x: 84, y: 195, r: 11 },
  { x: 110, y: 195, r: 12 },
  { x: 138, y: 194, r: 11 },
  { x: 164, y: 193, r: 9 },
  { x: 95, y: 173, r: 10.5 },
  { x: 121, y: 172, r: 12 },
  { x: 148, y: 171, r: 10 },
  { x: 116, y: 151, r: 10 },
]

const statTileClass =
  'flex h-[58px] items-center justify-center rounded-2xl border border-white/80 bg-white/65 px-3 shadow-[0_10px_24px_-22px_rgba(91,85,99,0.4)]'
const statLabelClass = 'whitespace-nowrap text-[13px]'
const statNumberClass = 'mx-0.5 inline-block text-2xl font-medium leading-none tracking-tight'

function resolveDotColor(color: Moment['color']): string {
  return (MOMENT_COLORS.find((option) => option.id === color) ?? MOMENT_COLORS[0]).accent
}

export default function MomentJarOverview({
  status,
  moments,
  todayCount,
}: MomentJarOverviewProps) {
  const isReady = status === 'ready'
  const dotColors = isReady
    ? moments.slice(0, MAX_JAR_DOTS).map((moment) => resolveDotColor(moment.color))
    : []

  return (
    <aside
      aria-label="快乐罐概览"
      aria-busy={status === 'loading'}
      className="relative mx-auto w-full max-w-[420px] overflow-hidden rounded-[32px] border border-white/75 bg-white/55 p-5 shadow-[0_28px_70px_-38px_rgba(91,85,99,0.35)] backdrop-blur-sm sm:p-6 lg:max-w-none"
    >
      {/* 卡片内的柔和光斑 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-blush/55 blur-2xl" />
        <div className="absolute -right-12 top-16 h-44 w-44 rounded-full bg-cloud/55 blur-2xl" />
        <div className="absolute -bottom-12 left-10 h-40 w-40 rounded-full bg-mint/45 blur-2xl" />
      </div>

      <div className="relative flex items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-soft">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-ink" />
          我的快乐罐
        </p>
        <span
          aria-hidden="true"
          className="inline-flex items-center gap-1.5 text-[11px] tracking-wide text-ink-soft/75"
        >
          <Star className="h-3 w-3 text-lilac-deep/80" />
          慢慢收藏
        </span>
      </div>

      <div className="relative mx-auto mt-2 w-[204px] sm:mt-3 sm:w-[226px]">
        <Star className="animate-twinkle absolute -left-6 top-12 h-4 w-4 text-blush-ink/75" />
        <Star
          className="animate-twinkle absolute -right-5 top-28 h-5 w-5 text-lilac-ink/75"
          style={{ animationDelay: '1.3s' }}
        />
        <Star
          className="animate-twinkle absolute -left-3 bottom-10 h-3 w-3 text-cloud-ink/80"
          style={{ animationDelay: '2.1s' }}
        />

        <svg
          viewBox="0 0 240 264"
          className="hm-jar-float h-auto w-full"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <radialGradient id="hm-jar-shadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#5b5563" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#5b5563" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="hm-jar-glass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.86" />
              <stop offset="46%" stopColor="#f6fbfd" stopOpacity="0.56" />
              <stop offset="100%" stopColor="#cfe4f0" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id="hm-jar-floor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#dcebf3" stopOpacity="0.28" />
            </linearGradient>
            <linearGradient id="hm-jar-sheen" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.46" />
              <stop offset="38%" stopColor="#ffffff" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="hm-jar-cork" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f2e0cd" />
              <stop offset="100%" stopColor="#dcb898" />
            </linearGradient>
          </defs>

          {/* 罐底柔影 */}
          <ellipse cx="120" cy="248" rx="94" ry="13" fill="url(#hm-jar-shadow)" />

          {/* 玻璃后壁 */}
          <path d={JAR_BODY_PATH} fill="url(#hm-jar-glass)" />

          {/* 罐内底部柔光 */}
          <ellipse cx="120" cy="228" rx="58" ry="14" fill="url(#hm-jar-floor)" />

          {/* 圆点或空罐微光 */}
          {dotColors.length === 0 ? (
            <g opacity="0.6">
              <path
                d="M120 148 C122 161 128 167 141 169 C128 171 122 177 120 190 C118 177 112 171 99 169 C112 167 118 161 120 148 Z"
                fill="#b6a3dd"
                fillOpacity="0.5"
              />
              <circle cx="146" cy="147" r="3" fill="#9bc3da" fillOpacity="0.6" />
              <circle cx="95" cy="190" r="2.2" fill="#e3aca4" fillOpacity="0.55" />
            </g>
          ) : (
            dotColors.map((color, index) => {
              const slot = JAR_DOT_SLOTS[index]
              if (!slot) return null
              return (
                <g key={slot.x} data-jar-dot="">
                  <circle
                    cx={slot.x}
                    cy={slot.y}
                    r={slot.r}
                    fill={color}
                    fillOpacity="0.95"
                    stroke="#ffffff"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                  <ellipse
                    cx={slot.x - slot.r * 0.3}
                    cy={slot.y - slot.r * 0.34}
                    rx={slot.r * 0.3}
                    ry={slot.r * 0.22}
                    fill="#ffffff"
                    opacity="0.55"
                  />
                </g>
              )
            })
          )}

          {/* 玻璃前壁光泽与高光 */}
          <path d={JAR_BODY_PATH} fill="url(#hm-jar-sheen)" />
          <path
            d="M190 118 C196 148 196 178 187 204"
            fill="none"
            stroke="#9bc3da"
            strokeOpacity="0.26"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <ellipse
            cx="64"
            cy="98"
            rx="5.5"
            ry="14"
            fill="#ffffff"
            opacity="0.55"
            transform="rotate(28 64 98)"
          />
          <path
            d="M56 110 C49 136 49 170 58 200"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.78"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M190 136 C193 156 193 178 188 196"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.4"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d={JAR_BODY_PATH}
            fill="none"
            stroke="#a9cee0"
            strokeOpacity="0.55"
            strokeWidth="2.6"
          />
          <path
            d={JAR_BODY_PATH}
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.92"
            strokeWidth="1.2"
          />

          {/* 罐口玻璃边 */}
          <rect
            x="70"
            y="47"
            width="100"
            height="15"
            rx="7.5"
            fill="#ffffff"
            fillOpacity="0.7"
            stroke="#a9cee0"
            strokeOpacity="0.5"
            strokeWidth="1.8"
          />
          <path
            d="M79 54 H161"
            stroke="#ffffff"
            strokeOpacity="0.85"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* 软木罐盖 */}
          <rect
            x="84"
            y="21"
            width="72"
            height="31"
            rx="9"
            fill="url(#hm-jar-cork)"
            stroke="#c9a383"
            strokeOpacity="0.7"
            strokeWidth="1.5"
          />
          <rect x="92" y="26.5" width="28" height="5" rx="2.5" fill="#ffffff" opacity="0.36" />
          <circle cx="126" cy="38" r="1.4" fill="#c9a383" opacity="0.6" />
          <circle cx="139" cy="33" r="1.1" fill="#c9a383" opacity="0.5" />
          <circle cx="113" cy="44" r="1.1" fill="#c9a383" opacity="0.5" />
        </svg>
      </div>

      {status === 'ready' && (
        <div className="relative mt-5 grid grid-cols-2 gap-3">
          <p className={statTileClass}>
            <span className={`${statLabelClass} text-ink-soft`}>
              已收藏{' '}
              <span className={`${statNumberClass} text-ink`}>{moments.length}</span> 件
            </span>
          </p>
          <p className={statTileClass}>
            <span className={`${statLabelClass} text-ink-soft`}>
              今天{' '}
              <span className={`${statNumberClass} text-ink`}>{todayCount}</span> 件
            </span>
          </p>
        </div>
      )}

      {status === 'loading' && (
        <>
          <div className="relative mt-5 grid grid-cols-2 gap-3" aria-hidden="true">
            <div className={statTileClass}>
              <span className="hm-skeleton h-4 w-24 rounded-full" />
            </div>
            <div className={statTileClass}>
              <span className="hm-skeleton h-4 w-24 rounded-full" />
            </div>
          </div>
          <span className="sr-only">正在读取快乐收藏与数量……</span>
        </>
      )}

      {status === 'error' && (
        <>
          <div className="relative mt-5 grid grid-cols-2 gap-3">
            <p className={statTileClass}>
              <span className={`${statLabelClass} text-ink-soft/70`}>
                已收藏{' '}
                <span className={`${statNumberClass} text-ink-soft/70`}>—</span> 件
              </span>
            </p>
            <p className={statTileClass}>
              <span className={`${statLabelClass} text-ink-soft/70`}>
                今天 <span className={`${statNumberClass} text-ink-soft/70`}>—</span> 件
              </span>
            </p>
          </div>
          <p className="relative mt-2.5 text-center text-xs text-ink-soft/80">
            数量暂时读不到，稍后再试一次。
          </p>
        </>
      )}
    </aside>
  )
}
