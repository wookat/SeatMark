<script setup lang="ts">
import EnIndexShell, { type EnIndexFeatured } from '@/components/ui/EnIndexShell.vue'
import ZhOnlyNotice from '@/components/ui/ZhOnlyNotice.vue'
import { vsPagePath, vsPagesFor } from '@/data/vsPages'
import { useI18n } from '@/i18n'

const { t, locale, localePath } = useI18n()

/** /vs 只列中文页；/en/vs 列英文页（中文页由 EnIndexShell 精选带 Chinese 角标列出） */
const zhPages = vsPagesFor('zh')
const enPages = vsPagesFor('en')

/** /en 下中文对比页的英文替代块：主题说明 + 精选入口（英文标题，指向中文对比页） */
const EN_INTRO =
  'Hands-on, item-by-item comparisons of SeatMark with the usual ways people make desk cards and place cards — design tools, Word/WPS mail merge and online card makers — covering batch generation from a roster, print imposition, calibration accuracy, privacy and price. Where a competitor leads, we say so. The write-ups below are in Chinese for now.'
const EN_FEATURED: EnIndexFeatured[] = [
  {
    title: 'SeatMark vs Canva',
    summary:
      'Canva has a mature drag-and-drop editor and a large template library, but no roster batch or A4 imposition; we compare both when the job is “print one per name”.',
    to: '/vs/canva',
  },
  {
    title: 'SeatMark vs WPS / Word mail merge',
    summary:
      'Mail merge is offline and already on most PCs; we compare the number of steps, re-rendering after roster edits and millimetre-level imposition.',
    to: '/vs/wps-mail-merge',
  },
  {
    title: 'SeatMark vs placecard.us',
    summary:
      'Two browser-local place-card makers side by side: Excel import, paper sizes and cut lines, print calibration, template scenes, watermark and pricing.',
    to: '/vs/placecard-us',
  },
]
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-10 sm:py-14">
    <div class="text-center">
      <p class="text-xs font-bold tracking-widest text-brand-600 uppercase">Compare</p>
      <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
        {{ t('工具对比：SeatMark 与常见桌牌席卡做法') }}
      </h1>
      <p class="mx-auto mt-3 max-w-2xl text-sm leading-7 text-slate-600">
        {{ t('基于我们对各工具的实际上手记录，逐项对照名单批量生成、打印拼版、校准精度、隐私与价格，帮你按自己的场景选对工具。措辞如实客观，对方领先项照写。') }}
      </p>
      <ZhOnlyNotice variant="vs" />
    </div>

    <template v-if="locale === 'en'">
      <section v-if="enPages.length" lang="en" class="mx-auto mt-8 max-w-2xl" data-testid="vs-en-list">
        <h2 class="text-xs font-bold tracking-widest text-slate-500 uppercase">Comparisons in English</h2>
        <div class="mt-3 grid gap-4">
          <RouterLink
            v-for="page in enPages"
            :key="page.slug"
            :to="vsPagePath(page)"
            class="group flex flex-col rounded-xl border border-[color:var(--border-subtle)] bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[color:var(--border-control-hover)] hover:shadow-card-hover"
          >
            <h3 class="text-base font-bold text-slate-900 group-hover:text-brand-600">
              SeatMark vs {{ page.competitorName }}
            </h3>
            <p class="mt-2 line-clamp-3 text-xs leading-5 text-slate-600">{{ page.intro }}</p>
            <span class="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand-600">
              {{ t('查看逐项对比') }}
              <svg
                class="size-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </span>
          </RouterLink>
        </div>
      </section>

      <EnIndexShell :intro="EN_INTRO" featured-heading="Comparisons" :featured="EN_FEATURED" />
    </template>

    <div v-else class="mt-10 grid gap-5 sm:grid-cols-2">
      <RouterLink
        v-for="page in zhPages"
        :key="page.slug"
        :to="vsPagePath(page)"
        class="group flex flex-col rounded-xl border border-[color:var(--border-subtle)] bg-white p-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[color:var(--border-control-hover)] hover:shadow-card-hover"
      >
        <div class="flex items-center gap-2" aria-hidden="true">
          <span class="inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 py-1 text-[11px] font-bold text-brand-700">
            <svg class="size-3" viewBox="0 0 16 16" fill="currentColor">
              <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.2" />
              <rect x="9" y="1.5" width="5.5" height="5.5" rx="1.2" opacity="0.55" />
              <rect x="1.5" y="9" width="5.5" height="5.5" rx="1.2" opacity="0.55" />
              <rect x="9" y="9" width="5.5" height="5.5" rx="1.2" opacity="0.3" />
            </svg>
            SeatMark
          </span>
          <span class="text-[11px] font-black tracking-wide text-slate-400">VS</span>
          <span class="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">{{ page.competitorName }}</span>
        </div>
        <h2 class="mt-3 text-base font-bold text-slate-900 group-hover:text-brand-600">
          SeatMark vs {{ page.competitorName }}
        </h2>
        <p class="mt-2 line-clamp-3 text-xs leading-5 text-slate-600">{{ page.intro }}</p>
        <span class="mt-4 inline-flex items-center gap-1 text-xs font-bold text-brand-600">
          {{ t('查看逐项对比') }}
          <svg
            class="size-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M5 12h14m-6-6 6 6-6 6" />
          </svg>
        </span>
      </RouterLink>
    </div>

    <div class="mt-12 rounded-lg border border-brand-100 bg-brand-50/60 p-6 text-center">
      <h2 class="text-base font-bold text-slate-900">{{ t('不想逐篇看？直接上手试试') }}</h2>
      <p class="mx-auto mt-2 max-w-xl text-xs leading-5 text-slate-600">
        {{ t('免费、免登录，上传 Excel 名单即可批量生成桌牌、座签与席卡，名单全程不出浏览器。') }}
      </p>
      <RouterLink :to="localePath('/studio')" class="btn btn-primary btn-md mt-4">
        {{ t('打开标签工坊') }}
      </RouterLink>
    </div>
  </div>
</template>
