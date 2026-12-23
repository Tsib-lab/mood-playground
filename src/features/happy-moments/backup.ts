/* 「快乐收藏」数据备份（JSON 导出 / 导入）的格式定义、序列化与纯函数校验。
   只依赖 types.ts 与 date.ts，不访问 IndexedDB、浏览器存储或网络。 */

import { toLocalDateKey } from './date'
import {
  MOMENT_CONTENT_MAX_LENGTH,
  MOMENT_CONTENT_MIN_LENGTH,
  MomentValidationError,
  assertMomentColor,
  assertMomentMotif,
  normalizeMomentContent,
  type Moment,
  type MomentColor,
  type MomentMotif,
} from './types'

export const BACKUP_APP_NAME = 'Mood Playground'
export const BACKUP_VERSION = 1
export const MOMENT_BACKUP_MIME_TYPE = 'application/json;charset=utf-8'
/* 单个备份文件的读取上限：足够容纳大量文字记录，同时避免误选超大文件拖垮页面。 */
export const MOMENT_BACKUP_MAX_FILE_BYTES = 10 * 1024 * 1024

/* 带版本号的备份文件结构；后续升级时通过 backupVersion 区分兼容范围。 */
export interface MomentBackup {
  app: typeof BACKUP_APP_NAME
  backupVersion: typeof BACKUP_VERSION
  exportedAt: string
  moments: Moment[]
}

export type BackupRecordField =
  | 'record'
  | 'id'
  | 'content'
  | 'color'
  | 'motif'
  | 'createdAt'
  | 'updatedAt'

export const BACKUP_RECORD_FIELD_LABELS: Record<BackupRecordField, string> = {
  record: '整条记录',
  id: '记录编号',
  content: '快乐内容',
  color: '卡片颜色',
  motif: '卡片装饰',
  createdAt: '创建时间',
  updatedAt: '最近更新时间',
}

export interface BackupRecordIssue {
  /* 记录在备份 moments 数组中的序号（从 1 开始）。 */
  position: number
  field: BackupRecordField
  message: string
}

export type BackupParseResult =
  | { status: 'valid'; exportedAt: string | null; total: number; moments: Moment[] }
  | { status: 'invalid-file'; message: string }
  | {
      status: 'invalid-records'
      total: number
      validCount: number
      invalidCount: number
      issues: BackupRecordIssue[]
    }

export type BackupMomentValidation =
  | { ok: true; moment: Moment }
  | { ok: false; issues: BackupRecordIssue[] }

export interface MomentImportPlan {
  /* 备份中的全部记录数。 */
  total: number
  /* 数据库中不存在、可以新增的记录（保持备份内顺序）。 */
  toAdd: Moment[]
  /* 数据库中已存在、因 id 重复而跳过的记录编号。 */
  skippedIds: string[]
  skippedCount: number
  /* 有效备份没有无效记录，固定为 0；保留字段用于统一展示口径。 */
  invalidCount: number
}

export interface MomentImportResult {
  added: Moment[]
  skippedIds: string[]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/* 有效时间戳：非负有限整数，且落在 ECMAScript Date 可表示范围内。 */
function isValidTimestamp(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 8_640_000_000_000_000
  )
}

/* 校验单条备份记录：字段必须齐全、类型正确、符合现有枚举与 1–200 字限制，
   updatedAt 不得早于 createdAt。校验通过返回只含 6 个标准字段的新对象，
   不做任何猜测或自动修复。 */
export function validateBackupMoment(value: unknown, position: number): BackupMomentValidation {
  if (!isPlainObject(value)) {
    return {
      ok: false,
      issues: [{ position, field: 'record', message: '这条记录不是有效的纸条数据。' }],
    }
  }

  const issues: BackupRecordIssue[] = []
  const addIssue = (field: BackupRecordField, message: string) => {
    issues.push({ position, field, message })
  }

  let id: string | null = null
  if (typeof value.id !== 'string' || value.id.trim().length === 0) {
    addIssue('id', '缺少有效的记录编号。')
  } else if (value.id !== value.id.trim()) {
    addIssue('id', '记录编号前后有多余空白。')
  } else {
    id = value.id
  }

  let content: string | null = null
  if (typeof value.content !== 'string') {
    addIssue('content', '快乐内容必须是一段文字。')
  } else {
    try {
      const normalized = normalizeMomentContent(value.content)
      if (normalized !== value.content) {
        addIssue('content', '快乐内容前后有多余空白。')
      } else {
        content = normalized
      }
    } catch (error) {
      addIssue(
        'content',
        error instanceof MomentValidationError
          ? error.message
          : `快乐内容需要 ${MOMENT_CONTENT_MIN_LENGTH}–${MOMENT_CONTENT_MAX_LENGTH} 个字。`,
      )
    }
  }

  let color: MomentColor | null = null
  try {
    color = assertMomentColor(value.color)
  } catch (error) {
    addIssue(
      'color',
      error instanceof MomentValidationError ? error.message : '卡片颜色不在支持范围内。',
    )
  }

  let motif: MomentMotif | null = null
  try {
    motif = assertMomentMotif(value.motif)
  } catch (error) {
    addIssue(
      'motif',
      error instanceof MomentValidationError ? error.message : '卡片装饰不在支持范围内。',
    )
  }

  let createdAt: number | null = null
  if (isValidTimestamp(value.createdAt)) {
    createdAt = value.createdAt
  } else {
    addIssue('createdAt', '创建时间不是有效的时间戳。')
  }

  let updatedAt: number | null = null
  if (isValidTimestamp(value.updatedAt)) {
    updatedAt = value.updatedAt
  } else {
    addIssue('updatedAt', '最近更新时间不是有效的时间戳。')
  }

  if (createdAt !== null && updatedAt !== null && updatedAt < createdAt) {
    addIssue('updatedAt', '最近更新时间不能早于创建时间。')
  }

  if (
    issues.length > 0 ||
    id === null ||
    content === null ||
    color === null ||
    motif === null ||
    createdAt === null ||
    updatedAt === null
  ) {
    if (issues.length === 0) {
      addIssue('record', '这条记录缺少必要的字段。')
    }
    return { ok: false, issues }
  }

  return {
    ok: true,
    moment: { id, content, color, motif, createdAt, updatedAt },
  }
}

function invalidFile(message: string): BackupParseResult {
  return { status: 'invalid-file', message }
}

/* 解析并校验整份备份文本：
   - 文件级问题（非法 JSON、app 不匹配、版本不支持、缺少 moments 等）返回 invalid-file；
   - 任一条记录无效，或文件内部出现重复 id，返回 invalid-records（整份禁止导入）。 */
export function parseMomentBackup(text: string): BackupParseResult {
  if (typeof text !== 'string') {
    return invalidFile('没有读到备份文件的内容。')
  }

  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (source.trim().length === 0) {
    return invalidFile('这个文件是空的，不是有效的备份。')
  }

  let data: unknown
  try {
    data = JSON.parse(source)
  } catch {
    return invalidFile('这个文件不是有效的 JSON，请确认选择了正确的备份文件。')
  }

  if (!isPlainObject(data)) {
    return invalidFile('备份文件的内容格式不正确。')
  }

  if (data.app !== BACKUP_APP_NAME) {
    return invalidFile('这不是 Mood Playground 的备份文件。')
  }

  if (data.backupVersion !== BACKUP_VERSION) {
    if (typeof data.backupVersion !== 'number') {
      return invalidFile('备份文件缺少有效的版本信息。')
    }
    return invalidFile(`暂不支持备份版本 ${String(data.backupVersion)}，请使用当前版本导出的备份。`)
  }

  let exportedAt: string | null = null
  if (data.exportedAt !== undefined) {
    if (typeof data.exportedAt !== 'string' || Number.isNaN(Date.parse(data.exportedAt))) {
      return invalidFile('备份文件的导出时间格式不正确。')
    }
    exportedAt = data.exportedAt
  }

  if (!Array.isArray(data.moments)) {
    return invalidFile('备份文件里没有找到快乐记录列表。')
  }

  const rawMoments: unknown[] = data.moments
  const validated = rawMoments.map((item, index) => validateBackupMoment(item, index + 1))

  // 同一个备份文件内部不能出现重复 id：重复出现的所有记录都视为无效。
  const idPositions = new Map<string, number[]>()
  rawMoments.forEach((item, index) => {
    if (isPlainObject(item) && typeof item.id === 'string' && item.id.trim().length > 0) {
      const positions = idPositions.get(item.id) ?? []
      positions.push(index)
      idPositions.set(item.id, positions)
    }
  })
  const duplicatePositions = new Set<number>()
  for (const positions of idPositions.values()) {
    if (positions.length > 1) {
      positions.forEach((index) => duplicatePositions.add(index))
    }
  }

  const issues: BackupRecordIssue[] = []
  const moments: Moment[] = []
  let invalidCount = 0

  validated.forEach((result, index) => {
    const recordIssues: BackupRecordIssue[] = []
    if ('issues' in result) {
      recordIssues.push(...result.issues)
    }
    if (duplicatePositions.has(index)) {
      recordIssues.push({
        position: index + 1,
        field: 'id',
        message: '备份文件里出现了重复的记录编号。',
      })
    }

    if (recordIssues.length > 0) {
      invalidCount += 1
      issues.push(...recordIssues)
      return
    }

    if (result.ok) {
      moments.push(result.moment)
    }
  })

  issues.sort((a, b) => a.position - b.position)

  if (invalidCount > 0) {
    return {
      status: 'invalid-records',
      total: rawMoments.length,
      validCount: rawMoments.length - invalidCount,
      invalidCount,
      issues,
    }
  }

  return { status: 'valid', exportedAt, total: rawMoments.length, moments }
}

/* 按固定字段顺序生成带版本号的备份对象；只复制记录，不修改传入数据。 */
export function createMomentBackup(
  moments: readonly Moment[],
  exportedAt: Date | number = new Date(),
): MomentBackup {
  const exported = exportedAt instanceof Date ? new Date(exportedAt.getTime()) : new Date(exportedAt)
  if (Number.isNaN(exported.getTime())) {
    throw new RangeError('无效的导出时间。')
  }

  return {
    app: BACKUP_APP_NAME,
    backupVersion: BACKUP_VERSION,
    exportedAt: exported.toISOString(),
    moments: moments.map((moment) => ({
      id: moment.id,
      content: moment.content,
      color: moment.color,
      motif: moment.motif,
      createdAt: moment.createdAt,
      updatedAt: moment.updatedAt,
    })),
  }
}

export function serializeMomentBackup(backup: MomentBackup): string {
  return `${JSON.stringify(backup, null, 2)}\n`
}

/* 备份文件名使用用户本地日期，例如 mood-playground-backup-2026-12-15.json。 */
export function getMomentBackupFileName(date: Date | number = new Date()): string {
  return `mood-playground-backup-${toLocalDateKey(date)}.json`
}

/* 生成导入预览：按 id 对比数据库已有记录，数据库不存在的列为待新增，已存在的列为重复跳过。 */
export function buildMomentImportPlan(
  backupMoments: readonly Moment[],
  existingIds: Iterable<string>,
): MomentImportPlan {
  const existing = existingIds instanceof Set ? existingIds : new Set(existingIds)
  const toAdd: Moment[] = []
  const skippedIds: string[] = []

  for (const moment of backupMoments) {
    if (existing.has(moment.id)) {
      skippedIds.push(moment.id)
    } else {
      toAdd.push(moment)
    }
  }

  return {
    total: backupMoments.length,
    toAdd,
    skippedIds,
    skippedCount: skippedIds.length,
    invalidCount: 0,
  }
}

/* 导入成功后就地合并列表，排序与 IndexedDB 查询保持一致：
   createdAt 倒序；同一毫秒创建时按 id 倒序（与 Dexie orderBy('createdAt').reverse() 一致）。 */
export function mergeImportedMoments(existing: readonly Moment[], added: readonly Moment[]): Moment[] {
  const byId = new Map<string, Moment>()
  for (const moment of existing) byId.set(moment.id, moment)
  for (const moment of added) {
    if (!byId.has(moment.id)) byId.set(moment.id, moment)
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
    if (a.id === b.id) return 0
    return a.id < b.id ? 1 : -1
  })
}
