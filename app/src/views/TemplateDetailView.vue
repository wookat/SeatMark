<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import ChineseOnlyNotice from '@/components/ChineseOnlyNotice.vue'
import TemplateThumb from '@/components/label/TemplateThumb.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import { defaultTemplates } from '@/data/defaultTemplates'
import { findLabelPaper } from '@/data/labelPapers'
import { relatedGuidesForTemplate, resolveTemplateFaqs } from '@/data/seoHelpers'
import { findTemplateDetail, TEMPLATE_STEPS, templateDetails } from '@/data/templateDetails'
import { FIT_LEVEL_LABELS, rankPapersForTemplate } from '@/utils/paperFit'
import { paperName } from '@/utils/paperName'

const route = useRoute()

const slug = computed(() => String(route.params.slug ?? ''))
const detail = computed(() => findTemplateDetail(slug.value))
const template = computed(() => defaultTemplates.find((t) => t.id === slug.value))
/** 纸张尺寸口径与模板库卡片徽标一致：标准纸型前置简名，非标尺寸只显示 mm */
const paperText = computed(() => {
  const page = template.value?.page
  if (!page) return ''
  const size = `${page.paperWidth} × ${page.paperHeight} mm`
  const name = paperName(page)
  return name === size ? size : `${name} · ${size}`
})

/** 适配纸型：专用纸型置顶，其余按适配度取推荐/可用档（去重、最多 3 款） */
const fitPapers = computed(() => {
  const tpl = template.value
  if (!tpl) return { dedicated: null, ranked: [] as ReturnType<typeof rankPapersForTemplate> }
  const dedicated = tpl.designedForPaper ? (findLabelPaper(tpl.designedForPaper) ?? null) : null
  const ranked = rankPapersForTemplate(tpl)
    .filter(
      (r) =>
        (r.fit.level === 'recommended' || r.fit.level === 'usable') &&
        r.spec.slug !== dedicated?.slug,
    )
    .slice(0, dedicated ? 2 : 3)
  return { dedicated, ranked }
})

/** 模板问答（与 FAQPage JSON-LD 1:1 同步，全量模板均展示） */
const faqs = computed(() =>
  template.value && detail.value ? resolveTemplateFaqs(template.value, detail.value) : [],
)

/** 与当前模板场景匹配的打印教程推荐 */
const relatedGuides = computed(() =>
  template.value ? relatedGuidesForTemplate(template.value.category, template.value.id) : [],
)

/** 同类推荐：模板库里除自己外取 3 款 */
const others = computed(() => {
  const idx = templateDetails.findIndex((t) => t.slug === slug.value)
  const rest = templateDetails.filter((t) => t.slug !== slug.value)
  const start = Math.max(idx, 0) % Math.max(rest.length, 1)
  return [...rest.slice(start), ...rest.slice(0, start)].slice(0, 3).map((d) => ({
    detail: d,
    template: defaultTemplates.find((t) => t.id === d.slug)!,
  }))
})
</script>

<template>
  <div v-if="detail && template" class="mx-auto w-full max-w-6xl px-4 py-10 sm:py-14">
    <ChineseOnlyNotice />
    <!-- 面包屑 -->
    <nav class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600" aria-label="面包屑">
      <RouterLink to="/" class="hover:text-brand-600">首页</RouterLink>
      <span>/</span>
      <RouterLink to="/templates" class="hover:text-brand-600">模板库</RouterLink>
      <span>/</span>
      <span class="text-slate-600">{{ template.name }}</span>
    </nav>

    <div class="mt-6 grid items-start gap-8 lg:grid-cols-[0.9fr_1.1fr]">
      <!-- 预览 -->
      <div
        class="rounded-lg border border-slate-200 bg-[radial-gradient(circle,#cbd5e1_1px,transparent_1px)] bg-white bg-[size:12px_12px] p-8 sm:p-10"
      >
        <div class="mx-auto max-w-sm">
          <div class="bg-white shadow-card">
            <TemplateThumb :template="template" />
          </div>
        </div>
        <div class="mt-6 flex flex-wrap justify-center gap-2 text-[11px] font-semibold text-slate-600">
          <span class="rounded-md bg-slate-100 px-2 py-1">
            标签 {{ template.label.width }} × {{ template.label.height }} mm
          </span>
          <span class="rounded-md bg-slate-100 px-2 py-1">
            {{ template.page.cols }} 列 × {{ template.page.rows }} 行 ·
            {{ template.page.cols * template.page.rows }} 枚 / 页
          </span>
          <span class="rounded-md bg-slate-100 px-2 py-1">
            纸张 {{ paperText }}
          </span>
        </div>
      </div>

      <!-- 信息 -->
      <div>
        <span class="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-600">
          {{ template.scenario }}
        </span>
        <h1 class="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {{ template.name }}
        </h1>
        <p class="mt-3 text-sm leading-7 text-slate-600">{{ detail.intro }}</p>

        <RouterLink
          :to="`/studio?template=${detail.slug}`"
          class="group btn btn-primary btn-lg mt-6 w-full sm:w-auto"
        >
          用此模板开始
          <svg
            class="size-4 transition-transform duration-200 group-hover:translate-x-1"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M5 12h14m-6-6 6 6-6 6" />
          </svg>
        </RouterLink>
        <p class="mt-2 text-xs text-slate-600">免费使用 · 无需注册 · 数据不出浏览器</p>

        <h2 class="mt-8 text-sm font-bold text-slate-900">适用场景</h2>
        <ul class="mt-2 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
          <li v-for="useCase in detail.useCases" :key="useCase" class="flex items-start gap-2">
            <svg
              class="mt-0.5 size-4 shrink-0 text-emerald-500"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
            {{ useCase }}
          </li>
        </ul>
      </div>
    </div>

    <!-- 使用步骤 -->
    <section class="mt-12">
      <h2 class="text-xl font-bold tracking-tight text-slate-900">使用步骤</h2>
      <div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          v-for="(step, i) in TEMPLATE_STEPS"
          :key="step.name"
          class="rounded-lg border border-slate-200 bg-white p-4"
        >
          <span
            class="flex size-7 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-600"
          >
            {{ i + 1 }}
          </span>
          <h3 class="mt-2.5 text-sm font-bold text-slate-900">{{ step.name }}</h3>
          <p class="mt-1 text-xs leading-5 text-slate-600">{{ step.text }}</p>
        </div>
      </div>
    </section>

    <!-- 打印建议 -->
    <section class="mt-10">
      <h2 class="text-xl font-bold tracking-tight text-slate-900">打印与使用建议</h2>
      <ul class="mt-4 grid gap-2 text-sm text-slate-600">
        <li v-for="tip in detail.tips" :key="tip" class="flex items-start gap-2">
          <svg
            class="mt-1 size-3.5 shrink-0 text-brand-500"
            viewBox="0 0 16 16"
            fill="currentColor"
          >
            <circle cx="8" cy="8" r="2.5" />
          </svg>
          {{ tip }}
        </li>
      </ul>
      <p class="mt-4 text-xs text-slate-600">
        更多打印技巧见<RouterLink to="/guides" class="font-semibold text-brand-600 hover:underline">教程中心</RouterLink>，
        如<RouterLink to="/guides/label-print-troubleshooting" class="font-semibold text-brand-600 hover:underline">打印常见问题排查</RouterLink>。
      </p>
    </section>

    <!-- 适配纸型 -->
    <section
      v-if="fitPapers.dedicated || fitPapers.ranked.length"
      class="mt-10"
    >
      <h2 class="text-xl font-bold tracking-tight text-slate-900">适配不干胶纸型</h2>
      <p class="mt-1.5 text-sm text-slate-600">
        手上有成品不干胶标签纸？以下纸型与本模板尺寸匹配，选用后打印即对版。
      </p>
      <div class="mt-4 grid gap-3 sm:grid-cols-3">
        <div
          v-if="fitPapers.dedicated"
          class="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5"
        >
          <div class="flex items-center justify-between gap-2">
            <RouterLink
              :to="`/papers/${fitPapers.dedicated.slug}`"
              class="truncate text-sm font-bold text-slate-900 hover:text-brand-600"
            >
              {{ fitPapers.dedicated.name }}
            </RouterLink>
            <span class="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
              专用
            </span>
          </div>
          <p class="mt-1 text-xs text-slate-600">
            {{ fitPapers.dedicated.labelWidth }} × {{ fitPapers.dedicated.labelHeight }} mm ·
            每页 {{ fitPapers.dedicated.cols * fitPapers.dedicated.rows }} 枚 ·
            本模板按此纸型设计
          </p>
          <RouterLink
            :to="`/studio?template=${detail!.slug}&paper=${fitPapers.dedicated.slug}`"
            class="btn btn-secondary btn-sm mt-2.5 w-full"
          >
            配此纸型使用
          </RouterLink>
        </div>
        <div
          v-for="r in fitPapers.ranked"
          :key="r.spec.slug"
          class="rounded-lg border border-slate-200 bg-white p-3.5"
        >
          <div class="flex items-center justify-between gap-2">
            <RouterLink
              :to="`/papers/${r.spec.slug}`"
              class="truncate text-sm font-bold text-slate-900 hover:text-brand-600"
            >
              {{ r.spec.name }}
            </RouterLink>
            <span
              class="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold"
              :class="
                r.fit.level === 'recommended'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-600'
              "
            >
              {{ r.fit.level === 'recommended' ? FIT_LEVEL_LABELS.recommended : FIT_LEVEL_LABELS.usable }}
            </span>
          </div>
          <p class="mt-1 text-xs text-slate-600">
            {{ r.spec.labelWidth }} × {{ r.spec.labelHeight }} mm ·
            每页 {{ r.spec.cols * r.spec.rows }} 枚
          </p>
          <RouterLink
            :to="`/studio?template=${detail!.slug}&paper=${r.spec.slug}`"
            class="btn btn-ghost btn-sm mt-2.5 w-full"
          >
            配此纸型使用
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- 常见问题 -->
    <section v-if="faqs.length" class="mt-10">
      <h2 class="text-xl font-bold tracking-tight text-slate-900">常见问题</h2>
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <div
          v-for="faq in faqs"
          :key="faq.q"
          class="rounded-xl border border-[color:var(--border-subtle)] bg-white p-4"
        >
          <h3 class="text-sm font-bold text-slate-900">{{ faq.q }}</h3>
          <p class="mt-1.5 text-sm leading-6 text-slate-600">{{ faq.a }}</p>
          <RouterLink
            v-if="faq.guide"
            :to="`/guides/${faq.guide}`"
            class="mt-1.5 inline-block text-xs font-bold text-brand-600 hover:underline"
          >
            查看教程 →
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- 相关打印教程 -->
    <section v-if="relatedGuides.length" class="mt-10">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-bold text-slate-900">相关打印教程</h2>
        <RouterLink to="/guides" class="text-xs font-bold text-brand-600 hover:underline">
          查看全部教程
        </RouterLink>
      </div>
      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <RouterLink
          v-for="g in relatedGuides"
          :key="g.slug"
          :to="`/guides/${g.slug}`"
          class="group rounded-xl border border-[color:var(--border-subtle)] bg-white p-4 transition-colors hover:border-brand-300"
        >
          <h3 class="line-clamp-2 text-xs leading-5 font-bold text-slate-700 group-hover:text-brand-600">
            {{ g.label }}
          </h3>
        </RouterLink>
      </div>
    </section>

    <!-- 其他模板 -->
    <section class="mt-12">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-bold text-slate-900">其他模板</h2>
        <RouterLink to="/templates" class="text-xs font-bold text-brand-600 hover:underline">
          查看全部模板
        </RouterLink>
      </div>
      <div class="mt-4 grid gap-4 sm:grid-cols-3">
        <RouterLink
          v-for="other in others"
          :key="other.detail.slug"
          :to="`/templates/${other.detail.slug}`"
          class="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-brand-300"
        >
          <div class="w-20 shrink-0">
            <TemplateThumb :template="other.template" />
          </div>
          <div class="min-w-0">
            <h3 class="truncate text-sm font-bold text-slate-800 group-hover:text-brand-600">
              {{ other.template.name }}
            </h3>
            <p class="mt-0.5 truncate text-xs text-slate-600">{{ other.template.scenario }}</p>
          </div>
        </RouterLink>
      </div>
    </section>
  </div>
  <NotFoundView v-else />
</template>
