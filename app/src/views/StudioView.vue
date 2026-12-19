<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { useIsPhone } from '@/composables/useMediaQuery'
import { usePaperFitMismatch } from '@/composables/usePaperFitMismatch'
import { useStickyActions } from '@/composables/useStickyActions'
import { t, useI18n } from '@/i18n'

import TemplateDesigner from '@/components/designer/TemplateDesigner.vue'
import DataImportPanel from '@/components/studio/DataImportPanel.vue'
import FirstVisitGuide from '@/components/studio/FirstVisitGuide.vue'
import FitSuggestionBanner from '@/components/studio/FitSuggestionBanner.vue'
import LayoutPanel from '@/components/studio/LayoutPanel.vue'
import MappingPanel from '@/components/studio/MappingPanel.vue'
import PreviewArea from '@/components/studio/PreviewArea.vue'
import TemplatePickerPanel from '@/components/studio/TemplatePickerPanel.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import { createBlankTemplate, defaultTemplates, TEMPLATE_CATEGORIES } from '@/data/defaultTemplates'
import { findLabelPaper } from '@/data/labelPapers'
import { useTemplateLibrary } from '@/stores/templateLibrary'
import { useToastStore } from '@/stores/toast'
import { useWorkspaceStore } from '@/stores/workspace'
import type { LabelTemplate, TemplateCategory } from '@/types/template'
import { pickHandoffTemplate } from '@/utils/handoffTemplate'
import { uid } from '@/utils/id'
import { cloneTemplate } from '@/utils/layout'
import { applyLabelPaper } from '@/utils/labelPaper'
import { evaluatePaperFit, FIT_LEVEL_LABELS } from '@/utils/paperFit'
import { takeSeatingHandoff } from '@/utils/seating'
import { decodeSharedTemplate, extractSharePayload } from '@/utils/share'
import { buildUnmappedNotice } from '@/utils/unmappedNotice'

const { locale } = useI18n()
const route = useRoute()
const workspace = useWorkspaceStore()
useStickyActions()
const library = useTemplateLibrary()
const toast = useToastStore()

const isMobile = useIsPhone()

/**
 * 侧栏顶部同屏只保留一条完整提示：纸型错配条展示时或桌面/手机默认走紧凑折叠，
 * 避免 220px 引导卡挤占模板与导入面板的首屏空间。
 */
const { mismatch: paperMismatch } = usePaperFitMismatch()
const guideCompact = computed(() => paperMismatch.value !== null || isMobile.value || true)

type StudioStep = 'template' | 'data' | 'mapping' | 'layout'
type MobileTab = StudioStep | 'preview'

const activeStep = ref<StudioStep>('template')
const mobileTab = ref<MobileTab>('template')

function selectStep(step: StudioStep) {
  activeStep.value = step
  mobileTab.value = step
}

function selectMobileTab(tab: MobileTab) {
  mobileTab.value = tab
  if (tab !== 'preview') activeStep.value = tab
}

const STUDIO_STEPS = computed<
  {
    key: StudioStep
    shortLabel: string
    title: string
    icon: string
    badge?: string
    tone?: 'ok' | 'warn' | 'muted'
  }[]
>(() => {
  const hasRows = workspace.excel.rows.length > 0
  const unmapped = workspace.unmappedFields.length
  return [
    {
      key: 'template',
      shortLabel: t('模板'),
      title: t('选择模板'),
      icon: 'M4 5a1 1 0 0 1 1-1h5v7H4V5zm10-1h5a1 1 0 0 1 1 1v4h-6V4zM4 15h6v5H5a1 1 0 0 1-1-1v-4zm10-2h6v6a1 1 0 0 1-1 1h-5v-7z',
      tone: 'ok',
    },
    {
      key: 'data',
      shortLabel: t('名单'),
      title: t('导入数据'),
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
      badge: hasRows ? String(workspace.excel.rows.length) : undefined,
      tone: hasRows ? 'ok' : 'muted',
    },
    {
      key: 'mapping',
      shortLabel: t('映射'),
      title: t('字段映射'),
      icon: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
      badge: hasRows && unmapped > 0 ? String(unmapped) : undefined,
      tone: !hasRows ? 'muted' : unmapped > 0 ? 'warn' : 'ok',
    },
    {
      key: 'layout',
      shortLabel: t('版式'),
      title: t('页面与版式'),
      icon: 'M4 4h16v16H4zM4 10h16M10 10v10',
      tone: paperMismatch.value ? 'warn' : 'muted',
    },
  ]
})

const activeStepIndex = computed(() => STUDIO_STEPS.value.findIndex((s) => s.key === activeStep.value))
const nextStepMeta = computed(() => STUDIO_STEPS.value[activeStepIndex.value + 1] ?? null)

function goNextStep() {
  if (nextStepMeta.value) {
    selectStep(nextStepMeta.value.key)
  } else {
    openDesigner(workspace.template)
  }
}

/** 桌面快捷键：非输入态按 1-4 快速切换左侧步骤面板 */
function onStudioKeydown(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
    return
  }
  const map: Record<string, StudioStep> = { '1': 'template', '2': 'data', '3': 'mapping', '4': 'layout' }
  const step = map[e.key]
  if (step) selectStep(step)
}

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onStudioKeydown)
})

/** 导出弹窗「去映射」：切到字段映射步骤，滚动并聚焦面板 */
async function focusMappingPanel(target?: 'missing') {
  selectStep('mapping')
  await nextTick()
  const el = document.querySelector<HTMLElement>('[data-mapping-panel]')
  if (!el) return
  if (target === 'missing') {
    const details = el.querySelector<HTMLDetailsElement>('[data-testid="missing-details"]')
    if (details) details.open = true
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  el.focus({ preventScroll: true })
}

/** 模板已保存 toast（设计器保存 / 分享模板保存共用） */
function toastTemplateSaved(name: string) {
  toast.success(t('模板已保存'), t('「{name}」已加入我的模板并应用').replace('{name}', name))
}

/** 纸型与模板适配度不足 toast（保持模板默认排版） */
function toastPaperFitLow(paperName: string, level: keyof typeof FIT_LEVEL_LABELS) {
  toast.warning(
    t('纸型与当前模板适配度不足'),
    t('「{paper}」与本模板适配度：{level}，已保持模板默认排版；可在「纸张排版」选择适配的纸型')
      .replace('{paper}', paperName)
      .replace('{level}', t(FIT_LEVEL_LABELS[level])),
  )
}

const designerOpen = ref(false)
const designerTemplate = ref<LabelTemplate | null>(null)
const designerStartAction = ref<'logo' | undefined>(undefined)

function openDesigner(template: LabelTemplate | null, startAction?: 'logo') {
  designerTemplate.value = template ? cloneTemplate(template) : createBlankTemplate()
  designerStartAction.value = startAction
  designerOpen.value = true
}

function onDesignerSave(template: LabelTemplate, asNew: boolean) {
  const saved =
    !asNew && library.isCustom(template.id)
      ? library.updateCustom(template)
      : library.saveAsCustom(template)
  workspace.selectTemplate(saved, { silent: true })
  designerOpen.value = false
  if (library.lastPersistOk) toastTemplateSaved(saved.name)
}

// ---------- 分享链接接收 ----------
const sharedTemplate = ref<LabelTemplate | null>(null)

function clearShareHash() {
  history.replaceState(history.state, '', location.pathname + location.search)
}

async function handleShareHash() {
  const payload = extractSharePayload(location.hash)
  if (!payload) return
  const decoded = await decodeSharedTemplate(payload)
  clearShareHash()
  if (!decoded) {
    toast.danger(t('分享链接无效'), t('链接可能不完整或已损坏，请让对方重新生成'))
    return
  }
  sharedTemplate.value = decoded
}

function useSharedOnce() {
  if (!sharedTemplate.value) return
  const temp = cloneTemplate(sharedTemplate.value)
  temp.id = uid('shared')
  workspace.selectTemplate(temp, { silent: true })
  sharedTemplate.value = null
  toast.success(t('已应用分享模板'), t('仅本次使用，未保存到我的模板'))
}

function saveShared() {
  if (!sharedTemplate.value) return
  const saved = library.saveAsCustom(sharedTemplate.value)
  workspace.selectTemplate(saved, { silent: true })
  sharedTemplate.value = null
  if (library.lastPersistOk) toastTemplateSaved(saved.name)
}

// ?scene=<TemplateCategory>：合法值打开模板弹窗并预选分类，非法值忽略
const initialScene = computed<TemplateCategory | null>(() => {
  const scene = route.query.scene
  if (typeof scene !== 'string') return null
  return TEMPLATE_CATEGORIES.some((c) => c.id === scene) ? (scene as TemplateCategory) : null
})

onMounted(() => {
  window.addEventListener('keydown', onStudioKeydown)
  const templateId = route.query.template
  if (typeof templateId === 'string') {
    const found = library.findById(templateId)
    if (found) workspace.selectTemplate(found, { silent: true })
  }
  if (route.query.demo === '1') {
    // 已有名单是演示数据时直接换成当前模板的演示数据（quickStart 承诺「载入演示数据」）；
    // 用户自己导入的名单不覆盖；静默载入避免弹出 Toast 遮挡画布首张卡片，顶部工具栏直接展示演示态标记
    if (workspace.excel.rows.length && !workspace.isDemoData) {
      toast.info(
        t('已保留你当前的名单'),
        t('如需查看演示数据，请先在「数据导入」中清空当前名单后重试'),
      )
    } else {
      workspace.useDemoData({ silent: true })
      if (isMobile.value) mobileTab.value = 'preview'
    }
  }
  // 从纸型落地页进入：适配度达「可用」以上才按纸型锁定排版，避免卡面拉伸变形
  if (typeof route.query.paper === 'string') {
    const spec = findLabelPaper(route.query.paper)
    if (spec) {
      const fit = evaluatePaperFit(workspace.template, spec)
      if (fit.level === 'recommended' || fit.level === 'usable') {
        applyLabelPaper(workspace.template, spec)
        toast.info(
          t('已按纸型锁定排版'),
          t('{paper}：每页 {n} 枚').replace('{paper}', spec.name).replace('{n}', String(spec.cols * spec.rows)),
        )
      } else if (typeof templateId !== 'string') {
        // 纸型落地页进来的用户意图就是用这张纸：当前模板不适配时自动换用最适配的内置模板
        const best = defaultTemplates
          .map((t) => ({ template: t, fit: evaluatePaperFit(t, spec) }))
          .filter((x) => x.fit.level === 'recommended' || x.fit.level === 'usable')
          .sort((a, b) => b.fit.score - a.fit.score)[0]
        if (best) {
          workspace.selectTemplate(best.template, { silent: true })
          applyLabelPaper(workspace.template, spec)
          toast.info(
            t('已换用适配该纸型的模板'),
            t('原模板与「{paper}」适配度不足，已切换到「{template}」并按纸型锁定排版（每页 {n} 枚）；可在「模板」中更换其他样式')
              .replace('{paper}', spec.name)
              .replace('{template}', best.template.name)
              .replace('{n}', String(spec.cols * spec.rows)),
          )
        } else {
          toastPaperFitLow(spec.name, fit.level)
        }
      } else {
        // quickStart 等显式指定了模板：尊重模板选择，仅提示纸型未应用
        toastPaperFitLow(spec.name, fit.level)
      }
    }
  }
  // 从教室座位表一键带入同一份名单
  if (route.query.from === 'seating') {
    const handoff = takeSeatingHandoff()
    if (handoff) {
      workspace.applyDataset(
        `${handoff.title || t('教室座位表')}.${t('名单')}`,
        Object.keys(handoff.rows[0]!),
        handoff.rows,
      )
      // 当前模板有字段对不上列时，优先换到能把全部字段对上（且不丢已对上列）的候选模板；
      // 都对不全则沿用「命中不到一半切课桌贴」的旧行为
      const headers = Object.keys(handoff.rows[0]!)
      const candidates = [
        workspace.template,
        ...['seatOnly', 'deskName', 'standard']
          .map((id) => library.findById(id))
          .filter((tpl): tpl is LabelTemplate => !!tpl),
      ]
      const picked = pickHandoffTemplate(candidates, headers)
      const mappable = workspace.mappableFields.length
      if (picked) {
        workspace.selectTemplate(picked.template, { silent: true })
        toast.info(
          t('已切换到「{template}」：{n} 个字段全部对上名单列')
            .replace('{template}', picked.template.name)
            .replace('{n}', String(picked.mapped)),
          t('原模板有字段对不上座位名单；可在「模板」中更换其他样式'),
        )
      } else if (mappable > 0 && workspace.mappedCount < Math.ceil(mappable / 2)) {
        const desk = library.findById('deskName')
        if (desk) {
          workspace.selectTemplate(desk, { silent: true })
          toast.info(t('已切换到课桌贴模板'), t('原模板字段与座位名单不匹配；可在「模板」中更换其他样式'))
        }
      }
      toast.success(
        t('座位表名单已带入'),
        t('共 {n} 人，选好模板即可批量生成桌贴').replace('{n}', String(handoff.rows.length)),
      )
      // 带入后仍有字段没对上列（如标准考场版的准考证号）：提前告知，避免导出时才发现留空
      const unmapped = buildUnmappedNotice(workspace.unmappedFields, t('、'))
      if (unmapped) {
        toast.info(
          t('还有 {n} 个字段未映射：{fields}')
            .replace('{n}', String(unmapped.count))
            .replace('{fields}', unmapped.examples),
          t('导出前请在「字段映射」中选择列或换模板，否则成品中该字段留空'),
        )
      }
    }
  }
  // 从宴会排桌一键带入已安排宾客的姓名 + 桌号，默认用婚礼席位卡模板
  if (route.query.from === 'banquet') {
    const handoff = takeSeatingHandoff()
    if (handoff) {
      workspace.applyDataset(
        `${handoff.title || t('宴会座位表')}.${t('名单')}`,
        Object.keys(handoff.rows[0]!),
        handoff.rows,
      )
      // 当前模板对不上「姓名 + 桌号」两列（如上次用的是考场 / 证卡类模板）时切到婚礼席位卡
      const mappedHeaders = new Set(Object.values(workspace.mapping))
      if (!(workspace.mapping.name && mappedHeaders.has('桌号'))) {
        const place = library.findById('weddingPlace')
        if (place) {
          workspace.selectTemplate(place, { silent: true })
          toast.info(t('已切换到婚礼席位卡模板'), t('姓名与桌号已自动对应；可在「模板」中更换其他宴会款式'))
        }
      }
      toast.success(
        t('排桌名单已带入'),
        t('共 {n} 位已安排宾客，选好模板即可批量生成席位卡').replace('{n}', String(handoff.rows.length)),
      )
    }
  }
  // 从主页「从空白新建模板」进入时直接打开设计器
  if (route.query.design === 'new') {
    openDesigner(null)
  }
  void handleShareHash()
})
</script>

<template>
  <!-- 沉浸式 100dvh App Shell：桌面端为「左侧步骤轨 + 焦点面板 + 右侧画布」；移动端/微信为「顶部紧凑分段 + 独立滚动内容/吸底预览」 -->
  <div class="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white md:flex-row">
    <h1 class="sr-only" data-testid="studio-title">
      {{ locale === 'en' ? 'SeatMark Studio: place cards, seat labels & name tags in bulk' : 'SeatMark 标签工坊：批量生成桌牌 / 座签 / 席位卡' }}
    </h1>

    <!-- 移动端 / 微信端顶部 5 段紧凑切换栏（38px，固定不随内容滚动，永不裁切下方按钮） -->
    <nav
      v-if="isMobile"
      class="no-print flex h-10 shrink-0 items-center gap-0.5 border-b border-slate-900/[0.08] bg-white px-1.5"
      :aria-label="t('工坊步骤切换')"
      data-testid="studio-mobile-tabs"
    >
      <button
        v-for="step in STUDIO_STEPS"
        :key="step.key"
        type="button"
        class="relative flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors duration-75"
        :class="
          mobileTab === step.key
            ? 'bg-[#111319] text-white shadow-xs'
            : 'text-slate-600 hover:bg-slate-100'
        "
        :aria-current="mobileTab === step.key ? 'page' : undefined"
        @click="selectMobileTab(step.key)"
      >
        <span>{{ step.shortLabel }}</span>
        <span
          v-if="step.tone === 'warn'"
          class="size-1.5 rounded-full bg-amber-500"
          aria-hidden="true"
        ></span>
        <span
          v-else-if="step.key === 'data' && step.badge"
          class="rounded px-1 text-[10px] font-semibold tabular-nums"
          :class="mobileTab === step.key ? 'bg-white/20 text-white' : 'bg-slate-900/[0.06] text-slate-600'"
        >{{ step.badge }}</span>
      </button>
        <button
          type="button"
          class="relative flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors duration-75"
          :class="
            mobileTab === 'preview'
              ? 'bg-brand-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          "
          :aria-current="mobileTab === 'preview' ? 'page' : undefined"
          data-testid="studio-mobile-preview-tab"
          @click="selectMobileTab('preview')"
        >
          <span>{{ t('预览') }}</span>
        </button>
    </nav>

    <!-- 桌面端左侧步骤轨（68px，Figma/Linear 级曜墨激活态图标栏） -->
    <nav
      class="no-print hidden w-[68px] shrink-0 flex-col items-center gap-1.5 border-r border-slate-900/[0.08] bg-[#f8f7f4] py-3 md:flex"
      :aria-label="t('工坊步骤')"
      data-testid="studio-step-rail"
    >
      <button
        v-for="step in STUDIO_STEPS"
        :key="step.key"
        type="button"
        class="group relative flex w-13 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-all duration-150"
        :class="
          activeStep === step.key
            ? 'bg-[#111319] font-semibold text-white shadow-card'
            : 'text-slate-500 hover:bg-slate-900/[0.05] hover:text-[#111319]'
        "
        :aria-current="activeStep === step.key ? 'step' : undefined"
        :data-testid="`studio-step-${step.key}`"
        @click="selectStep(step.key)"
      >
        <svg
          class="size-5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path :d="step.icon" />
        </svg>
        <span>{{ step.shortLabel }}</span>
        <span
          v-if="step.tone === 'warn'"
          class="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] leading-4 font-bold tabular-nums text-white"
        >{{ step.badge || '!' }}</span>
        <span
          v-else-if="step.key === 'data' && step.badge"
          class="absolute top-1 right-1 rounded-full px-1 text-[9px] leading-3.5 font-semibold tabular-nums"
          :class="activeStep === step.key ? 'bg-white text-[#111319]' : 'bg-[#111319] text-white'"
        >{{ step.badge }}</span>
        <span
          v-else-if="step.tone === 'ok' && step.key !== 'template'"
          class="absolute top-1.5 right-2 size-2 rounded-full bg-emerald-500 ring-2"
          :class="activeStep === step.key ? 'ring-[#111319]' : 'ring-[#f8f7f4]'"
          aria-hidden="true"
        ></span>
      </button>

      <div class="mt-auto pt-2">
        <button
          type="button"
          class="flex w-13 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-900/[0.04] hover:text-brand-600"
          :title="t('打开可视化模板设计器')"
          @click="openDesigner(workspace.template)"
        >
          <svg
            class="size-5 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.65"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
          </svg>
          <span>{{ t('设计') }}</span>
        </button>
      </div>
    </nav>

    <!-- 左侧单步焦点面板（桌面独立滚动，移动端在非预览 Tab 铺满展示） -->
    <aside
      class="studio-drawer no-print flex min-h-0 min-w-0 flex-1 flex-col border-slate-900/[0.07] bg-white md:w-[300px] md:flex-none md:border-r lg:w-[364px]"
      :class="isMobile && mobileTab === 'preview' ? 'hidden' : ''"
      data-testid="studio-sidebar"
    >
      <!-- 面板滚动正文：使用 v-show 保持四步状态常驻且零重挂 -->
      <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5">
        <FitSuggestionBanner />
        <FirstVisitGuide v-if="!workspace.excel.rows.length" :compact="guideCompact" />

        <div v-show="activeStep === 'template'">
          <TemplatePickerPanel :scene="initialScene" @open-designer="openDesigner" />
        </div>
        <div v-show="activeStep === 'data'">
          <DataImportPanel />
        </div>
        <div v-show="activeStep === 'mapping'">
          <MappingPanel v-if="workspace.excel.rows.length" />
          <section
            v-else
            class="panel-card border-dashed bg-white/70 py-6 text-center shadow-none"
            aria-disabled="true"
            data-testid="mapping-placeholder"
          >
            <p class="text-sm font-semibold text-slate-700">{{ t('导入名单后自动匹配字段') }}</p>
            <p class="mt-1 text-xs leading-5 text-slate-500">
              {{ t('支持 Excel、CSV 或直接粘贴，先在「名单」一步导入即可核对字段。') }}
            </p>
            <button
              type="button"
              class="btn btn-secondary btn-sm mt-3"
              @click="selectStep('data')"
            >
              {{ t('去导入名单') }}
            </button>
          </section>
        </div>
        <div v-show="activeStep === 'layout'">
          <LayoutPanel @open-designer="openDesigner" />
        </div>
      </div>

      <!-- 面板底栏：桌面端引导下一步，移动端提供直达「查看预览」入口 -->
      <div
        class="flex shrink-0 items-center justify-between gap-2 border-t border-slate-900/[0.06] bg-white px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] md:pb-2.5"
      >
        <button
          v-if="isMobile"
          type="button"
          class="btn btn-primary btn-sm w-full"
          @click="selectMobileTab('preview')"
        >
          {{ t('查看整页预览与导出') }} →
        </button>
        <template v-else>
          <button
            v-if="activeStepIndex > 0"
            type="button"
            class="btn btn-ghost btn-sm"
            @click="selectStep(STUDIO_STEPS[activeStepIndex - 1]!.key)"
          >
            ← {{ t('上一步') }}
          </button>
          <span v-else class="text-[11px] text-slate-400">
            {{ t('数据全程本地处理') }}
          </span>
          <button
            v-if="nextStepMeta"
            type="button"
            class="btn btn-secondary btn-sm ml-auto"
            @click="goNextStep"
          >
            {{ `${t('下一步')}：${nextStepMeta.shortLabel} →` }}
          </button>
          <span v-else class="ml-auto text-[11px] font-medium text-emerald-600">
            {{ t('已完成全部设置') }}
          </span>
        </template>
      </div>
    </aside>

    <!-- 右侧沉浸式画布区（桌面端永远占满剩余宽×100%视口高；移动端切到「预览」Tab 时全屏展示） -->
    <div
      class="min-h-0 min-w-0 flex-1 overflow-hidden"
      :class="isMobile && mobileTab !== 'preview' ? 'hidden' : 'flex flex-col'"
    >
      <PreviewArea @focus-mapping="focusMappingPanel" />
    </div>

    <TemplateDesigner
      v-if="designerOpen && designerTemplate"
      :initial="designerTemplate"
      :start-action="designerStartAction"
      @close="designerOpen = false"
      @save="onDesignerSave"
    />

    <ModalDialog
      :open="!!sharedTemplate"
      :title="t('收到一个分享模板')"
      @close="sharedTemplate = null"
    >
      <p>
        {{ t('对方分享了模板') }}
        <strong class="text-slate-800">“{{ sharedTemplate?.name }}”</strong>
        （{{ sharedTemplate?.label.width }} × {{ sharedTemplate?.label.height }} mm，
        {{ (sharedTemplate?.page.cols ?? 0) * (sharedTemplate?.page.rows ?? 0) }} {{ t('枚/页') }}，
        {{ sharedTemplate?.fields.length }} {{ t('个字段') }}）。
      </p>
      <p class="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
        {{ t('SeatMark 座签是免费的在线批量制签工具：上传 Excel 名单即可批量生成座位标签 / 桌牌席卡，排版精确到毫米。选「保存并应用」即可一键开始。名单不会上传，数据只留在这台设备的浏览器里。') }}
      </p>
      <p class="mt-2 text-xs text-slate-600">
        {{ t('模板完全由链接本身携带，没有经过任何服务器。') }}
      </p>
      <template #actions>
        <button type="button" class="btn btn-ghost btn-md" @click="sharedTemplate = null">
          {{ t('忽略') }}
        </button>
        <button type="button" class="btn btn-secondary btn-md" @click="useSharedOnce">
          {{ t('仅本次使用') }}
        </button>
        <button type="button" class="btn btn-primary btn-md" @click="saveShared">
          {{ t('保存并应用') }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
