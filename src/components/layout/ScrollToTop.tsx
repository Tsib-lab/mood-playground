import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * 路由切换时把窗口滚回顶部。
 * 只跟随 pathname 变化：弹层开关、搜索筛选等不改变路由的交互不会被干扰。
 * 使用 useLayoutEffect 在浏览器绘制前复位，避免新页面先按旧滚动位置闪一帧。
 * 使用 behavior: 'instant' 跳过全局 html { scroll-behavior: smooth }，
 * 避免从长页面跳转时出现长距离滚动动画，也更符合「减少动态效果」偏好。
 */
export default function ScrollToTop() {
  const { pathname } = useLocation()

  // 前进 / 后退的滚动位置也交给本组件统一复位，
  // 关闭浏览器自带的滚动恢复，避免它异步把旧位置盖回顶部。
  useLayoutEffect(() => {
    if (!('scrollRestoration' in history)) return
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => {
      history.scrollRestoration = previous
    }
  }, [])

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])

  return null
}
