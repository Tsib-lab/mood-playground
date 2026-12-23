import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'
import AddMomentDialog from '../features/happy-moments/components/AddMomentDialog'
import DataManagerDialog from '../features/happy-moments/components/DataManagerDialog'
import ImportBackupDialog from '../features/happy-moments/components/ImportBackupDialog'
import MomentDetailDialog from '../features/happy-moments/components/MomentDetailDialog'
import MomentList from '../features/happy-moments/components/MomentList'
import MomentToolbar from '../features/happy-moments/components/MomentToolbar'
import MomentsEmptyState from '../features/happy-moments/components/MomentsEmptyState'
import MomentsErrorState from '../features/happy-moments/components/MomentsErrorState'
import MomentsHero from '../features/happy-moments/components/MomentsHero'
import MomentsLoading from '../features/happy-moments/components/MomentsLoading'
import MomentsNoResults from '../features/happy-moments/components/MomentsNoResults'
import MomentsToast from '../features/happy-moments/components/MomentsToast'
import RandomMomentDialog from '../features/happy-moments/components/RandomMomentDialog'
import type { RandomUnavailableReason } from '../features/happy-moments/components/MomentsHero'
import { mergeImportedMoments, type MomentImportResult } from '../features/happy-moments/backup'
import { isWithinLocalDay } from '../features/happy-moments/date'
import { db } from '../features/happy-moments/db'
import {
  filterMoments,
  hasActiveMomentFilters,
  type MomentTimeFilter,
} from '../features/happy-moments/filter'
import { listMoments } from '../features/happy-moments/repository'
import type { Moment } from '../features/happy-moments/types'
import '../features/happy-moments/happy-moments.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; moments: Moment[] }
  | { status: 'error' }

interface ToastState {
  key: number
  message: string
}

interface DetailState {
  momentId: string
  opener: HTMLElement | null
}

const CREATED_TOAST_MESSAGE = '这份小快乐，已经收藏好了。'
const UPDATED_TOAST_MESSAGE = '这份快乐，已经更新好了。'
const DELETED_TOAST_MESSAGE = '这份快乐已轻轻放下。'
const TOAST_DURATION = 4200

export default function HappyMomentsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [randomOpen, setRandomOpen] = useState(false)
  const [randomOpener, setRandomOpener] = useState<HTMLElement | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogOpener, setDialogOpener] = useState<HTMLElement | null>(null)
  const [detail, setDetail] = useState<DetailState | null>(null)
  /* P6：数据管理（导出 / 导入备份）与独立的导入弹层。 */
  const [dataManagerOpen, setDataManagerOpen] = useState(false)
  const [dataManagerOpener, setDataManagerOpener] = useState<HTMLElement | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  /* P4：搜索关键词与时间筛选由页面统一管理；仅做前端过滤，不写入存储，也不重新查询 IndexedDB。 */
  const [searchQuery, setSearchQuery] = useState('')
  const [timeFilter, setTimeFilter] = useState<MomentTimeFilter>('all')
  const searchInputRef = useRef<HTMLInputElement>(null)

  // 通过 P0 Repository 读取本地 IndexedDB；卸载或重新读取时丢弃过期结果。
  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        // Dexie 在打开失败后会把数据库标记为已关闭且不再自动重开，
        // 这里显式确保连接可用，让「再试一次」和新增后的重新读取都能正常工作。
        await db.open()
        const moments = await listMoments()
        if (!cancelled) setState({ status: 'ready', moments })
      } catch {
        if (!cancelled) setState({ status: 'error' })
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  // 成功提示自动消失；再次保存时会换成新的 toast 对象，从而重新计时。
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), TOAST_DURATION)
    return () => window.clearTimeout(timer)
  }, [toast])

  const handleRetry = () => {
    setState({ status: 'loading' })
    setReloadKey((key) => key + 1)
  }

  const handleOpenCreate = (event: MouseEvent<HTMLButtonElement>) => {
    setDialogOpener(event.currentTarget)
    setDialogOpen(true)
  }

  const handleCloseDialog = () => {
    setDialogOpen(false)
  }

  // 新增成功：关闭弹层 → 清空搜索与筛选（保证新记录一定可见）→ 重新读取 IndexedDB → 显示成功提示。
  const handleMomentCreated = () => {
    setDialogOpen(false)
    setSearchQuery('')
    setTimeFilter('all')
    setToast({ key: Date.now(), message: CREATED_TOAST_MESSAGE })
    setReloadKey((key) => key + 1)
  }

  const handleSelectMoment = (moment: Moment, trigger: HTMLElement) => {
    setDetail({ momentId: moment.id, opener: trigger })
  }

  const handleCloseDetail = () => {
    setDetail(null)
  }

  // 编辑成功：先用 updateMoment() 返回值就地更新列表与玻璃罐统计，再重新读取 IndexedDB 校对。
  const handleMomentUpdated = (updated: Moment) => {
    setState((previous) => {
      if (previous.status !== 'ready') return previous
      return {
        status: 'ready',
        moments: previous.moments.map((moment) =>
          moment.id === updated.id ? updated : moment,
        ),
      }
    })
    setToast({ key: Date.now(), message: UPDATED_TOAST_MESSAGE })
    setReloadKey((key) => key + 1)
  }

  // 删除成功：关闭详情、立即移除该记录（最后一条时自然回到空状态），再重新读取 IndexedDB。
  // 删掉最后一条后一并清空搜索与筛选，避免下次新增时被旧条件挡住。
  const handleMomentDeleted = (momentId: string) => {
    const isClearingCollection = state.status === 'ready' && state.moments.length <= 1
    setDetail(null)
    setState((previous) => {
      if (previous.status !== 'ready') return previous
      return {
        status: 'ready',
        moments: previous.moments.filter((moment) => moment.id !== momentId),
      }
    })
    if (isClearingCollection) {
      setSearchQuery('')
      setTimeFilter('all')
    }
    setToast({ key: Date.now(), message: DELETED_TOAST_MESSAGE })
    setReloadKey((key) => key + 1)
  }

  // 「清除搜索和筛选」：关键词与时间范围恢复默认，列表回到全部记录，焦点回到搜索框。
  const handleClearFilters = () => {
    setSearchQuery('')
    setTimeFilter('all')
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })
  }

  const moments = state.status === 'ready' ? state.moments : []
  const now = Date.now()
  const todayCount = moments.filter((moment) => isWithinLocalDay(moment.createdAt, now)).length
  const isFiltering = hasActiveMomentFilters(searchQuery, timeFilter)
  // 过滤结果从当前已加载的记录派生，保留 createdAt 倒序；玻璃罐与今日数量始终使用上面的全部记录。
  const filteredMoments = useMemo(() => {
    if (state.status !== 'ready') return []
    return filterMoments(state.moments, {
      query: searchQuery,
      timeFilter,
      referenceTime: Date.now(),
    })
  }, [state, searchQuery, timeFilter])
  // 详情始终从全部记录里按 id 查找，搜索或筛选变化不会造成错误的记录引用。
  const activeMoment =
    detail && state.status === 'ready'
      ? (state.moments.find((moment) => moment.id === detail.momentId) ?? null)
      : null

  // 随机回顾候选 = P4 已派生的过滤结果，不重新查询 IndexedDB，也不清除搜索或时间筛选。
  const randomUnavailableReason: RandomUnavailableReason =
    state.status !== 'ready'
      ? null
      : state.moments.length === 0
        ? 'empty-collection'
        : filteredMoments.length === 0
          ? 'no-matches'
          : null

  const handleOpenRandom = (event: MouseEvent<HTMLButtonElement>) => {
    if (filteredMoments.length === 0) return
    setRandomOpener(event.currentTarget)
    setRandomOpen(true)
  }

  const handleCloseRandom = () => {
    setRandomOpen(false)
  }

  const handleOpenDataManager = (event: MouseEvent<HTMLButtonElement>) => {
    setDataManagerOpener(event.currentTarget)
    setDataManagerOpen(true)
  }

  const handleCloseDataManager = () => {
    setDataManagerOpen(false)
  }

  // 从数据管理切到独立的导入弹层：保持同一个触发按钮，关闭导入后焦点仍回到「数据管理」。
  const handleRequestImport = () => {
    setDataManagerOpen(false)
    setImportOpen(true)
  }

  const handleCloseImport = () => {
    setImportOpen(false)
  }

  // 导入成功（事务已提交）：先就地把新增记录并入列表并更新玻璃罐统计，再重新读取 IndexedDB 校对。
  // 有新增记录时清空搜索与筛选，让刚带回来的快乐一定可见；没有新增则不改变页面状态。
  const handleBackupImported = (result: MomentImportResult) => {
    const { added } = result
    if (added.length > 0) {
      setState((previous) => {
        if (previous.status !== 'ready') return previous
        return { status: 'ready', moments: mergeImportedMoments(previous.moments, added) }
      })
      setSearchQuery('')
      setTimeFilter('all')
      setToast({
        key: Date.now(),
        message: `备份导入完成，新增了 ${added.length} 件快乐。`,
      })
    }
    setReloadKey((key) => key + 1)
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <SiteHeader />

      <main className="relative flex-1 overflow-hidden">
        {/* 与首页一致的柔和光斑背景 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-28 top-4 h-80 w-80 rounded-full bg-blush/50 blur-3xl" />
          <div className="absolute -right-24 top-32 h-96 w-96 rounded-full bg-cloud/45 blur-3xl" />
          <div className="absolute left-1/4 top-[28rem] h-72 w-72 rounded-full bg-lilac/35 blur-3xl" />
          <div className="absolute bottom-8 right-1/4 h-72 w-72 rounded-full bg-mint/40 blur-3xl" />
        </div>

        <MomentsHero
          status={state.status}
          moments={moments}
          todayCount={todayCount}
          randomUnavailableReason={randomUnavailableReason}
          onCreateClick={handleOpenCreate}
          onRandomClick={handleOpenRandom}
        />

        <section
          aria-labelledby="collection-heading"
          className="relative mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-20"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:mb-6">
            <div>
              <h2
                id="collection-heading"
                className="text-xl font-medium tracking-tight text-ink sm:text-2xl"
              >
                慢慢攒下的快乐
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                每一张纸条，都是那一天你认真记住的小事。
              </p>
            </div>

            {/* 数据管理入口：只占一个小胶囊，不挤占收藏列表的注意力；空收藏时也能导入备份。 */}
            {state.status === 'ready' && (
              <button
                type="button"
                data-moments-data-manager-trigger=""
                onClick={handleOpenDataManager}
                aria-haspopup="dialog"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ink/10 bg-white/65 px-3.5 py-2 text-xs font-medium text-ink-soft shadow-[0_10px_26px_-22px_rgba(91,85,99,0.5)] transition-[transform,border-color,background-color,color,box-shadow] duration-300 hover:border-ink/16 hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] motion-reduce:transition-none sm:px-4 sm:text-[13px]"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path
                    d="M2.6 5.1c0-.6.5-1.1 1.1-1.1h8.6c.6 0 1.1.5 1.1 1.1v1.1c0 .4-.2.8-.6.8v4.6c0 .6-.5 1.1-1.1 1.1H4.3c-.6 0-1.1-.5-1.1-1.1V5.9c-.4 0-.6-.4-.6-.8V5.1Z"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M6.2 8h3.6"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
                数据管理
              </button>
            )}
          </div>

          {state.status === 'loading' && <MomentsLoading />}

          {state.status === 'error' && <MomentsErrorState onRetry={handleRetry} />}

          {state.status === 'ready' && state.moments.length === 0 && (
            <MomentsEmptyState onCreateClick={handleOpenCreate} />
          )}

          {state.status === 'ready' && state.moments.length > 0 && (
            <>
              <MomentToolbar
                query={searchQuery}
                timeFilter={timeFilter}
                total={state.moments.length}
                matched={filteredMoments.length}
                isFiltering={isFiltering}
                searchInputRef={searchInputRef}
                onQueryChange={setSearchQuery}
                onTimeFilterChange={setTimeFilter}
              />
              <div className="mt-9 sm:mt-11">
                {filteredMoments.length > 0 ? (
                  <MomentList
                    moments={filteredMoments}
                    referenceTime={now}
                    onSelectMoment={handleSelectMoment}
                  />
                ) : (
                  <MomentsNoResults onClear={handleClearFilters} />
                )}
              </div>
            </>
          )}
        </section>
      </main>

      <SiteFooter />

      {dialogOpen && (
        <AddMomentDialog
          returnFocusTo={dialogOpener}
          onClose={handleCloseDialog}
          onCreated={handleMomentCreated}
        />
      )}

      {activeMoment && detail && (
        <MomentDetailDialog
          key={activeMoment.id}
          moment={activeMoment}
          returnFocusTo={detail.opener}
          onClose={handleCloseDetail}
          onUpdated={handleMomentUpdated}
          onDeleted={handleMomentDeleted}
        />
      )}

      {randomOpen && (
        <RandomMomentDialog
          candidates={filteredMoments}
          returnFocusTo={randomOpener}
          onClose={handleCloseRandom}
        />
      )}

      {dataManagerOpen && (
        <DataManagerDialog
          returnFocusTo={dataManagerOpener}
          onClose={handleCloseDataManager}
          onImportRequest={handleRequestImport}
        />
      )}

      {importOpen && (
        <ImportBackupDialog
          existingMoments={moments}
          returnFocusTo={dataManagerOpener}
          onClose={handleCloseImport}
          onImported={handleBackupImported}
        />
      )}

      <MomentsToast toast={toast} />
    </div>
  )
}
