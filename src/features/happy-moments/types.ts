/* 「快乐收藏」数据模型、可选项配置与校验规则。
   本文件只包含纯类型与纯函数，不依赖 Dexie 或任何浏览器存储。 */

export type MomentColor = 'blush' | 'lilac' | 'cloud' | 'mint'

export type MomentMotif = 'star' | 'cloud' | 'sun' | 'sprout'

export interface Moment {
  id: string
  content: string
  color: MomentColor
  motif: MomentMotif
  /* 创建时间（毫秒时间戳），编辑时保持不变。 */
  createdAt: number
  /* 最近一次编辑时间（毫秒时间戳）。 */
  updatedAt: number
}

/* 新增记录时由调用方提供的内容，id 与时间戳由数据层生成。 */
export interface MomentDraft {
  content: string
  color: MomentColor
  motif: MomentMotif
}

/* 编辑记录时允许修改的字段，未提供的字段保持原值。 */
export interface MomentPatch {
  content?: string
  color?: MomentColor
  motif?: MomentMotif
}

export const MOMENT_CONTENT_MIN_LENGTH = 1
export const MOMENT_CONTENT_MAX_LENGTH = 200

export interface MomentColorOption {
  id: MomentColor
  label: string
  /* 卡片底色，取自站点主题色板。 */
  background: string
  /* 装饰与描边的重音色。 */
  accent: string
}

export const MOMENT_COLORS: readonly MomentColorOption[] = [
  { id: 'blush', label: '浅粉', background: '#f7e6e3', accent: '#e3aca4' },
  { id: 'lilac', label: '淡紫', background: '#eae4f4', accent: '#b6a3dd' },
  { id: 'cloud', label: '云朵蓝', background: '#dcebf3', accent: '#9bc3da' },
  { id: 'mint', label: '薄荷绿', background: '#e3f1e9', accent: '#8ecbad' },
]

export const DEFAULT_MOMENT_COLOR: MomentColor = 'blush'

export interface MomentMotifOption {
  id: MomentMotif
  label: string
}

export const MOMENT_MOTIFS: readonly MomentMotifOption[] = [
  { id: 'star', label: '小星星' },
  { id: 'cloud', label: '云朵' },
  { id: 'sun', label: '小太阳' },
  { id: 'sprout', label: '嫩芽' },
]

export const DEFAULT_MOMENT_MOTIF: MomentMotif = 'star'

export type MomentValidationField = 'id' | 'content' | 'color' | 'motif' | 'patch'

export type MomentValidationCode =
  | 'ID_INVALID'
  | 'CONTENT_INVALID_TYPE'
  | 'CONTENT_EMPTY'
  | 'CONTENT_TOO_LONG'
  | 'COLOR_INVALID'
  | 'MOTIF_INVALID'
  | 'PATCH_EMPTY'

/* 校验失败时抛出的领域错误，UI 可依据 code 定位提示文案。 */
export class MomentValidationError extends Error {
  readonly field: MomentValidationField
  readonly code: MomentValidationCode

  constructor(
    field: MomentValidationField,
    code: MomentValidationCode,
    message: string,
  ) {
    super(message)
    this.name = 'MomentValidationError'
    this.field = field
    this.code = code
  }
}

/* 按用户感知的字符计数（emoji 等代理对算 1 个字），与输入框字数统计保持一致。 */
export function countMomentContentLength(content: string): number {
  return Array.from(content).length
}

/* 去除首尾空白并校验：纯空白不允许保存，长度限制 1–200 字。返回清理后的内容。 */
export function normalizeMomentContent(content: unknown): string {
  if (typeof content !== 'string') {
    throw new MomentValidationError('content', 'CONTENT_INVALID_TYPE', '快乐内容必须是一段文字。')
  }

  const normalized = content.trim()

  if (normalized.length < MOMENT_CONTENT_MIN_LENGTH) {
    throw new MomentValidationError('content', 'CONTENT_EMPTY', '写一点今天让你开心的事吧。')
  }

  if (countMomentContentLength(normalized) > MOMENT_CONTENT_MAX_LENGTH) {
    throw new MomentValidationError(
      'content',
      'CONTENT_TOO_LONG',
      `快乐内容最多 ${MOMENT_CONTENT_MAX_LENGTH} 个字。`,
    )
  }

  return normalized
}

export function isMomentColor(value: unknown): value is MomentColor {
  return MOMENT_COLORS.some((option) => option.id === value)
}

export function isMomentMotif(value: unknown): value is MomentMotif {
  return MOMENT_MOTIFS.some((option) => option.id === value)
}

export function assertMomentColor(value: unknown): MomentColor {
  if (!isMomentColor(value)) {
    throw new MomentValidationError('color', 'COLOR_INVALID', '请选择一张有效的卡片颜色。')
  }
  return value
}

export function assertMomentMotif(value: unknown): MomentMotif {
  if (!isMomentMotif(value)) {
    throw new MomentValidationError('motif', 'MOTIF_INVALID', '请选择一款有效的卡片装饰。')
  }
  return value
}

export function assertMomentId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new MomentValidationError('id', 'ID_INVALID', '缺少有效的记录编号。')
  }
  return value
}
