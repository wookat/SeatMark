<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import CheckboxField from '@/components/ui/CheckboxField.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import SelectField from '@/components/ui/SelectField.vue'
import RosterEditorGrid from '@/components/studio/RosterEditorGrid.vue'
import { useDragScroll } from '@/composables/useDragScroll'
import { t, useI18n } from '@/i18n'
import { useToastStore } from '@/stores/toast'
import { useWorkspaceStore } from '@/stores/workspace'
import {
  compareCellText,
  dedupeDataRows,
  downloadSampleExcel,
  looksLikeHeaderRow,
  parsePastedRoster,
} from '@/utils/excel'
import { PASTE_MANUAL_PARSE_THRESHOLD, PASTE_PARSE_DEBOUNCE_MS } from '@/utils/importLimits'

const { locale } = useI18n()
const workspace = useWorkspaceStore()
const toast = useToastStore()

const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)

/** 面板小预览跟随排版顺序（筛选 + 排序后） */
const previewRows = computed(() => workspace.displayRows.slice(0, 5))

/** 工作表切换下拉选项（sheetName 直接作 label，无需翻译） */
const sheetOptions = computed(() =>
  workspace.excel.sheetNames.map((name) => ({ value: name, label: name })),
)

// 列较多时表格在容器内横向滚动，支持按住拖拽平移查看
const previewScroller = ref<HTMLElement | null>(null)
const viewerScroller = ref<HTMLElement | null>(null)
useDragScroll(previewScroller)
useDragScroll(viewerScroller)

/** 面板上的排版顺序摘要 */
const viewSummary = computed(() => {
  const parts: string[] = []
  if (workspace.sort.column) {
    parts.push(
      (workspace.sort.direction === 'asc' ? t('按「{col}」升序') : t('按「{col}」降序')).replace(
        '{col}',
        workspace.sort.column,
      ),
    )
  }
  if (Object.keys(workspace.columnFilters).length) {
    parts.push(
      t('筛选后 {shown}/{total} 条')
        .replace('{shown}', String(workspace.displayRows.length))
        .replace('{total}', String(workspace.excel.rows.length)),
    )
  }
  return parts.join(' · ')
})

// ---------- 名单数据弹窗（查看：筛选/排序/搜索；编辑：在线增删改） ----------
const dataViewerOpen = ref(false)
const dataQuery = ref('')
/** 弹窗内模式：查看 or 编辑 */
const rosterMode = ref<'view' | 'edit'>('view')
/** 编辑网格懒挂载：首次切入编辑后保持挂载，来回切换不丢草稿；弹窗关闭时复位 */
const editorMounted = ref(false)

/** 在排版顺序（displayRows）基础上做仅查看用的全局搜索 */
const viewRows = computed(() => {
  const q = dataQuery.value.trim().toLowerCase()
  const rows = workspace.displayRows
  if (!q) return rows
  return rows.filter((row) =>
    workspace.excel.headers.some((h) => String(row[h] ?? '').toLowerCase().includes(q)),
  )
})

function openRosterDialog(mode: 'view' | 'edit' = 'view') {
  dataQuery.value = ''
  rosterMode.value = mode
  if (mode === 'edit') editorMounted.value = true
  dataViewerOpen.value = true
}

function switchRosterMode(mode: 'view' | 'edit') {
  rosterMode.value = mode
  if (mode === 'edit') editorMounted.value = true
}

function onEditorCancel() {
  // 已有名单：回查看模式；空名单（录入入口进入）：直接关弹窗
  if (workspace.excel.rows.length) rosterMode.value = 'view'
  else dataViewerOpen.value = false
}

watch(dataViewerOpen, (open) => {
  if (!open) {
    rosterMode.value = 'view'
    editorMounted.value = false
  }
})

// ---------- 列筛选弹层（Excel 自动筛选风格） ----------
const filterColumn = ref<string | null>(null)
const filterPos = ref({ x: 0, y: 0 })
const filterQuery = ref('')
const filterDraft = ref(new Set<string>())
const filterPanel = ref<HTMLElement | null>(null)

/** 当前筛选列的全部取值（按 Excel 排序规则排列，含出现次数） */
const distinctValues = computed(() => {
  const header = filterColumn.value
  if (!header) return [] as Array<{ value: string; count: number }>
  const counts = new Map<string, number>()
  for (const row of workspace.excel.rows) {
    const value = String(row[header] ?? '')
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => compareCellText(a[0], b[0]))
    .map(([value, count]) => ({ value, count }))
})

const shownValues = computed(() => {
  const q = filterQuery.value.trim().toLowerCase()
  if (!q) return distinctValues.value
  return distinctValues.value.filter((item) => item.value.toLowerCase().includes(q))
})

function openFilter(header: string, event: MouseEvent) {
  filterColumn.value = header
  filterQuery.value = ''
  const current = workspace.columnFilters[header]
  filterDraft.value = new Set(current ?? distinctValues.value.map((i) => i.value))
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  filterPos.value = {
    x: Math.max(8, Math.min(rect.left - 60, window.innerWidth - 256)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 340),
  }
}

function toggleDraftValue(value: string) {
  const next = new Set(filterDraft.value)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  filterDraft.value = next
}

function draftSelectAll(selected: boolean) {
  filterDraft.value = selected ? new Set(distinctValues.value.map((i) => i.value)) : new Set()
}

function applyFilter() {
  const header = filterColumn.value
  if (!header) return
  const all = distinctValues.value
  const draft = filterDraft.value
  const isAll = all.every((item) => draft.has(item.value))
  // 全选等价于取消该列筛选
  workspace.setColumnFilter(header, isAll ? null : [...draft])
  filterColumn.value = null
}

function onDocPointerDown(event: PointerEvent) {
  if (
    filterColumn.value &&
    filterPanel.value &&
    !filterPanel.value.contains(event.target as Node)
  ) {
    filterColumn.value = null
  }
}

function onDocKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') filterColumn.value = null
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointerDown)
  document.addEventListener('keydown', onDocKeydown)
  // 导入面板可见即空闲预取解析库分包，首次导入不再等待网络拉取
  const prefetch = () => void import('xlsx').catch(() => {})
  if ('requestIdleCallback' in window) {
    requestIdleCallback(prefetch, { timeout: 3000 })
  } else {
    setTimeout(prefetch, 1500)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown)
  document.removeEventListener('keydown', onDocKeydown)
  if (pasteTimer !== undefined) clearTimeout(pasteTimer)
})

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void workspace.importExcel(file)
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (!file) return
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    void workspace.importExcel(file)
  } else {
    toast.warning(t('文件类型不支持'), t('请拖入 .xlsx / .xls / .csv 文件'))
  }
}

// ---------- 粘贴名单导入 ----------
const pasteOpen = ref(false)
const pasteText = ref('')
/** 用户手动指定首行是否为表头；null 表示跟随关键词自动识别 */
const pasteHeaderOverride = ref<boolean | null>(null)
/** 导入时是否自动去除完全重复的行 */
const pasteDedupe = ref(true)
const txtInput = ref<HTMLInputElement | null>(null)

type PasteParsed = ReturnType<typeof parsePastedRoster> & { removed: number }
const EMPTY_PARSED: PasteParsed = { headers: [], rows: [], headerDetected: false, removed: 0 }

const pasteParsed = ref<PasteParsed>(EMPTY_PARSED)
/** 解析报错（如超过导入行数上限）时的业务文案 */
const pasteError = ref('')
/** 当前 pasteParsed 是否已与文本同步；大文本下用户需点「解析」才同步 */
const pasteStale = ref(false)
const pasteNeedsManualParse = computed(() => pasteText.value.length > PASTE_MANUAL_PARSE_THRESHOLD)
let pasteTimer: ReturnType<typeof setTimeout> | undefined

function runPasteParse() {
  if (pasteTimer !== undefined) {
    clearTimeout(pasteTimer)
    pasteTimer = undefined
  }
  pasteStale.value = false
  try {
    const parsed = parsePastedRoster(pasteText.value, pasteHeaderOverride.value ?? undefined)
    pasteError.value = ''
    if (!pasteDedupe.value) {
      pasteParsed.value = { ...parsed, removed: 0 }
      return
    }
    const { rows, removed } = dedupeDataRows(parsed.rows, parsed.headers)
    pasteParsed.value = { ...parsed, rows, removed }
  } catch (err) {
    pasteParsed.value = EMPTY_PARSED
    pasteError.value = err instanceof Error ? t(err.message) : t('名单解析失败')
  }
}

watch([pasteText, pasteHeaderOverride, pasteDedupe], () => {
  if (pasteTimer !== undefined) clearTimeout(pasteTimer)
  if (!pasteText.value.trim()) {
    pasteTimer = undefined
    pasteParsed.value = EMPTY_PARSED
    pasteError.value = ''
    pasteStale.value = false
    return
  }
  if (pasteNeedsManualParse.value) {
    pasteTimer = undefined
    pasteStale.value = true
    return
  }
  pasteTimer = setTimeout(runPasteParse, PASTE_PARSE_DEBOUNCE_MS)
})

function onTxtChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const text = typeof reader.result === 'string' ? reader.result : ''
    pasteText.value = pasteText.value.trim() ? `${pasteText.value}\n${text}` : text
  }
  reader.readAsText(file)
}

function togglePasteHeader(value: boolean) {
  pasteHeaderOverride.value = value
}

/**
 * 未识别为表头但首行长得像列名（多列短词、不含数字）时的醒目提醒；
 * 未检测到表头时首行就是 rows[0]，按自动表头顺序取回原文。
 */
const pasteHeaderHintCells = computed<string[]>(() => {
  const parsed = pasteParsed.value
  if (parsed.headerDetected || pasteHeaderOverride.value === false) return []
  const first = parsed.rows[0]
  if (!first) return []
  const cells = parsed.headers.map((h) => String(first[h] ?? ''))
  return looksLikeHeaderRow(cells) ? cells : []
})

function openPasteDialog() {
  pasteText.value = ''
  pasteHeaderOverride.value = null
  pasteDedupe.value = true
  pasteOpen.value = true
}

function confirmPaste() {
  if (pasteStale.value || pasteTimer !== undefined) runPasteParse()
  const parsed = pasteParsed.value
  if (pasteError.value) {
    toast.warning(t('名单解析失败'), pasteError.value)
    return
  }
  if (!parsed.rows.length) {
    toast.warning(t('名单为空'), t('请粘贴名单内容，每行一条数据'))
    return
  }
  workspace.applyDataset(t('粘贴的名单'), parsed.headers, parsed.rows, { suggestTemplate: true })
  pasteOpen.value = false
  const dedupeNote = parsed.removed
    ? t('，已去重 {n} 条').replace('{n}', String(parsed.removed))
    : ''
  toast.success(
    t('已导入 {n} 条数据').replace('{n}', String(parsed.rows.length)),
    (parsed.headerDetected ? t('首行已识别为表头') : t('未检测到表头，首列已按「姓名」处理')) +
      dedupeNote,
  )
}

async function onDownloadSample() {
  const sample = await downloadSampleExcel(workspace.template)
  toast.success(
    t('「{name}」样例已下载').replace('{name}', sample.sheetName),
    t('按样例表头整理名单后上传即可直接导入'),
  )
}
</script>

<template>
  <section class="panel-card">
    <div class="panel-head">
      <h2 class="section-title"><span class="step-chip">2</span>{{ t('导入数据') }}</h2>
      <button type="button" class="btn btn-ghost btn-sm" @click="onDownloadSample">
        {{ t('下载样例 Excel') }}
      </button>
    </div>

    <template v-if="!workspace.excel.rows.length">
      <div
        class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors"
        :class="
          dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300/90 bg-stage/60 hover:border-brand-400 hover:bg-brand-50/30'
        "
        @click="fileInput?.click()"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop="onDrop"
      >
        <span
          class="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold tracking-wide text-emerald-700"
        >
          XLSX
        </span>
        <p class="text-sm text-slate-600">
          <strong class="text-brand-600">{{ t('点击选择') }}</strong> {{ t('或拖拽 Excel 到此处') }}
        </p>
        <p class="max-w-[17rem] text-xs leading-5 text-pretty text-slate-600">
          {{ t('第一行默认作为表头，支持 .xlsx / .xls / .csv；不确定格式可先下载样例 Excel') }}
        </p>
        <p class="text-[11px] leading-4 text-slate-500" data-testid="import-privacy-note">
          {{ t('名单不会上传，数据只留在这台设备的浏览器里') }}
        </p>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm lg:scroll-mt-16"
          data-testid="paste-open"
          @click="openPasteDialog"
        >
          {{ t('没有文件？粘贴名单') }}
        </button>
        <button type="button" class="btn btn-secondary btn-sm" @click="workspace.useDemoData()">
          {{ t('先用演示数据体验') }}
        </button>
        <button
          type="button"
          class="btn btn-secondary btn-sm col-span-2"
          data-testid="roster-editor-open"
          @click="openRosterDialog('edit')"
        >
          {{ t('在线编辑名单（无需 Excel）') }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="flex flex-col gap-3 rounded-xl border border-[color:var(--border-subtle)] bg-stage/70 p-3.5">
        <div class="min-w-0">
          <div class="flex min-w-0 items-center gap-2">
            <span class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100/90 text-[10px] font-bold tracking-tight text-emerald-700">
              XLS
            </span>
            <p class="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-slate-900">
              <span class="truncate" :title="workspace.excel.fileName">{{ workspace.excel.fileName }}</span>
              <span
                v-if="workspace.isDemoData"
                class="shrink-0 rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700"
              >
                {{ t('演示数据') }}
              </span>
            </p>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-slate-600">
            <span class="flex min-w-0 items-center gap-1" data-testid="import-sheet-label">
              <template v-if="workspace.excel.sheetNames.length > 1">
                <span class="flex items-center gap-1.5">
                  <span class="shrink-0 text-slate-500">{{ t('工作表') }}</span>
                  <SelectField
                    class="w-36 shrink-0"
                    size="sm"
                    :model-value="workspace.excel.sheetName"
                    :options="sheetOptions"
                    :aria-label="t('切换工作表')"
                    @update:model-value="workspace.switchSheet($event)"
                  />
                </span>
              </template>
              <template v-else>
                <span class="truncate">{{ t('工作表') }}{{ t('「') }}{{ workspace.excel.sheetName }}{{ t('」') }}</span>
              </template>
            </span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span
              class="whitespace-nowrap tabular-nums"
              data-testid="import-row-count"
              >{{ t('共') }} <strong class="font-semibold text-brand-600">{{ workspace.excel.rows.length }}</strong> {{ t('条数据') }}</span
            >
          </div>
        </div>
        <div class="grid grid-cols-[1fr_1fr_auto] gap-1.5 border-t border-[color:var(--border-hairline)] pt-2.5">
          <button type="button" class="btn btn-secondary btn-sm whitespace-nowrap" @click="fileInput?.click()">
            {{ t('重新上传') }}
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-sm whitespace-nowrap"
            data-testid="paste-reopen"
            @click="openPasteDialog"
          >
            {{ t('重新粘贴') }}
          </button>
          <button type="button" class="btn btn-danger btn-sm whitespace-nowrap px-2.5" @click="workspace.clearData()">
            {{ t('清空') }}
          </button>
        </div>
      </div>

      <p
        v-if="workspace.isViewCustomized"
        class="mt-2 flex items-center gap-2 rounded-lg border border-brand-100 bg-brand-50/70 px-2.5 py-1.5 text-[11px] leading-4 text-brand-700"
      >
        <span class="min-w-0 flex-1">{{ t('排版顺序：') }}{{ viewSummary }}</span>
        <button
          type="button"
          class="shrink-0 cursor-pointer font-bold transition-colors hover:text-brand-900 hover:underline"
          @click="workspace.resetDataView()"
        >
          {{ t('恢复原序') }}
        </button>
      </p>

      <div
        ref="previewScroller"
        tabindex="0"
        role="region"
        :aria-label="t('名单数据预览（可横向滚动）')"
        class="mt-3 cursor-grab overflow-x-auto rounded-xl border border-[color:var(--border-subtle)] bg-white focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <table class="w-full text-left text-xs tabular-nums">
          <thead>
            <tr class="bg-stage/80 text-slate-500">
              <th
                v-for="h in workspace.excel.headers"
                :key="h"
                class="px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap"
              >
                {{ h }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in previewRows" :key="i" class="border-t border-[color:var(--border-hairline)]">
              <td
                v-for="h in workspace.excel.headers"
                :key="h"
                class="px-2.5 py-2 whitespace-nowrap text-slate-700"
              >
                {{ row[h] }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mt-2.5 flex flex-col gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm w-full justify-between"
          data-testid="roster-dialog-open"
          @click="openRosterDialog('view')"
        >
          <span>{{ t('查看 / 编辑名单（可筛选排序）') }}</span>
          <span class="text-[11px] font-normal text-slate-400">↗</span>
        </button>
        <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span v-if="workspace.excel.headers.length > 4" class="text-slate-400">
            <template v-if="locale === 'en'">Swipe table horizontally for all columns</template>
            <template v-else>左右滑动表格查看全部列</template>
          </span>
          <p v-if="workspace.displayRows.length > 5" class="ml-auto tabular-nums">
            {{ t('仅展示前 5 条') }}{{ t('，') }}{{ t('共') }} {{ workspace.displayRows.length }} {{ t('条') }}
          </p>
        </div>
        <!-- 已识别表头字段总览：直观核对所有解析列，兼顾移动端信息充实感 -->
        <div
          v-if="workspace.excel.headers.length"
          class="mt-1 rounded-xl border border-[color:var(--border-hairline)] bg-stage/60 p-3"
        >
          <p class="text-[11px] font-semibold text-slate-500">
            <template v-if="locale === 'en'">Detected columns ({{ workspace.excel.headers.length }})</template>
            <template v-else>已识别 {{ workspace.excel.headers.length }} 列字段</template>
          </p>
          <div class="mt-2 flex flex-wrap gap-1.5">
            <span
              v-for="h in workspace.excel.headers"
              :key="h"
              class="rounded-md border border-[color:var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              {{ h }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <ModalDialog :open="pasteOpen" :title="t('粘贴名单导入')" size="md" @close="pasteOpen = false">
      <p class="text-xs text-slate-600">
        {{ t('从 Excel/WPS 直接复制区域粘贴（自动分列），或粘贴微信、文档里整理的名单（每行一条，多列可用逗号、顿号或空格分隔），也可直接上传 .txt 文本名单。数据不出浏览器。') }}
      </p>
      <div class="mt-2 flex items-center justify-between gap-2">
        <button type="button" class="btn btn-ghost btn-sm -ml-2" @click="txtInput?.click()">
          {{ t('上传 TXT 文件') }}
        </button>
        <input
          ref="txtInput"
          type="file"
          accept=".txt,text/plain"
          class="hidden"
          :aria-label="t('上传 TXT 名单文件')"
          @change="onTxtChange"
        />
        <CheckboxField v-model="pasteDedupe" class="shrink-0 text-xs text-slate-600">
          {{ t('自动去重重复行') }}
        </CheckboxField>
      </div>
      <textarea
        v-model="pasteText"
        rows="10"
        class="input-field mt-2 w-full resize-y font-mono text-xs"
        :placeholder="t('例如：\n姓名\t班级\t座位号\n张伟\t高三（1）班\t01\n王芳\t高三（1）班\t02')"
        :aria-label="t('粘贴名单内容')"
      ></textarea>
      <div
        v-if="pasteText.trim() && (pasteNeedsManualParse || pasteError)"
        class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
        data-testid="paste-manual-parse"
      >
        <button
          v-if="pasteNeedsManualParse"
          type="button"
          class="btn btn-secondary btn-sm"
          data-testid="paste-parse-button"
          @click="runPasteParse"
        >
          {{ t('解析名单') }}
        </button>
        <span v-if="pasteNeedsManualParse && pasteStale" class="text-slate-600">
          {{ t('文本较长，已暂停自动解析，点「解析名单」查看识别结果') }}
        </span>
        <span v-if="pasteError" class="text-amber-600" data-testid="paste-error">{{ pasteError }}</span>
      </div>
      <div
        v-if="pasteText.trim() && !pasteError && !pasteStale"
        class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600"
        data-testid="paste-summary"
      >
        <span class="min-w-0">
          {{ t('识别到') }} <strong class="text-brand-600">{{ pasteParsed.rows.length }}</strong>
          {{ t('条数据、{n} 列（').replace('{n}', String(pasteParsed.headers.length)) }}{{
            pasteParsed.headerDetected
              ? t('首行为表头：{headers}').replace('{headers}', pasteParsed.headers.join('、'))
              : t('未检测到表头，首列将按「姓名」处理')
          }}{{ t('）') }}<template v-if="pasteParsed.removed">{{ t('，已去重') }} <strong class="text-amber-600">{{ pasteParsed.removed }}</strong> {{ t('条') }}</template>
        </span>
        <CheckboxField
          class="shrink-0"
          :model-value="pasteParsed.headerDetected"
          @update:model-value="togglePasteHeader"
        >
          {{ t('首行是表头') }}
        </CheckboxField>
      </div>
      <div
        v-if="pasteHeaderHintCells.length"
        class="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs leading-4 text-amber-800"
        role="status"
        data-testid="paste-header-hint"
      >
        <svg
          class="mt-0.5 size-4 shrink-0 text-amber-500"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M10 3 2.5 16h15L10 3Z" />
          <path d="M10 8v4M10 14.5h.01" />
        </svg>
        <span class="min-w-0 flex-1">
          {{
            t('首行「{cells}」看起来像列名，未识别为表头，如是请勾选上方「首行是表头」').replace(
              '{cells}',
              pasteHeaderHintCells.join(t('、')),
            )
          }}
        </span>
      </div>
      <template #actions>
        <button type="button" class="btn btn-secondary btn-md" @click="pasteOpen = false">
          {{ t('取消') }}
        </button>
        <button
          type="button"
          class="btn btn-primary btn-md"
          :disabled="!pasteText.trim() || (!pasteStale && !pasteParsed.rows.length)"
          @click="confirmPaste"
        >
          {{ workspace.excel.rows.length ? t('导入并覆盖当前名单') : t('导入名单') }}
        </button>
      </template>
    </ModalDialog>

    <ModalDialog
      :open="dataViewerOpen"
      :title="`${t('名单数据')}${workspace.excel.fileName ? ` · ${workspace.excel.fileName}` : ''}`"
      size="xl"
      @close="dataViewerOpen = false"
    >
      <!-- 模式切换：查看（排序/筛选/搜索）⇄ 编辑（在线增删改） -->
      <div class="mb-3 flex items-center">
        <div
          class="inline-flex rounded-lg bg-slate-100 p-0.5"
          role="tablist"
          :aria-label="t('名单数据模式')"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="rosterMode === 'view'"
            class="cursor-pointer rounded-[6px] px-3 py-1 text-xs font-semibold transition-colors duration-150"
            :class="
              rosterMode === 'view'
                ? 'border border-[color:var(--border-subtle)] bg-white text-brand-700'
                : 'border border-transparent text-slate-600 hover:text-slate-900'
            "
            @click="switchRosterMode('view')"
          >
            {{ t('查看') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="rosterMode === 'edit'"
            data-testid="roster-mode-edit"
            class="cursor-pointer rounded-[6px] px-3 py-1 text-xs font-semibold transition-colors duration-150"
            :class="
              rosterMode === 'edit'
                ? 'border border-[color:var(--border-subtle)] bg-white text-brand-700'
                : 'border border-transparent text-slate-600 hover:text-slate-900'
            "
            @click="switchRosterMode('edit')"
          >
            {{ t('编辑') }}
          </button>
        </div>
        <span v-if="rosterMode === 'edit'" class="ml-3 text-[11px] text-slate-500">
          {{ t('修改在保存后生效') }}
        </span>
      </div>

      <div v-show="rosterMode === 'view'" class="flex flex-wrap items-center gap-2.5">
        <input
          v-model="dataQuery"
          type="text"
          class="input-field max-w-72"
          :placeholder="t('搜索任意列（仅查看，不影响排版）…')"
        />
        <span class="text-xs text-slate-600">
          {{ viewRows.length }} / {{ workspace.excel.rows.length }} {{ t('条') }}
        </span>
        <button
          v-if="workspace.isViewCustomized"
          type="button"
          class="btn btn-ghost btn-sm"
          @click="workspace.resetDataView()"
        >
          {{ t('清除筛选与排序') }}
        </button>
        <span class="ml-auto hidden text-[11px] text-slate-600 sm:inline">
          {{ t('点击列名排序、漏斗筛选，标签将按当前顺序排版') }}
        </span>
      </div>

      <div
        v-show="rosterMode === 'view'"
        ref="viewerScroller"
        class="mt-3 max-h-[62vh] cursor-grab overflow-auto rounded-lg border border-slate-200"
      >
        <table class="w-full text-left text-xs">
          <thead class="sticky top-0 z-10">
            <tr class="bg-slate-50 text-slate-600">
              <th class="w-12 px-2.5 py-1.5 font-semibold whitespace-nowrap">#</th>
              <th
                v-for="h in workspace.excel.headers"
                :key="h"
                class="px-1.5 py-1 font-semibold whitespace-nowrap"
              >
                <span class="flex items-center">
                  <button
                    type="button"
                    class="flex cursor-pointer items-center gap-1 rounded-md px-1 py-1 transition-colors hover:bg-slate-200/60 hover:text-brand-700"
                    :class="{ 'text-brand-700': workspace.sort.column === h }"
                    :title="t('按「{col}」排序（再次点击切换升降序 / 还原）').replace('{col}', h)"
                    @click="workspace.toggleSort(h)"
                  >
                    {{ h }}
                    <svg
                      v-if="workspace.sort.column === h"
                      class="size-3 shrink-0"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path
                        v-if="workspace.sort.direction === 'asc'"
                        d="M8 13V3m0 0L4.5 6.5M8 3l3.5 3.5"
                      />
                      <path v-else d="M8 3v10m0 0 3.5-3.5M8 13l-3.5-3.5" />
                    </svg>
                    <svg
                      v-else
                      class="size-3 shrink-0 text-slate-300"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="m5 6 3-3 3 3M5 10l3 3 3-3" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-slate-200/60"
                    :class="workspace.columnFilters[h] ? 'text-brand-600' : 'text-slate-300 hover:text-slate-600'"
                    :aria-label="t('筛选「{col}」').replace('{col}', h)"
                    :title="t('筛选「{col}」').replace('{col}', h)"
                    @click="openFilter(h, $event)"
                  >
                    <svg
                      class="size-3"
                      viewBox="0 0 16 16"
                      :fill="workspace.columnFilters[h] ? 'currentColor' : 'none'"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M2 3h12L9.5 8.5V13l-3-1.5V8.5L2 3Z" />
                    </svg>
                  </button>
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, i) in viewRows"
              :key="i"
              class="border-t border-slate-100 hover:bg-slate-50/70"
            >
              <td class="px-2.5 py-1.5 whitespace-nowrap text-slate-600">{{ i + 1 }}</td>
              <td
                v-for="h in workspace.excel.headers"
                :key="h"
                class="px-2.5 py-1.5 whitespace-nowrap text-slate-700"
              >
                {{ row[h] }}
              </td>
            </tr>
            <tr v-if="!viewRows.length">
              <td
                :colspan="workspace.excel.headers.length + 1"
                class="px-2.5 py-8 text-center text-slate-600"
              >
                {{ t('没有匹配的数据，请调整搜索或列筛选条件') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 编辑模式：懒挂载一次后保持，来回切换不丢草稿 -->
      <RosterEditorGrid
        v-if="editorMounted"
        v-show="rosterMode === 'edit'"
        @saved="dataViewerOpen = false"
        @cancel="onEditorCancel"
      />

      <template #actions>
        <button
          v-if="rosterMode === 'view'"
          type="button"
          class="btn btn-secondary btn-md"
          @click="dataViewerOpen = false"
        >
          {{ t('关闭') }}
        </button>
      </template>
    </ModalDialog>

    <!-- 列筛选弹层（Excel 自动筛选风格，覆盖在数据弹窗之上） -->
    <Teleport to="body">
      <div
        v-if="filterColumn"
        ref="filterPanel"
        class="surface-popover fixed z-[70] w-60 overflow-hidden"
        :style="{ left: `${filterPos.x}px`, top: `${filterPos.y}px` }"
      >
        <div class="border-b border-[color:var(--border-hairline)] p-2">
          <p class="px-1 pb-1.5 text-[11px] font-bold text-slate-600">{{ t('筛选') }}「{{ filterColumn }}」</p>
          <input
            v-model="filterQuery"
            type="text"
            class="input-field input-field-sm"
            :placeholder="t('搜索取值…')"
          />
        </div>
        <div class="flex items-center gap-1 border-b border-[color:var(--border-hairline)] px-2 py-1">
          <button type="button" class="btn btn-ghost btn-sm !px-1.5" @click="draftSelectAll(true)">
            {{ t('全选') }}
          </button>
          <button type="button" class="btn btn-ghost btn-sm !px-1.5" @click="draftSelectAll(false)">
            {{ t('清空') }}
          </button>
          <span class="ml-auto text-[11px] text-slate-600">
            {{ t('已选') }} {{ filterDraft.size }}/{{ distinctValues.length }}
          </span>
        </div>
        <div class="max-h-56 overflow-y-auto p-1.5">
          <CheckboxField
            v-for="item in shownValues"
            :key="item.value"
            class="rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
            :model-value="filterDraft.has(item.value)"
            @update:model-value="toggleDraftValue(item.value)"
          >
            <span class="min-w-0 flex-1 truncate" :class="{ 'text-slate-600 italic': !item.value }">
              {{ item.value || t('(空白)') }}
            </span>
            <span class="shrink-0 text-[11px] text-slate-600">{{ item.count }}</span>
          </CheckboxField>
          <p v-if="!shownValues.length" class="px-2 py-4 text-center text-xs text-slate-600">
            {{ t('没有匹配的取值') }}
          </p>
        </div>
        <div class="flex justify-end gap-1.5 border-t border-slate-100 p-2">
          <button type="button" class="btn btn-ghost btn-sm" @click="filterColumn = null">
            {{ t('取消') }}
          </button>
          <button type="button" class="btn btn-primary btn-sm" @click="applyFilter">{{ t('应用') }}</button>
        </div>
      </div>
    </Teleport>

    <input
      ref="fileInput"
      type="file"
      accept=".xlsx,.xls,.csv"
      class="hidden"
      @change="onFileChange"
    />
  </section>
</template>
