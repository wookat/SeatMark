<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import BrandMark from '@/components/ui/BrandMark.vue'
import { localePath, LOCALES, rememberLocale, stripLocalePrefix, t, useI18n, type Locale } from '@/i18n'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { locale } = useI18n()

/** 去掉 en- 前缀的路由名，zh/en 镜像路由共用高亮判断 */
const routeName = computed(() => String(route.name ?? '').replace(/^en-/, ''))

/** 语言菜单：每个 locale 对应本页在目标语言下的路径（zh 无前缀，en 带 /en） */
const langOpen = ref(false)
const langRef = ref<HTMLElement | null>(null)

function localeTarget(code: Locale): string {
  return code === 'en' ? localePath(route.path, 'en') : stripLocalePrefix(route.path)
}

function onPickLocale(code: Locale) {
  rememberLocale(code)
  langOpen.value = false
}

const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)

/** 「排座」场景下拉：教室座位表 / 宴会排桌 */
const seatingOpen = ref(false)
const seatingRef = ref<HTMLElement | null>(null)
const SEATING_LINKS = computed(() => [
  { to: '/seating', name: 'seating', label: t('教室座位表') },
  { to: '/banquet', name: 'banquet', label: t('宴会排桌') },
])
const seatingActive = computed(() => SEATING_LINKS.value.some((l) => l.name === routeName.value))
/** 悬停展开后的首次点击视为“钉住”而非关闭，避免鼠标用户点击即消失 */
const seatingByHover = ref(false)

function onSeatingEnter() {
  if (!seatingOpen.value) seatingByHover.value = true
  seatingOpen.value = true
}

function onSeatingLeave() {
  seatingOpen.value = false
  seatingByHover.value = false
}

function onSeatingClick() {
  if (seatingOpen.value && seatingByHover.value) {
    seatingByHover.value = false
    return
  }
  seatingOpen.value = !seatingOpen.value
}

/** 语言下拉：与「排座」一致的 悬停展开 / 点击钉住 语义 */
const langByHover = ref(false)

function onLangEnter() {
  if (!langOpen.value) langByHover.value = true
  langOpen.value = true
}

function onLangLeave() {
  langOpen.value = false
  langByHover.value = false
}

function onLangClick() {
  if (langOpen.value && langByHover.value) {
    langByHover.value = false
    return
  }
  langOpen.value = !langOpen.value
}

const avatarLetter = computed(() => (auth.user ? auth.user.email[0]!.toUpperCase() : ''))

/** <sm 汉堡抽屉：全部一级入口（桌面端内联导航不变） */
const drawerOpen = ref(false)
const drawerRef = ref<HTMLElement | null>(null)
const DRAWER_LINKS = computed(() => [
  { to: '/', name: 'home', label: t('首页') },
  { to: '/templates', name: 'templates', label: t('模板') },
  { to: '/papers', name: 'papers', label: t('不干胶纸型库') },
  { to: '/seating', name: 'seating', label: t('教室座位表') },
  { to: '/banquet', name: 'banquet', label: t('宴会排桌') },
  { to: '/guides', name: 'guides', label: t('教程') },
  { to: '/pricing', name: 'pricing', label: t('定价') },
  { to: '/about', name: 'about', label: t('关于') },
  { to: '/vs', name: 'vs-index', label: t('工具对比选型') },
])

function onDocClick(event: MouseEvent) {
  if (menuRef.value && !menuRef.value.contains(event.target as Node)) {
    menuOpen.value = false
  }
  if (seatingRef.value && !seatingRef.value.contains(event.target as Node)) {
    seatingOpen.value = false
  }
  if (drawerRef.value && !drawerRef.value.contains(event.target as Node)) {
    drawerOpen.value = false
  }
  if (langRef.value && !langRef.value.contains(event.target as Node)) {
    langOpen.value = false
  }
}

function onDocKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && drawerOpen.value) drawerOpen.value = false
}

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false
  },
)

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onDocKeydown)
})

async function onLogout() {
  menuOpen.value = false
  await auth.logout()
  if (routeName.value === 'account' || routeName.value === 'admin') {
    await router.push(localePath('/'))
  }
}

/** 落地页锚点导航已移除：与英文版顶栏保持一致（EN 站无页内锚点入口） */
</script>

<template>
  <header
    class="no-print sticky top-0 z-40 border-b border-slate-900/[0.08] backdrop-blur-xl"
    :class="routeName === 'studio' ? 'bg-white/95' : 'bg-[#f8f7f4]/88'"
  >
    <div
      class="mx-auto flex h-[var(--sm-header-h)] w-full items-center gap-2 sm:gap-3"
      :class="routeName === 'studio' ? 'max-w-none px-3 md:h-12' : 'max-w-6xl px-4'"
    >
      <RouterLink
        :to="localePath('/')"
        class="group flex shrink-0 items-center gap-2.5 max-md:min-h-11 max-md:min-w-11"
        :aria-label="t('返回首页')"
        data-testid="brand-link"
      >
        <BrandMark class="size-7.5 shrink-0 text-brand-600 transition-transform duration-150 group-hover:scale-[1.03] sm:size-8" />
        <span class="brand-wordmark text-[15px] font-bold tracking-tight whitespace-nowrap text-slate-900 sm:text-base">
          <template v-if="locale === 'en'"><span class="hidden max-md:inline lg:inline" data-testid="brand-wordmark-en">Seat<span class="text-brand-600">Mark</span></span></template>
          <template v-else><span class="brand-wordmark hidden md:inline">SeatMark </span><span class="text-brand-600">座签</span></template>
        </span>
      </RouterLink>

      <nav class="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
        <RouterLink
          :to="localePath('/')"
          class="btn btn-ghost btn-sm hidden sm:inline-flex"
          :class="{ 'bg-slate-900/[0.07] font-semibold text-[#111319]': routeName === 'home' }"
        >
          {{ t('首页') }}
        </RouterLink>
        <RouterLink
          :to="localePath('/templates')"
          class="btn btn-ghost btn-sm max-md:min-h-11 max-md:min-w-11 max-sm:px-1.5"
          :class="{
            'bg-slate-900/[0.07] font-semibold text-[#111319]':
              routeName === 'templates' || routeName === 'template-detail',
          }"
        >
          {{ t('模板') }}
        </RouterLink>
        <RouterLink
          :to="localePath('/papers')"
          class="btn btn-ghost btn-sm hidden md:inline-flex"
          :class="{
            'bg-slate-900/[0.07] font-semibold text-[#111319]':
              routeName === 'papers' || routeName === 'paper-detail',
          }"
        >
          {{ t('纸型') }}
        </RouterLink>
        <div
          ref="seatingRef"
          class="relative hidden sm:block"
          data-testid="nav-seating"
          @mouseenter="onSeatingEnter"
          @mouseleave="onSeatingLeave"
        >
          <button
            type="button"
            class="btn btn-ghost btn-sm whitespace-nowrap"
            :class="{ 'bg-slate-900/[0.07] font-semibold text-[#111319]': seatingActive || seatingOpen }"
            :aria-expanded="seatingOpen"
            aria-haspopup="true"
            @click.stop="onSeatingClick"
          >
            {{ t('排座') }}
            <svg class="size-3 transition-transform" :class="{ 'rotate-180': seatingOpen }" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
          <!-- 面板用外层容器 top-full + pt-1：视觉间距落在命中区内，按钮与面板间无 hover 死区 -->
          <div v-if="seatingOpen" class="absolute left-0 top-full z-50 w-48 pt-1.5">
            <div class="rounded-xl border border-slate-900/[0.08] bg-white p-1.5 shadow-float" role="menu">
              <RouterLink
                v-for="link in SEATING_LINKS"
                :key="link.to"
                :to="localePath(link.to)"
                class="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.04]"
                :class="{ 'bg-paper font-semibold text-[#111319]': routeName === link.name }"
                role="menuitem"
                @click="seatingOpen = false"
              >
                {{ link.label }}
              </RouterLink>
            </div>
          </div>
        </div>
        <RouterLink
          :to="localePath('/guides')"
          class="btn btn-ghost btn-sm hidden max-md:min-h-11 max-md:min-w-11 sm:inline-flex"
          :class="{
            'bg-slate-900/[0.07] font-semibold text-[#111319]':
              routeName === 'guides' || routeName === 'guide-article',
          }"
        >
          {{ t('教程') }}
        </RouterLink>
        <RouterLink
          :to="localePath('/pricing')"
          class="btn btn-ghost btn-sm hidden sm:inline-flex"
          :class="{ 'bg-slate-900/[0.07] font-semibold text-[#111319]': routeName === 'pricing' }"
        >
          {{ t('定价') }}
        </RouterLink>
        <RouterLink
          :to="localePath('/about')"
          class="btn btn-ghost btn-sm hidden lg:inline-flex"
          :class="{ 'bg-slate-900/[0.07] font-semibold text-[#111319]': routeName === 'about' }"
        >
          {{ t('关于') }}
        </RouterLink>
        <!-- 工坊页内：CTA 变为当前页标识（非链接，aria-current=page），避免自链自己 -->
        <span
          v-if="routeName === 'studio'"
          class="btn btn-sm btn-secondary pointer-events-none ml-1 rounded-full border-slate-900/15 bg-paper px-3 text-[#111319] max-sm:px-2"
          aria-current="page"
          data-testid="header-studio-current"
        >
          {{ locale === 'en' ? 'Studio' : t('标签工坊') }}
        </span>
        <RouterLink
          v-else
          :to="localePath('/studio')"
          class="ml-1 inline-flex shrink-0 items-center justify-center max-md:min-h-11"
        >
          <span class="btn btn-sm btn-primary rounded-full px-3.5 max-sm:px-3">
            <template v-if="locale === 'en'">
              <span class="sm:hidden">Start</span>
              <span class="hidden sm:inline">{{ t('开始制作') }}</span>
            </template>
            <template v-else>{{ t('开始制作') }}</template>
          </span>
        </RouterLink>

        <div
          ref="langRef"
          class="relative hidden sm:block"
          data-testid="nav-lang"
          @mouseenter="onLangEnter"
          @mouseleave="onLangLeave"
        >
          <button
            type="button"
            class="btn btn-ghost btn-sm whitespace-nowrap"
            :class="{ 'bg-slate-900/[0.05] text-brand-600': langOpen }"
            :aria-expanded="langOpen"
            aria-haspopup="true"
            :aria-label="t('选择语言')"
            :title="t('选择语言')"
            @click.stop="onLangClick"
          >
            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span class="hidden md:inline">{{ LOCALES.find((l) => l.code === locale)?.name }}</span>
            <svg class="size-3 transition-transform" :class="{ 'rotate-180': langOpen }" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
          <div v-if="langOpen" class="absolute right-0 top-full z-50 w-36 pt-1.5">
            <div
              class="rounded-xl border border-slate-900/[0.08] bg-white p-1.5 shadow-float"
              role="menu"
              :aria-label="t('语言')"
            >
              <RouterLink
                v-for="l in LOCALES"
                :key="l.code"
                :to="localeTarget(l.code)"
                class="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.04]"
                :class="{ 'bg-brand-50/70 text-brand-600': locale === l.code }"
                role="menuitem"
                :aria-current="locale === l.code ? 'true' : undefined"
                @click="onPickLocale(l.code)"
              >
                <span :lang="l.code">{{ l.name }}</span>
                <svg
                  v-if="locale === l.code"
                  class="size-3.5 text-brand-600"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m3.5 8.5 3 3 6-7" />
                </svg>
              </RouterLink>
            </div>
          </div>
        </div>

        <RouterLink
          v-if="!auth.user"
          :to="localePath('/account')"
          class="btn btn-ghost btn-sm hidden max-md:min-h-11 max-md:min-w-11 sm:inline-flex"
          :class="{ 'bg-slate-100 text-brand-600': routeName === 'account' }"
        >
          {{ t('登录') }}
        </RouterLink>
        <div v-else ref="menuRef" class="relative">
          <button
            type="button"
            class="group/avatar flex cursor-pointer items-center justify-center max-md:min-h-11 max-md:min-w-11"
            :aria-expanded="menuOpen"
            :aria-label="t('账号菜单')"
            @click.stop="menuOpen = !menuOpen"
          >
            <span
              class="flex size-8 items-center justify-center rounded-full bg-[#111319] text-sm font-bold text-white transition-colors group-hover/avatar:bg-brand-600"
            >
              {{ avatarLetter }}
            </span>
          </button>
          <Transition
            enter-active-class="transition duration-150"
            enter-from-class="opacity-0 -translate-y-1"
            leave-active-class="transition duration-100"
            leave-to-class="opacity-0"
          >
            <div
              v-if="menuOpen"
              class="absolute right-0 top-10 z-50 w-56 rounded-xl border border-slate-900/[0.08] bg-white p-1.5 shadow-float"
            >
              <div class="border-b border-slate-100 px-3 py-2">
                <p class="truncate text-sm font-semibold text-slate-900">{{ auth.user.email }}</p>
                <p class="mt-0.5 inline-flex items-center gap-1 rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700">
                  <svg class="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="m12 2 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 15.4 6.8 18.2l1-5.9L3.5 8.2l5.9-.9L12 2z" />
                  </svg>
                  {{ auth.user.pro?.active ? t('专业版会员') : t('免费版') }}
                </p>
              </div>
              <RouterLink
                :to="localePath('/account')"
                class="mt-1 block rounded px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                @click="menuOpen = false"
              >
                {{ t('个人中心') }}
              </RouterLink>
              <RouterLink
                v-if="auth.user.isAdmin"
                to="/admin"
                class="block rounded px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                @click="menuOpen = false"
              >
                {{ t('管理后台') }}
              </RouterLink>
              <button
                type="button"
                class="block w-full cursor-pointer rounded px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                @click="onLogout"
              >
                {{ t('退出登录') }}
              </button>
            </div>
          </Transition>
        </div>

        <div ref="drawerRef" class="sm:hidden" data-testid="nav-drawer">
          <button
            type="button"
            class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100"
            :class="{ 'bg-slate-100 text-brand-600': drawerOpen }"
            :aria-label="drawerOpen ? t('关闭菜单') : t('打开菜单')"
            :aria-expanded="drawerOpen"
            aria-controls="mobile-nav-drawer"
            data-testid="nav-drawer-toggle"
            @click.stop="drawerOpen = !drawerOpen"
          >
            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <template v-if="drawerOpen"><path d="m6 6 12 12M18 6 6 18" /></template>
              <template v-else><path d="M4 7h16M4 12h16M4 17h16" /></template>
            </svg>
          </button>
          <Transition
            enter-active-class="transition duration-150"
            enter-from-class="opacity-0 -translate-y-1"
            leave-active-class="transition duration-100"
            leave-to-class="opacity-0"
          >
            <nav
              v-if="drawerOpen"
              id="mobile-nav-drawer"
              class="absolute inset-x-0 top-[var(--sm-header-h)] z-50 max-h-[calc(100dvh-var(--sm-header-h))] overflow-y-auto border-b border-slate-900/[0.08] bg-white/98 px-3 py-2 shadow-float backdrop-blur-md"
              :aria-label="t('站点导航')"
            >
              <RouterLink
                v-for="link in DRAWER_LINKS"
                :key="link.to"
                :to="localePath(link.to)"
                class="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                :class="{ 'bg-slate-50 text-brand-600': routeName === link.name }"
                @click="drawerOpen = false"
              >
                {{ link.label }}
              </RouterLink>
              <div class="my-1.5 border-t border-slate-100" />
              <RouterLink
                :to="localePath('/account')"
                class="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                :class="{ 'bg-slate-50 text-brand-600': routeName === 'account' }"
                data-testid="nav-drawer-account"
                @click="drawerOpen = false"
              >
                {{ auth.user ? t('个人中心') : t('登录') }}
              </RouterLink>
              <div data-testid="nav-drawer-locale">
                <p class="px-3 pb-1 pt-2 text-[11px] font-semibold text-slate-400">{{ t('语言') }}</p>
                <RouterLink
                  v-for="l in LOCALES"
                  :key="l.code"
                  :to="localeTarget(l.code)"
                  class="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                  :class="{ 'bg-slate-50 text-brand-600': locale === l.code }"
                  @click="onPickLocale(l.code); drawerOpen = false"
                >
                  <span :lang="l.code">{{ l.name }}</span>
                  <svg
                    v-if="locale === l.code"
                    class="size-3.5 text-brand-600"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m3.5 8.5 3 3 6-7" />
                  </svg>
                </RouterLink>
              </div>
            </nav>
          </Transition>
        </div>
      </nav>
    </div>
  </header>
</template>
