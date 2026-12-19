<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import ChineseOnlyNotice from '@/components/ChineseOnlyNotice.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import { findGuide, guides, studioLinkForGuide } from '@/data/guides'
import { enGuides, findEnGuide } from '@/data/guidesEn'
import { useI18n } from '@/i18n'

const route = useRoute()
const router = useRouter()
const { t, locale, localePath } = useI18n()

const slug = computed(() => String(route.params.slug ?? ''))
/** /en 下优先取英文原生教程；取不到时回退中文教程（展示中文正文 + ChineseOnlyNotice） */
const isEnGuide = computed(() => locale.value === 'en' && !!findEnGuide(slug.value))
const guide = computed(() => (isEnGuide.value ? findEnGuide(slug.value) : findGuide(slug.value)))

const relatedGuides = computed(() => {
  const pool = isEnGuide.value ? enGuides : guides
  return (guide.value?.related ?? [])
    .map((s) => pool.find((g) => g.slug === s))
    .filter((g) => !!g)
})

/** 为正文 <h2> 注入稳定锚点 id 并抽取目录（≥3 个章节时展示文章目录） */
const parsedArticle = computed(() => {
  const raw = guide.value?.body ?? ''
  const toc: { id: string; text: string }[] = []
  let idx = 0
  const html = raw.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/gi, (_m, attrs: string, inner: string) => {
    const id = `sec-${idx++}`
    const text = inner.replace(/<[^>]+>/g, '').trim()
    if (text) toc.push({ id, text })
    const cleanAttrs = attrs.replace(/\s+id="[^"]*"/i, '')
    return `<h2 id="${id}" class="scroll-mt-20"${cleanAttrs}>${inner}</h2>`
  })
  return { html, toc }
})

/** 正文内链走 SPA 导航，避免整页刷新 */
function onArticleClick(event: MouseEvent) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return
  }
  const anchor = (event.target as HTMLElement).closest('a')
  if (!anchor) return
  const href = anchor.getAttribute('href')
  if (href?.startsWith('/')) {
    event.preventDefault()
    void router.push(href)
  }
}
</script>

<template>
  <div v-if="guide" class="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
    <ChineseOnlyNotice :has-english="isEnGuide" />
    <!-- 面包屑 -->
    <nav class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600" :aria-label="t('面包屑')">
      <RouterLink :to="localePath('/')" class="hover:text-brand-600">{{ t('首页') }}</RouterLink>
      <span>/</span>
      <RouterLink :to="localePath('/guides')" class="hover:text-brand-600">{{ t('教程中心') }}</RouterLink>
      <span>/</span>
      <span class="line-clamp-1 text-slate-600" aria-current="page">{{ guide.title }}</span>
    </nav>

    <header class="mt-4">
      <h1 class="text-2xl leading-snug font-bold tracking-tight text-slate-900 sm:text-3xl">
        {{ guide.title }}
      </h1>
      <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
        <span class="rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-600">
          {{ guide.category }}
        </span>
        <span>{{ t('更新于 {d}').replace('{d}', guide.dateModified) }}</span>
        <span>{{ t('约 {n} 分钟读完').replace('{n}', String(guide.readingMinutes)) }}</span>
      </div>
      <div
        class="mt-5 rounded-xl border border-[color:var(--border-subtle)] bg-slate-50/90 p-4 sm:p-5"
        data-testid="guide-tldr"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold tracking-wide text-brand-700">{{ t('核心要点速览') }}</span>
          <div v-if="guide.audiences.length" class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="aud in guide.audiences"
              :key="aud"
              class="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80"
            >
              {{ aud }}
            </span>
          </div>
        </div>
        <p class="mt-2 text-sm leading-6 text-slate-700">
          {{ guide.description }}
        </p>
        <ol
          v-if="guide.howTo?.steps?.length"
          class="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-200/80 pt-3 text-xs text-slate-600"
        >
          <li
            v-for="(step, i) in guide.howTo.steps"
            :key="step.name"
            class="inline-flex items-center gap-1.5"
          >
            <span class="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700">
              {{ i + 1 }}
            </span>
            <span class="font-medium text-slate-700">{{ step.name }}</span>
          </li>
        </ol>
      </div>
    </header>

    <!-- 高意向词一键开始：3 秒内给出直达工坊入口（预选模板 + 演示数据） -->
    <div
      v-if="guide.quickStart"
      class="mt-6 flex flex-col items-start justify-between gap-3 rounded-xl border border-brand-200/80 bg-brand-50/70 p-4 sm:flex-row sm:items-center"
    >
      <div class="flex items-start gap-3">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 ring-1 ring-brand-200">
          <svg
            class="size-4.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M13 3 4 14h6l-1 7 9-11h-6l1-7z" />
          </svg>
        </span>
        <div>
          <p class="text-sm font-bold text-slate-900">{{ t('不想读长文？直接上手试试') }}</p>
          <p v-if="guide.quickStart.note" class="mt-0.5 text-xs leading-5 text-slate-600">
            {{ guide.quickStart.note }}
          </p>
        </div>
      </div>
      <RouterLink
        :to="localePath(guide.quickStart.to)"
        class="btn btn-primary btn-md w-full shrink-0 sm:w-auto"
      >
        {{ guide.quickStart.label }}
        <svg
          class="size-4"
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
    </div>

    <!-- 文章目录（≥3 个二级标题时自动展示，方便读者与搜索引擎快速定位章节） -->
    <nav
      v-if="parsedArticle.toc.length >= 3"
      class="mt-6 rounded-xl border border-[color:var(--border-subtle)] bg-white p-4"
      :aria-label="t('文章目录')"
    >
      <p class="text-xs font-bold tracking-wide text-slate-900">{{ t('文章目录') }}</p>
      <ol class="mt-2.5 grid gap-1.5 text-xs text-slate-600 sm:grid-cols-2">
        <li v-for="(item, idx) in parsedArticle.toc" :key="item.id">
          <a
            :href="`#${item.id}`"
            class="inline-flex items-baseline gap-1.5 leading-5 transition-colors hover:text-brand-600"
          >
            <span class="shrink-0 font-mono text-[11px] text-slate-400">{{ idx + 1 }}.</span>
            <span>{{ item.text }}</span>
          </a>
        </li>
      </ol>
    </nav>

    <!-- 正文（站内维护的受控 HTML）；pb-20 + 末段 <sm 右侧留 3rem：滚到底部时右下反馈气泡（size-10 + right-3）不压正文最后一段右缘 -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <article
      class="article-body mt-8 pb-20 max-sm:[&>*:last-child]:pr-12"
      data-testid="guide-article-body"
      @click="onArticleClick"
      v-html="parsedArticle.html"
    ></article>

    <!-- FAQ -->
    <section v-if="guide.faqs.length" class="mt-10">
      <h2 class="text-xl font-bold tracking-tight text-slate-900">{{ t('常见问答') }}</h2>
      <div class="mt-4 grid gap-3">
        <div
          v-for="faq in guide.faqs"
          :key="faq.q"
          class="rounded-xl border border-[color:var(--border-subtle)] bg-white p-4"
        >
          <h3 class="text-sm font-bold text-slate-900">{{ faq.q }}</h3>
          <p class="mt-1.5 text-sm leading-6 text-slate-600">{{ faq.a }}</p>
        </div>
      </div>
    </section>

    <!-- CTA -->
    <div
      class="mt-10 flex flex-col items-center justify-between gap-4 rounded-xl bg-brand-600 px-6 py-6 text-center sm:flex-row sm:text-left"
    >
      <div>
        <h2 class="text-base font-bold text-white">{{ t('在标签工坊中实践本教程') }}</h2>
        <p class="mt-1 text-sm text-brand-100">{{ t('免费、无需注册，名单不出浏览器。') }}</p>
      </div>
      <RouterLink
        :to="localePath(studioLinkForGuide(guide))"
        class="btn btn-md w-full shrink-0 bg-white text-brand-700 hover:bg-brand-50 sm:w-auto"
      >
        {{ guide.quickStart ? guide.quickStart.label : t('进入标签工坊') }}
      </RouterLink>
    </div>

    <!-- 相关文章 -->
    <section v-if="relatedGuides.length" class="mt-10">
      <h2 class="text-base font-bold text-slate-900">{{ t('相关阅读') }}</h2>
      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <RouterLink
          v-for="rel in relatedGuides"
          :key="rel!.slug"
          :to="localePath(`/guides/${rel!.slug}`)"
          class="group rounded-xl border border-[color:var(--border-subtle)] bg-white p-4 transition-colors hover:border-brand-300"
        >
          <p class="text-[11px] font-bold text-brand-600">{{ rel!.category }}</p>
          <h3 class="mt-1 line-clamp-2 text-xs leading-5 font-bold text-slate-700 group-hover:text-brand-600">
            {{ rel!.title }}
          </h3>
        </RouterLink>
      </div>
    </section>
  </div>
  <NotFoundView v-else />
</template>
