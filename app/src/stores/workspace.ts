import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef, watch } from 'vue'

import { defaultTemplates } from '@/data/defaultTemplates'
import { useFontsStore } from '@/stores/fonts'
import { useLoadingStore } from '@/stores/loading'
import { isValidTemplate } from '@/stores/templateLibrary'
import { useToastStore } from '@/stores/toast'
import type { DataRow, FieldMapping, LabelTemplate, TemplateField } from '@/types/template'
import type { MissingDetailItem } from '@/utils/missingDetail'
import { autoMapFieldsDetailed } from '@/utils/autoMap'
import { evaluateFieldTemplate, isCompositeMapping } from '@/utils/fieldTemplate'
import { isColumnField, isMappableField } from '@/utils/fieldType'
import { pickBetterTemplate, type HandoffMapStat } from '@/utils/handoffTemplate'
import {
  findUnsupportedChars,
  findUnsupportedMinorityChars,
  resolveWithExtendedFont,
} from '@/utils/glyphSupport'
import { applyLabelPaper, matchLabelPaper } from '@/utils/labelPaper'
import { evaluatePaperFit, FIT_LEVEL_LABELS } from '@/utils/paperFit'
import { demoExcelFor, localizeDemoExcel } from '@/data/demoDatasets'
import { currentLocale, t as tr } from '@/i18n'
import { compareCellText, parseExcelFile } from '@/utils/excel'
import { stackSortRows } from '@/utils/cutSort'
import { summarizeDuplicateRows, type DuplicateRowsSummary } from '@/utils/duplicateRows'
import { chunkRows, cloneTemplate, labelsPerPage } from '@/utils/layout'
import { extractZipPhotos, loadPhotoFiles } from '@/utils/photos'

export type MappingTone = 'muted' | 'success' | 'warning'

export interface MappingSummary {
  tone: MappingTone
  title: string
  text: string
}

/** 工作区当前模板（含未保存的微调）的持久化键：刷新页面不丢失 */
const WORKSPACE_TEMPLATE_KEY = 'seatmark.workspace-template.v1'

function loadInitialTemplate(): { template: LabelTemplate; id: string } {
  try {
    const raw = localStorage.getItem(WORKSPACE_TEMPLATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { id?: unknown; template?: unknown }
      if (parsed && isValidTemplate(parsed.template)) {
        return {
          template: parsed.template,
          id: typeof parsed.id === 'string' ? parsed.id : parsed.template.id,
        }
      }
    }
  } catch {
    /* 数据损坏 / 隐私模式：回落到默认模板 */
  }
  const first = defaultTemplates[0]!
  return { template: cloneTemplate(first), id: first.id }
}

/** 已导入名单的会话级持久化键（sessionStorage）：整页跳转/刷新 /studio 不丢名单 */
const WORKSPACE_ROSTER_KEY = 'seatmark.workspace-roster.v1'
/** 名单 JSON 预算（字符数，≈4 MB）：超出即不尝试写 sessionStorage，避免逼近浏览器配额反复抛错 */
const WORKSPACE_ROSTER_MAX_CHARS = 4 * 1024 * 1024

interface PersistedRoster {
  fileName: string
  sheetName: string
  headers: string[]
  rows: DataRow[]
  mapping: FieldMapping
  isDemoData: boolean
  /** 刷新前已加载照片：照片仅存内存，恢复时据此提醒重新上传 */
  hadPhotos: boolean
  photoColumn: string
}

function loadInitialRoster(): PersistedRoster | null {
  try {
    const raw = sessionStorage.getItem(WORKSPACE_ROSTER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedRoster>
    if (!Array.isArray(parsed.headers) || !Array.isArray(parsed.rows) || !parsed.rows.length) {
      return null
    }
    return {
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : '',
      sheetName: typeof parsed.sheetName === 'string' ? parsed.sheetName : '',
      headers: parsed.headers.map(String),
      rows: parsed.rows as DataRow[],
      mapping:
        parsed.mapping && typeof parsed.mapping === 'object' ? (parsed.mapping as FieldMapping) : {},
      isDemoData: parsed.isDemoData === true,
      hadPhotos: parsed.hadPhotos === true,
      photoColumn: typeof parsed.photoColumn === 'string' ? parsed.photoColumn : '',
    }
  } catch {
    return null
  }
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const toast = useToastStore()

  // ---------- 模板 ----------
  const initial = loadInitialTemplate()
  const template = ref<LabelTemplate>(initial.template)
  const selectedTemplateId = ref(initial.id)

  // 恢复的模板可能引用在线字体，后台补载
  useFontsStore().ensureTemplateFonts(template.value)

  // 当前模板与选择持久化（防抖合并连续修改）
  let persistTimer: number | undefined
  let persistFailWarned = false
  watch(
    [template, selectedTemplateId],
    () => {
      window.clearTimeout(persistTimer)
      persistTimer = window.setTimeout(() => {
        try {
          localStorage.setItem(
            WORKSPACE_TEMPLATE_KEY,
            JSON.stringify({ id: selectedTemplateId.value, template: template.value }),
          )
          persistFailWarned = false
        } catch {
          // 存储满 / 隐私模式：本次编辑仍生效，但刷新后会回到上次成功保存的状态
          if (!persistFailWarned) {
            persistFailWarned = true
            toast.warning(
              '当前编辑未能保存到本设备',
              '浏览器本地存储空间已满或不可用，刷新后将回到之前的状态。可删除部分自定义模板释放空间',
            )
          }
        }
      }, 400)
    },
    { deep: true },
  )

  /**
   * 用户自行粘贴 / 上传名单后当前模板命中率 < 50% 时的模板推荐（不自动切换，由映射区顶部提示条承接）；
   * 站内带入链路（座位表 / 排桌）自己决定切模板，不走这里
   */
  const templateSuggestion = shallowRef<HandoffMapStat | null>(null)

  // ---------- 数据 ----------
  const restoredRoster = loadInitialRoster()
  const excel = reactive({
    fileName: restoredRoster?.fileName ?? '',
    sheetName: restoredRoster?.sheetName ?? '',
    // 刷新后原始文件已不在，不持久化、不提供切换
    sheetNames: [] as string[],
    headers: restoredRoster?.headers ?? ([] as string[]),
    rows: restoredRoster?.rows ?? ([] as DataRow[]),
  })
  let importedFile: File | null = null
  const isDemoData = ref(restoredRoster?.isDemoData ?? false)
  const mapping = reactive<FieldMapping>(restoredRoster?.mapping ?? {})
  /** 自动映射中由同族回退得到的字段（fieldId → 表头），用户改选后消除 */
  const mappingBorrowed = reactive<Record<string, string>>({})

  // ---------- 照片 ----------
  const photoColumn = ref(restoredRoster?.photoColumn ?? '')
  const photos = ref(new Map<string, string>())
  const photoErrors = ref<string[]>([])

  // 照片仅存内存（数据不出浏览器）：刷新后名单已恢复但照片需重新上传，明确提醒而非静默清空
  if (restoredRoster?.hadPhotos) {
    toast.info('照片需重新上传', '为保护隐私，照片仅保存在浏览器内存中；名单与匹配列已恢复，重新上传照片即可')
  }

  // 名单会话内持久化（防抖）：经 URL / 落地页整页跳转进 /studio 时不丢已导入名单；
  // 仅存本页签的 sessionStorage，关闭页签即清除，符合「数据不出浏览器」承诺
  let rosterTimer: number | undefined
  /**
   * 名单未能写入 sessionStorage（超出预算 / 配额 / 隐私模式），仅保存在本页内存：
   * 刷新或整页跳转后需重新导入。成功写入或清空名单后复位。
   */
  const rosterPersistFailed = ref(false)
  function persistRoster() {
    try {
      if (!excel.rows.length) {
        sessionStorage.removeItem(WORKSPACE_ROSTER_KEY)
        rosterPersistFailed.value = false
        return
      }
      const json = JSON.stringify({
        fileName: excel.fileName,
        sheetName: excel.sheetName,
        headers: excel.headers,
        rows: excel.rows,
        mapping,
        isDemoData: isDemoData.value,
        hadPhotos: photos.value.size > 0,
        photoColumn: photoColumn.value,
      })
      if (json.length > WORKSPACE_ROSTER_MAX_CHARS) {
        rosterPersistFailed.value = true
        return
      }
      sessionStorage.setItem(WORKSPACE_ROSTER_KEY, json)
      rosterPersistFailed.value = false
    } catch {
      rosterPersistFailed.value = true
    }
  }
  function schedulePersistRoster() {
    window.clearTimeout(rosterTimer)
    rosterTimer = window.setTimeout(persistRoster, 400)
  }
  // rows / headers 只做整体替换（applyExcel / clearData），照片只影响 hadPhotos 布尔，
  // 故按引用与标量监听即可，不对数千行名单与照片 Map 做深度遍历
  watch(
    [
      () => excel.rows,
      () => excel.headers,
      () => excel.fileName,
      () => excel.sheetName,
      () => isDemoData.value,
      () => photos.value.size > 0,
      photoColumn,
    ],
    schedulePersistRoster,
  )
  watch(mapping, schedulePersistRoster, { deep: true })

  // ---------- 单张覆写（Edit One） ----------
  /** 数据行 -> 字段 id -> 覆写文本；以行对象为键，筛选/排序不影响对应关系 */
  const rowOverrides = ref(new Map<DataRow, Record<string, string>>())
  const overrideCount = computed(() => rowOverrides.value.size)

  function overridesFor(row: DataRow): Record<string, string> | undefined {
    return rowOverrides.value.get(row)
  }

  /** 设置某行的字段覆写；传空对象等价于清除该行覆写 */
  function setRowOverride(row: DataRow, values: Record<string, string>) {
    const next = new Map(rowOverrides.value)
    if (Object.keys(values).length) next.set(row, values)
    else next.delete(row)
    rowOverrides.value = next
  }

  function clearRowOverride(row: DataRow) {
    if (!rowOverrides.value.has(row)) return
    const next = new Map(rowOverrides.value)
    next.delete(row)
    rowOverrides.value = next
  }

  /** 清空全部单张覆写；重新导入名单时调用并提示 */
  function clearAllOverrides(options: { silent?: boolean } = {}) {
    const count = rowOverrides.value.size
    if (!count) return
    rowOverrides.value = new Map()
    if (!options.silent) {
      toast.info('单张覆写已清除', `名单已更新，原有 ${count} 张标签的单独改字已一并清除`)
    }
  }

  // ---------- 数据视图：列筛选与排序（Excel 风格，决定排版顺序） ----------
  const sort = reactive({ column: '', direction: 'asc' as 'asc' | 'desc' })
  /** 表头 -> 勾选保留的值列表；不含该表头表示此列不筛选 */
  const columnFilters = ref<Record<string, string[]>>({})

  /** 应用列筛选与排序后的数据，预览 / 导出 / 打印全部按此顺序排版 */
  const displayRows = computed<DataRow[]>(() => {
    let rows: DataRow[] = excel.rows
    for (const [header, values] of Object.entries(columnFilters.value)) {
      const allow = new Set(values)
      rows = rows.filter((row) => allow.has(String(row[header] ?? '')))
    }
    if (sort.column) {
      const dir = sort.direction === 'asc' ? 1 : -1
      const column = sort.column
      rows = [...rows].sort(
        (a, b) => dir * compareCellText(String(a[column] ?? ''), String(b[column] ?? '')),
      )
    }
    return rows
  })

  /** 当前是否启用了筛选或排序（排版顺序与导入顺序不一致） */
  const isViewCustomized = computed(
    () => !!sort.column || Object.keys(columnFilters.value).length > 0,
  )

  /** 点击表头循环：升序 -> 降序 -> 恢复原始顺序 */
  function toggleSort(column: string) {
    if (sort.column !== column) {
      sort.column = column
      sort.direction = 'asc'
    } else if (sort.direction === 'asc') {
      sort.direction = 'desc'
    } else {
      sort.column = ''
      sort.direction = 'asc'
    }
  }

  /** 设置某列的筛选值集合；传 null 表示取消该列筛选 */
  function setColumnFilter(header: string, values: string[] | null) {
    const next = { ...columnFilters.value }
    if (values == null) delete next[header]
    else next[header] = values
    columnFilters.value = next
  }

  /** 清除全部筛选与排序，恢复 Excel 导入顺序 */
  function resetDataView() {
    sort.column = ''
    sort.direction = 'asc'
    columnFilters.value = {}
  }

  // ---------- 预览 / 全局 ----------
  const previewPage = ref(1)
  /** 生僻字扩展字库加载完成后自增：预览以其为 key 重建，拾取晚到的字形 */
  const rareFontTick = ref(0)
  const showCutLines = ref(true)
  const highlightMissing = ref(false)
  /** 裁切分拣排序（摞优先）：裁切后每摞标签天然连续有序；默认关 */
  const cutStackSort = ref(false)
  /** 对折双联（镜像）：桌牌类模板可关闭镜像半区，只印单面内容 */
  const showMirror = ref(true)
  const loadingStore = useLoadingStore()
  const loading = loadingStore.loading

  // ---------- 派生状态 ----------
  /** 从名单列取值的字段（文本 / 二维码） */
  const textFields = computed<TemplateField[]>(() =>
    template.value.fields.filter(isColumnField),
  )
  /** 参与 Excel 映射的字段（排除固定文本与镜像字段） */
  const mappableFields = computed<TemplateField[]>(() =>
    template.value.fields.filter(isMappableField),
  )
  const imageFields = computed<TemplateField[]>(() =>
    template.value.fields.filter((f) => f.type === 'image'),
  )
  const hasImageField = computed(() => imageFields.value.length > 0)
  /** 是否存在需要按列匹配照片的图片字段（固定图片/Logo 不算） */
  const hasMatchedImageField = computed(() =>
    imageFields.value.some((f) => f.imageSrc == null),
  )

  const perPage = computed(() => labelsPerPage(template.value))
  const pages = computed<(DataRow | null)[][]>(() =>
    cutStackSort.value
      ? chunkRows(stackSortRows(displayRows.value, perPage.value), perPage.value)
      : chunkRows<DataRow | null>(displayRows.value, perPage.value),
  )
  const totalPages = computed(() => pages.value.length)
  const currentPageRows = computed<(DataRow | null)[]>(
    () => pages.value[previewPage.value - 1] ?? [],
  )

  /** 当前模板是否含镜像字段（对折双联桌牌，如 V 型折叠桌牌） */
  const hasMirrorFields = computed(() =>
    template.value.fields.some((f) => f.mirrorOf != null),
  )

  /** 预览/导出/打印实际使用的模板：关闭对折双联时去掉镜像半区字段 */
  const renderTemplate = computed<LabelTemplate>(() => {
    if (showMirror.value || !hasMirrorFields.value) return template.value
    const clone = cloneTemplate(template.value)
    clone.fields = clone.fields.filter((f) => f.mirrorOf == null)
    return clone
  })

  const mappedCount = computed(() => mappableFields.value.filter((f) => !!mapping[f.id]).length)
  const unmappedFields = computed(() => mappableFields.value.filter((f) => !mapping[f.id]))

  const mappingSummary = computed<MappingSummary>(() => {
    const total = mappableFields.value.length
    const matched = mappedCount.value
    if (!total) {
      return { tone: 'muted', title: '当前模板没有文本字段', text: '无需做 Excel 字段匹配。' }
    }
    if (!excel.rows.length) {
      return {
        tone: 'muted',
        title: '上传后会自动尝试匹配常见列名',
        text: '表头包含姓名、考场、准考证号、座位号等时，系统通常可以自动识别。',
      }
    }
    const matchedTitle = tr('已自动匹配 {matched}/{total} 个字段')
      .replace('{matched}', String(matched))
      .replace('{total}', String(total))
    if (matched === total) {
      return {
        tone: 'success',
        title: matchedTitle,
        text: '可以直接查看预览，如有偏差再手动调整映射。',
      }
    }
    if (matched > 0) {
      return {
        tone: 'warning',
        title: matchedTitle,
        text: '还有字段需要手动选择对应的 Excel 列。',
      }
    }
    return {
      tone: 'warning',
      title: '暂未识别到可自动匹配的列',
      text: '请检查表头命名，或手动选择每个字段对应的列。',
    }
  })

  /** 空字段清单最多列出的行数；超出部分只汇报「另有 N 行」 */
  const MISSING_DETAIL_LIMIT = 20

  const dataQuality = computed(() => {
    const result: {
      missingRows: number
      /** 前 MISSING_DETAIL_LIMIT 条空字段明细；rowIndex 为数据行 1 起的序号（不含表头，与导入预览一致） */
      missingDetails: MissingDetailItem[]
      /** 超出明细上限、未逐条列出的行数 */
      missingMore: number
      duplicateExamIds: number
      duplicateSeatKeys: number
      /** 判重字段在当前模板中的 label（中文原文，展示时再过 t()），模板缺该字段时回退考场口径 */
      duplicateExamIdLabel: string
      duplicateSeatKeyLabels: { room: string; seat: string }
    } = {
      missingRows: 0,
      missingDetails: [],
      missingMore: 0,
      duplicateExamIds: 0,
      duplicateSeatKeys: 0,
      duplicateExamIdLabel: fieldLabelOf('examId', '准考证号'),
      duplicateSeatKeyLabels: { room: fieldLabelOf('room', '考场'), seat: fieldLabelOf('seatNo', '座位号') },
    }
    const rows = excel.rows
    if (!rows.length) return result

    const mappedTextFields = mappableFields.value.filter((f) => mapping[f.id])
    if (mappedTextFields.length) {
      rows.forEach((row, index) => {
        const fields = mappedTextFields
          .filter((f) => !fieldText(row, f.id).trim())
          .map((f) => f.label || f.id)
        if (!fields.length) return
        result.missingRows += 1
        if (result.missingDetails.length < MISSING_DETAIL_LIMIT) {
          const name = mapping['name'] ? fieldText(row, 'name').trim() : ''
          result.missingDetails.push(name ? { rowIndex: index + 1, fields, name } : { rowIndex: index + 1, fields })
        } else {
          result.missingMore += 1
        }
      })
    }

    const examIdColumn = columnOf('examId')
    if (examIdColumn) {
      const seen = new Set<string>()
      const dup = new Set<string>()
      for (const row of rows) {
        const value = String(row[examIdColumn] ?? '').trim()
        if (!value) continue
        if (seen.has(value)) dup.add(value)
        else seen.add(value)
      }
      result.duplicateExamIds = dup.size
    }

    const roomColumn = columnOf('room')
    const seatColumn = columnOf('seatNo')
    if (roomColumn && seatColumn) {
      const seen = new Set<string>()
      const dup = new Set<string>()
      for (const row of rows) {
        const room = String(row[roomColumn] ?? '').trim()
        const seat = String(row[seatColumn] ?? '').trim()
        if (!room || !seat) continue
        const key = `${room}__${seat}`
        if (seen.has(key)) dup.add(key)
        else seen.add(key)
      }
      result.duplicateSeatKeys = dup.size
    }

    return result
  })

  /** 完全重复的名单行（所有已映射字段文本全同）：导出前纯提示，不阻断也不改数据 */
  const duplicateRows = computed<DuplicateRowsSummary>(() => {
    const mappedTextFields = mappableFields.value.filter((f) => mapping[f.id])
    if (!mappedTextFields.length) return { groups: 0, rows: 0, example: null }
    return summarizeDuplicateRows(excel.rows, (row) =>
      mappedTextFields.map((f) => fieldText(row, f.id)),
    )
  })

  const hasDataQualityRisk = computed(
    () =>
      dataQuality.value.missingRows > 0 ||
      dataQuality.value.duplicateExamIds > 0 ||
      dataQuality.value.duplicateSeatKeys > 0,
  )

  const photoStats = computed(() => {
    const totalRows = excel.rows.length
    const matchedRows = photoColumn.value
      ? excel.rows.filter((row) => photos.value.has(String(row[photoColumn.value] ?? ''))).length
      : 0
    const coverage = totalRows ? Math.round((matchedRows / totalRows) * 100) : 0
    return { totalRows, matchedRows, totalPhotos: photos.value.size, coverage }
  })

  watch(totalPages, (value) => {
    if (!value) previewPage.value = 1
    else if (previewPage.value > value) previewPage.value = value
  })

  // ---------- 行为 ----------
  function setLoading(active: boolean, text = '', onCancel: (() => void) | null = null) {
    loadingStore.setLoading(active, text, onCancel)
  }

  async function withLoading<T>(text: string, fn: () => Promise<T>): Promise<T> {
    setLoading(true, text)
    try {
      return await fn()
    } finally {
      setLoading(false)
    }
  }

  /** 切换模板：保留已有人工映射与适配的已选纸型，对缺口字段重新自动匹配 */
  function selectTemplate(next: LabelTemplate, options: { silent?: boolean } = {}) {
    // 切换前记录当前已选纸型：仅当与新模板适配度达「可用」以上才继续沿用；
    // 勉强/不适配的纸型跨模板残留会把新模板拉伸到不兼容的单格尺寸
    const currentPaper = matchLabelPaper(template.value.page, template.value.label)
    template.value = cloneTemplate(next)
    selectedTemplateId.value = next.id
    previewPage.value = 1
    templateSuggestion.value = null
    let paperNote = ''
    if (currentPaper) {
      const fit = evaluatePaperFit(template.value, currentPaper)
      if (fit.level === 'recommended' || fit.level === 'usable') {
        applyLabelPaper(template.value, currentPaper)
        paperNote = tr('，已保留纸型「{name}」').replace('{name}', tr(currentPaper.name))
      } else if (!options.silent) {
        toast.warning(
          '已选纸型与新模板适配度不足',
          `「${currentPaper.name}」与本模板适配度：${FIT_LEVEL_LABELS[fit.level]}，已恢复模板默认排版；如需套打印纸型可在「纸张排版」重新选择`,
        )
      }
    }
    // 名单是演示数据时跟随新模板换用对应场景的数据集（婚宴名单不带进考场模板）；
    // 用户自己导入的名单不动
    let demoNote = ''
    if (isDemoData.value && excel.rows.length) {
      const demo = localizedDemoExcel()
      if (demo.sheetName !== excel.sheetName) {
        applyExcel(demo)
        Object.assign(mapping, demo.mapping)
        demoNote = tr('，演示数据已换为「{name}」').replace('{name}', demo.sheetName)
      }
    }
    remapForTemplate()
    // 模板若使用了在线字体（自定义 / 分享 / 导入），后台补载
    useFontsStore().ensureTemplateFonts(template.value)
    if (!options.silent) {
      toast.info(tr('模板已切换'), `${tr('当前模板：')}${tr(next.name)}${paperNote}${demoNote}`)
    }
  }

  function remapForTemplate() {
    const validIds = new Set(mappableFields.value.map((f) => f.id))
    for (const key of Object.keys(mapping)) {
      if (!validIds.has(key)) delete mapping[key]
    }
    for (const key of Object.keys(mappingBorrowed)) {
      if (!validIds.has(key) || mappingBorrowed[key] !== mapping[key]) delete mappingBorrowed[key]
    }
    if (!excel.headers.length) return
    const auto = autoMapFieldsDetailed(template.value.fields, excel.headers)
    for (const field of mappableFields.value) {
      if (!mapping[field.id] && auto.mapping[field.id]) {
        mapping[field.id] = auto.mapping[field.id]
        if (auto.borrowed[field.id]) mappingBorrowed[field.id] = auto.borrowed[field.id]
      }
    }
  }

  function applyExcel(data: {
    fileName: string
    sheetName: string
    sheetNames?: string[]
    headers: string[]
    rows: DataRow[]
  }) {
    excel.fileName = data.fileName
    excel.sheetName = data.sheetName
    excel.sheetNames = data.sheetNames ?? []
    excel.headers = data.headers
    excel.rows = data.rows
    previewPage.value = 1
    if (photos.value.size > 0) {
      toast.info('照片已清除', '数据源已更换，照片需重新上传并匹配')
    }
    clearPhotos()
    resetDataView()
    clearAllOverrides()
    for (const key of Object.keys(mapping)) delete mapping[key]
    for (const key of Object.keys(mappingBorrowed)) delete mappingBorrowed[key]
    const auto = autoMapFieldsDetailed(template.value.fields, data.headers)
    Object.assign(mapping, auto.mapping)
    Object.assign(mappingBorrowed, auto.borrowed)
    templateSuggestion.value = null
  }

  function refreshTemplateSuggestion() {
    templateSuggestion.value = excel.rows.length
      ? pickBetterTemplate([template.value, ...defaultTemplates], excel.headers)
      : null
  }
  /** 采纳推荐：切模板并对已导入名单重新自动映射，不重新解析名单 */
  function acceptTemplateSuggestion() {
    const picked = templateSuggestion.value
    if (!picked) return
    selectTemplate(picked.template, { silent: true })
    templateSuggestion.value = null
    toast.info(
      tr('已切换到「{template}」').replace('{template}', tr(picked.template.name)),
      tr('已自动映射 {matched}/{total} 个字段')
        .replace('{matched}', String(mappedCount.value))
        .replace('{total}', String(mappableFields.value.length)),
    )
  }
  function dismissTemplateSuggestion() {
    templateSuggestion.value = null
  }

  /**
   * 名单含当前设备字体缺字形的生僻字时：先尝试用内置的生僻字扩展字库
   * （遍黑体分包，按需下载）兜底，兜住则提示已自动处理；仍缺字形才警告。
   */
  async function warnRareChars(rows: DataRow[]) {
    const values = rows.flatMap((row) => Object.values(row))
    // 少数民族文种（维/藏/蒙/彝）不在遍黑体扩展字库覆盖范围，缺字时只能提醒
    const minorityMissing = findUnsupportedMinorityChars(values)
    if (minorityMissing.length) {
      const codes = minorityMissing.map(
        (char) => `U+${char.codePointAt(0)!.toString(16).toUpperCase()}`,
      )
      toast.warning(
        `名单含 ${minorityMissing.length} 个无法显示的字符`,
        `名单中有少数民族文字（码位 ${codes.join('、')}）在当前设备字体中缺少字形，预览与导出可能显示为方块；建议换到安装了对应文种字体的设备上操作`,
      )
    }
    const missing = findUnsupportedChars(values)
    if (!missing.length) return
    const unresolved = await resolveWithExtendedFont(missing)
    // 扩展字库是在预览文本已排版之后才加载完成的，Chromium 不会为晚到的
    // unicode-range 分包重排既有文本；自增刷新号让预览重建以拾取新字形
    rareFontTick.value++
    if (!unresolved.length) {
      toast.info(
        `名单含 ${missing.length} 个生僻字`,
        '已自动启用生僻字扩展字库（遍黑体），预览与导出将正常显示',
      )
      return
    }
    // 正文只用码位描述，不直接嵌入缺字形字符：目标受众正是缺字体的设备，
    // 生僻字混入正文会把整段文字的字体回退一起污染成方块
    const codes = unresolved.map((char) => `U+${char.codePointAt(0)!.toString(16).toUpperCase()}`)
    toast.warning(
      `名单含 ${unresolved.length} 个生僻字`,
      `名单中有生僻字（码位 ${codes.join('、')}）在当前设备字体中缺少字形，预览与导出可能显示为方块；建议在有该字字体的设备上操作，或与当事人确认替代写法`,
    )
  }

  async function importExcel(file: File) {
    await withLoading('正在解析 Excel 文件...', async () => {
      try {
        const parsed = await parseExcelFile(file)
        applyExcel(parsed)
        importedFile = file
        isDemoData.value = false
        refreshTemplateSuggestion()
        const multiSheetNote =
          parsed.sheetNames.length > 1
            ? `；文件含 ${parsed.sheetNames.length} 个工作表，可在导入面板切换`
            : ''
        toast.success('Excel 导入成功', `已读取 ${parsed.rows.length} 条数据${multiSheetNote}`)
        void warnRareChars(parsed.rows)
      } catch (err) {
        toast.danger(tr('Excel 导入失败'), tr(err instanceof Error ? err.message : String(err)))
      }
    })
  }

  /** 切换到同一导入文件的另一个工作表 */
  async function switchSheet(sheetName: string) {
    if (!importedFile || sheetName === excel.sheetName) return
    await withLoading('正在切换工作表...', async () => {
      try {
        const parsed = await parseExcelFile(importedFile!, sheetName)
        applyExcel(parsed)
        isDemoData.value = false
        refreshTemplateSuggestion()
        toast.success(`已切换到工作表「${parsed.sheetName}」`, `已读取 ${parsed.rows.length} 条数据`)
        void warnRareChars(parsed.rows)
      } catch (err) {
        toast.danger('工作表切换失败', err instanceof Error ? err.message : String(err))
      }
    })
  }

  /**
   * 由站内功能（如教室座位表）直接注入名单数据，等效于导入一份 Excel；
   * suggestTemplate（粘贴导入）：名单是用户自己的，命中不足时给出模板推荐
   */
  function applyDataset(
    fileName: string,
    headers: string[],
    rows: DataRow[],
    options: { suggestTemplate?: boolean } = {},
  ) {
    applyExcel({ fileName, sheetName: '站内数据', headers, rows })
    isDemoData.value = false
    if (options.suggestTemplate) refreshTemplateSuggestion()
  }

  /** 当前模板的演示数据；en 下表头 / 姓名 / 枚举值换用英文样例 */
  function localizedDemoExcel() {
    const demo = demoExcelFor(template.value)
    return currentLocale() === 'en' ? localizeDemoExcel(demo, tr) : demo
  }

  function useDemoData(options?: { silent?: boolean }) {
    const demo = localizedDemoExcel()
    applyExcel(demo)
    // 演示数据自带精确映射（含模板专属补充列），覆盖自动匹配可能漏掉的槽位
    Object.assign(mapping, demo.mapping)
    isDemoData.value = true
    if (!options?.silent) {
      toast.info(
        tr('已载入「{name}」演示数据').replace('{name}', demo.sheetName),
        tr('体验完整流程后可清空并上传自己的 Excel'),
      )
    }
  }

  function clearData() {
    excel.fileName = ''
    excel.sheetName = ''
    excel.sheetNames = []
    importedFile = null
    excel.headers = []
    excel.rows = []
    isDemoData.value = false
    templateSuggestion.value = null
    for (const key of Object.keys(mapping)) delete mapping[key]
    for (const key of Object.keys(mappingBorrowed)) delete mappingBorrowed[key]
    clearPhotos()
    resetDataView()
    clearAllOverrides({ silent: true })
    previewPage.value = 1
    toast.info('数据已清空', '可以重新导入新的 Excel 与照片')
  }

  function setMappingValue(fieldId: string, header: string) {
    if (header) mapping[fieldId] = header
    else delete mapping[fieldId]
    delete mappingBorrowed[fieldId]
  }

  /** 该字段当前映射是否来自同族回退（供映射面板显示灰字提示） */
  function isBorrowedMapping(fieldId: string): boolean {
    const header = mappingBorrowed[fieldId]
    return !!header && mapping[fieldId] === header
  }

  function setPhotoColumn(column: string) {
    photoColumn.value = column
  }

  /** 按匹配列批量匹配照片并合并入库（多选 / 文件夹 / zip 共用） */
  async function ingestPhotoFiles(files: File[]) {
    const matchValues = new Set(
      excel.rows.map((row) => String(row[photoColumn.value] ?? '')).filter(Boolean),
    )
    const result = await loadPhotoFiles(files, matchValues)
    const merged = new Map(photos.value)
    result.photos.forEach((dataUrl, key) => merged.set(key, dataUrl))
    photos.value = merged
    photoErrors.value = result.errors
    toast.success(
      '照片已加载',
      `本次匹配 ${result.matched} 张，当前覆盖率 ${photoStats.value.coverage}%`,
    )
  }

  function requirePhotoColumn(): boolean {
    if (photoColumn.value) return true
    toast.warning('请先选择匹配列', '照片文件名需等于或包含该列的值，如「张伟2023010101.jpg」')
    return false
  }

  async function importPhotos(files: File[]) {
    if (!requirePhotoColumn()) return
    await withLoading(`正在加载 ${files.length} 张照片...`, () => ingestPhotoFiles(files))
  }

  /** ZIP 照片包：解压出图片文件后走同一套按列匹配 */
  async function importPhotoZip(file: File) {
    if (!requirePhotoColumn()) return
    await withLoading('正在解压照片包…', async () => {
      let files: File[]
      try {
        files = await extractZipPhotos(file)
      } catch {
        toast.warning('压缩包解压失败', '请确认文件是有效的 .zip 压缩包')
        return
      }
      if (!files.length) {
        toast.warning('压缩包中没有可导入的图片', '支持 jpg / png / webp 等常见格式，文件名按匹配列匹配')
        return
      }
      await ingestPhotoFiles(files)
    })
  }

  function clearPhotos() {
    photos.value = new Map()
    photoErrors.value = []
    photoColumn.value = ''
  }

  // ---------- 取值辅助 ----------
  /** 当前模板中某字段的 label（为空时回退给定默认） */
  function fieldLabelOf(fieldId: string, fallback: string): string {
    const label = template.value.fields.find((f) => f.id === fieldId)?.label
    return label?.trim() || fallback
  }

  /** 某字段映射到的单一 Excel 列；组合字段（模板串）返回空 */
  function columnOf(fieldId: string): string {
    const value = mapping[fieldId]
    if (!value || isCompositeMapping(value, excel.headers)) return ''
    return value
  }

  /** 不含单张覆写的基础取值：固定文本 / 镜像 / 组合模板串 / 单列映射 */
  function baseFieldText(row: DataRow, fieldId: string): string {
    const field = template.value.fields.find((f) => f.id === fieldId)
    if (field?.fixedText != null) return field.fixedText
    if (field?.mirrorOf != null) return fieldText(row, field.mirrorOf)
    const value = mapping[fieldId]
    if (!value) return ''
    if (isCompositeMapping(value, excel.headers)) return evaluateFieldTemplate(value, row)
    return String(row[value] ?? '')
  }

  function fieldText(row: DataRow, fieldId: string): string {
    const override = rowOverrides.value.get(row)?.[fieldId]
    if (override != null) return override
    return baseFieldText(row, fieldId)
  }

  function isFieldEmpty(row: DataRow, fieldId: string): boolean {
    return !fieldText(row, fieldId).trim()
  }

  function photoFor(row: DataRow): string | null {
    if (!photoColumn.value) return null
    const key = String(row[photoColumn.value] ?? '')
    return key ? (photos.value.get(key) ?? null) : null
  }

  return {
    template,
    selectedTemplateId,
    excel,
    isDemoData,
    mapping,
    mappingBorrowed,
    isBorrowedMapping,
    photoColumn,
    photos,
    photoErrors,
    sort,
    columnFilters,
    displayRows,
    isViewCustomized,
    toggleSort,
    setColumnFilter,
    resetDataView,
    previewPage,
    rareFontTick,
    showCutLines,
    highlightMissing,
    cutStackSort,
    showMirror,
    hasMirrorFields,
    renderTemplate,
    loading,
    textFields,
    mappableFields,
    imageFields,
    hasImageField,
    hasMatchedImageField,
    perPage,
    pages,
    totalPages,
    currentPageRows,
    mappedCount,
    unmappedFields,
    mappingSummary,
    dataQuality,
    rosterPersistFailed,
    duplicateRows,
    hasDataQualityRisk,
    photoStats,
    setLoading,
    withLoading,
    selectTemplate,
    importExcel,
    switchSheet,
    applyDataset,
    templateSuggestion,
    acceptTemplateSuggestion,
    dismissTemplateSuggestion,
    useDemoData,
    clearData,
    setMappingValue,
    setPhotoColumn,
    importPhotos,
    importPhotoZip,
    clearPhotos,
    rowOverrides,
    overrideCount,
    overridesFor,
    setRowOverride,
    clearRowOverride,
    clearAllOverrides,
    baseFieldText,
    fieldText,
    isFieldEmpty,
    photoFor,
  }
})
