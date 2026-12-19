<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import ChineseOnlyNotice from '@/components/ChineseOnlyNotice.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import {
  findVsPage,
  SEATMARK_HIGHLIGHTS,
  SEATMARK_HIGHLIGHTS_EN,
  vsLangOf,
  vsPagePath,
  vsPagesFor,
} from '@/data/vsPages'
import { useI18n } from '@/i18n'

const route = useRoute()
const router = useRouter()
const { t, locale, localePath } = useI18n()

/** 同 slug 可能中英各有一页：按当前 locale 取数；跨语言 slug 回退任意语言（交给下方 watch 重定向到规范路径） */
const page = computed(() => {
  const slug = String(route.params.slug ?? '')
  const wanted = locale.value === 'en' ? 'en' : 'zh'
  return findVsPage(slug, wanted) ?? findVsPage(slug)
})
const pageLang = computed(() => (page.value ? vsLangOf(page.value) : 'zh'))
const highlights = computed(() => (pageLang.value === 'en' ? SEATMARK_HIGHLIGHTS_EN : SEATMARK_HIGHLIGHTS))
const peerVsPages = computed(() =>
  page.value ? vsPagesFor(pageLang.value).filter((p) => p.slug !== page.value!.slug) : [],
)

/** 英文正文页只挂 /en/vs/:slug：从中文路径进入时换到规范路径 */
watch(
  () => [page.value, route.path] as const,
  ([p, path]) => {
    if (p && vsLangOf(p) === 'en' && !path.startsWith('/en/')) {
      void router.replace({ path: vsPagePath(p), query: route.query, hash: route.hash })
    }
  },
  { immediate: true },
)

const strengthsHeading = computed(() =>
  page.value ? t('{name} 的长处').replace('{name}', page.value.competitorName) : '',
)
const researchNote = computed(() =>
  page.value
    ? t('以上为我们 {date} 的实际上手/公开页面调研结论，双方产品均会持续迭代，{name} 的最新功能与价格以其官方渠道为准。')
        .replace('{date}', page.value.researchDate)
        .replace('{name}', page.value.competitorName)
    : '',
)
</script>

<template>
  <div v-if="page" class="mx-auto w-full max-w-4xl px-4 py-10 sm:py-14" :lang="pageLang === 'en' ? 'en' : undefined">
    <ChineseOnlyNotice :has-english="pageLang === 'en'" />
    <!-- 面包屑 -->
    <nav class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600" :aria-label="t('面包屑')">
      <RouterLink :to="localePath('/')" class="hover:text-brand-600">{{ t('首页') }}</RouterLink>
      <span>/</span>
      <RouterLink :to="localePath('/vs')" class="hover:text-brand-600">{{ t('工具对比') }}</RouterLink>
      <span>/</span>
      <span class="line-clamp-1" aria-current="page">vs {{ page.competitorName }}</span>
    </nav>

    <header class="mt-4">
      <h1 class="text-2xl leading-snug font-bold tracking-tight text-slate-900 sm:text-3xl">
        {{ page.heading }}
      </h1>
      <p class="mt-4 rounded-xl border border-[color:var(--border-subtle)] bg-slate-50 p-4 text-sm leading-6 text-slate-600">
        {{ page.intro }}
      </p>
    </header>

    <!-- 对方长处（如实致意） -->
    <section class="mt-8">
      <h2 class="text-lg font-bold tracking-tight text-slate-900">{{ strengthsHeading }}</h2>
      <ul class="mt-3 space-y-2">
        <li
          v-for="s in page.competitorStrengths"
          :key="s"
          class="flex items-start gap-2 text-sm leading-6 text-slate-600"
        >
          <span class="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400"></span>
          {{ s }}
        </li>
      </ul>
    </section>

    <!-- 能力对照表 -->
    <section class="mt-8">
      <h2 class="text-lg font-bold tracking-tight text-slate-900">{{ t('逐项能力对照') }}</h2>
      <p class="mt-2 text-[11px] leading-5 text-slate-400 sm:hidden">{{ t('← 左右滑动查看完整对照表 →') }}</p>
      <div class="mt-3 overflow-x-auto rounded-xl border border-[color:var(--border-subtle)]" data-testid="vs-table-scroll">
        <table class="w-full min-w-[560px] border-collapse bg-white text-left text-sm">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th scope="col" class="px-4 py-3 font-bold">{{ t('维度') }}</th>
              <th scope="col" class="px-4 py-3 font-bold">{{ page.competitorName }}</th>
              <th scope="col" class="px-4 py-3 font-bold text-brand-700">{{ t('SeatMark 座签') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="d in page.dimensions"
              :key="d.dimension"
              class="border-b border-slate-100 last:border-b-0"
            >
              <th scope="row" class="w-32 px-4 py-3 align-top text-xs font-bold text-slate-900">
                {{ d.dimension }}
              </th>
              <td class="px-4 py-3 align-top text-xs leading-5 text-slate-600">{{ d.competitor }}</td>
              <td class="px-4 py-3 align-top text-xs leading-5 font-semibold text-slate-700">
                {{ d.seatmark }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-[11px] leading-5 text-slate-500">{{ researchNote }}</p>
    </section>

    <!-- SeatMark 差异化亮点 -->
    <section class="mt-10">
      <h2 class="text-lg font-bold tracking-tight text-slate-900">{{ t('SeatMark 的差异化亮点') }}</h2>
      <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="h in highlights"
          :key="h.title"
          class="rounded-xl border border-[color:var(--border-subtle)] bg-white p-4"
        >
          <h3 class="text-sm font-bold text-slate-900">{{ h.title }}</h3>
          <p class="mt-1.5 text-xs leading-5 text-slate-600">{{ h.text }}</p>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="mt-10">
      <h2 class="text-lg font-bold tracking-tight text-slate-900">{{ t('常见问答') }}</h2>
      <div class="mt-4 grid gap-3">
        <div
          v-for="faq in page.faqs"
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
        <h2 class="text-base font-bold text-white">{{ t('亲自对比一下最直观') }}</h2>
        <p class="mt-1 text-sm text-brand-100">{{ t('免费、免登录，上传名单即生成打印页，名单不出浏览器。') }}</p>
      </div>
      <RouterLink
        :to="localePath('/studio')"
        class="btn btn-md w-full shrink-0 bg-white text-brand-700 hover:bg-brand-50 sm:w-auto"
      >
        {{ t('打开标签工坊试试') }}
      </RouterLink>
    </div>

    <!-- 相关教程 -->
    <section class="mt-10">
      <h2 class="text-base font-bold text-slate-900">{{ t('相关教程') }}</h2>
      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <RouterLink
          v-for="rel in page.relatedGuides"
          :key="rel.to"
          :to="rel.to"
          class="group rounded-xl border border-[color:var(--border-subtle)] bg-white p-4 transition-colors hover:border-brand-300"
        >
          <h3 class="line-clamp-2 text-xs leading-5 font-bold text-slate-700 group-hover:text-brand-600">
            {{ rel.label }}
          </h3>
        </RouterLink>
      </div>
    </section>

    <!-- 同语言其他工具对比（加强对比页矩阵内链） -->
    <section v-if="peerVsPages.length" class="mt-8">
      <h2 class="text-base font-bold text-slate-900">{{ t('其他对比') }}</h2>
      <div class="mt-3 flex flex-wrap gap-2">
        <RouterLink
          v-for="peer in peerVsPages"
          :key="peer.slug"
          :to="vsPagePath(peer)"
          class="rounded-full border border-[color:var(--border-subtle)] bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-600"
        >
          vs {{ peer.competitorName }}
        </RouterLink>
      </div>
    </section>
  </div>
  <NotFoundView v-else />
</template>
