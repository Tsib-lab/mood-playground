import { db, type MoodPlaygroundDatabase } from './db'
import {
  MomentValidationError,
  assertMomentColor,
  assertMomentId,
  assertMomentMotif,
  normalizeMomentContent,
  type Moment,
  type MomentColor,
  type MomentDraft,
  type MomentMotif,
  type MomentPatch,
} from './types'

/* 目标记录不存在（或被其他标签页先行删除）。 */
export class MomentNotFoundError extends Error {
  readonly id: string

  constructor(id: string) {
    super('这条快乐记录不存在，可能已经被删除了。')
    this.name = 'MomentNotFoundError'
    this.id = id
  }
}

/* IndexedDB 读写失败（隐私模式、配额不足、连接已关闭等）的统一包装。 */
export class MomentStorageError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause })
    this.name = 'MomentStorageError'
  }
}

interface NormalizedMomentPatch {
  content?: string
  color?: MomentColor
  motif?: MomentMotif
}

function normalizeMomentPatch(patch: MomentPatch): NormalizedMomentPatch {
  if (patch === null || typeof patch !== 'object') {
    throw new MomentValidationError('patch', 'PATCH_EMPTY', '至少需要修改一项内容。')
  }

  const normalized: NormalizedMomentPatch = {}

  if (patch.content !== undefined) {
    normalized.content = normalizeMomentContent(patch.content)
  }
  if (patch.color !== undefined) {
    normalized.color = assertMomentColor(patch.color)
  }
  if (patch.motif !== undefined) {
    normalized.motif = assertMomentMotif(patch.motif)
  }

  if (
    normalized.content === undefined &&
    normalized.color === undefined &&
    normalized.motif === undefined
  ) {
    throw new MomentValidationError('patch', 'PATCH_EMPTY', '至少需要修改一项内容。')
  }

  return normalized
}

function isDomainError(error: unknown): boolean {
  return error instanceof MomentValidationError || error instanceof MomentNotFoundError
}

function createMomentId(): string {
  return crypto.randomUUID()
}

export class MomentRepository {
  private readonly database: MoodPlaygroundDatabase

  constructor(database: MoodPlaygroundDatabase = db) {
    this.database = database
  }

  /* 新增一条快乐记录：校验内容与选项，生成 UUID 与时间戳，写入 IndexedDB。 */
  async createMoment(draft: MomentDraft): Promise<Moment> {
    const content = normalizeMomentContent(draft.content)
    const color = assertMomentColor(draft.color)
    const motif = assertMomentMotif(draft.motif)

    const now = Date.now()
    const moment: Moment = {
      id: createMomentId(),
      content,
      color,
      motif,
      createdAt: now,
      updatedAt: now,
    }

    try {
      await this.database.moments.add(moment)
      return moment
    } catch (error) {
      throw new MomentStorageError('保存快乐记录失败，请稍后再试。', error)
    }
  }

  /* 编辑一条快乐记录：保留 id 与 createdAt，只更新传入的字段和 updatedAt。 */
  async updateMoment(id: string, patch: MomentPatch): Promise<Moment> {
    const momentId = assertMomentId(id)
    const normalizedPatch = normalizeMomentPatch(patch)

    try {
      return await this.database.transaction('rw', this.database.moments, async () => {
        const existing = await this.database.moments.get(momentId)
        if (!existing) {
          throw new MomentNotFoundError(momentId)
        }

        const updated: Moment = {
          ...existing,
          ...normalizedPatch,
          /* 保证 updatedAt 严格晚于上一次时间，避免同一毫秒内连续编辑无法区分。 */
          updatedAt: Math.max(Date.now(), existing.updatedAt + 1),
        }

        await this.database.moments.put(updated)
        return updated
      })
    } catch (error) {
      if (isDomainError(error)) {
        throw error
      }
      throw new MomentStorageError('更新快乐记录失败，请稍后再试。', error)
    }
  }

  /* 删除指定记录；记录不存在时抛出 MomentNotFoundError。 */
  async deleteMoment(id: string): Promise<void> {
    const momentId = assertMomentId(id)

    try {
      await this.database.transaction('rw', this.database.moments, async () => {
        const existing = await this.database.moments.get(momentId)
        if (!existing) {
          throw new MomentNotFoundError(momentId)
        }
        await this.database.moments.delete(momentId)
      })
    } catch (error) {
      if (isDomainError(error)) {
        throw error
      }
      throw new MomentStorageError('删除快乐记录失败，请稍后再试。', error)
    }
  }

  /* 查询全部记录，按创建时间倒序排列（同一毫秒创建时按主键倒序，结果稳定）。 */
  async listMoments(): Promise<Moment[]> {
    try {
      return await this.database.moments.orderBy('createdAt').reverse().toArray()
    } catch (error) {
      throw new MomentStorageError('读取快乐记录失败，请稍后再试。', error)
    }
  }
}

const defaultRepository = new MomentRepository()

export function createMoment(draft: MomentDraft): Promise<Moment> {
  return defaultRepository.createMoment(draft)
}

export function updateMoment(id: string, patch: MomentPatch): Promise<Moment> {
  return defaultRepository.updateMoment(id, patch)
}

export function deleteMoment(id: string): Promise<void> {
  return defaultRepository.deleteMoment(id)
}

export function listMoments(): Promise<Moment[]> {
  return defaultRepository.listMoments()
}
