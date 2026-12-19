<script setup lang="ts">
import { computed, ref } from 'vue'

import CheckboxField from '@/components/ui/CheckboxField.vue'
import SelectField, { type SelectOption } from '@/components/ui/SelectField.vue'
import { t, useI18n } from '@/i18n'
import { useToastStore } from '@/stores/toast'
import { useWorkspaceStore } from '@/stores/workspace'
import {
  headerOptionLabel,
  isCompositeMapping,
  templateColumns,
  templateColumnsValid,
} from '@/utils/fieldTemplate'
import { missingDetailText } from '@/utils/missingDetail'

const workspace = useWorkspaceStore()
const toast = useToastStore()
const { locale } = useI18n()

const photoInput = ref<HTMLInputElement | null>(null)
const photoDirInput = ref<HTMLInputElement | null>(null)
const photoZipInput = ref<HTMLInputElement | null>(null)

/** 文件夹/zip 导入前的扩展名粗筛（最终仍以文件头魔数为准），跳过 .DS_Store 等杂项 */
const PHOTO_EXT = /\.(jpe?g|png|gif|bmp|webp|heic|heif|avif|svg)$/i

/** 下拉中「自定义组合」选项的哨兵值（不会与真实表头冲突） */
const COMPOSITE_OPTION = '__composite__'

/** 低命中模板推荐文案：「检测到名单更像「会议桌牌」，切换后可自动映射 3/4 字段」 */
const suggestionText = computed(() => {
  const s = workspace.templateSuggestion
  if (!s) return ''
  return t('检测到名单更像「{template}」，切换后可自动映射 {matched}/{total} 字段')
    .replace('{template}', t(s.template.name))
    .replace('{matched}', String(s.mapped))
    .replace('{total}', String(s.mappable))
})

/** 重复提示按当前模板的字段 label 措辞（会议模板是「会场」而非「考场」） */
const duplicateExamIdText = computed(() =>
  t('个{field}重复').replace('{field}', t(workspace.dataQuality.duplicateExamIdLabel)),
)
const duplicateSeatKeyText = computed(() =>
  t('个「{room} + {seat}」组合重复')
    .replace('{room}', t(workspace.dataQuality.duplicateSeatKeyLabels.room))
    .replace('{seat}', t(workspace.dataQuality.duplicateSeatKeyLabels.seat)),
)

const TONE_CLASSES: Record<string, string> = {
  muted: 'border-slate-200 bg-slate-50 text-slate-600',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
}

const headerOptions = computed<SelectOption[]>(() => {
  const firstRow = workspace.excel.rows[0]
  return workspace.excel.headers.map((h) => ({ value: h, label: headerOptionLabel(h, firstRow) }))
})

const mappingOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('未映射') },
  ...headerOptions.value,
  { value: COMPOSITE_OPTION, label: t('自定义组合…') },
])

function isComposite(value: string | undefined): boolean {
  return !!value && isCompositeMapping(value, workspace.excel.headers)
}

/** 下拉显示值：组合映射时选中「自定义组合」项 */
function selectValueFor(fieldId: string): string {
  const value = workspace.mapping[fieldId] ?? ''
  return isComposite(value) ? COMPOSITE_OPTION : value
}

// ---------- 组合字段编辑器 ----------
const compositeEditing = ref<string | null>(null)
const compositeDraft = ref('')

function onSelectMapping(fieldId: string, value: string) {
  if (value === COMPOSITE_OPTION) {
    openCompositeEditor(fieldId)
    return
  }
  compositeEditing.value = null
  workspace.setMappingValue(fieldId, value)
}

function openCompositeEditor(fieldId: string) {
  const current = workspace.mapping[fieldId] ?? ''
  compositeDraft.value = isComposite(current) ? current : current ? `{${current}}` : ''
  compositeEditing.value = fieldId
}

function insertColumn(header: string) {
  compositeDraft.value += `{${header}}`
}

const compositeDraftValid = computed(
  () =>
    isCompositeMapping(compositeDraft.value, workspace.excel.headers) &&
    templateColumnsValid(compositeDraft.value, workspace.excel.headers),
)

function saveComposite() {
  if (!compositeEditing.value || !compositeDraftValid.value) return
  workspace.setMappingValue(compositeEditing.value, compositeDraft.value)
  compositeEditing.value = null
}

function cancelComposite() {
  compositeEditing.value = null
}

/** 未被任何字段（直接 / 组合映射）或照片匹配列引用的表头：这些列不会出现在成品中 */
const unusedColumns = computed<string[]>(() => {
  const headers = workspace.excel.headers
  if (!headers.length) return []
  const used = new Set<string>()
  for (const value of Object.values(workspace.mapping)) {
    if (!value) continue
    if (isCompositeMapping(value, headers)) {
      for (const column of templateColumns(value)) used.add(column)
    } else {
      used.add(value)
    }
  }
  if (workspace.photoColumn) used.add(workspace.photoColumn)
  return headers.filter((h) => !used.has(h))
})

const unusedColumnsText = computed(() =>
  unusedColumns.value.join(locale.value === 'en' ? ', ' : '、'),
)

const photoColumnOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('请选择 Excel 中的一列') },
  ...headerOptions.value,
])

function onPhotoFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  input.value = ''
  if (files.length) void workspace.importPhotos(files)
}

function onPhotoFolder(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files).filter((f) => PHOTO_EXT.test(f.name)) : []
  input.value = ''
  if (!files.length) {
    toast.warning(t('文件夹中没有可导入的图片'), t('支持 jpg / png / webp 等常见格式'))
    return
  }
  void workspace.importPhotos(files)
}

function onPhotoZip(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void workspace.importPhotoZip(file)
}
</script>

<template>
  <section class="panel-card" data-mapping-panel tabindex="-1">
    <div class="panel-head">
      <h2 class="section-title"><span class="step-chip">3</span>{{ t('字段映射') }}</h2>
    </div>

    <div
      v-if="suggestionText"
      data-testid="template-suggestion"
      role="status"
      class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 text-xs leading-5 text-brand-900"
    >
      <p class="min-w-0 flex-1">{{ suggestionText }}</p>
      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          data-testid="template-suggestion-accept"
          @click="workspace.acceptTemplateSuggestion()"
        >
          {{ t('切换') }}
        </button>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          data-testid="template-suggestion-dismiss"
          @click="workspace.dismissTemplateSuggestion()"
        >
          {{ t('保留当前') }}
        </button>
      </div>
    </div>

    <div
      class="rounded-xl border p-3.5 text-xs leading-5"
      :class="TONE_CLASSES[workspace.mappingSummary.tone]"
    >
      <p class="font-bold">{{ t(workspace.mappingSummary.title) }}</p>
      <p class="mt-0.5 opacity-85">{{ t(workspace.mappingSummary.text) }}</p>
    </div>

    <div class="mt-3.5 grid gap-2.5">
      <div
        v-for="field in workspace.mappableFields"
        :key="field.id"
        class="grid grid-cols-[80px_14px_1fr] items-center gap-2"
      >
        <span
          class="truncate rounded-lg px-2 py-1.5 text-xs font-semibold"
          :class="
            workspace.mapping[field.id]
              ? 'bg-brand-50 text-brand-700'
              : 'bg-slate-100 text-slate-600'
          "
        >
          {{ t(field.label || field.id) }}
        </span>
        <span class="text-center text-xs text-slate-300">→</span>
        <SelectField
          :model-value="selectValueFor(field.id)"
          :options="mappingOptions"
          @update:model-value="onSelectMapping(field.id, $event)"
        />
        <p
          v-if="workspace.isBorrowedMapping(field.id)"
          class="col-span-3 -mt-1 text-[11px] leading-4 text-slate-500"
          data-testid="mapping-borrowed-hint"
        >
          {{ t('已按相近字段自动映射，可改') }}
        </p>
        <div
          v-if="isComposite(workspace.mapping[field.id]) && compositeEditing !== field.id"
          class="col-span-3 -mt-0.5 flex items-center justify-between gap-2 rounded-lg bg-brand-50/60 px-2 py-1.5"
        >
          <code class="truncate text-[11px] text-brand-700">{{ workspace.mapping[field.id] }}</code>
          <button
            type="button"
            class="shrink-0 text-[11px] font-bold text-brand-600 hover:text-brand-700"
            @click="openCompositeEditor(field.id)"
          >
            {{ t('编辑') }}
          </button>
        </div>
        <div
          v-if="compositeEditing === field.id"
          class="col-span-3 rounded-lg border border-brand-200 bg-brand-50/50 p-2.5"
        >
          <label class="field-label">{{ t('组合模板：用 {列名} 引用列，其余文字原样输出') }}</label>
          <input
            v-model="compositeDraft"
            type="text"
            class="input-field w-full"
            :placeholder="t('如：第{考场}考场-{座位号}号')"
          />
          <div class="mt-1.5 flex flex-wrap gap-1">
            <button
              v-for="header in workspace.excel.headers"
              :key="header"
              type="button"
              class="max-w-full truncate rounded-full border border-brand-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-50"
              @click="insertColumn(header)"
            >
              + {{ header }}
            </button>
          </div>
          <p v-if="compositeDraft && !compositeDraftValid" class="mt-1.5 text-[11px] text-amber-600">
            {{ t('模板需至少引用一个 {列名}，且引用的列必须存在于当前表头') }}
          </p>
          <div class="mt-2 flex justify-end gap-2">
            <button type="button" class="btn btn-secondary btn-sm" @click="cancelComposite">
              {{ t('取消') }}
            </button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="!compositeDraftValid"
              @click="saveComposite"
            >
              {{ t('应用组合') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <p
      v-if="unusedColumns.length"
      class="mt-3.5 text-[11px] leading-5 text-slate-500"
      data-testid="mapping-unused-columns"
    >
      {{ t('未使用列：{columns}').replace('{columns}', unusedColumnsText) }}
    </p>

    <p
      v-if="workspace.rosterPersistFailed"
      class="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600"
      data-testid="roster-persist-notice"
    >
      {{ t('名单较大，仅保存在当前页面内存；刷新或跳转后需重新导入（数据仍不会离开浏览器）') }}
    </p>

    <div
      v-if="workspace.hasDataQualityRisk"
      class="mt-3.5 rounded-xl border border-amber-200/90 bg-amber-50/85 p-3.5 text-xs leading-5 text-amber-800"
    >
      <p class="font-bold">{{ t('数据质量提醒') }}</p>
      <ul class="mt-1 list-inside list-disc space-y-0.5">
        <li v-if="workspace.dataQuality.missingRows">
          <details class="inline" data-testid="missing-details">
            <summary class="inline cursor-pointer underline decoration-dotted underline-offset-2">
              {{ workspace.dataQuality.missingRows }} {{ t('行存在已映射字段为空') }}{{ t('（') }}{{ t('查看具体行') }}{{ t('）') }}
            </summary>
            <ul class="mt-1 ml-3 list-inside list-[circle] space-y-0.5 font-mono text-[11px]">
              <li
                v-for="item in workspace.dataQuality.missingDetails"
                :key="item.rowIndex"
                data-testid="missing-detail-row"
              >
                {{ missingDetailText(item, locale, t) }}
              </li>
              <li v-if="workspace.dataQuality.missingMore" class="font-sans opacity-85">
                {{ t('另有 {n} 行').replace('{n}', String(workspace.dataQuality.missingMore)) }}
              </li>
            </ul>
            <p class="mt-1 font-sans opacity-85">{{ t('行号与「导入数据」预览中的序号一致（不含表头行）；空字段在成品中将留空，不会自动补全。') }}</p>
          </details>
        </li>
        <li v-if="workspace.dataQuality.duplicateExamIds" data-testid="duplicate-exam-ids">
          {{ workspace.dataQuality.duplicateExamIds }} {{ duplicateExamIdText }}
        </li>
        <li v-if="workspace.dataQuality.duplicateSeatKeys" data-testid="duplicate-seat-keys">
          {{ workspace.dataQuality.duplicateSeatKeys }} {{ duplicateSeatKeyText }}
        </li>
      </ul>
      <CheckboxField
        v-model="workspace.highlightMissing"
        tone="amber"
        class="mt-2 font-semibold"
        :label="t('在预览中高亮缺失内容')"
      />
    </div>

    <div v-if="workspace.hasMatchedImageField" class="mt-4 border-t border-slate-100 pt-4">
      <h3 class="text-xs font-bold text-slate-700">{{ t('照片匹配') }}</h3>
      <p class="mt-1 text-[11px] leading-4 text-slate-600">
        {{ t('照片文件名与所选列的值一致或包含该值即可匹配。例如「张伟2023010101.jpg」，按姓名列或学号列都能匹配；完全一致的文件优先。可多选、选整个文件夹或上传 ZIP 压缩包批量导入。') }}
      </p>
      <div class="mt-2 grid gap-2">
        <div>
          <label class="field-label">{{ t('匹配列') }}</label>
          <SelectField
            :model-value="workspace.photoColumn"
            :options="photoColumnOptions"
            @update:model-value="workspace.setPhotoColumn($event)"
          />
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="btn btn-secondary btn-md col-span-2"
            :disabled="!workspace.photoColumn"
            @click="photoInput?.click()"
          >
            {{ t('上传照片文件（可多选）') }}
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="!workspace.photoColumn"
            data-testid="photo-folder-open"
            @click="photoDirInput?.click()"
          >
            {{ t('选择整个文件夹') }}
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="!workspace.photoColumn"
            data-testid="photo-zip-open"
            @click="photoZipInput?.click()"
          >
            {{ t('上传 ZIP 压缩包') }}
          </button>
        </div>
        <input
          ref="photoInput"
          type="file"
          accept="image/*"
          multiple
          class="hidden"
          @change="onPhotoFiles"
        />
        <input
          ref="photoDirInput"
          type="file"
          webkitdirectory
          class="hidden"
          :aria-label="t('选择照片文件夹')"
          @change="onPhotoFolder"
        />
        <input
          ref="photoZipInput"
          type="file"
          accept=".zip,application/zip"
          class="hidden"
          :aria-label="t('上传 ZIP 照片包')"
          @change="onPhotoZip"
        />
        <p v-if="workspace.photoStats.totalPhotos > 0" class="text-xs text-slate-600">
          {{ t('已导入') }} {{ workspace.photoStats.totalPhotos }} {{ t('张照片，匹配') }}
          {{ workspace.photoStats.matchedRows }}/{{ workspace.photoStats.totalRows }} {{ t('行（覆盖率') }}
          {{ workspace.photoStats.coverage }}%）
        </p>
        <details v-if="workspace.photoErrors.length" class="text-xs text-slate-600">
          <summary class="cursor-pointer font-semibold text-amber-600">
            {{ workspace.photoErrors.length }} {{ t('个文件未匹配，查看详情') }}
          </summary>
          <ul class="mt-1 max-h-32 list-inside list-disc space-y-0.5 overflow-y-auto">
            <li v-for="(err, i) in workspace.photoErrors" :key="i">{{ err }}</li>
          </ul>
        </details>
      </div>
    </div>
  </section>
</template>
