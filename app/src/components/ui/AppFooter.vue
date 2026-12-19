<script setup lang="ts">
import { computed } from 'vue'

import BeianInfo from '@/components/ui/BeianInfo.vue'
import BrandMark from '@/components/ui/BrandMark.vue'
import { localePath, t, useI18n } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const { locale } = useI18n()
const auth = useAuthStore()

const GROUPS = computed(() => [
  {
    title: t('产品'),
    links: [
      { label: t('标签工坊'), to: localePath('/studio') },
      { label: t('模板库'), to: localePath('/templates') },
      { label: t('模板设计器'), to: localePath('/studio?design=new') },
      {
        label: auth.serviceUnavailable ? t('定价') : t('定价（注册送 7 天专业版）'),
        to: localePath('/pricing'),
      },
      { label: t('演示数据体验'), to: localePath('/studio?demo=1') },
    ],
  },
  {
    title: t('场景专题'),
    links:
      locale.value === 'en'
        ? [
            { label: t('教室座位表打印'), to: localePath('/seating') },
            { label: t('宴会座位表生成器'), to: localePath('/banquet') },
            { label: 'Place Card Generator', to: '/en/place-card-generator' },
            { label: 'Name Badge Generator', to: '/en/name-badge-generator' },
            { label: 'Tent Card Generator', to: '/en/tent-card-generator' },
            { label: 'Table Plan Maker', to: '/en/table-plan-maker' },
            { label: 'Seating Chart Maker', to: '/en/seating-chart-maker' },
            { label: 'Classroom Label Maker', to: '/en/classroom-label-maker' },
            { label: t('工具对比选型'), to: localePath('/vs') },
          ]
        : [
            { label: t('教室座位表打印'), to: localePath('/seating') },
            { label: t('宴会座位表生成器'), to: localePath('/banquet') },
            { label: t('不干胶纸型库'), to: localePath('/papers') },
            // 专题落地页仅有中文正文，不预渲染 /en 版本：直指中文路径，首屏 HTML 即为 200 页
            { label: t('桌牌在线生成'), to: '/desk-card-generator' },
            { label: t('姓名卡片批量生成'), to: '/name-card-batch' },
            { label: t('考场座签在线生成'), to: '/exam-seat-labels' },
            { label: t('席位卡在线生成器'), to: '/seat-card-generator' },
            { label: t('证卡胸卡在线制作'), to: '/badge-maker' },
            { label: t('工具对比选型'), to: localePath('/vs') },
          ],
  },
  {
    title: t('教程与支持'),
    links: [
      { label: t('教程中心'), to: localePath('/guides') },
      { label: t('使用流程'), to: localePath('/#how') },
      { label: t('功能特性'), to: localePath('/#features') },
      { label: t('常见问题'), to: localePath('/#faq') },
      { label: t('更新记录'), to: localePath('/updates') },
    ],
  },
  {
    title: t('关于'),
    links: [
      { label: t('产品介绍'), to: localePath('/about') },
      { label: t('用户协议'), to: localePath('/terms') },
      { label: t('隐私政策'), to: localePath('/privacy') },
      { label: t('退款政策'), to: localePath('/refund') },
    ],
  },
])
</script>

<template>
  <!-- 页面带常驻底部操作条（html.has-next-step-bar，/seating /banquet）时补条高留白，版权行不被遮住 -->
  <footer class="no-print border-t border-[color:var(--border-hairline)] bg-white [.has-next-step-bar_&]:pb-12 [.has-sticky-actions_&]:pb-12">
    <div class="mx-auto w-full max-w-6xl px-4 py-10">
      <div class="grid grid-cols-2 gap-8 lg:grid-cols-[1.2fr_repeat(4,1fr)]">
        <div class="col-span-2 lg:col-span-1">
          <div class="flex items-center gap-2.5">
            <BrandMark class="size-8 shrink-0 text-brand-600" />
            <span class="brand-wordmark text-base font-bold tracking-tight text-slate-900">
              <template v-if="locale === 'en'">Seat<span class="text-brand-600">Mark</span></template>
              <template v-else>SeatMark <span class="text-brand-600">座签</span></template>
            </span>
          </div>
          <p class="mt-3 max-w-xs text-xs leading-5 text-slate-600">
            {{ t('考场座签、桌牌席卡、门贴证卡与不干胶标签的在线批量生成工具。上传 Excel 名单，普通 A4 沿裁切线自裁或选不干胶版型自动对版，打印 100% 缩放不偏位。') }}
          </p>
          <p
            class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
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
              <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z" />
            </svg>
            {{ t('所有数据仅在浏览器本地处理') }}
          </p>
          <div class="mt-4 space-y-1.5 text-xs text-slate-600">
            <p class="font-bold tracking-wide text-slate-900">{{ t('联系我们') }}</p>
            <a
              href="mailto:wookat@qq.com"
              class="flex items-center gap-1.5 transition-colors hover:text-brand-600"
            >
              <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
              wookat@qq.com
            </a>
            <p class="flex items-center gap-1.5">
              <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              {{ t('微信') }}：HERUOZAI
            </p>
          </div>
        </div>

        <div v-for="group in GROUPS" :key="group.title">
          <h3 class="text-xs font-bold tracking-wide text-slate-900">{{ group.title }}</h3>
          <ul class="mt-3 space-y-2">
            <li v-for="link in group.links" :key="link.label">
              <RouterLink
                :to="link.to"
                :title="t(link.label)"
                class="line-clamp-2 text-xs text-slate-600 transition-colors hover:text-brand-600"
              >
                {{ t(link.label) }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </div>

      <div
        class="mt-9 flex flex-col items-center justify-between gap-2 border-t border-[color:var(--border-hairline)] pt-5 text-xs text-slate-600 sm:flex-row lg:pr-14"
      >
        <span>{{ t('© 2026 SeatMark 座签 · 版权所有') }}</span>
        <BeianInfo />
      </div>
    </div>
  </footer>
</template>
