<script setup lang="ts">
import { ref } from 'vue'

import { t } from '@/i18n'
import { useToastStore } from '@/stores/toast'
import { copyToClipboard } from '@/utils/share'
import { closeWeChatExportSheet, wechatExportSheet } from '@/utils/wechat'

/**
 * 微信内置浏览器按需导出分流抽屉：
 * 进站零打扰，仅在微信内用户点击「导出 PDF / 打印」时滑出，
 * 提供高清图片保存、复制链接到电脑打印、右上角系统浏览器打开三条即刻可用的路径。
 */
const toast = useToastStore()
const copied = ref(false)

function dismiss() {
  copied.value = false
  closeWeChatExportSheet()
}

function choosePng() {
  const cb = wechatExportSheet.onExportPng
  dismiss()
  cb?.()
}

async function copyForDesktop() {
  const url = wechatExportSheet.shareUrl || window.location.href
  const ok = await copyToClipboard(url)
  if (ok) {
    copied.value = true
    toast.success(t('链接已复制'), t('发给「文件传输助手」，在电脑打开即可直接打印或导出 PDF'))
  } else {
    toast.warning(t('复制失败'), t('请点击右上角「···」选择「复制链接」'))
  }
}

function continueAnyway() {
  const cb = wechatExportSheet.onContinuePdf
  dismiss()
  cb?.()
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-if="wechatExportSheet.open"
        class="no-print fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        :aria-label="t('微信内导出与打印指引')"
        data-testid="wechat-export-sheet"
        @click.self="dismiss"
      >
        <!-- 指向右上角「···」菜单的轻量引导箭头 -->
        <svg
          class="pointer-events-none absolute top-2 right-4 h-16 w-12 text-white/90 sm:hidden"
          viewBox="0 0 64 96"
          fill="none"
          stroke="currentColor"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M14 88 Q44 66 48 18" />
          <path d="M36 26 L48 12 L56 28" />
        </svg>

        <div
          class="w-full max-w-md rounded-t-2xl border border-slate-900/[0.08] bg-white px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-pop sm:rounded-2xl sm:p-6"
        >
          <div class="mx-auto mb-3 h-1 w-9 rounded-full bg-slate-200 sm:hidden" aria-hidden="true"></div>
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="text-base font-bold tracking-tight text-slate-900">
                {{ t('微信内导出与打印') }}
              </h2>
              <p class="mt-1 text-xs leading-5 text-slate-500">
                {{ t('微信内置浏览器限制直接下载 PDF，推荐下面任一方式立即拿到成品：') }}
              </p>
            </div>
            <button
              type="button"
              class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
              :aria-label="t('关闭')"
              @click="dismiss"
            >
              <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div class="mt-4 space-y-2.5">
            <!-- 路径 1：直接导出高清图片（微信内零跳出） -->
            <button
              v-if="wechatExportSheet.onExportPng"
              type="button"
              class="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3.5 text-left transition-colors hover:bg-brand-50"
              data-testid="wechat-export-png"
              @click="choosePng"
            >
              <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
                <svg class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="m21 15-5-5L5 21" />
                </svg>
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  {{ t('导出高清图片（PNG）') }}
                  <span class="rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{{ t('微信推荐') }}</span>
                </span>
                <span class="mt-0.5 block text-xs leading-4.5 text-slate-600">
                  {{ t('微信内即可生成，长按保存相册或直接发给打印店') }}
                </span>
              </span>
            </button>

            <!-- 路径 2：复制链接发到文件传输助手在电脑打印 -->
            <button
              type="button"
              class="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-900/[0.08] bg-white p-3.5 text-left transition-colors hover:bg-slate-50"
              data-testid="wechat-copy-link"
              @click="copyForDesktop"
            >
              <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <svg class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <path d="M8 21h8M12 17v4" />
                </svg>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold text-slate-900">
                  {{ copied ? t('已复制链接，去粘贴给电脑') : t('复制链接发到电脑打印') }}
                </span>
                <span class="mt-0.5 block text-xs leading-4.5 text-slate-500">
                  {{ t('发给「文件传输助手」，电脑浏览器打开直接导出 PDF') }}
                </span>
              </span>
            </button>

            <!-- 路径 3：右上角系统浏览器打开 -->
            <div class="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 ring-1 ring-slate-900/[0.07]">
                <svg class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M2 12h20M12 3a14 14 0 0 1 4 9 14 14 0 0 1-4 9 14 14 0 0 1-4-9 14 14 0 0 1 4-9z" />
                </svg>
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-slate-800">{{ t('在系统浏览器打开下载 PDF') }}</p>
                <p class="mt-0.5 text-xs leading-4.5 text-slate-500">
                  {{ t('点击右上角「···」菜单 → 选择「在浏览器打开」，即可完整下载与打印 PDF。') }}
                </p>
              </div>
            </div>
          </div>

          <div class="mt-4 flex items-center justify-between gap-3">
            <button
              v-if="wechatExportSheet.onContinuePdf"
              type="button"
              class="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700 hover:underline"
              @click="continueAnyway"
            >
              {{ t('仍尝试继续导出 PDF') }}
            </button>
            <button type="button" class="btn btn-secondary btn-sm ml-auto" @click="dismiss">
              {{ t('知道了') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
