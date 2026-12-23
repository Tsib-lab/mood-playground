/* 导出备份文件：从 IndexedDB 读取全部记录，生成 UTF-8 JSON 并触发浏览器下载。
   只在本机生成 Blob 与临时对象 URL，不发送任何网络请求，也不写入浏览器存储。 */

import {
  MOMENT_BACKUP_MIME_TYPE,
  createMomentBackup,
  getMomentBackupFileName,
  serializeMomentBackup,
} from './backup'
import { readAllMomentsForBackup } from './backupRepository'

export interface ExportMomentBackupResult {
  fileName: string
  count: number
  exportedAt: string
}

export async function exportMomentBackupFile(
  exportedAt: number = Date.now(),
): Promise<ExportMomentBackupResult> {
  const moments = await readAllMomentsForBackup()
  const backup = createMomentBackup(moments, exportedAt)
  const serialized = serializeMomentBackup(backup)
  const fileName = getMomentBackupFileName(exportedAt)

  const blob = new Blob([serialized], { type: MOMENT_BACKUP_MIME_TYPE })
  const url = URL.createObjectURL(blob)

  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return { fileName, count: moments.length, exportedAt: backup.exportedAt }
}
