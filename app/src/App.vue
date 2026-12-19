<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AnnouncementBar from '@/components/ui/AnnouncementBar.vue'
import AppFooter from '@/components/ui/AppFooter.vue'
import AppHeader from '@/components/ui/AppHeader.vue'
import FeedbackButton from '@/components/ui/FeedbackButton.vue'
import LoadingOverlay from '@/components/ui/LoadingOverlay.vue'
import QuotaLimitDialog from '@/components/ui/QuotaLimitDialog.vue'
import ShareWelcomeBanner from '@/components/ui/ShareWelcomeBanner.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import WeChatGuideOverlay from '@/components/ui/WeChatGuideOverlay.vue'
import { useI18n } from '@/i18n'
import { INVITE_REF_KEY, useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { trackEvent } from '@/utils/analytics'
import { apiFetch } from '@/utils/api'
import { clearLandingQuery } from '@/utils/landing'
import {
  fetchSharedPayloadDetailed,
  SHARE_HASH_PREFIX,
  SHARE_SHORT_CODE_TTL_DAYS,
  SHARE_SHORT_PARAM,
} from '@/utils/share'

const auth = useAuthStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

/** 工作台 App Shell 路由（/studio 与 /en/studio）：锁定 100dvh 视口、隐藏官网页脚 */
const isStudioRoute = computed(() => {
  const name = String(route.name ?? '').replace(/^en-/, '')
  return name === 'studio'
})

/** 跳过头部直达主内容（键盘用户 skip-link） */
function focusMain() {
  document.getElementById('main-content')?.focus()
}

/** 被分享者落地欢迎横幅（?ref= 进入）：介绍这是什么工具 + 一键开始 */
const shareWelcomeOpen = ref(false)

onMounted(() => {
  const params = new URLSearchParams(window.location.search)

  // 分享链接访问上报（?ref=分享码）：服务端 IP+日去重后为分享者赠送 1 次无水印导出
  const refCode = params.get('ref')
  // 匿名访客（本浏览器无登录标记）跳过 /api/auth/me；?ref= 落地需要准确登录态，仍无条件查询
  void (refCode ? auth.refresh() : auth.bootstrap())
  if (refCode && /^[0-9a-f]{8}$/.test(refCode)) {
    void apiFetch('/api/share/visit', { method: 'POST', body: { code: refCode } }).catch(() => {})
    trackEvent({ event: 'share_landing', category: 'share' })
    shareWelcomeOpen.value = true
    // 邀请归属：留存邀请码，新用户注册时双方各赠专业版天数
    try {
      localStorage.setItem(INVITE_REF_KEY, refCode)
    } catch {
      // 忽略存储异常
    }
  }

  // 模板短码（?s=短码，微信扫码短链）：取回负载后走既有 #tpl= 导入流程
  const short = params.get(SHARE_SHORT_PARAM)

  if (refCode != null || short != null) {
    void clearLandingQuery(router)
  }

  // 访客地域统计（服务端 IP+日去重）：每浏览器每日只发一次，失败静默不影响使用
  try {
    const today = new Date().toISOString().slice(0, 10)
    if (localStorage.getItem('sm-pv') !== today) {
      localStorage.setItem('sm-pv', today)
      void apiFetch('/api/analytics/pv', {
        method: 'POST',
        body: { path: location.pathname },
      }).catch(() => {})
    }
  } catch {
    // 隐私模式等存储异常：跳过上报
  }

  if (short) {
    void fetchSharedPayloadDetailed(short).then((result) => {
      if (result.payload) {
        void router.replace({ path: '/studio', hash: `${SHARE_HASH_PREFIX}${result.payload}` })
      } else if (result.reason === 'not_found' || result.reason === 'invalid') {
        toast.warning(
          t('分享链接已过期或不存在'),
          t('短链接仅 {n} 天内有效，请让对方重新生成；你仍可直接使用全部内置模板').replace(
            '{n}',
            String(SHARE_SHORT_CODE_TTL_DAYS),
          ),
        )
      } else {
        toast.warning(
          t('分享模板暂时无法打开'),
          t('链接可能已过期或网络波动，请让对方重新生成；你仍可直接使用全部内置模板'),
        )
      }
    })
  }
})
</script>

<template>
  <div
    class="flex flex-col"
    :class="isStudioRoute ? 'h-dvh overflow-hidden print:h-auto print:overflow-visible' : 'min-h-screen'"
    :data-studio-route="isStudioRoute ? '' : undefined"
  >
    <a
      href="#main-content"
      class="sr-only rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      @click.prevent="focusMain"
    >
      {{ t('跳到主内容') }}
    </a>
    <AnnouncementBar />
    <AppHeader />
    <ShareWelcomeBanner :open="shareWelcomeOpen" @close="shareWelcomeOpen = false" />
    <!-- 官网页用 min-h-[60svh] 减少异步内容 CLS；工坊 App Shell 锁定 min-h-0 flex-1 overflow-hidden 实现 100dvh 沉浸工作区 -->
    <main
      id="main-content"
      tabindex="-1"
      class="flex-1 outline-none print:min-h-0 print:overflow-visible"
      :class="isStudioRoute ? 'min-h-0 overflow-hidden' : 'min-h-[60svh]'"
    >
      <RouterView />
    </main>
    <AppFooter v-if="!isStudioRoute" />
    <ToastHost />
    <LoadingOverlay />
    <FeedbackButton />
    <QuotaLimitDialog />
    <WeChatGuideOverlay />
  </div>
</template>
