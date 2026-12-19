<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, type Directive } from 'vue'

import LabelSheet from '@/components/label/LabelSheet.vue'
import TemplateThumb from '@/components/label/TemplateThumb.vue'
import { useElementSize } from '@/composables/useElementSize'
import { PAPER_COUNT, TEMPLATE_COUNT } from '@/data/templateMeta'
import { standardTemplate } from '@/data/templateStandard'
import type { DataRow, LabelTemplate } from '@/types/template'
import { localePath, t, useI18n } from '@/i18n'
import { makeDemoRows } from '@/utils/excel'
import { MM_TO_PX } from '@/utils/layout'
import { localizeTemplateForLocale } from '@/utils/templateLocale'

const { locale } = useI18n()

/** 滚动显现指令：进入视口时上浮淡入，value 为延迟毫秒（交错动画用） */
const revealObservers = new WeakMap<HTMLElement, IntersectionObserver>()
const vReveal: Directive<HTMLElement, number | undefined> = {
  mounted(el, binding) {
    // 已在首屏附近或用户偏好减少动效时立即显现，避免首屏/快速滚动出现大块白屏
    const rect = el.getBoundingClientRect()
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      rect.top < window.innerHeight + 160
    ) {
      return
    }
    el.classList.add('reveal-init')
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          window.setTimeout(() => el.classList.add('reveal-in'), binding.value ?? 0)
          io.disconnect()
          revealObservers.delete(el)
        }
      },
      { threshold: 0.01, rootMargin: '0px 0px 160px 0px' },
    )
    io.observe(el)
    revealObservers.set(el, io)
  },
  unmounted(el) {
    revealObservers.get(el)?.disconnect()
    revealObservers.delete(el)
  },
}

/** 首屏演示模板：英文站下固定小注（如「座位号 SEAT」）换为英文 */
const heroTemplate = computed(() => localizeTemplateForLocale(standardTemplate, locale.value))

/** 首屏 CTA 下方的场景入口已并入「快捷入口」chips（仅中文，见模板） */

const HERO_EN_NAMES = [
  'Emma Johnson', 'Liam Smith', 'Olivia Brown', 'Noah Davis', 'Ava Wilson', 'Mason Clark',
  'Sophia Lewis', 'Ethan Walker', 'Mia Hall', 'Lucas Young', 'Isabella King', 'Henry Wright',
  'Amelia Scott', 'Jack Green', 'Harper Adams', 'Leo Baker', 'Ella Nelson', 'Owen Carter',
  'Grace Mitchell', 'Ryan Perez', 'Chloe Roberts', 'Caleb Turner', 'Lily Phillips', 'Nathan Campbell',
]

/** 英文站首屏演示行：英文姓名与英文考场名，其余字段与中文演示一致 */
const heroRowsEn: DataRow[] = HERO_EN_NAMES.map((name, i) => ({
  姓名: name,
  考场: `Room ${Math.floor(i / 12) + 1}`,
  座位号: String((i % 12) + 1).padStart(2, '0'),
  准考证号: String(2026061001 + i),
}))

const heroRowsZh = makeDemoRows(24).rows
const heroRows = computed(() => (locale.value === 'en' ? heroRowsEn : heroRowsZh))

const HERO_MAPPING: Record<string, string> = {
  seatNo: '座位号',
  name: '姓名',
  room: '考场',
  examId: '准考证号',
}

// ---------- Hero 演示轮播：多品类模板自动轮换，悬停暂停 ----------
/** 幻灯结构：模板 + 数据行 + 字段→列映射 + 字段→固定值（模板内装饰文案） */
interface HeroSlide {
  tpl: LabelTemplate
  rows: DataRow[]
  map: Record<string, string>
  consts?: Record<string, string>
  name: string
  paper: string
  perPage: number
}

function slideGetText(slide: HeroSlide) {
  return (row: DataRow, fieldId: string): string => {
    const col = slide.map[fieldId]
    if (col) return row[col] ?? ''
    return slide.consts?.[fieldId] ?? ''
  }
}

function paperShort(tpl: LabelTemplate): string {
  const { paperWidth: w, paperHeight: h } = tpl.page
  const short = Math.min(w, h)
  const long = Math.max(w, h)
  if (Math.abs(short - 210) < 2 && Math.abs(long - 297) < 3) return 'A4'
  if (Math.abs(short - 148) < 2 && Math.abs(long - 210) < 3) return 'A5'
  if (Math.abs(short - 297) < 2 && Math.abs(long - 420) < 4) return 'A3'
  return `${w}×${h}`
}

/** 会议桌牌演示行：姓名 + 单位 + 职务三列（适配质感系列会议桌牌） */
const tentRows = computed<DataRow[]>(() => {
  const names = locale.value === 'en' ? HERO_EN_NAMES : heroRowsZh.map((r) => r['姓名']!)
  const orgs = locale.value === 'en' ? ['Pine Labs', 'Northstar Systems', 'BlueSky Health', 'Civic Institute'] : ['云杉科技', '明诚中学', '蓝天医院', '市图书馆']
  const titles = locale.value === 'en' ? ['Chief Architect', 'Managing Director', 'Principal Researcher', 'Design Lead'] : ['首席技术官', '战略总经理', '特邀报告人', '设计总监']
  return names.slice(0, 6).map((name, i) => ({
    姓名: name,
    单位: orgs[i % orgs.length]!,
    职务: titles[i % titles.length]!,
  }))
})

/** 婚宴席位卡演示行：姓名 + 桌号两列 */
const weddingRows = computed<DataRow[]>(() => {
  const names = locale.value === 'en' ? HERO_EN_NAMES : heroRowsZh.map((r) => r['姓名']!)
  return names.slice(0, 10).map((name, i) => ({
    姓名: name,
    桌号: locale.value === 'en' ? `Table ${(i % 6) + 1}` : `第 ${(i % 6) + 1} 桌`,
  }))
})

/** 固定资产标签演示行：名称 + 编号 + 部门，小标签满版更直观 */
const assetRows = computed<DataRow[]>(() => {
  const items = locale.value === 'en'
    ? ['Laser printer', 'Projector', 'Standing desk', 'Meeting display', 'File cabinet', 'Water dispenser']
    : ['激光打印机', '投影仪', '升降办公桌', '会议显示屏', '文件柜', '饮水机']
  const depts = locale.value === 'en' ? ['Admin', 'IT', 'Finance'] : ['行政部', '信息科', '财务部']
  return Array.from({ length: 18 }, (_, i) => ({
    资产名称: items[i % items.length]!,
    资产编号: `ZC-2026-${String(150 + i).padStart(4, '0')}`,
    使用部门: depts[i % depts.length]!,
  }))
})

function makeSlide(
  tpl: LabelTemplate,
  rows: DataRow[],
  map: Record<string, string>,
  consts?: Record<string, string>,
): HeroSlide {
  return {
    tpl,
    rows,
    map,
    consts,
    name: tpl.scenario ? t(tpl.scenario) : t(tpl.name),
    paper: paperShort(tpl),
    perPage: tpl.page.cols * tpl.page.rows,
  }
}

/** 轮播片：首张固定考场座签（SSR 即出），其余优先展示矢量质感系列代表作（峰会/婚礼/商务/森系/高对比考贴） */
const heroSlides = computed<HeroSlide[]>(() => {
  const slides: HeroSlide[] = [makeSlide(heroTemplate.value, heroRows.value, HERO_MAPPING)]
  const list = allTemplates.value
  if (!list) return slides
  const byId = (id: string) => list.find((tpl) => tpl.id === id)
  const extras: [LabelTemplate | undefined, DataRow[], Record<string, string>, Record<string, string>?][] = [
    [byId('deluxeConfAurora'), tentRows.value, { org: '单位', name: '姓名', title: '职务' }],
    [byId('deluxeWedFoil'), weddingRows.value, { name: '姓名', table: '桌号' }],
    [byId('deluxeConfLines'), tentRows.value, { org: '单位', name: '姓名', title: '职务' }],
    [byId('deluxeWedBotanic'), weddingRows.value, { name: '姓名', table: '桌号' }],
    [byId('deluxeExamFocus'), heroRows.value, { seatNo: '座位号', room: '考场', name: '姓名', examId: '准考证号' }],
    [byId('assetTag'), assetRows.value, { assetName: '资产名称', assetNo: '资产编号', dept: '使用部门' }],
  ]
  for (const [tpl, rows, map, consts] of extras) {
    if (tpl) slides.push(makeSlide(localizeTemplateForLocale(tpl, locale.value), rows, map, consts))
  }
  return slides
})

const heroSlideIdx = ref(0)
const heroHover = ref(false)
const activeSlideIdx = computed(() => Math.min(heroSlideIdx.value, heroSlides.value.length - 1))
const activeSlide = computed(() => heroSlides.value[activeSlideIdx.value]!)

const HERO_ROTATE_MS = 5000
let heroTimer: number | undefined

onMounted(() => {
  // 首屏先出固定幻灯；模板 chunk 延后拉取，避免阻塞 LCP，就绪后再开始轮播
  window.setTimeout(() => {
    void loadTemplates().then(() => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return
      heroTimer = window.setInterval(() => {
        if (!heroHover.value && !document.hidden && heroSlides.value.length > 1) {
          heroSlideIdx.value = (heroSlideIdx.value + 1) % heroSlides.value.length
        }
      }, HERO_ROTATE_MS)
    })
  }, 1200)
})

onBeforeUnmount(() => window.clearInterval(heroTimer))

// ---------- 模板展示：默认露出 5 款 + 「从空白新建」卡片，正好两排 ----------
// 模板定义体积较大，橱窗接近视口时才动态加载，首屏只需 standardTemplate 与计数
const SHOWCASE_COUNT = 5
const templatesExpanded = ref(false)
const allTemplates = shallowRef<LabelTemplate[] | null>(null)
let templatesRequested = false

async function loadTemplates() {
  if (templatesRequested) return
  templatesRequested = true
  allTemplates.value = (await import('@/data/defaultTemplates')).defaultTemplates
}

const templateLoaders = new WeakMap<HTMLElement, IntersectionObserver>()
/** 元素接近视口时触发模板橱窗数据加载 */
const vLoadTemplates: Directive<HTMLElement> = {
  mounted(el) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          templateLoaders.delete(el)
          void loadTemplates()
        }
      },
      // 不预扩边界：大屏高视口下模板区距首屏很近，预扩会让首屏就拉取模板 chunk
      { rootMargin: '0px' },
    )
    io.observe(el)
    templateLoaders.set(el, io)
  },
  unmounted(el) {
    templateLoaders.get(el)?.disconnect()
    templateLoaders.delete(el)
  },
}

/** 首页橱窗默认精选 5 款高质感跨场景模板（极光峰会 / 鎏金婚礼 / 建筑商务 / 森系席卡 / 高对比考贴），直展排印与矢量装帧水准 */
const FEATURED_SHOWCASE_IDS = [
  'deluxeConfAurora',
  'deluxeWedFoil',
  'deluxeConfLines',
  'deluxeWedBotanic',
  'deluxeExamFocus',
]

const shownTemplates = computed(() => {
  const list = allTemplates.value
  if (!list) return [localizeTemplateForLocale(standardTemplate, locale.value)]
  if (templatesExpanded.value) {
    return list.map((tpl) => localizeTemplateForLocale(tpl, locale.value))
  }
  const picked: LabelTemplate[] = []
  for (const id of FEATURED_SHOWCASE_IDS) {
    const found = list.find((tpl) => tpl.id === id)
    if (found) picked.push(found)
  }
  for (const tpl of list) {
    if (picked.length >= SHOWCASE_COUNT) break
    if (!picked.some((p) => p.id === tpl.id)) picked.push(tpl)
  }
  return picked.slice(0, SHOWCASE_COUNT).map((tpl) => localizeTemplateForLocale(tpl, locale.value))
})
const showcaseSkeletonCount = computed(() =>
  allTemplates.value ? 0 : SHOWCASE_COUNT - shownTemplates.value.length,
)
const hiddenTemplateCount = computed(() => Math.max(TEMPLATE_COUNT - SHOWCASE_COUNT, 0))

async function toggleTemplates() {
  await loadTemplates()
  templatesExpanded.value = !templatesExpanded.value
}

const heroPanel = ref<HTMLElement | null>(null)
const { width: heroPanelWidth } = useElementSize(heroPanel)

/** 预览容器内边距：给纸张投影留出渐隐空间，避免被 overflow 裁出生硬切边 */
const HERO_PAD_X = 16
const HERO_PAD_TOP = 16
const HERO_PAD_BOTTOM = 44

/** 面板实测宽度就绪前的估算值：max-w-md（448px）与视口余量取小，
 * 使首帧高度即接近终值，Hero 不产生布局偏移（CLS） */
const estimatedPanelWidth =
  typeof window === 'undefined' ? 448 : Math.min(448, window.innerWidth - 32)

/** 每张幻灯按自身纸宽计算缩放；容器高度取全部幻灯的最大值，轮播切换不产生高度跳变 */
function slideScale(tpl: LabelTemplate): number {
  const width = heroPanelWidth.value || estimatedPanelWidth
  return Math.min((width - HERO_PAD_X * 2) / (tpl.page.paperWidth * MM_TO_PX), 0.62)
}

const heroHeight = computed(() => {
  const heights = heroSlides.value.map(
    (s) => s.tpl.page.paperHeight * MM_TO_PX * slideScale(s.tpl),
  )
  return Math.max(...heights) + HERO_PAD_TOP + HERO_PAD_BOTTOM
})

const STEPS = computed(() => [
  {
    num: 1,
    title: t('选纸与模板'),
    desc: t('普通 A4 打印自裁，或选一种不干胶版型配专用模板'),
    icon: 'M4 5h7v7H4zM13 5h7v4h-7zM13 12h7v7h-7zM4 15h7v4H4z',
  },
  {
    num: 2,
    title: t('上传 Excel 名单'),
    desc: t('自动识别姓名、编号、考场、座位号等常见列'),
    icon: 'M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  },
  {
    num: 3,
    title: t('预览并打印'),
    desc: t('沿裁切线裁开粘贴，或不干胶撕下即贴；也可下载 PDF'),
    icon: 'M12 4v12m0 0 5-5m-5 5-5-5M4 20h16',
  },
])

const FEATURES = computed(() => [
  {
    title: t('数据本地处理'),
    desc: t('Excel 名单与照片全部在浏览器内解析，不发送到我们的服务器；只有账号、反馈、AI 设计等可选功能才产生服务端请求。'),
    icon: 'M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3zM9 12l2 2 4-4',
    featured: true,
    tone: 'emerald' as const,
  },
  {
    title: t('不干胶版型自动对版'),
    desc: t('{n} 种常见不干胶纸型一键选用：行列、边距、间距自动锁定并给出适配度评分，尺寸按毫米计算，横放竖放都能排，打印 100% 缩放不偏位。').replace(
      '{n}',
      String(PAPER_COUNT),
    ),
    icon: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    featured: true,
    tone: 'brand' as const,
  },
  {
    title: t('表头自动匹配'),
    desc: t('姓名、座位号、考号、部门、班级等常见表头自动匹配，不规范列名也可手动指定。'),
    icon: 'M4 7h9M4 12h16M4 17h12M19.5 5.5 17 8l-1.5-1.5',
    featured: false,
    tone: 'slate' as const,
  },
  {
    title: t('照片批量核验'),
    desc: t('照片文件名按姓名、学号或「姓名+学号」组合与所选列自动匹配，缺照片的人实时列出。'),
    icon: 'M4 5h16v14H4zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM20 15l-4.5-4.5L7 19',
    featured: false,
    tone: 'slate' as const,
  },
  {
    title: t('可视化模板设计器'),
    desc: t('拖拽调整字段位置与大小，按毫米设置尺寸，自定义模板可保存复用。'),
    icon: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z',
    featured: false,
    tone: 'slate' as const,
  },
  {
    title: t('开源字体在线选'),
    desc: t('内置思源黑体、霞鹜文楷、Inter 等中英文开源字体，选中即加载，可免费商用。'),
    icon: 'M5 20h14M7 16 12 4l5 12M8.8 12h6.4',
    featured: false,
    tone: 'slate' as const,
  },
])

const TRUST_STATS = computed(() => [
  { value: '100%', label: t('数据本地处理') },
  { value: locale.value === 'en' ? `${TEMPLATE_COUNT}` : `${TEMPLATE_COUNT} 款`, label: t('内置模板') },
  { value: '≤0.35mm', label: t('校准实测偏差') },
  { value: t('免费'), label: t('无需注册即用') },
])

const FAQS = computed(() => [
  {
    q: t('除了考场座签还能生成什么？'),
    a: `${TEMPLATE_COUNT} ${t('款内置模板覆盖考场桌贴、座位号贴、考号贴、门贴门牌、会议桌牌 / 桌签 / 台签 / 席卡、医院床头卡、政务窗口牌、餐饮外卖架、图书馆索书标、驿站货架、学生证、工作证、胸卡出入证等场景；纸张与设计器可再自定义，字段、尺寸与排版都可自由调整。')}`,
  },
  {
    q: t('Excel 应该怎么准备？'),
    a: t('第一行为表头，建议包含姓名、考场、座位号、准考证号、班级、学号、部门、工号等列。表头越规范，自动匹配越准确；也可以先下载示例文件参考。'),
  },
  {
    q: t('数据会上传到服务器吗？'),
    a: t('不会。本工具为纯前端应用，Excel 解析、照片匹配、PDF 生成全部在你的浏览器中完成，关掉页面即清空。'),
  },
  {
    q: t('照片模板怎么用？'),
    a: t('照片文件名与 Excel 中某一列的值一致、或包含该值即可，例如「张伟2023010101.jpg」用姓名列或学号列都能匹配。上传后工具会自动完成匹配并统计覆盖率。'),
  },
  {
    q: t('手上的不干胶标签纸可以直接打吗？'),
    a: t('可以。在工坊或纸型库选择对应型号，行列、边距与间距即按模切位自动对版，同一版型竖放横放都能排；纸型不在列表里时，可手动输入尺寸与行列完全自定义。'),
  },
  {
    q: t('最终输出是什么？'),
    a: t('一份按所选纸张排版的 PDF，可直接打印或调起浏览器打印（矢量输出，文字更锐利）。普通 A4 沿裁切线裁开使用；选不干胶版型则按模切位对版，打印后撕下即贴。'),
  },
])
</script>

<template>
  <div>
    <!-- Hero：温润印务纸底 + 建筑级排版张力 + 曜墨实体纸张展陈台 -->
    <section class="relative overflow-hidden border-b border-slate-900/[0.08] bg-paper">
      <div aria-hidden="true" class="pointer-events-none absolute inset-0">
        <div
          class="atelier-grid-paper absolute inset-0 opacity-80 [mask-image:radial-gradient(ellipse_78%_68%_at_50%_18%,black,transparent)]"
        ></div>
      </div>
      <div
        class="relative mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-8 sm:py-14 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:py-20"
      >
        <div class="min-w-0">
          <p
            class="inline-flex items-center gap-2 rounded-full border border-slate-900/[0.09] bg-white/90 px-3.5 py-1 text-xs font-medium text-slate-700 shadow-[0_1px_2px_rgba(14,16,21,0.05)] backdrop-blur-sm"
          >
            <span class="relative flex size-2" aria-hidden="true">
              <span class="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
              <span class="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
            </span>
            {{ t('免费 · 不用注册 · 无需安装') }}
          </p>
          <h1
            class="mt-4 text-[1.7rem] leading-[1.15] font-bold tracking-[-0.035em] text-[#111319] sm:mt-5 sm:text-[2.25rem] lg:text-[2.55rem] xl:text-[2.85rem]"
          >
            <template v-if="locale === 'en'">
              Excel in, print-ready{{ ' ' }}<br />
              <span class="text-brand-600 whitespace-nowrap">seating charts out</span>
            </template>
            <template v-else>
              上传 Excel 名单，导出<span class="whitespace-nowrap">可打印的</span><br />
              <span class="text-brand-600"><span class="whitespace-nowrap">座签</span> · <span class="whitespace-nowrap">桌牌席卡</span> · <span class="whitespace-nowrap">门贴证卡</span></span>
            </template>
          </h1>
          <p class="mt-4 max-w-lg text-[15px] leading-7 text-slate-600 sm:mt-5 sm:text-base sm:leading-[1.75]" data-testid="hero-steps">
            <template v-if="locale === 'en'">
              <span class="block">Paste a name list → pick paper and template → export print-ready pages.</span>
              <span class="block">{{ TEMPLATE_COUNT }} templates for plain A4 print-and-cut or {{ PAPER_COUNT }} die-cut adhesive sheets — peel and stick. Your list never leaves this device.</span>
            </template>
            <template v-else>
              <span class="block">把 Excel 名单粘进来 → 选好纸和模板 → 导出可打印页。</span>
              <span class="block">{{ TEMPLATE_COUNT }} 款模板覆盖座签、桌牌、门贴、证卡：普通 A4 打印沿裁切线自裁，或选 {{ PAPER_COUNT }} 种不干胶版型即打即贴；名单不出浏览器。</span>
            </template>
          </p>
          <div class="mt-6 flex flex-wrap gap-2.5 sm:mt-8 sm:gap-3">
            <RouterLink
              :to="localePath('/studio')"
              class="group btn btn-primary btn-lg w-full rounded-full sm:w-auto sm:px-7"
            >
              {{ t('开始生成标签') }}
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
            <RouterLink :to="localePath('/studio?demo=1')" class="btn btn-secondary btn-lg w-full rounded-full sm:w-auto sm:px-6">
              {{ t('用演示数据先试试') }}
            </RouterLink>
          </div>
          <!-- 快捷入口：窄屏/微信端收敛为单行横滑，释放垂直空间让实体纸张展台提前露面 -->
          <div
            v-if="locale !== 'en'"
            class="mt-5 flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs text-slate-600 scrollbar-none sm:mt-6 sm:flex-wrap sm:gap-2"
          >
            <span class="shrink-0 font-medium text-slate-400">{{ t('快捷入口：') }}</span>
            <RouterLink
              v-for="chip in [
                { text: '导入名单并排座', to: '/seating' },
                { text: '导入宾客并自动分桌', to: '/banquet' },
                { text: '台签在线制作', to: '/guides/desk-sign-online-maker' },
                { text: '席卡生成器', to: '/guides/place-card-generator-online' },
                { text: '考场桌贴', to: '/guides/exam-seat-label-batch-print' },
                { text: '批量座位背签', to: '/guides/seat-back-sticker-batch' },
                { text: '电子座签 800×480', to: '/guides/eink-800x480-desk-card' },
              ]"
              :key="chip.to"
              :to="chip.to"
              class="group inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-900/[0.08] bg-white/85 px-2.5 py-1 font-medium whitespace-nowrap text-slate-600 transition-colors hover:border-slate-900/25 hover:bg-white hover:text-[#111319]"
            >
              {{ t(chip.text) }}<svg
                class="size-3 text-slate-400 transition-colors group-hover:text-brand-600"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="m6 4 4 4-4 4" />
              </svg>
            </RouterLink>
          </div>
          <div class="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs font-medium text-slate-500 sm:mt-7">
            <span
              v-for="mark in [t('Excel 批量导入'), t('PDF / 直接打印'), 'A4 · A5 · A3', locale === 'en' ? `${PAPER_COUNT} adhesive layouts` : `${PAPER_COUNT} 种不干胶版型`]"
              :key="mark"
              class="flex items-center gap-1.5"
            >
              <svg
                class="size-3.5 text-[#111319]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {{ mark }}
            </span>
          </div>
        </div>

        <!-- 右侧曜墨精密印务展台：毫米刻度顶栏 + 暗底聚光承托实体纯白 A4 纸张，一秒建立专业创作工具气场 -->
        <div
          ref="heroPanel"
          class="obsidian-stage relative mx-auto w-full max-w-[29rem] min-w-0 overflow-hidden rounded-[22px] border border-white/10 p-1.5 shadow-[0_24px_60px_-20px_rgba(14,16,21,0.42),0_0_0_1px_rgba(14,16,21,0.08)]"
          @mouseenter="heroHover = true"
          @mouseleave="heroHover = false"
          @focusin="heroHover = true"
          @focusout="heroHover = false"
        >
          <!-- 顶部毫米精度标尺栏：用真实印务标尺语言替代传统 SaaS 装饰线 -->
          <div
            aria-hidden="true"
            class="atelier-ruler-dark flex h-7 items-center justify-between border-b border-white/[0.08] px-3.5 text-[10px] font-medium tracking-wider tabular-nums text-white/55"
          >
            <span class="flex items-center gap-1.5">
              <span class="size-1.5 rounded-full bg-brand-400"></span>
              <span>{{ activeSlide.tpl.page.paperWidth }} × {{ activeSlide.tpl.page.paperHeight }} mm</span>
            </span>
            <span class="font-mono text-[10px] text-white/45">
              {{ locale === 'en' ? '100% PRINT SCALE' : '100% 物理缩放' }}
            </span>
          </div>

          <div
            class="hero-sheet relative max-h-96 overflow-hidden rounded-b-2xl px-4 pt-4 mask-r-from-85% mask-b-from-72% sm:max-h-none sm:mask-b-from-100%"
            data-testid="hero-sheet"
            :style="{ height: `${heroHeight}px` }"
          >
            <div
              v-for="(slide, i) in heroSlides"
              :key="slide.tpl.id"
              class="absolute inset-x-4 top-4 transition-all duration-700 ease-out"
              :class="i === activeSlideIdx ? 'translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-8 scale-[0.985] opacity-0'"
              :aria-hidden="i !== activeSlideIdx"
            >
              <div class="relative w-fit origin-top-left" :style="{ transform: `scale(${slideScale(slide.tpl)})` }">
                <LabelSheet
                  :template="slide.tpl"
                  :rows="slide.rows"
                  :get-text="slideGetText(slide)"
                  show-cut-lines
                  screen
                />
              </div>
            </div>
          </div>

          <!-- 轮播圆点（左）：暗底毛玻璃悬浮胶囊，支持随时手动点切不同质感模板 -->
          <div class="absolute bottom-3.5 left-4 flex items-center gap-0 rounded-full border border-white/15 bg-[#0e1015]/80 px-1.5 py-0.5 shadow-float backdrop-blur-md" data-testid="hero-slide-nav">
            <button
              v-for="(slide, i) in heroSlides"
              :key="slide.tpl.id"
              type="button"
              class="relative flex cursor-pointer items-center justify-center p-1.5"
              :aria-label="slide.name"
              :aria-current="i === activeSlideIdx ? 'true' : undefined"
              @click="heroSlideIdx = i"
            >
              <span
                class="relative block h-1.5 rounded-full transition-all duration-300"
                :class="
                  i === activeSlideIdx
                    ? heroSlides.length > 1
                      ? 'w-6 bg-white/25'
                      : 'w-6 bg-white'
                    : 'w-1.5 bg-white/35 hover:bg-white/65'
                "
              >
                <span
                  v-if="i === activeSlideIdx && heroSlides.length > 1"
                  :key="activeSlideIdx"
                  class="absolute inset-0 overflow-hidden rounded-full"
                >
                  <span
                    class="hero-progress block h-full w-full origin-left rounded-full bg-white motion-reduce:hidden"
                    :class="{ '[animation-play-state:paused]': heroHover }"
                  ></span>
                </span>
              </span>
            </button>
          </div>
          <!-- 右下：当前模板名 + 纸型角标；角标 hover/聚焦时展开层向左滑出，覆盖模板名 -->
          <div class="absolute right-4 bottom-3.5 flex items-center">
            <span
              class="mr-1.5 max-w-40 truncate rounded-lg border border-white/12 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md"
              data-testid="hero-slide-name"
            >
              {{ activeSlide.name }}
            </span>
            <span
              class="group relative inline-flex cursor-default items-center rounded-lg border border-white/15 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur-md outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              tabindex="0"
              :aria-label="locale === 'en' ? `Actual ${activeSlide.paper} layout · ${activeSlide.perPage} labels per page` : `${activeSlide.paper} 实际排版效果 · ${activeSlide.perPage} 枚/页`"
              data-testid="hero-sheet-badge"
            >
              <span aria-hidden="true">{{ activeSlide.paper }}</span>
              <span
                class="pointer-events-none absolute right-0 top-0 flex h-full max-w-0 items-center overflow-hidden whitespace-nowrap rounded-lg bg-slate-900/95 opacity-0 transition-[max-width,opacity,padding] duration-300 group-hover:max-w-[17rem] group-hover:px-2.5 group-hover:opacity-100 group-focus-visible:max-w-[17rem] group-focus-visible:px-2.5 group-focus-visible:opacity-100"
                aria-hidden="true"
              >
                {{ locale === 'en' ? `${activeSlide.paper} · actual layout · ${activeSlide.perPage} labels per page` : `${activeSlide.paper} · 实际排版效果 · ${activeSlide.perPage} 枚/页` }}
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 精密数据指标带 -->
    <section class="border-b border-slate-900/[0.07] bg-white">
      <div class="mx-auto grid w-full max-w-6xl grid-cols-2 gap-x-4 gap-y-6 px-4 py-8 sm:grid-cols-4 sm:divide-x sm:divide-slate-900/[0.07] sm:py-9">
        <div
          v-for="(stat, i) in TRUST_STATS"
          :key="stat.label"
          v-reveal="i * 70"
          class="text-center"
        >
          <p class="text-2xl font-bold tracking-[-0.03em] tabular-nums text-[#111319] sm:text-[1.75rem]">
            {{ stat.value }}
          </p>
          <p class="mt-1 text-xs font-medium text-slate-500">{{ stat.label }}</p>
        </div>
      </div>
    </section>

    <!-- 流程步骤：编辑感编号索引条（01 / 02 / 03），告别传统彩色小图标盒 -->
    <section id="how" class="scroll-mt-16 border-b border-slate-900/[0.07] bg-paper">
      <div class="mx-auto grid w-full max-w-6xl gap-4 px-4 py-10 sm:grid-cols-3 sm:gap-6 sm:py-12">
        <div
          v-for="(step, i) in STEPS"
          :key="step.num"
          v-reveal="i * 90"
          class="group relative flex flex-col justify-between rounded-2xl border border-slate-900/[0.07] bg-white p-5 shadow-card transition-all duration-200 hover:border-slate-900/[0.15]"
        >
          <div class="flex items-center justify-between">
            <span class="inline-flex items-center rounded-full bg-[#111319] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
              0{{ step.num }}
            </span>
            <svg
              class="size-4.5 text-slate-400 transition-colors group-hover:text-brand-600"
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
          </div>
          <div class="mt-4">
            <p class="text-[15px] font-bold tracking-tight text-[#111319]">
              {{ step.title }}
            </p>
            <p class="mt-1.5 text-xs leading-5 text-pretty text-slate-500">{{ step.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 模板展示（美术馆展陈语言：左侧编辑标题 + 暖石托盘 + 精选高质感矢量装帧模板） -->
    <section
      id="templates"
      v-load-templates
      class="bg-white"
    >
      <div class="mx-auto w-full max-w-6xl scroll-mt-16 px-4 py-14 sm:py-20">
        <div v-reveal class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div class="max-w-2xl">
            <p class="section-eyebrow">Templates</p>
            <h2 class="section-heading">{{ t('选择适合你的模板') }}</h2>
            <p class="mt-3 text-sm leading-6 text-pretty text-slate-500 sm:text-[15px] sm:leading-7">
              <template v-if="locale === 'en'">
                {{ TEMPLATE_COUNT }} built-in templates cover seating charts, place cards, desk labels,
                name badges, door signs and more — including designs made for specific adhesive sheet
                layouts — or start from a blank canvas in the designer
              </template>
              <template v-else>
                {{ TEMPLATE_COUNT }} 套内置模板覆盖座位标签、考场桌贴、考号贴、桌牌、学生证 /
                工作证、胸卡出入证、门贴门牌等场景，含按不干胶版型设计的专用模板，也可以在设计器中从零开始
              </template>
            </p>
          </div>
          <RouterLink
            :to="localePath('/templates')"
            class="btn btn-secondary btn-md w-fit shrink-0 rounded-full"
          >
            {{ t('浏览模板库详情') }}
            <svg
              class="size-3.5"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 8h10m-4-4 4 4-4 4" />
            </svg>
          </RouterLink>
        </div>
        <div class="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <RouterLink
            v-for="(tpl, i) in shownTemplates"
            :key="tpl.id"
            v-reveal="(i % 3) * 80"
            :to="localePath(`/studio?template=${tpl.id}`)"
            class="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-900/[0.07] bg-white shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-slate-900/[0.16] hover:shadow-card-hover"
          >
            <div class="relative flex aspect-[16/10] items-center justify-center bg-stage px-6 py-5 sm:px-7 sm:py-6">
              <div class="w-full max-w-[15rem] transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.025]">
                <div class="rounded-[3px] bg-white shadow-paper">
                  <TemplateThumb :template="tpl" />
                </div>
              </div>
              <span
                class="pointer-events-none absolute top-3 right-3 rounded-md bg-white/85 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-slate-500 ring-1 ring-slate-900/[0.06] backdrop-blur-sm"
              >
                {{ tpl.label.width }}×{{ tpl.label.height }}mm
              </span>
            </div>
            <div class="flex flex-1 flex-col px-5 pt-4 pb-4.5">
              <div class="flex items-center justify-between gap-2">
                <h3 class="truncate text-[15px] font-bold tracking-tight text-[#111319] transition-colors group-hover:text-brand-600">
                  {{ t(tpl.name) }}
                </h3>
                <span
                  class="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-brand-600 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                >
                  {{ t('使用') }}
                  <svg
                    class="size-3.5"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M3 8h10m-4-4 4 4-4 4" />
                  </svg>
                </span>
              </div>
              <p class="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-500">{{ t(tpl.description) }}</p>
              <div class="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3.5 text-[11px] font-medium tabular-nums text-slate-500">
                <span v-if="tpl.scenario" class="rounded bg-paper px-1.5 py-0.5 text-slate-700">{{ t(tpl.scenario) }}</span>
                <span>{{ locale === 'en' ? `${tpl.page.cols * tpl.page.rows} / page` : `${tpl.page.cols * tpl.page.rows} 枚/页` }}</span>
              </div>
            </div>
          </RouterLink>

          <div
            v-for="n in showcaseSkeletonCount"
            :key="`showcase-skeleton-${n}`"
            class="min-h-64 animate-pulse rounded-2xl border border-slate-900/[0.07] bg-stage/70"
            aria-hidden="true"
          ></div>

          <RouterLink
            v-reveal="160"
            :to="localePath('/studio?design=new')"
            class="group atelier-grid-paper flex min-h-64 flex-col items-center justify-center gap-3.5 rounded-2xl border border-dashed border-slate-900/20 bg-paper p-6 text-center transition-all duration-200 hover:-translate-y-1 hover:border-[#111319] hover:bg-white hover:shadow-card-hover"
          >
            <span
              class="flex size-12 items-center justify-center rounded-2xl bg-[#111319] text-white shadow-card transition-transform duration-200 group-hover:scale-105"
            >
              <svg
                class="size-5.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <div>
              <h3 class="text-[15px] font-bold tracking-tight text-[#111319]">
                {{ t('从空白新建模板') }}
              </h3>
              <p class="mt-1.5 text-xs leading-5 text-slate-500">
                <template v-if="locale === 'en'">Open the visual designer and lay out fields freely{{ ' ' }}<br />with sizes and margins set in millimetres</template>
                <template v-else>打开可视化设计器，拖拽字段自由排版，<br />尺寸与边距按毫米自定义</template>
              </p>
            </div>
          </RouterLink>
        </div>

        <div v-if="hiddenTemplateCount > 0" class="mt-8 flex flex-wrap items-center justify-center gap-3 text-center">
          <button
            type="button"
            class="btn btn-secondary btn-md rounded-full"
            @click="toggleTemplates"
          >
            {{ templatesExpanded ? t('收起模板列表') : (locale === 'en' ? `Show more templates (${hiddenTemplateCount} more)` : `查看更多模板（还有 ${hiddenTemplateCount} 款）`) }}
            <svg
              class="size-3.5 transition-transform"
              :class="{ 'rotate-180': templatesExpanded }"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
        </div>
      </div>
    </section>

    <!-- 纸 × 模板：带定制物理纸型插画的双路径对比卡 -->
    <section id="papers" class="scroll-mt-16 border-y border-slate-900/[0.07] bg-paper">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="max-w-2xl">
          <p class="section-eyebrow">{{ locale === 'en' ? 'Paper × Template' : '纸 × 模板' }}</p>
          <h2 class="section-heading">{{ t('一份名单，两种贴法') }}</h2>
          <p class="mt-3 text-sm leading-6 text-pretty text-slate-500 sm:text-[15px] sm:leading-7">
            {{
              t('先决定用什么纸，再挑模板——两条路都从同一份 Excel 名单批量生成，排版都精确到毫米')
            }}
          </p>
        </div>
        <div class="mt-9 grid gap-6 md:grid-cols-2">
          <!-- 路径 A：普通 A4 纸 + 裁切线示意图 -->
          <div
            v-reveal
            class="group flex flex-col overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-white shadow-card transition-all duration-200 hover:shadow-card-hover"
          >
            <div aria-hidden="true" class="relative flex h-44 items-center justify-center border-b border-slate-900/[0.06] bg-stage px-6">
              <svg class="h-32 w-full max-w-[17rem] drop-shadow-[0_10px_20px_rgba(14,16,21,0.12)]" viewBox="0 0 260 128" fill="none">
                <rect x="28" y="8" width="204" height="112" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" />
                <!-- 裁切延长虚线 -->
                <g stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="3 3">
                  <line x1="20" y1="32" x2="240" y2="32" />
                  <line x1="20" y1="64" x2="240" y2="64" />
                  <line x1="20" y1="96" x2="240" y2="96" />
                  <line x1="96" y1="2" x2="96" y2="126" />
                  <line x1="164" y1="2" x2="164" y2="126" />
                </g>
                <!-- 3×2 标签格内容骨架 -->
                <g fill="#111319">
                  <rect x="44" y="42" width="32" height="5" rx="2" opacity="0.82" />
                  <rect x="44" y="51" width="20" height="3" rx="1.5" opacity="0.25" />
                  <rect x="112" y="42" width="34" height="5" rx="2" opacity="0.82" />
                  <rect x="112" y="51" width="22" height="3" rx="1.5" opacity="0.25" />
                  <rect x="180" y="42" width="30" height="5" rx="2" opacity="0.82" />
                  <rect x="180" y="51" width="20" height="3" rx="1.5" opacity="0.25" />
                  <rect x="44" y="74" width="30" height="5" rx="2" opacity="0.82" />
                  <rect x="44" y="83" width="22" height="3" rx="1.5" opacity="0.25" />
                  <rect x="112" y="74" width="32" height="5" rx="2" opacity="0.82" />
                  <rect x="112" y="83" width="18" height="3" rx="1.5" opacity="0.25" />
                  <rect x="180" y="74" width="34" height="5" rx="2" opacity="0.82" />
                  <rect x="180" y="83" width="20" height="3" rx="1.5" opacity="0.25" />
                </g>
                <!-- 裁切十字准星标记 -->
                <circle cx="96" cy="64" r="3.5" fill="#10b981" fill-opacity="0.18" stroke="#059669" stroke-width="1" />
                <path d="M96 58v12M90 64h12" stroke="#059669" stroke-width="0.9" />
              </svg>
            </div>
            <div class="flex flex-1 flex-col p-6">
              <div class="flex items-center justify-between gap-3">
                <h3 class="text-base font-bold tracking-tight text-[#111319]">
                  {{ t('普通 A4 纸 · 打印自裁') }}
                </h3>
                <span
                  class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
                >
                  {{ t('零额外耗材') }}
                </span>
              </div>
              <p class="mt-2.5 text-sm leading-6 text-pretty text-slate-600">
                {{
                  t('任意打印机加普通复印纸就能开始：导出页面自带裁切参考线，剪刀或裁纸刀裁开，胶带、图钉或插袋固定。适合门贴、公示、桌牌与席位卡。')
                }}
              </p>
              <div class="mt-4 flex flex-wrap gap-1.5">
                <span
                  v-for="chip in ['A4 · A5 · A3', t('裁切参考线'), t('横竖排版')]"
                  :key="chip"
                  class="rounded-md bg-paper px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                >
                  {{ chip }}
                </span>
              </div>
              <RouterLink
                :to="localePath('/studio')"
                class="group/link mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold text-[#111319] hover:text-brand-600"
              >
                {{ t('开始制作') }}
                <svg class="size-4 transition-transform group-hover/link:translate-x-0.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-4-4 4 4-4 4" /></svg>
              </RouterLink>
            </div>
          </div>

          <!-- 路径 B：A4 不干胶纸 + 模切卷角示意图 -->
          <div
            v-reveal="90"
            class="group flex flex-col overflow-hidden rounded-2xl border border-brand-500/25 bg-white shadow-card ring-1 ring-brand-500/10 transition-all duration-200 hover:shadow-card-hover"
          >
            <div aria-hidden="true" class="relative flex h-44 items-center justify-center border-b border-brand-500/12 bg-gradient-to-br from-[#edf2ff] via-[#f5f7ff] to-[#efeee9] px-6">
              <svg class="h-32 w-full max-w-[17rem] drop-shadow-[0_12px_24px_rgba(37,67,245,0.14)]" viewBox="0 0 260 128" fill="none">
                <!-- 不干胶硅油底纸 -->
                <rect x="28" y="8" width="204" height="112" rx="6" fill="#e2e8f0" stroke="#cbd5e1" stroke-width="1" />
                <!-- 4 枚模切圆角不干胶贴片 -->
                <rect x="38" y="18" width="88" height="42" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" />
                <rect x="134" y="18" width="88" height="42" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" />
                <rect x="38" y="68" width="88" height="42" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" />
                <!-- 右下角：正在撕起的模切贴片（露出底部浅蓝底纸 + 翻折高光角） -->
                <rect x="134" y="68" width="88" height="42" rx="6" fill="#dbeafe" stroke="#2543f5" stroke-width="1" stroke-dasharray="3 2" />
                <path d="M134 74a6 6 0 0 1 6-6h76a6 6 0 0 1 6 6v18l-18 18h-64a6 6 0 0 1-6-6V74Z" fill="#ffffff" stroke="#2543f5" stroke-width="1.25" />
                <path d="M204 110v-12a6 6 0 0 1 6-6h12l-18 18Z" fill="#bfd1ff" stroke="#2543f5" stroke-width="1" />
                <!-- 标签文字排印骨架 -->
                <g fill="#111319">
                  <rect x="50" y="31" width="44" height="5.5" rx="2.5" opacity="0.82" />
                  <rect x="50" y="42" width="28" height="3.5" rx="1.5" opacity="0.25" />
                  <rect x="146" y="31" width="48" height="5.5" rx="2.5" opacity="0.82" />
                  <rect x="146" y="42" width="30" height="3.5" rx="1.5" opacity="0.25" />
                  <rect x="50" y="81" width="40" height="5.5" rx="2.5" opacity="0.82" />
                  <rect x="50" y="92" width="26" height="3.5" rx="1.5" opacity="0.25" />
                </g>
                <rect x="146" y="81" width="42" height="5.5" rx="2.5" fill="#2543f5" />
                <rect x="146" y="92" width="26" height="3.5" rx="1.5" fill="#2543f5" opacity="0.35" />
              </svg>
            </div>
            <div class="flex flex-1 flex-col p-6">
              <div class="flex items-center justify-between gap-3">
                <h3 class="text-base font-bold tracking-tight text-[#111319]">
                  {{ t('A4 不干胶纸 · 即打即贴') }}
                </h3>
                <span
                  class="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700"
                >
                  {{ t('撕下即贴 · 免裁剪') }}
                </span>
              </div>
              <p class="mt-2.5 text-sm leading-6 text-pretty text-slate-600">
                {{
                  t('市面常见的 {n} 种不干胶版型全部收录：选型号即锁定行列、边距与间距，每种版型配专用模板，竖放横放都能排。打印后撕下即贴，不用裁剪。').replace(
                    '{n}',
                    String(PAPER_COUNT),
                  )
                }}
              </p>
              <div class="mt-4 flex flex-wrap gap-1.5">
                <span
                  v-for="chip in [t('版型自动对版'), t('专用模板'), t('横竖双排版'), t('同款纸型可购')]"
                  :key="chip"
                  class="rounded-md bg-brand-50/90 px-2.5 py-0.5 text-[11px] font-medium text-brand-700"
                >
                  {{ chip }}
                </span>
              </div>
              <RouterLink
                :to="localePath('/papers')"
                class="group/link mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold text-brand-600 hover:text-brand-700"
              >
                {{ t('浏览纸型库') }}
                <svg class="size-4 transition-transform group-hover/link:translate-x-0.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-4-4 4 4-4 4" /></svg>
              </RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 特性（非对称明暗对比 Bento：曜墨隐私主卡 + 精密对版白卡 + 4 项工程细节） -->
    <section id="features" class="scroll-mt-16 bg-white">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="max-w-2xl">
          <p class="section-eyebrow">Features</p>
          <h2 class="section-heading">{{ t('为批量制签和打印交付打磨的细节') }}</h2>
          <p class="mt-3 text-sm leading-6 text-pretty text-slate-500 sm:text-[15px] sm:leading-7">
            {{ t('名单解析、字段映射、裁切线与出血、批量导出——按考场与会场实际打印需求逐项打磨') }}
          </p>
        </div>
        <div class="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div
            v-for="(feature, i) in FEATURES"
            :key="feature.title"
            v-reveal="(i % 3) * 70"
            class="group relative flex flex-col overflow-hidden rounded-2xl border transition-all duration-200 hover:shadow-card-hover"
            :class="[
              feature.featured ? 'p-6 sm:p-7 lg:col-span-6' : 'p-5 lg:col-span-3',
              feature.tone === 'emerald'
                ? 'obsidian-stage border-white/10 text-white'
                : feature.tone === 'brand'
                  ? 'border-slate-900/[0.09] bg-paper hover:border-slate-900/20'
                  : 'border-slate-900/[0.07] bg-white hover:border-slate-900/[0.15]',
            ]"
          >
            <div class="flex items-center justify-between gap-2">
              <span
                class="flex size-10 items-center justify-center rounded-xl"
                :class="
                  feature.tone === 'emerald'
                    ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/30'
                    : feature.tone === 'brand'
                      ? 'bg-[#111319] text-white'
                      : 'bg-paper text-[#111319] ring-1 ring-slate-900/[0.06]'
                "
              >
                <svg
                  class="size-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path :d="feature.icon" />
                </svg>
              </span>
              <span
                v-if="feature.tone === 'emerald'"
                class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300"
              >
                <span class="size-1.5 rounded-full bg-emerald-400"></span>
                0 B UPLOADED
              </span>
              <span
                v-else-if="feature.tone === 'brand'"
                class="rounded-full border border-slate-900/[0.09] bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-slate-600"
              >
                ≤0.35 mm
              </span>
            </div>
            <h3
              class="mt-4 font-bold tracking-tight"
              :class="[
                feature.featured ? 'text-[17px]' : 'text-sm',
                feature.tone === 'emerald' ? 'text-white' : 'text-[#111319]',
              ]"
            >
              {{ feature.title }}
            </h3>
            <p
              class="mt-2 text-pretty"
              :class="[
                feature.featured ? 'text-sm leading-6' : 'text-xs leading-5',
                feature.tone === 'emerald' ? 'text-slate-300' : 'text-slate-600',
              ]"
            >
              {{ feature.desc }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- 隐私实测对比：全幅曜墨深色专场 + 模拟 F12 Network 面板（纯 div 行，严格保持 #privacy ul li === 6） -->
    <section id="privacy" class="obsidian-stage scroll-mt-16 border-y border-white/10 text-white">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="mx-auto max-w-2xl text-center">
          <p class="text-[11px] font-semibold tracking-[0.18em] text-emerald-400 uppercase">Privacy Proof</p>
          <h2 class="mt-2.5 text-[1.625rem] leading-[1.16] font-bold tracking-[-0.03em] text-white sm:text-[2.125rem] lg:text-[2.375rem]">
            {{ t('实测网络面板：名单零上传') }}
          </h2>
          <p class="mx-auto mt-3.5 max-w-2xl text-sm leading-6 text-pretty text-slate-400 sm:text-[15px] sm:leading-7">
            {{ t('在电脑上打开浏览器开发者工具（F12 → Network）就能自己验证：在 SeatMark 上传 Excel、生成、导出全程，没有任何一个携带名单数据的网络请求') }}
          </p>
        </div>

        <!-- 模拟 F12 Network 监控面板：将「本地零上传」视觉化呈现 -->
        <div
          v-reveal
          aria-hidden="true"
          class="mx-auto mt-8 max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-[#141720]/95 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.65)]"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-[11px]">
            <div class="flex items-center gap-2">
              <span class="flex items-center gap-1.5">
                <span class="size-2.5 rounded-full bg-white/20"></span>
                <span class="size-2.5 rounded-full bg-white/20"></span>
                <span class="size-2.5 rounded-full bg-white/20"></span>
              </span>
              <span class="ml-1 font-mono font-medium text-slate-300">DevTools · Network · Fetch/XHR</span>
            </div>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-emerald-300 ring-1 ring-emerald-400/25">
              <span class="size-1.5 rounded-full bg-emerald-400"></span>
              {{ locale === 'en' ? '0 requests · 0 B uploaded' : '0 次出网请求 · 0 B 上传' }}
            </span>
          </div>
          <div class="divide-y divide-white/[0.06] font-mono text-xs">
            <div class="grid grid-cols-[1.4fr_1fr_auto] gap-3 px-4 py-2 text-[10px] tracking-wider text-slate-500 uppercase">
              <span>{{ locale === 'en' ? 'Operation' : '操作环节' }}</span>
              <span>{{ locale === 'en' ? 'Runtime' : '执行位置' }}</span>
              <span class="text-right">{{ locale === 'en' ? 'Network' : '网络传输' }}</span>
            </div>
            <div class="grid grid-cols-[1.4fr_1fr_auto] items-center gap-3 px-4 py-2.5 text-slate-200">
              <span class="truncate">roster-2026.xlsx</span>
              <span class="truncate text-slate-400">Local JS · Memory</span>
              <span class="text-right font-semibold text-emerald-400">0 B</span>
            </div>
            <div class="grid grid-cols-[1.4fr_1fr_auto] items-center gap-3 px-4 py-2.5 text-slate-200">
              <span class="truncate">seatmark-a4-batch.pdf</span>
              <span class="truncate text-slate-400">Browser Canvas · Blob</span>
              <span class="text-right font-semibold text-emerald-400">0 B</span>
            </div>
          </div>
        </div>

        <div class="mt-6 grid gap-5 md:grid-cols-2">
          <div
            v-reveal
            class="rounded-2xl border border-emerald-400/30 bg-white/[0.04] p-6 backdrop-blur-sm"
          >
            <div class="flex items-center gap-2.5">
              <span
                class="flex size-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/25"
              >
                <svg
                  class="size-4.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M12 3 4 6v5c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-3z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <h3 class="text-sm font-bold text-white">{{ t('SeatMark：名单只在你的浏览器里') }}</h3>
            </div>
            <ul class="mt-4 space-y-2.5 text-xs leading-5 text-slate-300">
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Uploading a spreadsheet adds <strong class="text-white">zero network requests</strong>: parsing runs in local JS</template>
                  <template v-else>上传 Excel 后网络面板<strong class="text-white">零新增请求</strong>：解析由本地 JS 完成</template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Photos and PDF rendering also stay in local memory — <strong class="text-white">an already-open page keeps exporting if you go offline</strong></template>
                  <template v-else>照片、PDF 渲染同样在本地内存中进行，<strong class="text-white">已打开的页面断网后仍可继续导出</strong></template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">{{ t('名单只暂存在本标签页，关闭即清除；座位表草稿留在本机浏览器，可在隐私页随时清除') }}</span>
              </li>
            </ul>
          </div>
          <div v-reveal="120" class="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
            <div class="flex items-center gap-2.5">
              <span
                class="flex size-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/25"
              >
                <svg
                  class="size-4.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M17.5 19a4.5 4.5 0 1 0-.4-8.98 6 6 0 0 0-11.54 1.7A4 4 0 0 0 6 19h11.5z" />
                  <path d="M12 11v4M12 17.5h.01" />
                </svg>
              </span>
              <h3 class="text-sm font-bold text-white">{{ t('云端设计类工具：名单需先上云') }}</h3>
            </div>
            <ul class="mt-4 space-y-2.5 text-xs leading-5 text-slate-400">
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Bulk merge requires uploading your list — the network panel shows the <strong class="text-slate-200">whole sheet POSTed out</strong></template>
                  <template v-else>批量套数据需把名单上传到服务器，网络面板可见<strong class="text-slate-200">整表 POST 出网</strong></template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">{{ t('名单在对方服务器的留存时长、访问范围，用户无法自行验证') }}</span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">{{ t('含身份证号 / 照片的考生名单出网，可能触碰学校与单位的合规红线') }}</span>
              </li>
            </ul>
          </div>
        </div>
        <p v-reveal class="mt-7 text-center text-xs text-slate-400">
          {{ t('完整验证步骤见教程') }}
          <RouterLink
            to="/guides/roster-privacy-network-test"
            class="font-semibold text-brand-300 underline-offset-4 hover:text-white hover:underline"
          >
            {{ t('《实测网络面板：为什么名单类工具必须零上传》') }}
          </RouterLink>
        </p>
      </div>
    </section>

    <!-- FAQ：桌面端双栏编辑排版（左粘性导语 + 右极简细线手风琴），全文保留在 HTML 中利于 SEO 抓取 -->
    <section id="faq" class="bg-paper">
      <div class="mx-auto grid w-full max-w-6xl scroll-mt-16 gap-8 px-4 py-14 sm:py-20 lg:grid-cols-[0.38fr_0.62fr] lg:gap-12">
        <div v-reveal class="lg:sticky lg:top-24 lg:self-start">
          <p class="section-eyebrow">{{ locale === 'en' ? 'Help' : 'FAQ' }}</p>
          <h2 class="section-heading">{{ t('常见问题') }}</h2>
          <p class="mt-3 text-sm leading-6 text-pretty text-slate-500 sm:text-[15px] sm:leading-7">
            <template v-if="locale === 'en'">
              More how-tos in the
              <RouterLink :to="localePath('/guides')" class="font-semibold text-brand-600 hover:underline">guides</RouterLink>;
              commercial-use and free-plan details on the
              <RouterLink :to="localePath('/pricing')" class="font-semibold text-brand-600 hover:underline">pricing page</RouterLink>
            </template>
            <template v-else>
              更多制作与打印实战技巧见
              <RouterLink to="/guides" class="font-semibold text-brand-600 hover:underline">教程中心</RouterLink>，
              商用与免费说明见
              <RouterLink to="/pricing" class="font-semibold text-brand-600 hover:underline">定价页</RouterLink>
            </template>
          </p>
        </div>
        <div class="divide-y divide-slate-900/[0.08] overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-white shadow-card">
          <details
            v-for="(faq, i) in FAQS"
            :key="faq.q"
            :open="i < 2"
            class="group"
          >
            <summary class="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4.5 text-[15px] font-semibold text-[#111319] transition-colors hover:bg-paper/70 [&::-webkit-details-marker]:hidden">
              <span>{{ faq.q }}</span>
              <svg
                class="size-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m4 6 4 4 4-4" />
              </svg>
            </summary>
            <p class="px-6 pb-5 text-sm leading-6 text-slate-600">{{ faq.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <!-- 底部收口 CTA：带毫米刻度的曜墨建筑风行动卡片 -->
    <section class="bg-paper pb-14 sm:pb-20">
      <div class="mx-auto w-full max-w-6xl px-4">
        <div
          v-reveal
          class="obsidian-stage relative overflow-hidden rounded-[22px] border border-white/10 shadow-[0_24px_60px_-24px_rgba(14,16,21,0.5)]"
        >
          <div aria-hidden="true" class="atelier-ruler-dark h-4 border-b border-white/[0.07] opacity-80"></div>
          <div class="relative flex flex-col items-center justify-between gap-6 px-6 py-10 text-center sm:flex-row sm:px-11 sm:py-12 sm:text-left">
            <div>
              <h2 class="text-2xl font-bold tracking-[-0.03em] text-white sm:text-[1.75rem]">{{ t('开始生成你的标签') }}</h2>
              <p class="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                {{ t('选好纸、挑模板、传名单——普通 A4 自裁或不干胶即打即贴。不用注册，免费开始。') }}
              </p>
            </div>
            <RouterLink
              :to="localePath('/studio')"
              class="group btn btn-light btn-lg relative w-full shrink-0 rounded-full sm:w-auto sm:px-7"
            >
              {{ t('进入标签工坊') }}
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
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
