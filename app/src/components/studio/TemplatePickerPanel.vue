<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import TemplateThumb from '@/components/label/TemplateThumb.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import { useIsPhone } from '@/composables/useMediaQuery'
import { TEMPLATE_CATEGORIES } from '@/data/defaultTemplates'
import { t as tr, useI18n } from '@/i18n'
import { TEMPLATE_SUBCATEGORIES, subcategoryOf } from '@/data/templateTaxonomy'
import { useAuthStore } from '@/stores/auth'
import { useTemplateLibrary, isValidTemplate } from '@/stores/templateLibrary'
import { sanitizeTemplateForImport } from '@/utils/templateValidate'
import { useToastStore } from '@/stores/toast'
import { useWorkspaceStore } from '@/stores/workspace'
import type { LabelTemplate, TemplateCategory } from '@/types/template'
import { trackEvent } from '@/utils/analytics'
import { uid } from '@/utils/id'
import { matchLabelPaper } from '@/utils/labelPaper'
import { evaluatePaperFit, rankTemplatesForPaper, type PaperFit } from '@/utils/paperFit'
import { paperName } from '@/utils/paperName'
import { matchesChineseQuery } from '@/utils/pinyin'
import { qrToSvg } from '@/utils/qrcode'
import {
  copyToClipboard,
  createVerifiedShortShareCode,
  encodeTemplateForShare,
  SHARE_HASH_PREFIX,
  SHARE_SHORT_CODE_TTL_DAYS,
  SHARE_SHORT_PARAM,
} from '@/utils/share'

const props = withDefaults(defineProps<{ scene?: TemplateCategory | null }>(), { scene: null })
const emit = defineEmits<{ openDesigner: [template: LabelTemplate | null] }>()

const workspace = useWorkspaceStore()
const auth = useAuthStore()
const library = useTemplateLibrary()
const toast = useToastStore()
const router = useRouter()
const { locale } = useI18n()

const importInput = ref<HTMLInputElement | null>(null)
const deleteTarget = ref<LabelTemplate | null>(null)

// ---------- 模板 × 纸型适配度：选了纸型后模板按适配度排序推荐 ----------
const currentPaper = computed(() =>
  matchLabelPaper(workspace.template.page, workspace.template.label),
)

function fitOf(t: LabelTemplate): PaperFit | null {
  return currentPaper.value ? evaluatePaperFit(t, currentPaper.value) : null
}

/** 纸型专用模板：designedForPaper 指向当前已锁定纸型（几何与模切一致，天然满分配适） */
function isDedicated(t: LabelTemplate): boolean {
  return !!currentPaper.value && t.designedForPaper === currentPaper.value.slug
}

/** 已选纸型时按适配度降序（同分保持原顺序），未选纸型时保持原顺序 */
function sortByFit(list: LabelTemplate[]): LabelTemplate[] {
  const paper = currentPaper.value
  if (!paper) return list
  return rankTemplatesForPaper(list, paper).map((r) => r.template)
}

// ---------- 面板只露出少量模板，全部模板用弹窗浏览 ----------
/** 折叠张数：<md 手机只露 1 张（已选模板），让「导入数据」进首屏；≥md 露 3 张 */
const isPhone = useIsPhone()
const collapsedCount = computed(() => (isPhone.value ? 1 : 3))

const visibleTemplates = computed<LabelTemplate[]>(() => {
  const limit = collapsedCount.value
  const sorted = sortByFit(library.allTemplates)
  // 自定义模板置顶：用户自建的模板刷新后直接可见，无需进「浏览全部」弹窗
  const all = [...sorted.filter((t) => !t.builtin), ...sorted.filter((t) => t.builtin)]
  if (all.length <= limit) return all
  const head = all.slice(0, limit)
  if (head.some((t) => t.id === workspace.selectedTemplateId)) return head
  // 选中的模板不在前几位时，置顶展示，保证折叠状态下也能看到当前选择
  const selected = all.find((t) => t.id === workspace.selectedTemplateId)
  return selected ? [selected, ...head.slice(0, limit - 1)] : head
})

// ---------- 全部模板弹窗：按场景分类筛选 ----------
const pickerOpen = ref(false)

type CategoryFilter = TemplateCategory | 'all' | 'custom'
const activeCategory = ref<CategoryFilter>('all')
const activeSubcategory = ref<string>('all')
const searchQuery = ref('')

function selectCategory(id: CategoryFilter) {
  activeCategory.value = id
  activeSubcategory.value = 'all'
}

// ---------- 场景快速入口：弹窗外常驻 chips，点击即打开全部模板并预选分类 ----------
const SCENE_CHIPS: { id: TemplateCategory; name: () => string }[] = [
  { id: 'exam', name: () => tr('考场') },
  { id: 'teaching', name: () => tr('教学') },
  { id: 'kids', name: () => tr('幼儿园') },
  { id: 'event', name: () => tr('会议活动') },
  { id: 'wedding', name: () => tr('婚宴') },
  { id: 'life', name: () => tr('生活') },
]

function openScene(id: TemplateCategory) {
  selectCategory(id)
  searchQuery.value = ''
  pickerOpen.value = true
}

watch(
  () => props.scene,
  (scene) => {
    if (scene) openScene(scene)
  },
  { immediate: true },
)

const subcategoryOptions = computed<{ id: string; name: string; count: number }[]>(() => {
  const cat = activeCategory.value
  if (cat === 'all' || cat === 'custom') return []
  const list = library.allTemplates.filter((t) => t.category === cat)
  const options = TEMPLATE_SUBCATEGORIES[cat]
    .map((sub) => ({
      id: sub.id,
      name: sub.name,
      count: list.filter((t) => subcategoryOf(t.id)?.id === sub.id).length,
    }))
    .filter((o) => o.count > 0)
  if (options.length <= 1) return []
  return [{ id: 'all', name: tr('全部'), count: list.length }, ...options]
})

const categoryOptions = computed<{ id: CategoryFilter; name: string; count: number }[]>(() => {
  const all = library.allTemplates
  const options: { id: CategoryFilter; name: string; count: number }[] = [
    { id: 'all', name: tr('全部'), count: all.length },
    ...TEMPLATE_CATEGORIES.map((c) => ({
      id: c.id as CategoryFilter,
      name: c.name,
      count: all.filter((t) => t.category === c.id).length,
    })),
  ]
  const customCount = all.filter((t) => !t.builtin).length
  if (customCount > 0) options.push({ id: 'custom', name: tr('自定义'), count: customCount })
  return options.filter((o) => o.count > 0)
})

function matchesQuery(t: LabelTemplate, query: string): boolean {
  const haystack = `${t.name} ${t.scenario ?? ''} ${t.description}`
  return (
    matchesChineseQuery(haystack, query) ||
    `${tr(t.name)} ${tr(t.scenario ?? '')} ${tr(t.description)}`
      .toLowerCase()
      .includes(query.toLowerCase())
  )
}

const filteredTemplates = computed<LabelTemplate[]>(() => {
  const all = library.allTemplates
  let list = all
  if (activeCategory.value === 'custom') list = all.filter((t) => !t.builtin)
  else if (activeCategory.value !== 'all') {
    list = all.filter((t) => t.category === activeCategory.value)
    if (activeSubcategory.value !== 'all') {
      list = list.filter((t) => subcategoryOf(t.id)?.id === activeSubcategory.value)
    }
  }
  const query = searchQuery.value.trim()
  if (query) list = list.filter((t) => matchesQuery(t, query))
  return sortByFit(list)
})

function pickFromModal(t: LabelTemplate) {
  workspace.selectTemplate(t)
  pickerOpen.value = false
}

function openDesignerFromModal(t: LabelTemplate) {
  pickerOpen.value = false
  emit('openDesigner', t)
}

/** 链接长度超过该阈值时提示改用 JSON 文件分享（聊天工具对超长 URL 不友好） */
const SHARE_URL_LIMIT = 8000

/** 微信扫码弹窗：分享链接的 QR SVG（前端生成，零依赖零上传） */
const shareQrSvg = ref<string | null>(null)
/** 短码模式：模板寄存到同源边缘函数，二维码只编短 URL，密度低易识别 */
const shareQrIsShort = ref(false)
/** 扫码弹窗开关与状态：短码服务重试后仍失败时展示重试/长链兜底选项，不默默降级 */
const shareQrOpen = ref(false)
const shareQrLoading = ref(false)
const shareQrShortFailed = ref(false)

function closeShareQr() {
  shareQrOpen.value = false
  shareQrSvg.value = null
  shareQrShortFailed.value = false
  shareQrLoading.value = false
}

async function buildShareUrl(): Promise<string | null> {
  const payload = await encodeTemplateForShare(workspace.template)
  const studioPath = router.resolve({ name: 'studio' }).href
  const url = `${location.origin}${studioPath}${SHARE_HASH_PREFIX}${payload}`
  return url.length > SHARE_URL_LIMIT ? null : url
}

async function showShareQr() {
  shareQrOpen.value = true
  shareQrSvg.value = null
  shareQrShortFailed.value = false
  shareQrLoading.value = true
  try {
    // 优先短码：二维码只编 `/?s=短码` 的短 URL，手机远距离也能识别；
    // 登录用户附带 ref 分享码，扫码访问照常计入分享 +1
    const payload = await encodeTemplateForShare(workspace.template)
    const short = await createVerifiedShortShareCode(payload)
    if (short) {
      const refCode = auth.user?.share.code
      const shortUrl = `${location.origin}/?${SHARE_SHORT_PARAM}=${short}${refCode ? `&ref=${refCode}` : ''}`
      shareQrIsShort.value = true
      shareQrSvg.value = qrToSvg(shortUrl, 'M')
      trackEvent({ event: 'share_qr', category: 'share', label: 'short' })
      return
    }
    // 短码服务自动重试后仍不可用：弹窗内给出「重试」，长链二维码仅作最终兜底
    shareQrShortFailed.value = true
  } catch {
    closeShareQr()
    toast.danger(tr('生成二维码失败'), tr('请改用「复制分享链接」'))
  } finally {
    shareQrLoading.value = false
  }
}

/** 长链接二维码兜底：密度高可能难扫，仅在短码服务重试无果后由用户主动选择 */
async function useLongLinkQr() {
  try {
    const url = await buildShareUrl()
    if (!url) {
      closeShareQr()
      toast.warning(
        tr('模板体积过大，不适合扫码分享'),
        tr('通常是包含了固定图片（Logo）。请改用「导出 JSON」分享文件。'),
      )
      return
    }
    shareQrShortFailed.value = false
    shareQrIsShort.value = false
    shareQrSvg.value = qrToSvg(url, 'L')
    trackEvent({ event: 'share_qr', category: 'share', label: 'long' })
  } catch {
    closeShareQr()
    toast.danger(tr('生成二维码失败'), tr('请改用「复制分享链接」'))
  }
}

async function shareCurrentTemplate() {
  try {
    const url = await buildShareUrl()
    if (!url) {
      toast.warning(
        tr('模板体积过大，不适合用链接分享'),
        tr('通常是包含了固定图片（Logo）。请改用「导出 JSON」分享文件。'),
      )
      return
    }
    if (await copyToClipboard(url)) {
      trackEvent({ event: 'share_copy', category: 'share', label: 'template' })
      toast.success(tr('分享链接已复制'), tr('对方打开链接即可导入该模板（数据不经过服务器）'))
    } else {
      toast.danger(tr('复制失败'), tr('请改用「导出 JSON」分享文件'))
    }
  } catch {
    toast.danger(tr('生成分享链接失败'), tr('请改用「导出 JSON」分享文件'))
  }
}

function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  const reader = new FileReader()
  reader.onload = () => {
    try {
      const parsed: unknown = JSON.parse(String(reader.result))
      if (!isValidTemplate(parsed)) {
        toast.danger(tr('模板文件无效'), tr('文件缺少 label、page 或 fields 字段'))
        return
      }
      const clean = sanitizeTemplateForImport(parsed)
      clean.id = uid('custom')
      clean.name = clean.name || tr('导入的模板')
      const saved = library.saveAsCustom(clean)
      workspace.selectTemplate(saved, { silent: true })
      if (library.lastPersistOk) toast.success(tr('模板导入成功'), saved.name)
    } catch {
      toast.danger(tr('模板解析失败'), tr('请确认导入的是有效的 JSON 模板文件'))
    }
  }
  reader.readAsText(file)
}

function exportCurrentTemplate() {
  const json = JSON.stringify(workspace.template, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${workspace.template.name || 'template'}.json`
  a.click()
  URL.revokeObjectURL(url)
  toast.success(tr('模板已导出'), tr('JSON 模板文件已开始下载'))
}

function confirmDelete() {
  if (!deleteTarget.value) return
  const target = deleteTarget.value
  library.removeCustom(target.id)
  if (workspace.selectedTemplateId === target.id) {
    workspace.selectTemplate(library.allTemplates[0]!, { silent: true })
  }
  deleteTarget.value = null
  toast.info(tr('自定义模板已删除'), tr('如需保留，请先导出为 JSON'))
}
</script>

<template>
  <section class="panel-card">
    <div class="panel-head">
      <h2 class="section-title"><span class="step-chip">1</span>{{ tr('选择模板') }}</h2>
      <div class="flex shrink-0 gap-1">
        <button type="button" class="btn btn-ghost btn-sm whitespace-nowrap max-lg:px-2" @click="importInput?.click()">
          {{ tr('导入 JSON') }}
        </button>
        <button type="button" class="btn btn-secondary btn-sm whitespace-nowrap max-lg:px-2" @click="emit('openDesigner', null)">
          {{ tr('新建模板') }}
        </button>
      </div>
    </div>
    <input
      ref="importInput"
      type="file"
      accept=".json,application/json"
      class="hidden"
      @change="onImportFile"
    />

    <div
      class="mb-3 flex flex-wrap items-center gap-1"
      role="group"
      :aria-label="tr('按场景找模板')"
      data-testid="scene-chips"
    >
      <span class="mr-0.5 shrink-0 text-[11px] font-medium text-slate-400">{{ tr('按场景') }}</span>
      <button
        v-for="chip in SCENE_CHIPS"
        :key="chip.id"
        type="button"
        class="shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-slate-900/[0.08] bg-paper px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors duration-150 hover:border-[#111319] hover:bg-[#111319] hover:text-white"
        :data-scene="chip.id"
        @click="openScene(chip.id)"
      >
        {{ chip.name() }}
      </button>
    </div>

    <div class="grid gap-2.5">
      <article
        v-for="t in visibleTemplates"
        :key="t.id"
        class="relative cursor-pointer rounded-xl border p-3 transition-all duration-150"
        :class="
          workspace.selectedTemplateId === t.id
            ? 'border-brand-500 bg-brand-50/35 ring-1 ring-brand-500/30 shadow-card'
            : 'border-slate-900/[0.08] bg-white hover:border-slate-900/[0.18] hover:shadow-card'
        "
        @click="workspace.selectTemplate(t)"
      >
        <span
          v-if="workspace.selectedTemplateId === t.id"
          class="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-[#111319] text-white shadow"
        >
          <svg
            class="size-3"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m3.5 8.5 3 3 6-7" />
          </svg>
        </span>
        <div class="flex gap-3">
          <div class="w-28 shrink-0 self-start rounded-lg bg-stage p-1.5">
            <TemplateThumb :template="t" defer />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-sm font-bold text-slate-900">
                <button
                  type="button"
                  class="cursor-pointer text-left hover:text-brand-600"
                  :aria-pressed="workspace.selectedTemplateId === t.id"
                  @click.stop="workspace.selectTemplate(t)"
                >
                  {{ tr(t.name) }}
                </button>
              </h3>
              <span class="flex shrink-0 gap-1">
                <span
                  v-if="isDedicated(t)"
                  class="rounded bg-brand-100 px-1.5 py-0.5 text-[11px] font-bold text-brand-700"
                >
                  {{ tr('专用') }}
                </span>
                <span
                  v-else-if="fitOf(t)?.level === 'recommended'"
                  class="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700"
                >
                  {{ tr('适配') }}
                </span>
                <span
                  v-if="!t.builtin"
                  class="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-700"
                >
                  {{ tr('自定义') }}
                </span>
              </span>
            </div>
            <p class="mt-1 line-clamp-2 text-xs leading-4 text-slate-600">{{ tr(t.description) }}</p>
            <p
              v-if="fitOf(t)?.level === 'incompatible'"
              class="mt-1 text-[11px] leading-4 text-slate-600"
            >
              {{ fitOf(t)?.reason }}
            </p>
            <div class="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] tabular-nums text-slate-500">
              <span>{{ t.label.width }} × {{ t.label.height }} mm</span>
              <span>{{ t.page.cols * t.page.rows }} {{ tr('枚 / 页') }}</span>
              <span class="rounded-md bg-slate-100/90 px-1.5 py-0.5 font-semibold text-slate-600">{{ paperName(t.page) }}</span>
              <span v-if="t.scenario">{{ tr(t.scenario) }}</span>
            </div>
            <div class="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                class="btn btn-secondary btn-sm h-7 px-2.5 text-[11px]"
                @click.stop="emit('openDesigner', t)"
              >
                {{ t.builtin ? tr('以此为基础设计') : tr('编辑') }}
              </button>
              <button
                v-if="!t.builtin"
                type="button"
                class="btn btn-ghost btn-sm h-7 px-2 text-[11px] text-red-500 hover:bg-red-50 hover:text-red-600"
                @click.stop="deleteTarget = t"
              >
                {{ tr('删除') }}
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>

    <button
      v-if="library.allTemplates.length > visibleTemplates.length"
      type="button"
      class="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300/90 bg-stage/40 py-2.5 text-xs font-semibold text-slate-600 transition-colors duration-150 hover:border-brand-400 hover:bg-brand-50/40 hover:text-brand-600"
      @click="pickerOpen = true"
    >
      {{ tr('浏览全部') }} {{ library.allTemplates.length }} {{ tr('款模板') }}
      <svg
        class="size-3.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M6 2.5H2.5V6M10 2.5h3.5V6M6 13.5H2.5V10M10 13.5h3.5V10" />
      </svg>
    </button>

    <div class="mt-3.5 grid grid-cols-2 gap-1.5 border-t border-slate-900/[0.06] pt-3.5">
      <button type="button" class="btn btn-secondary btn-sm col-span-2" @click="shareCurrentTemplate">
        {{ tr('复制当前模板分享链接') }}
      </button>
      <button
        v-if="locale === 'zh'"
        type="button"
        class="btn btn-secondary btn-sm"
        @click="showShareQr"
      >
        <svg
          class="size-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v2M17 20h3M20 18h.01" />
        </svg>
        {{ tr('微信扫码打开') }}
      </button>
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        :class="locale === 'zh' ? '' : 'col-span-2'"
        @click="exportCurrentTemplate"
      >
        {{ tr('导出 JSON') }}
      </button>
    </div>

    <p v-if="library.customTemplates.length" class="mt-2 text-[11px] leading-4 text-slate-600">
      <template v-if="auth.user">
        {{ tr('本设备有') }} {{ library.customTemplates.length }} {{ tr('个自定义模板，可到') }}
        <RouterLink to="/account" class="font-semibold text-brand-600 hover:underline">{{ tr('个人中心') }}</RouterLink>
        {{ tr('同步云端，换设备登录即可找回') }}
      </template>
      <template v-else>
        {{ tr('自定义模板目前只存在本浏览器，') }}
        <RouterLink to="/account" class="font-semibold text-brand-600 hover:underline">{{ tr('免费登录') }}</RouterLink>
        {{ tr('后可同步云端、跨设备找回') }}
      </template>
    </p>

    <ModalDialog
      v-if="locale === 'zh'"
      :open="shareQrOpen"
      :title="tr('微信扫码打开此模板')"
      @close="closeShareQr"
    >
      <div v-if="shareQrLoading" class="flex flex-col items-center gap-3 py-8">
        <span
          class="size-8 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600"
        ></span>
        <p class="text-xs text-slate-600">{{ tr('正在生成扫码短链……') }}</p>
      </div>
      <div v-else-if="shareQrShortFailed" class="flex flex-col items-center gap-3 py-4">
        <span class="flex size-10 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
        </span>
        <p class="text-center text-sm font-semibold text-slate-700">{{ tr('短链服务暂时不可用') }}</p>
        <p class="text-center text-xs leading-5 text-slate-600">
          {{ tr('已自动重试仍未成功，通常稍等片刻即可恢复。也可改用长链接二维码（密度较高，需近距离扫描）。') }}
        </p>
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" class="btn btn-primary btn-sm" @click="showShareQr">{{ tr('重试') }}</button>
          <button type="button" class="btn btn-secondary btn-sm" @click="useLongLinkQr">
            {{ tr('改用长链接二维码') }}
          </button>
        </div>
      </div>
      <div v-else-if="shareQrSvg" class="flex flex-col items-center gap-3">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="w-64 max-w-full rounded-lg border border-slate-200 p-2" v-html="shareQrSvg"></div>
        <p class="text-center text-xs leading-5 text-slate-600">
          {{ tr('用微信「扫一扫」即可在手机上打开当前模板；') }}{{
            shareQrIsShort
              ? tr('二维码只包含一个短链接，模板设计经加密信道寄存，名单数据始终不离开浏览器。')
              : tr('模板数据全部编码在链接里，不经过任何服务器；长链接二维码密度较高，请近距离扫描。')
          }}
          <span v-if="shareQrIsShort" data-testid="share-qr-ttl-hint">{{
            tr('短链接 {n} 天内有效，过期后需重新生成。').replace('{n}', String(SHARE_SHORT_CODE_TTL_DAYS))
          }}</span>
          {{ tr('微信内下载 PDF 受限，打印导出请点右上角菜单选「在浏览器打开」。') }}
        </p>
      </div>
    </ModalDialog>

    <ModalDialog
      :open="pickerOpen"
      :title="`${tr('全部模板')}（${library.allTemplates.length}）`"
      size="xl"
      @close="pickerOpen = false"
    >
      <div class="sticky top-0 z-10 mb-4 border-b border-slate-900/[0.06] bg-white pt-0.5 pb-3">
        <label class="relative mb-2.5 block">
          <svg
            class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-400"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            v-model="searchQuery"
            type="search"
            :placeholder="tr('搜索模板名称 / 场景，支持拼音、首字母，如“jkz”')"
            class="w-full rounded-lg border border-slate-900/12 bg-white py-2 pr-3 pl-9 text-xs text-slate-700 placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100 focus:outline-none"
          />
        </label>
        <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in categoryOptions"
          :key="opt.id"
          type="button"
          class="cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-150"
          :class="
            activeCategory === opt.id
              ? 'border-brand-500 bg-brand-600 text-white shadow-sm'
              : 'border-slate-900/[0.08] bg-white text-slate-600 hover:border-brand-300 hover:text-brand-600'
          "
          @click="selectCategory(opt.id)"
        >
          {{ tr(opt.name) }}
          <span :class="activeCategory === opt.id ? 'text-brand-100' : 'text-slate-500'">
            {{ opt.count }}
          </span>
        </button>
        </div>
        <div v-if="subcategoryOptions.length > 0" class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="sub in subcategoryOptions"
            :key="sub.id"
            type="button"
            class="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors duration-150"
            :class="
              activeSubcategory === sub.id
                ? 'border-brand-300 bg-brand-50 text-brand-700'
                : 'border-transparent bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-700'
            "
            @click="activeSubcategory = sub.id"
          >
            {{ tr(sub.name) }}
            <span :class="activeSubcategory === sub.id ? 'text-brand-400' : 'text-slate-500'">
              {{ sub.count }}
            </span>
          </button>
        </div>
      </div>
      <p v-if="filteredTemplates.length === 0" class="py-10 text-center text-sm text-slate-500">
        {{ tr('没有匹配的模板，换个关键词试试，或从空白新建模板。') }}
      </p>
      <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="t in filteredTemplates"
          :key="t.id"
          class="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-150"
          :class="
            workspace.selectedTemplateId === t.id
              ? 'border-brand-500 ring-2 ring-brand-500/20 shadow-card'
              : 'border-slate-900/[0.08] hover:border-slate-900/[0.16] hover:shadow-card-hover'
          "
          @click="pickFromModal(t)"
        >
          <span
            v-if="workspace.selectedTemplateId === t.id"
            class="absolute top-2.5 right-2.5 z-10 flex size-5 items-center justify-center rounded-full bg-brand-600 text-white shadow"
          >
            <svg
              class="size-3"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          </span>
          <!-- 统一 16:10 展台高度 + max-h 限高，横版/竖版模板同样精致居中、不撑坏整列 -->
          <div class="flex aspect-[16/10] items-center justify-center bg-stage px-5 py-4">
            <div class="flex h-full w-full items-center justify-center overflow-hidden">
              <div
                class="rounded-[2px] bg-white shadow-paper"
                :style="{
                  width: t.label.height > t.label.width ? `${Math.max(38, Math.round((t.label.width / t.label.height) * 86))}%` : '86%',
                }"
              >
                <TemplateThumb :template="t" defer :class="fitOf(t)?.level === 'incompatible' ? 'opacity-50' : ''" />
              </div>
            </div>
          </div>
          <div class="flex flex-1 flex-col p-3.5">
            <div class="flex items-start justify-between gap-2">
              <h3 class="min-w-0 truncate text-sm font-semibold text-slate-900">
                <button
                  type="button"
                  class="max-w-full cursor-pointer truncate text-left hover:text-brand-600"
                  :aria-pressed="workspace.selectedTemplateId === t.id"
                  @click.stop="pickFromModal(t)"
                >
                  {{ tr(t.name) }}
                </button>
              </h3>
              <span class="flex shrink-0 gap-1">
                <span
                  v-if="isDedicated(t)"
                  class="rounded bg-brand-100 px-1.5 py-0.5 text-[11px] font-bold text-brand-700"
                >
                  {{ tr('专用') }}
                </span>
                <span
                  v-else-if="fitOf(t)?.level === 'recommended'"
                  class="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700"
                >
                  {{ tr('适配') }}
                </span>
                <span
                  v-if="!t.builtin"
                  class="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-700"
                >
                  {{ tr('自定义') }}
                </span>
              </span>
            </div>
            <p class="mt-1 text-[11px] tabular-nums text-slate-500">
              {{ t.label.width }} × {{ t.label.height }} mm · {{ t.page.cols * t.page.rows }}
              {{ tr('枚 / 页') }} · {{ paperName(t.page) }}<template v-if="t.scenario"> · {{ tr(t.scenario) }}</template>
            </p>
            <p
              v-if="fitOf(t)?.level === 'incompatible'"
              class="mt-1 text-[11px] leading-4 text-slate-500"
            >
              {{ fitOf(t)?.reason }}
            </p>
            <div class="mt-auto flex gap-1.5 pt-2.5">
              <button type="button" class="btn btn-secondary btn-sm h-7 px-2.5 text-[11px]" @click.stop="openDesignerFromModal(t)">
                {{ t.builtin ? tr('以此为基础设计') : tr('编辑') }}
              </button>
              <button
                v-if="!t.builtin"
                type="button"
                class="btn btn-ghost btn-sm h-7 px-2 text-[11px] text-red-500 hover:bg-red-50 hover:text-red-600"
                @click.stop="deleteTarget = t"
              >
                {{ tr('删除') }}
              </button>
            </div>
          </div>
        </article>
      </div>
      <template #actions>
        <button type="button" class="btn btn-secondary btn-md" @click="pickerOpen = false">
          {{ tr('关闭') }}
        </button>
      </template>
    </ModalDialog>

    <ModalDialog :open="!!deleteTarget" :title="tr('删除自定义模板')" @close="deleteTarget = null">
      <p>
        {{ tr('确定删除模板') }}
        <strong class="text-slate-800">“{{ deleteTarget?.name }}”</strong>
        {{ tr('吗？删除后无法恢复，如需保留可先导出为 JSON。') }}
      </p>
      <template #actions>
        <button type="button" class="btn btn-secondary btn-md" @click="deleteTarget = null">
          {{ tr('取消') }}
        </button>
        <button type="button" class="btn btn-danger btn-md" @click="confirmDelete">{{ tr('删除') }}</button>
      </template>
    </ModalDialog>
  </section>
</template>
