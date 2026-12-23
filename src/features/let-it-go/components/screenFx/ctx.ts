import type { ComponentType } from 'react'
import type { BalloonColorOption, ReleaseTool } from '../../types'

/**
 * 全屏冲击层（共享舞台）的公共契约：
 * 只放类型与纯数学工具，不放任何工具的样式、时长或粒子配置——
 * 三套视觉导演（MalletFx / PinFx / WandFx）各自拥有独立的配置表、DOM 结构与关键帧。
 */

export type ScreenPhase = 'windup' | 'burst' | 'afterglow'

export interface FxOrigin {
  x: number
  y: number
}

export interface FxViewport {
  w: number
  h: number
}

export interface FxContext {
  tool: ReleaseTool
  color: BalloonColorOption
  /* 释放演出阶段；idle 时全屏元素透明待命（不设 data-phase）。 */
  phase: ScreenPhase | 'idle'
  /* 气球命中点的视口坐标（px），也是三套效果共同的爆破解算起点。 */
  origin: FxOrigin
  viewport: FxViewport
  /* 原点到最远视口角的距离：用于计算冲击波/光环外径与射线长度。 */
  maxCorner: number
  /* 按视口短边缩放粒子尺寸与纵向偏移，保证移动端不拥挤、桌面端有体量。 */
  sizeScale: number
  biasScale: number
}

export type FxDirector = ComponentType<{ ctx: FxContext }>

export const TAU = Math.PI * 2

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const round1 = (v: number) => Math.round(v * 10) / 10
export const floor2 = (v: number) => Math.floor(v * 100) / 100
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/* 固定种子的伪随机：同一工具、同一原点每次演出完全一致，便于逐帧复核。 */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* 从原点沿单位方向 (ux, uy) 到视口边界的距离：粒子沿该方向飞到屏幕边缘。 */
export function rayToEdge(ox: number, oy: number, ux: number, uy: number, w: number, h: number) {
  let t = Number.POSITIVE_INFINITY
  if (ux > 1e-6) t = Math.min(t, (w - ox) / ux)
  else if (ux < -1e-6) t = Math.min(t, (0 - ox) / ux)
  if (uy > 1e-6) t = Math.min(t, (h - oy) / uy)
  else if (uy < -1e-6) t = Math.min(t, (0 - oy) / uy)
  return Math.max(24, Number.isFinite(t) ? t : Math.hypot(w, h))
}
