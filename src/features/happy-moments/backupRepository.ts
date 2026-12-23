import { validateBackupMoment, type MomentImportResult } from './backup'
import { db } from './db'
import { MomentStorageError, listMoments } from './repository'
import type { Moment } from './types'

const BACKUP_READ_ERROR_MESSAGE = '读取快乐记录失败，请稍后再试。'
const BACKUP_IMPORT_ERROR_MESSAGE = '导入备份失败，这次没有写入任何记录。'
const BACKUP_INVALID_CANDIDATE_MESSAGE = '备份里有不符合要求的记录，无法导入。'

/* 导出前读取当前全部记录：先显式确保数据库已打开（读取失败后 Dexie 不会自动重开），
   再复用 P0 的 listMoments()，不修改任何数据。 */
export async function readAllMomentsForBackup(): Promise<Moment[]> {
  try {
    await db.open()
    return await listMoments()
  } catch (error) {
    if (error instanceof MomentStorageError) throw error
    throw new MomentStorageError(BACKUP_READ_ERROR_MESSAGE, error)
  }
}

/* 批量导入备份记录（仅新增，不覆盖）：
   - 写入前再次校验每条候选记录，拒绝任何不合规数据；
   - 在同一个 IndexedDB 读写事务里重新检查数据库当前的 id，只加入不存在的记录；
   - bulkAdd 中途失败时整个事务回滚，不会留下部分导入的数据。 */
export async function importBackupMoments(
  candidates: readonly Moment[],
): Promise<MomentImportResult> {
  const sanitized: Moment[] = []
  const seenIds = new Set<string>()

  for (let index = 0; index < candidates.length; index += 1) {
    const checked = validateBackupMoment(candidates[index], index + 1)
    if (!checked.ok) {
      throw new MomentStorageError(BACKUP_INVALID_CANDIDATE_MESSAGE, new Error('invalid backup moment'))
    }
    if (seenIds.has(checked.moment.id)) {
      throw new MomentStorageError(BACKUP_INVALID_CANDIDATE_MESSAGE, new Error('duplicate backup moment id'))
    }
    seenIds.add(checked.moment.id)
    sanitized.push(checked.moment)
  }

  if (sanitized.length === 0) {
    return { added: [], skippedIds: [] }
  }

  try {
    await db.open()
    return await db.transaction('rw', db.moments, async () => {
      // 在事务内重新检查数据库当前的 id，避免预览之后其他标签页写入造成覆盖或重复。
      const existingRecords = await db.moments.bulkGet(sanitized.map((moment) => moment.id))
      const existingIds = new Set<string>()
      for (const record of existingRecords) {
        if (record) existingIds.add(record.id)
      }

      const added: Moment[] = []
      const skippedIds: string[] = []
      for (const moment of sanitized) {
        if (existingIds.has(moment.id)) {
          skippedIds.push(moment.id)
        } else {
          added.push(moment)
        }
      }

      // 没有任何可新增记录时不执行无意义的写入。
      if (added.length === 0) {
        return { added: [], skippedIds }
      }

      await db.moments.bulkAdd(added)
      return { added, skippedIds }
    })
  } catch (error) {
    throw new MomentStorageError(BACKUP_IMPORT_ERROR_MESSAGE, error)
  }
}
