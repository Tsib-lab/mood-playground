import Dexie, { type EntityTable } from 'dexie'
import type { Moment } from './types'

export const MOOD_PLAYGROUND_DB_NAME = 'mood-playground'
export const MOOD_PLAYGROUND_DB_VERSION = 1
export const MOMENTS_STORE_NAME = 'moments'

/* 快乐收藏的本地数据库。
   - 数据库名：mood-playground
   - 版本 1：moments 表，主键 id，createdAt 建索引（倒序列表 / 日期边界查询）
   后续需要新增索引或表时，追加 this.version(2).stores(...).upgrade(...)，
   不要修改已经发布的版本定义。 */
export class MoodPlaygroundDatabase extends Dexie {
  moments: EntityTable<Moment, 'id'>

  constructor(name: string = MOOD_PLAYGROUND_DB_NAME) {
    super(name)

    this.version(MOOD_PLAYGROUND_DB_VERSION).stores({
      [MOMENTS_STORE_NAME]: 'id, createdAt',
    })

    this.moments = this.table(MOMENTS_STORE_NAME) as EntityTable<Moment, 'id'>
  }
}

/* 全站共享的数据库实例。首次执行读写操作时才会真正打开 IndexedDB。 */
export const db = new MoodPlaygroundDatabase()
