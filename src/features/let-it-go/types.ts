export type Step = 'write' | 'prepare' | 'release' | 'result'

export type BalloonColor = 'blush' | 'lilac' | 'cloud' | 'mint'

export type ReleaseTool = 'mallet' | 'pin' | 'wand'

/**
 * 释放演出的视觉阶段（与逻辑步骤 Step 分离）：
 * windup（工具入场/爆裂前）→ burst（气球本体爆裂）→ afterglow（碎片飞散、飘远淡出）
 * → collapse（画面清空后的安静留白/舞台收起）→ reveal（结果卡淡入）→ done（结果稳定可聚焦）。
 */
export type ReleasePhase =
  | 'idle'
  | 'windup'
  | 'burst'
  | 'afterglow'
  | 'collapse'
  | 'reveal'
  | 'done'

/**
 * 统一的工具演出时间轴，同时驱动阶段切换、CSS 动画与蓄力时间变量：
 * windupMs 为点击到爆裂（接触发生）的总时长，包含三段：
 *   enterMs —— 工具从右下角徽章入场到出招姿态；
 *   pressMs —— 蓄力/挥击/压向气球，气球的压缩、凹陷或吸气就在这段完成；
 *   holdMs  —— 接触停顿（windupMs - enterMs - pressMs，小针为 50ms 定格）。
 * burstMs 对应爆裂本体动画（气球破裂、工具收势、接触闪光与冲击波）；
 * afterglowMs 对应爆裂后的消散尾段：碎片先快速飞散（约 500–700ms），再各自缓慢飘远、
 * 依次淡出（约 1400–1800ms），到该段结束时所有碎片与残留粒子均已完全隐去；
 * collapseMs 对应画面彻底清空后的安静留白（舞台空置收起），留白结束后才进入 reveal。
 */
export interface ReleaseTimeline {
  windupMs: number
  enterMs: number
  pressMs: number
  burstMs: number
  afterglowMs: number
  collapseMs: number
  revealMs: number
}

/* 接触停顿：windup 后段工具与气球同时定格的时长。 */
export function holdMs(timeline: ReleaseTimeline): number {
  return Math.max(0, timeline.windupMs - timeline.enterMs - timeline.pressMs)
}

/**
 * 命中点（相对气球盒子的归一化坐标，0–1）。
 * 每个工具限定在气球主体上的合理受力区域，既跟随用户实际点击位置，又保证
 * 画面上工具、凹陷、闪光与冲击波落在同一个点上。
 */
export interface HitPoint {
  u: number
  v: number
}

interface HitRange {
  defaultPoint: HitPoint
  u: [number, number]
  v: [number, number]
}

export const HIT_RANGES: Record<ReleaseTool, HitRange> = {
  mallet: { defaultPoint: { u: 0.5, v: 0.2 }, u: [0.3, 0.7], v: [0.12, 0.38] },
  pin: { defaultPoint: { u: 0.86, v: 0.4 }, u: [0.82, 0.9], v: [0.28, 0.54] },
  wand: { defaultPoint: { u: 0.58, v: 0.3 }, u: [0.34, 0.74], v: [0.16, 0.46] },
}

export function defaultHitPoint(tool: ReleaseTool): HitPoint {
  return HIT_RANGES[tool].defaultPoint
}

export function clampHitPoint(tool: ReleaseTool, u: number, v: number): HitPoint {
  const range = HIT_RANGES[tool]
  const clamp = (value: number, min: number, max: number) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
  return {
    u: clamp(u, range.u[0], range.u[1]),
    v: clamp(v, range.v[0], range.v[1]),
  }
}

export const MAX_WORRY_LENGTH = 80

export interface BalloonColorOption {
  id: BalloonColor
  label: string
  /* 气球主体色与暗部色，均取自站点主题色板。 */
  body: string
  shade: string
}

export const BALLOON_COLORS: BalloonColorOption[] = [
  { id: 'blush', label: '浅粉', body: '#f0c9c4', shade: '#e3aca4' },
  { id: 'lilac', label: '淡紫', body: '#d6c9f0', shade: '#b6a3dd' },
  { id: 'cloud', label: '云朵蓝', body: '#c5deee', shade: '#9bc3da' },
  { id: 'mint', label: '薄荷绿', body: '#c2e6d3', shade: '#8ecbad' },
]

export const DEFAULT_COLOR: BalloonColor = 'blush'

export interface ReleaseToolOption {
  id: ReleaseTool
  label: string
  caption: string
  /* 释放后显示的专属反馈标题。 */
  headline: string
  /* 本工具从点击释放到结果卡可交互的完整演出时间轴。 */
  timeline: ReleaseTimeline
}

export const RELEASE_TOOLS: ReleaseToolOption[] = [
  {
    id: 'mallet',
    label: '小木槌',
    caption: '轻轻一敲',
    headline: '这一下，它不再压着你了。',
    timeline: {
      windupMs: 300,
      enterMs: 120,
      pressMs: 168,
      burstMs: 460,
      /* 460ms 爆裂 + 1860ms 消散尾段 = 2320ms：碎片飞散约 0.54–0.60s，随后各自飘远淡出（尾部 1.98–2.25s 陆续消失）。 */
      afterglowMs: 1860,
      /* 画面彻底清空后的安静留白。 */
      collapseMs: 600,
      revealMs: 340,
    },
  },
  {
    id: 'pin',
    label: '小针',
    caption: '微微一刺',
    headline: '轻轻一刺，它就散了。',
    timeline: {
      windupMs: 380,
      enterMs: 160,
      pressMs: 100,
      burstMs: 320,
      /* 380ms 蓄力（缓慢接近 160 + 刺入 100 + 接触停顿 120）：停顿延长到 120ms，让针尖确实「刺进去」被看见；
         旋转/凹口回弹在 burst 起点对齐。320ms 爆裂 + 1800ms 消散尾段 = 2120ms（D 不变）。 */
      afterglowMs: 1800,
      collapseMs: 600,
      revealMs: 340,
    },
  },
  {
    id: 'wand',
    label: '魔法棒',
    caption: '一点星尘',
    headline: '它化作了小小的星尘。',
    timeline: {
      windupMs: 500,
      enterMs: 180,
      pressMs: 280,
      burstMs: 640,
      /* 640ms 爆裂 + 1820ms 消散尾段 = 2460ms：星屑上浮最久，1.98–2.38s 陆续隐去。 */
      afterglowMs: 1820,
      collapseMs: 600,
      revealMs: 340,
    },
  },
]

/**
 * prefers-reduced-motion 的独立快速流程：跳过蓄力与余韵等待，
 * 只保留 180ms 气球淡出（对应现有 lp-balloon-fade）、120ms 收起与 160ms 结果渐入。
 */
export const REDUCED_RELEASE_TIMELINE: ReleaseTimeline = {
  windupMs: 0,
  enterMs: 0,
  pressMs: 0,
  burstMs: 180,
  afterglowMs: 0,
  collapseMs: 120,
  revealMs: 160,
}

export function colorOption(id: BalloonColor): BalloonColorOption {
  return BALLOON_COLORS.find((item) => item.id === id) ?? BALLOON_COLORS[0]
}

export function toolOption(id: ReleaseTool): ReleaseToolOption {
  return RELEASE_TOOLS.find((item) => item.id === id) ?? RELEASE_TOOLS[0]
}

export const STEP_LABELS: Record<Exclude<Step, 'result'>, string> = {
  write: '写下烦恼',
  prepare: '准备释放',
  release: '释放时刻',
}
