import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { BrandMark } from '../decor/Decor'

const navItems = [
  { label: '首页', to: '/' },
  { label: '释放烦恼', to: '/let-it-go' },
  { label: '快乐收藏', to: '/happy-moments' },
  { label: '放松空间', to: '/playroom' },
]

export default function SiteHeader() {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()

  // 路由跳转后自动收起移动端菜单，避免遮住新页面内容。
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Esc 关闭菜单，并把焦点交还给触发按钮。
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <header className="sticky top-0 z-40 border-b border-ink/5 bg-cream/80 backdrop-blur-md">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between gap-4 px-5 py-3 sm:px-8 sm:py-3.5">
          <NavLink
            to="/"
            className="flex min-w-0 items-center gap-2.5"
            aria-label="Mood Playground 首页"
          >
            <BrandMark className="h-5 w-11 shrink-0" />
            <span className="truncate text-[15px] font-medium tracking-tight text-ink">
              Mood Playground
            </span>
          </NavLink>

          {/* 桌面端：一行胶囊导航 */}
          <nav aria-label="主导航" className="hidden items-center gap-1 sm:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  [
                    'whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] transition-colors duration-200',
                    isActive
                      ? 'bg-white/90 font-medium text-ink shadow-[0_1px_2px_rgba(91,85,99,0.08)]'
                      : 'text-ink-soft hover:text-ink',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* 移动端：折叠菜单按钮 */}
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? '关闭导航菜单' : '打开导航菜单'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/10 bg-white/70 text-ink transition-colors duration-200 hover:bg-white active:scale-95 sm:hidden"
          >
            <svg
              viewBox="0 0 20 20"
              className="h-4 w-4"
              fill="none"
              aria-hidden="true"
            >
              {open ? (
                <path
                  d="M5 5l10 10M15 5 5 15"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M3.5 6.5h13M3.5 10h13M3.5 13.5h13"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              )}
            </svg>
          </button>
        </div>

        {/* 移动端展开面板：仅在打开时渲染，保证读屏与焦点不会落到隐藏项上 */}
        {open && (
          <div id="mobile-nav" className="animate-menu-in sm:hidden">
            <nav
              aria-label="移动端导航"
              className="mx-5 mb-3 flex flex-col gap-0.5 rounded-2xl border border-ink/10 bg-white/80 p-2 shadow-[0_10px_28px_rgba(91,85,99,0.08)] backdrop-blur-sm"
            >
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    [
                      'rounded-xl px-3.5 py-2.5 text-sm transition-colors duration-200',
                      isActive
                        ? 'bg-cream font-medium text-ink'
                        : 'text-ink-soft hover:bg-cream/70 hover:text-ink',
                    ].join(' ')
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>
        )}
      </div>
    </header>
  )
}
