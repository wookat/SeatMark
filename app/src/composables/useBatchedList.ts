import { computed, ref, watch, type Ref, type WatchSource } from 'vue'

export const BATCH_SIZE = 24

/**
 * 长列表分批显示：
 * - SSR 与客户端首屏统一渲染 BATCH_SIZE 条，避免水合不匹配并控制首屏 HTML 体积（适配百度 128KB 抓取建议）；
 * - 「加载更多」逐批追加，全部条目索引链接由页面底部轻量目录与 sitemap 保障；
 * - 任一筛选源变化时回到第一批。
 */
export function useBatchedList<T>(
  source: Ref<T[]>,
  resetOn: WatchSource<unknown>[],
  batchSize = BATCH_SIZE,
) {
  const visibleCount = ref(batchSize)
  const visible = computed(() => source.value.slice(0, visibleCount.value))
  const remaining = computed(() => Math.max(0, source.value.length - visibleCount.value))
  const hasMore = computed(() => remaining.value > 0)

  function showMore() {
    visibleCount.value += batchSize
  }

  watch(resetOn, () => {
    if (!import.meta.env.SSR) visibleCount.value = batchSize
  })

  return { visibleCount, visible, remaining, hasMore, showMore }
}
