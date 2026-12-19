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

/** 会议桌牌演示行：姓名 + 单位两列 */
const tentRows = computed<DataRow[]>(() => {
  const names = locale.value === 'en' ? HERO_EN_NAMES : heroRowsZh.map((r) => r['姓名']!)
  const orgs = locale.value === 'en'
    ? ['Pine Labs', 'Springfield High', 'BlueSky Health', 'City Library']
    : ['云杉科技', '明诚中学', '蓝天医院', '市图书馆']
  return names.slice(0, 8).map((name, i) => ({ 姓名: name, 单位: orgs[i % orgs.length]! }))
})

/** 婚宴席位卡演示行：姓名 + 桌号两列 */
const weddingRows = computed<DataRow[]>(() => {
  const names = locale.value === 'en' ? HERO_EN_NAMES : heroRowsZh.map((r) => r['姓名']!)
  return names.slice(0, 10).map((name, i) => ({
    姓名: name,
    桌号: locale.value === 'en' ? `Table ${(i % 6) + 1}` : `${(i % 6) + 1} 号桌`,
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

/** 轮播片：首张固定考场座签（SSR 即出），其余三品在模板 chunk 就绪后追加 */
const heroSlides = computed<HeroSlide[]>(() => {
  const slides: HeroSlide[] = [makeSlide(heroTemplate.value, heroRows.value, HERO_MAPPING)]
  const list = allTemplates.value
  if (!list) return slides
  const byId = (id: string) => list.find((tpl) => tpl.id === id)
  const extras: [LabelTemplate | undefined, DataRow[], Record<string, string>, Record<string, string>?][] = [
    [byId('meetingTent'), tentRows.value, { org: '单位', name: '姓名' }, { welcome: locale.value === 'en' ? 'WELCOME' : '欢迎莅临指导' }],
    [byId('lectureGuest'), tentRows.value, { name: '姓名', org: '单位' }, { caption: locale.value === 'en' ? 'GUEST SPEAKER' : '主讲嘉宾', title: locale.value === 'en' ? 'Professor' : '教授 · 博士生导师' }],
    [byId('assetTag'), assetRows.value, { assetName: '资产名称', assetNo: '资产编号', dept: '使用部门' }],
    [byId('weddingPlace'), weddingRows.value, { name: '姓名', tableNo: '桌号' }, { greeting: locale.value === 'en' ? 'Welcome' : '诚邀' }],
    [byId('examDoor'), [{}], {}, {
      caption: locale.value === 'en' ? 'EXAM ROOM' : '考场',
      room: locale.value === 'en' ? 'Room 12' : '第 12 考场',
      idRange: locale.value === 'en' ? 'Nos. 2026061001–2026061030' : '准考证号 2026061001–2026061030',
      floorNote: locale.value === 'en' ? 'Teaching Building · 3F' : '教学楼 3 层',
      silenceNote: locale.value === 'en' ? 'Quiet please' : '保持安静 · 禁止喧哗',
    }],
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

/** 交互场景切换器元数据（首帧即渲染 6 项，避免异步加载模板 chunk 导致布局跳变） */
const HERO_SCENES = computed(() => [
  { id: 'standard', label: locale.value === 'en' ? 'Exam seats' : '考场座签', sub: locale.value === 'en' ? '24 / sheet' : '24 枚/页' },
  { id: 'meetingTent', label: locale.value === 'en' ? 'Meeting tents' : '会议桌牌', sub: locale.value === 'en' ? '2 / sheet' : '2 枚/页' },
  { id: 'lectureGuest', label: locale.value === 'en' ? 'Guest cards' : '嘉宾台签', sub: locale.value === 'en' ? '2 / sheet' : '2 枚/页' },
  { id: 'assetTag', label: locale.value === 'en' ? 'Asset tags' : '固定资产', sub: locale.value === 'en' ? '30 / sheet' : '30 枚/页' },
  { id: 'weddingPlace', label: locale.value === 'en' ? 'Wedding cards' : '婚宴席卡', sub: locale.value === 'en' ? '10 / sheet' : '10 枚/页' },
  { id: 'examDoor', label: locale.value === 'en' ? 'Door signs' : '考场门贴', sub: locale.value === 'en' ? '1 / sheet' : '整页 A4' },
])

/** 随当前选中场景实时同步的 Excel 源数据微浮片（直观展示 Excel 名单 → 实体纸张映射） */
const activeExcelPreview = computed(() => {
  const slide = activeSlide.value
  const id = slide.tpl.id
  if (id === 'meetingTent' || id === 'lectureGuest') {
    const rows = slide.rows.slice(0, 2).map((r) => [r['姓名'] ?? '', r['单位'] ?? ''])
    return {
      cols: locale.value === 'en' ? ['Name', 'Org'] : ['姓名', '单位'],
      rows,
    }
  }
  if (id === 'assetTag') {
    const rows = slide.rows.slice(0, 2).map((r) => [r['资产名称'] ?? '', r['资产编号'] ?? ''])
    return {
      cols: locale.value === 'en' ? ['Asset', 'Code'] : ['资产名称', '资产编号'],
      rows,
    }
  }
  if (id === 'weddingPlace') {
    const rows = slide.rows.slice(0, 2).map((r) => [r['姓名'] ?? '', r['桌号'] ?? ''])
    return {
      cols: locale.value === 'en' ? ['Guest', 'Table'] : ['姓名', '桌号'],
      rows,
    }
  }
  if (id === 'examDoor') {
    return {
      cols: locale.value === 'en' ? ['Room', 'Floor'] : ['考场', '位置'],
      rows: [
        [slide.consts?.room ?? 'Room 12', slide.consts?.floorNote ?? '3F'],
      ],
    }
  }
  const rows = slide.rows.slice(0, 2).map((r) => [r['座位号'] ?? '', r['姓名'] ?? '', r['考场'] ?? ''])
  return {
    cols: locale.value === 'en' ? ['Seat', 'Name', 'Room'] : ['座位号', '姓名', '考场'],
    rows,
  }
})

const HERO_ROTATE_MS = 5000
let heroTimer: number | undefined

function startHeroRotate() {
  window.clearInterval(heroTimer)
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return
  heroTimer = window.setInterval(() => {
    if (!heroHover.value && !document.hidden && heroSlides.value.length > 1) {
      heroSlideIdx.value = (heroSlideIdx.value + 1) % heroSlides.value.length
    }
  }, HERO_ROTATE_MS)
}

async function selectHeroScene(index: number) {
  if (!allTemplates.value && index > 0) {
    await loadTemplates()
  }
  heroSlideIdx.value = Math.min(index, heroSlides.value.length - 1)
  startHeroRotate()
}

onMounted(() => {
  // 首屏先出固定幻灯；模板 chunk 在首帧绘制后尽早静默预取，避免滚到橱窗出现空白灰框
  window.setTimeout(() => {
    void loadTemplates().then(() => startHeroRotate())
  }, 300)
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
      // 提前 420px 触发，用户刚向下滚动时模板已就绪，消除空白骨架停留
      { rootMargin: '420px 0px' },
    )
    io.observe(el)
    templateLoaders.set(el, io)
  },
  unmounted(el) {
    templateLoaders.get(el)?.disconnect()
    templateLoaders.delete(el)
  },
}

/** 首页橱窗默认精选 5 款跨场景代表模板（考场 / 会议 / 婚宴 / 证卡 / 资产），直观展现覆盖广度与排印质感 */
const FEATURED_SHOWCASE_IDS = ['standard', 'meetingTent', 'weddingPlace', 'studentCard', 'assetTag']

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

/** 预览容器内边距：无外框舞台，给实体纸张柔和投影留出自然呼吸边距 */
const HERO_PAD_X = 16
const HERO_PAD_TOP = 10
const HERO_PAD_BOTTOM = 22

/** 面板实测宽度就绪前的估算值：max-w-[27.5rem]（440px）与视口余量取小，
 * 使首帧高度即接近终值，Hero 不产生布局偏移（CLS） */
const estimatedPanelWidth =
  typeof window === 'undefined' ? 440 : Math.min(440, window.innerWidth - 32)

/** 每张幻灯按自身纸宽计算缩放；容器高度取全部幻灯的最大值，轮播切换不产生高度跳变 */
function slideScale(tpl: LabelTemplate): number {
  const width = heroPanelWidth.value || estimatedPanelWidth
  return Math.min((width - HERO_PAD_X * 2) / (tpl.page.paperWidth * MM_TO_PX), 0.62)
}

const heroPaperHeight = computed(() => {
  const heights = heroSlides.value.map(
    (s) => s.tpl.page.paperHeight * MM_TO_PX * slideScale(s.tpl),
  )
  return Math.max(...heights)
})

const heroHeight = computed(() => heroPaperHeight.value + HERO_PAD_TOP + HERO_PAD_BOTTOM)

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
    <!-- Hero：交互联动不对称双栏 · 左侧充实有层次，右侧彻底去外框让真实 A4 纸张自然悬浮 -->
    <section class="relative overflow-hidden border-b border-[color:var(--border-hairline)] bg-white">
      <div aria-hidden="true" class="pointer-events-none absolute inset-0">
        <div
          class="absolute inset-0 bg-[radial-gradient(640px_440px_at_76%_44%,rgba(37,99,235,0.065),rgba(219,234,254,0.32)_46%,transparent_74%),radial-gradient(480px_280px_at_10%_0%,rgba(239,246,255,0.8),transparent_70%)]"
        ></div>
      </div>
      <div
        class="relative mx-auto grid w-full max-w-6xl items-center gap-6 px-4 pt-6 pb-8 sm:gap-10 sm:py-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14 lg:py-14"
      >
        <!-- 左栏：定位 + 主标 + 价值说明 + 双按钮 + 6 大场景实时切换器 + 配套工具 -->
        <div class="min-w-0">
          <p
            class="inline-flex items-center gap-2 rounded-full border border-brand-200/75 bg-brand-50/65 px-3 py-1 text-[11px] font-semibold tracking-wide text-brand-700"
          >
            <span class="size-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
            {{ t('免费 · 不用注册 · 无需安装') }}
          </p>
          <h1
            class="mt-3.5 text-[1.72rem] leading-[1.15] font-bold tracking-[-0.03em] text-slate-900 sm:mt-4 sm:text-4xl lg:text-[2.7rem] xl:text-[3rem]"
          >
            <template v-if="locale === 'en'">
              Excel in, print-ready{{ ' ' }}<br />
              <span class="text-brand-600 whitespace-nowrap">seating charts out</span>
            </template>
            <template v-else>
              <span class="block">上传 Excel，批量打印</span>
              <span class="mt-1 block text-brand-600">座签 · 桌牌 · 席卡证卡</span>
            </template>
          </h1>
          <p class="mt-3 max-w-xl text-[14px] leading-6 text-pretty sm:mt-4 sm:text-[15px] sm:leading-7" data-testid="hero-steps">
            <template v-if="locale === 'en'">
              <span class="block font-medium text-slate-700">Paste a name list → pick paper and template → export print-ready pages.</span>
              <span class="mt-1 block text-slate-500">{{ TEMPLATE_COUNT }} templates for plain A4 print-and-cut or {{ PAPER_COUNT }} die-cut adhesive sheets — peel and stick. Your list never leaves this device.</span>
            </template>
            <template v-else>
              <span class="block font-medium text-slate-700">粘入名单，选纸与模板，直接导出可打印 PDF。</span>
              <span class="mt-1 block text-slate-500">{{ TEMPLATE_COUNT }} 款毫米级模板，普通 A4 沿线自裁或 {{ PAPER_COUNT }} 种不干胶对版，名单不出浏览器。</span>
            </template>
          </p>
          <div
            class="mt-5 sm:mt-6 sm:flex sm:flex-wrap sm:items-center sm:gap-3"
            :class="locale === 'en' ? 'flex flex-col gap-2.5' : 'grid grid-cols-2 gap-2.5'"
          >
            <RouterLink
              :to="localePath('/studio')"
              class="group btn btn-primary btn-lg px-3.5 text-sm whitespace-nowrap sm:w-auto sm:px-6 sm:text-[15px]"
              :class="locale === 'en' ? 'w-full' : ''"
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
            <RouterLink
              :to="localePath('/studio?demo=1')"
              class="btn btn-secondary btn-lg px-3.5 text-sm whitespace-nowrap sm:w-auto sm:px-6 sm:text-[15px]"
              :class="locale === 'en' ? 'w-full' : ''"
            >
              {{ t('用演示数据先试试') }}
            </RouterLink>
          </div>

          <!-- 交互场景切换器：左右因果联动核心，点击即时切换右侧无框实物 A4 成品 -->
          <div class="mt-5 border-t border-[color:var(--border-hairline)] pt-4 sm:mt-7 sm:pt-5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-500">
                <template v-if="locale === 'en'">Preview live print samples</template>
                <template v-else>点选场景，实时看排版成品</template>
              </span>
              <RouterLink
                :to="localePath(`/studio?template=${activeSlide.tpl.id}`)"
                class="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-700"
              >
                <template v-if="locale === 'en'">Open this template</template>
                <template v-else>用此模板开始</template>
                <svg class="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 8h10m-4-4 4 4-4 4" />
                </svg>
              </RouterLink>
            </div>
            <div
              class="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none max-sm:mask-r-from-90% sm:grid sm:grid-cols-3 sm:gap-2 sm:overflow-visible sm:pb-0"
              data-testid="hero-slide-nav"
              @mouseenter="heroHover = true"
              @mouseleave="heroHover = false"
            >
              <button
                v-for="(scene, i) in HERO_SCENES"
                :key="scene.id"
                type="button"
                class="relative flex shrink-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors sm:flex-col sm:items-start sm:gap-0.5 sm:px-3 sm:py-2"
                :class="
                  i === activeSlideIdx
                    ? 'border-brand-500/80 bg-brand-50/75 text-brand-700'
                    : 'border-[color:var(--border-subtle)] bg-white text-slate-600 hover:border-[color:var(--border-control-hover)] hover:bg-slate-50 hover:text-slate-900'
                "
                :aria-label="heroSlides[i]?.name ?? scene.label"
                :aria-current="i === activeSlideIdx ? 'true' : undefined"
                @click="selectHeroScene(i)"
              >
                <span class="text-xs font-semibold whitespace-nowrap">{{ scene.label }}</span>
                <span
                  class="hidden text-[11px] font-medium tabular-nums sm:block"
                  :class="i === activeSlideIdx ? 'text-brand-600/80' : 'text-slate-400'"
                >
                  {{ scene.sub }}
                </span>
                <!-- 激活态底部极细进度线：与自动轮播同步，悬停暂停 -->
                <span
                  v-if="i === activeSlideIdx && heroSlides.length > 1"
                  :key="activeSlideIdx"
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-brand-200/70"
                >
                  <span
                    class="hero-progress block h-full w-full origin-left bg-brand-600 motion-reduce:hidden"
                    :class="{ '[animation-play-state:paused]': heroHover }"
                  ></span>
                </span>
              </button>
            </div>

            <!-- 桌面端配套排座与纸型入口：结构化呈现产品矩阵，不散乱也不空洞 -->
            <div
              v-if="locale !== 'en'"
              class="mt-4 hidden flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 lg:flex"
            >
              <span class="font-medium text-slate-400">配套工具：</span>
              <RouterLink to="/seating" class="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-brand-600">
                教室排座表
                <span aria-hidden="true" class="text-slate-300">→</span>
              </RouterLink>
              <RouterLink to="/banquet" class="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-brand-600">
                宴会自动分桌
                <span aria-hidden="true" class="text-slate-300">→</span>
              </RouterLink>
              <RouterLink to="/papers" class="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-brand-600">
                {{ PAPER_COUNT }} 种不干胶纸型库
                <span aria-hidden="true" class="text-slate-300">→</span>
              </RouterLink>
            </div>
          </div>
        </div>

        <!-- 右栏：彻底无外框的实体纸张舞台（微露底层叠纸 + 真实 A4 悬浮 + 实时同步 Excel 微浮片） -->
        <div
          ref="heroPanel"
          class="relative mx-auto w-full max-w-[27.5rem] min-w-0"
          @mouseenter="heroHover = true"
          @mouseleave="heroHover = false"
          @focusin="heroHover = true"
          @focusout="heroHover = false"
        >
          <!-- 背景柔和冷调景深光晕（无边框、无塑料盒子） -->
          <div
            aria-hidden="true"
            class="pointer-events-none absolute -inset-x-6 inset-y-4 rounded-full bg-[radial-gradient(closest-side,rgba(37,99,235,0.09),rgba(219,234,254,0.34)_52%,transparent)] blur-xl"
          ></div>

          <!-- 底层微错位第二张纸：营造真实「一叠打印纸」的物理纵深 -->
          <div
            aria-hidden="true"
            class="pointer-events-none absolute inset-x-4 top-2.5 hidden rounded-[3px] border border-slate-200/90 bg-white/95 shadow-card sm:block sm:translate-x-2 sm:translate-y-2 sm:rotate-[1.5deg]"
            :style="{ height: `${heroPaperHeight}px` }"
          ></div>

          <!-- 前景真实 A4 纸张（直接无框悬浮，保留右缘与移动端底缘渐隐） -->
          <div
            class="hero-sheet relative max-h-96 overflow-hidden px-4 pt-2.5 mask-r-from-85% mask-b-from-72% sm:max-h-none sm:mask-b-from-100%"
            data-testid="hero-sheet"
            :style="{ height: `${heroHeight}px` }"
          >
            <div
              v-for="(slide, i) in heroSlides"
              :key="slide.tpl.id"
              class="absolute inset-x-4 top-2.5 transition-all duration-500 ease-out"
              :class="i === activeSlideIdx ? 'translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-6 scale-[0.985] opacity-0'"
              :aria-hidden="i !== activeSlideIdx"
            >
              <div class="relative w-fit origin-top-left rounded-[3px] ring-1 ring-slate-900/[0.07]" :style="{ transform: `scale(${slideScale(slide.tpl)})` }">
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

          <!-- 桌面端轻盈悬浮的「Excel 源数据 → 实时套版」微浮片：直观解释核心生产力魔法 -->
          <div
            aria-hidden="true"
            class="surface-popover pointer-events-none absolute -left-8 bottom-12 z-20 hidden w-[14.25rem] px-3 py-2.5 backdrop-blur-md lg:block"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                <span class="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">XLS</span>
                <template v-if="locale === 'en'">Live sheet merge</template>
                <template v-else>名单实时套版</template>
              </span>
              <span class="text-[10px] font-semibold text-brand-600">→ A4</span>
            </div>
            <div class="mt-2 overflow-hidden rounded-md border border-[color:var(--border-hairline)] bg-slate-50/70 text-[10px]">
              <div
                class="grid border-b border-[color:var(--border-hairline)] bg-slate-100/80 px-2 py-1 font-semibold text-slate-500"
                :style="{ gridTemplateColumns: `repeat(${activeExcelPreview.cols.length}, minmax(0, 1fr))` }"
              >
                <span v-for="col in activeExcelPreview.cols" :key="col" class="truncate">{{ col }}</span>
              </div>
              <div
                v-for="(row, ri) in activeExcelPreview.rows"
                :key="ri"
                class="grid border-b border-[color:var(--border-hairline)] bg-white px-2 py-1 text-slate-700 tabular-nums last:border-b-0"
                :style="{ gridTemplateColumns: `repeat(${activeExcelPreview.cols.length}, minmax(0, 1fr))` }"
              >
                <span v-for="(cell, ci) in row" :key="ci" class="truncate">{{ cell }}</span>
              </div>
            </div>
          </div>

          <!-- 纸张下方极简规格注脚（不压盖任何标签内容） -->
          <div class="mt-1 flex items-center justify-between gap-2 px-4">
            <div class="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
              <span class="truncate font-semibold text-slate-700" data-testid="hero-slide-name">{{ activeSlide.name }}</span>
              <span aria-hidden="true" class="text-slate-300">·</span>
              <span class="shrink-0 tabular-nums">
                {{ activeSlide.tpl.label.width }}×{{ activeSlide.tpl.label.height }} mm
              </span>
            </div>
            <span
              class="group relative inline-flex shrink-0 cursor-default items-center rounded-full border border-brand-200/80 bg-brand-50/90 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-brand-700 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              tabindex="0"
              :aria-label="locale === 'en' ? `Actual ${activeSlide.paper} layout · ${activeSlide.perPage} labels per page` : `${activeSlide.paper} 实际排版效果 · ${activeSlide.perPage} 枚/页`"
              data-testid="hero-sheet-badge"
            >
              <span aria-hidden="true">{{ activeSlide.paper }}</span>
              <span
                class="pointer-events-none absolute right-0 top-0 flex h-full max-w-0 items-center overflow-hidden whitespace-nowrap rounded-full bg-slate-900/95 font-semibold text-white opacity-0 transition-[max-width,opacity,padding] duration-300 group-hover:max-w-[17rem] group-hover:px-2.5 group-hover:opacity-100 group-focus-visible:max-w-[17rem] group-focus-visible:px-2.5 group-focus-visible:opacity-100"
                aria-hidden="true"
              >
                {{ locale === 'en' ? `${activeSlide.paper} · actual layout · ${activeSlide.perPage} labels per page` : `${activeSlide.paper} · 实际排版效果 · ${activeSlide.perPage} 枚/页` }}
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 信任要素条：手机端 2×2 精致轻灰砖，桌面端极简发丝四分栏 -->
    <section class="border-b border-[color:var(--border-hairline)] bg-white">
      <div class="mx-auto grid w-full max-w-6xl grid-cols-2 gap-2.5 px-4 py-6 sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-slate-900/[0.06] sm:py-7">
        <div
          v-for="(stat, i) in TRUST_STATS"
          :key="stat.label"
          v-reveal="i * 70"
          class="text-center max-sm:rounded-xl max-sm:border max-sm:border-[color:var(--border-hairline)] max-sm:bg-stage/55 max-sm:px-3 max-sm:py-3.5"
        >
          <p class="text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-[1.65rem]">
            {{ stat.value }}
          </p>
          <p class="mt-0.5 text-xs font-medium text-slate-500">{{ stat.label }}</p>
        </div>
      </div>
    </section>

    <!-- 热门场景直达（独立轻量带：不挤占 Hero 首屏，移动端整齐换行零截断） -->
    <section
      v-if="locale !== 'en'"
      class="border-b border-[color:var(--border-hairline)] bg-[#fafbfc]"
      aria-label="热门场景直达"
    >
      <div class="mx-auto flex w-full max-w-6xl flex-col gap-2.5 px-4 py-4 sm:flex-row sm:items-center sm:gap-3 sm:py-3.5">
        <span class="shrink-0 text-xs font-semibold tracking-wide text-slate-400">热门场景直达</span>
        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <RouterLink
            v-for="chip in [
              { text: '考场座签生成', to: '/exam-seat-labels' },
              { text: '席位卡在线生成', to: '/seat-card-generator' },
              { text: '证卡胸卡制作', to: '/badge-maker' },
              { text: '桌牌在线生成', to: '/desk-card-generator' },
              { text: '导入名单并排座', to: '/seating' },
              { text: '导入宾客并自动分桌', to: '/banquet' },
              { text: '台签在线制作', to: '/guides/desk-sign-online-maker' },
              { text: '批量座位背签', to: '/guides/seat-back-sticker-batch' },
              { text: '电子座签 800×480', to: '/guides/eink-800x480-desk-card' },
            ]"
            :key="chip.to"
            :to="chip.to"
            class="group inline-flex items-center gap-1 rounded-full border border-[color:var(--border-subtle)] bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50/70 hover:text-brand-700"
          >
            {{ t(chip.text) }}<svg
              class="size-3 text-slate-400 transition-colors group-hover:text-brand-500"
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
      </div>
    </section>

    <section
      v-else
      class="border-b border-[color:var(--border-hairline)] bg-[#fafbfc]"
      aria-label="Popular generators"
    >
      <div class="mx-auto flex w-full max-w-6xl flex-col gap-2.5 px-4 py-4 sm:flex-row sm:items-center sm:gap-3 sm:py-3.5">
        <span class="shrink-0 text-xs font-semibold tracking-wide text-slate-400">Popular tools</span>
        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <RouterLink
            v-for="chip in [
              { text: 'Place Card Generator', to: '/en/place-card-generator' },
              { text: 'Name Badge Generator', to: '/en/name-badge-generator' },
              { text: 'Tent Card Generator', to: '/en/tent-card-generator' },
              { text: 'Wedding Table Plan', to: '/en/table-plan-maker' },
              { text: 'Seating Chart Maker', to: '/en/seating-chart-maker' },
              { text: 'Classroom Label Maker', to: '/en/classroom-label-maker' },
            ]"
            :key="chip.to"
            :to="chip.to"
            class="group inline-flex items-center gap-1 rounded-full border border-[color:var(--border-subtle)] bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50/70 hover:text-brand-700"
          >
            {{ chip.text }}<svg
              class="size-3 text-slate-400 transition-colors group-hover:text-brand-500"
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
      </div>
    </section>

    <!-- 流程步骤（STEPS 数据驱动） -->
    <section id="how" class="scroll-mt-16 border-b border-[color:var(--border-hairline)] bg-white">
      <div
        class="mx-auto flex w-full max-w-6xl flex-col items-stretch gap-3 px-4 py-8 sm:flex-row sm:items-center sm:gap-5 sm:py-11"
      >
        <template v-for="(step, i) in STEPS" :key="step.num">
          <div
            v-reveal="i * 90"
            class="group flex flex-1 items-start gap-3.5 max-sm:rounded-xl max-sm:border max-sm:border-[color:var(--border-hairline)] max-sm:bg-[#fafbfc]/70 max-sm:p-3.5"
          >
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-brand-200/70 bg-brand-50/80 text-brand-600"
            >
              <svg
                class="size-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path :d="step.icon" />
              </svg>
            </span>
            <div>
              <p class="text-sm font-semibold text-slate-900">
                <span class="mr-1 font-bold tabular-nums text-brand-600">{{ step.num }}.</span>{{ step.title }}
              </p>
              <p class="mt-0.5 text-xs leading-5 text-pretty text-slate-500">{{ step.desc }}</p>
            </div>
          </div>
          <svg
            v-if="i < STEPS.length - 1"
            class="hidden size-4 shrink-0 text-slate-300 sm:block"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m6 4 4 4-4 4" />
          </svg>
        </template>
      </div>
    </section>

    <!-- 模板展示（画廊卡片语言：纯净浅灰展台 + 真实纸张投影 + 克制元信息） -->
    <section
      id="templates"
      v-load-templates
      class="mx-auto w-full max-w-6xl scroll-mt-16 px-4 py-14 sm:py-20"
    >
      <div v-reveal class="text-center">
        <p class="section-eyebrow">Templates</p>
        <h2 class="section-heading">{{ t('选择适合你的模板') }}</h2>
        <p class="section-sub">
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
      <div class="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <RouterLink
          v-for="(tpl, i) in shownTemplates"
          :key="tpl.id"
          v-reveal="(i % 3) * 80"
          :to="localePath(`/studio?template=${tpl.id}`)"
          class="group relative flex flex-col overflow-hidden rounded-xl border border-[color:var(--border-subtle)] bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[color:var(--border-control-hover)] hover:shadow-card-hover"
        >
          <div class="relative flex aspect-[16/10] items-center justify-center bg-stage px-6 py-5 sm:px-7 sm:py-6">
            <div class="w-full max-w-[14.5rem] transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.02]">
              <div class="rounded-[3px] bg-white shadow-paper">
                <TemplateThumb :template="tpl" />
              </div>
            </div>
          </div>
          <div class="flex flex-1 flex-col px-4.5 pt-3.5 pb-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="truncate text-sm font-semibold text-slate-900 transition-colors group-hover:text-brand-600">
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
            <p class="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{{ t(tpl.description) }}</p>
            <div class="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-[11px] font-medium tabular-nums text-slate-500">
              <span v-if="tpl.scenario" class="text-slate-600">{{ t(tpl.scenario) }}</span>
              <span v-if="tpl.scenario" aria-hidden="true" class="text-slate-300">·</span>
              <span>{{ tpl.label.width }} × {{ tpl.label.height }} mm</span>
              <span aria-hidden="true" class="text-slate-300">·</span>
              <span>{{ locale === 'en' ? `${tpl.page.cols * tpl.page.rows} / page` : `${tpl.page.cols * tpl.page.rows} 枚/页` }}</span>
            </div>
          </div>
        </RouterLink>

        <div
          v-for="n in showcaseSkeletonCount"
          :key="`showcase-skeleton-${n}`"
          class="flex flex-col overflow-hidden rounded-xl border border-[color:var(--border-subtle)] bg-white shadow-card"
          aria-hidden="true"
        >
          <div class="flex aspect-[16/10] items-center justify-center bg-stage px-7 py-6">
            <div class="flex h-24 w-44 animate-pulse flex-col items-center justify-center gap-2 rounded-[3px] border border-dashed border-slate-300/80 bg-white/85 shadow-card">
              <span class="h-2 w-20 rounded-full bg-slate-200/90"></span>
              <span class="h-1.5 w-14 rounded-full bg-slate-200/70"></span>
            </div>
          </div>
          <div class="flex flex-1 flex-col gap-2 px-4.5 pt-3.5 pb-4">
            <span class="h-3.5 w-24 animate-pulse rounded bg-slate-200/80"></span>
            <span class="h-2.5 w-4/5 animate-pulse rounded bg-slate-100"></span>
            <span class="mt-2 h-2.5 w-32 animate-pulse rounded bg-slate-100"></span>
          </div>
        </div>

        <RouterLink
          v-reveal="160"
          :to="localePath('/studio?design=new')"
          class="group flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-stage/55 p-6 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-400 hover:bg-brand-50/40"
        >
          <span
            class="flex size-12 items-center justify-center rounded-xl border border-[color:var(--border-subtle)] bg-white text-slate-600 transition-colors group-hover:text-brand-600"
          >
            <svg
              class="size-6"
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
            <h3 class="text-sm font-semibold text-slate-800 group-hover:text-brand-700">
              {{ t('从空白新建模板') }}
            </h3>
            <p class="mt-1 text-xs leading-5 text-slate-500">
              <template v-if="locale === 'en'">Open the visual designer and lay out fields freely{{ ' ' }}<br />with sizes and margins set in millimetres</template>
              <template v-else>打开可视化设计器，拖拽字段自由排版，<br />尺寸与边距按毫米自定义</template>
            </p>
          </div>
        </RouterLink>
      </div>

      <div v-if="hiddenTemplateCount > 0" class="mt-7 flex flex-wrap items-center justify-center gap-3 text-center">
        <button
          type="button"
          class="btn btn-secondary btn-md"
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
        <RouterLink :to="localePath('/templates')" class="btn btn-ghost btn-md text-brand-600">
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
    </section>

    <!-- 纸 × 模板：同一份名单的两种打印路径 -->
    <section id="papers" class="scroll-mt-16 border-y border-[color:var(--border-hairline)] bg-[#fafbfc]">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="text-center">
          <p class="section-eyebrow">{{ locale === 'en' ? 'Paper × Template' : '纸 × 模板' }}</p>
          <h2 class="section-heading">{{ t('一份名单，两种贴法') }}</h2>
          <p class="section-sub">
            {{
              t('先决定用什么纸，再挑模板——两条路都从同一份 Excel 名单批量生成，排版都精确到毫米')
            }}
          </p>
        </div>
        <div class="mt-8 grid gap-5 md:grid-cols-2">
          <div
            v-reveal
            class="flex flex-col overflow-hidden rounded-xl border border-[color:var(--border-subtle)] bg-white shadow-card"
          >
            <!-- 极简纸型裁切图示：Show, don't just tell -->
            <div class="relative flex h-32 items-center justify-center border-b border-[color:var(--border-hairline)] bg-stage/70 px-6">
              <svg class="h-24 w-48" viewBox="0 0 192 96" fill="none" aria-hidden="true">
                <rect x="28" y="8" width="136" height="80" rx="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2" />
                <!-- 裁切虚线 -->
                <line x1="73" y1="8" x2="73" y2="88" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3" />
                <line x1="119" y1="8" x2="119" y2="88" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3" />
                <line x1="28" y1="48" x2="164" y2="48" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3" />
                <!-- 格内极简文字条 -->
                <rect x="38" y="21" width="24" height="4" rx="2" fill="#334155" />
                <rect x="38" y="29" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <rect x="84" y="21" width="24" height="4" rx="2" fill="#334155" />
                <rect x="84" y="29" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <rect x="130" y="21" width="24" height="4" rx="2" fill="#334155" />
                <rect x="130" y="29" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <rect x="38" y="61" width="24" height="4" rx="2" fill="#334155" />
                <rect x="38" y="69" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <rect x="84" y="61" width="24" height="4" rx="2" fill="#334155" />
                <rect x="84" y="69" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <rect x="130" y="61" width="24" height="4" rx="2" fill="#334155" />
                <rect x="130" y="69" width="16" height="3" rx="1.5" fill="#cbd5e1" />
                <!-- 裁切剪刀微标 -->
                <circle cx="73" cy="83" r="6" fill="#ecfdf5" stroke="#10b981" stroke-width="1" />
                <path d="M70.8 81.2 75.2 84.8M75.2 81.2 70.8 84.8" stroke="#059669" stroke-width="1.2" stroke-linecap="round" />
              </svg>
            </div>
            <div class="flex flex-1 flex-col p-6">
              <div class="flex items-center justify-between gap-3">
                <h3 class="text-base font-bold text-slate-900">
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
                  class="rounded-md bg-slate-100/90 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  {{ chip }}
                </span>
              </div>
              <RouterLink
                :to="localePath('/studio')"
                class="group mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-brand-600 hover:text-brand-700"
              >
                {{ t('开始制作') }}
                <svg class="size-4 transition-transform group-hover:translate-x-0.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-4-4 4 4-4 4" /></svg>
              </RouterLink>
            </div>
          </div>
          <div
            v-reveal="90"
            class="flex flex-col overflow-hidden rounded-xl border border-brand-200 bg-white shadow-card ring-1 ring-brand-500/10"
          >
            <!-- 极简不干胶模切撕贴图示 -->
            <div class="relative flex h-32 items-center justify-center border-b border-brand-100/80 bg-brand-50/45 px-6">
              <svg class="h-24 w-48" viewBox="0 0 192 96" fill="none" aria-hidden="true">
                <!-- 底纸背衬 -->
                <rect x="28" y="8" width="136" height="80" rx="3" fill="#eff6ff" stroke="#bfdbfe" stroke-width="1.2" />
                <!-- 6 枚圆角模切不干胶贴纸 -->
                <rect x="36" y="15" width="36" height="29" rx="4" fill="#ffffff" stroke="#93c5fd" stroke-width="1" />
                <rect x="42" y="24" width="18" height="3.5" rx="1.75" fill="#475569" />
                <rect x="42" y="31" width="12" height="2.5" rx="1.25" fill="#cbd5e1" />

                <rect x="78" y="15" width="36" height="29" rx="4" fill="#ffffff" stroke="#93c5fd" stroke-width="1" />
                <rect x="84" y="24" width="18" height="3.5" rx="1.75" fill="#475569" />
                <rect x="84" y="31" width="12" height="2.5" rx="1.25" fill="#cbd5e1" />

                <!-- 右上角高亮起翘撕贴动画感 -->
                <rect x="120" y="15" width="36" height="29" rx="4" fill="#dbeafe" />
                <path d="M124 15h24l8 8v17a4 4 0 0 1-4 4h-28a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z" fill="#ffffff" stroke="#2563eb" stroke-width="1.3" />
                <path d="M148 15v5a3 3 0 0 0 3 3h5l-8-8z" fill="#bfdbfe" stroke="#2563eb" stroke-width="1.1" stroke-linejoin="round" />
                <rect x="126" y="25" width="16" height="3.5" rx="1.75" fill="#2563eb" />
                <rect x="126" y="32" width="11" height="2.5" rx="1.25" fill="#93c5fd" />

                <rect x="36" y="51" width="36" height="29" rx="4" fill="#ffffff" stroke="#93c5fd" stroke-width="1" />
                <rect x="42" y="60" width="18" height="3.5" rx="1.75" fill="#475569" />
                <rect x="42" y="67" width="12" height="2.5" rx="1.25" fill="#cbd5e1" />

                <rect x="78" y="51" width="36" height="29" rx="4" fill="#ffffff" stroke="#93c5fd" stroke-width="1" />
                <rect x="84" y="60" width="18" height="3.5" rx="1.75" fill="#475569" />
                <rect x="84" y="67" width="12" height="2.5" rx="1.25" fill="#cbd5e1" />

                <rect x="120" y="51" width="36" height="29" rx="4" fill="#ffffff" stroke="#93c5fd" stroke-width="1" />
                <rect x="126" y="60" width="18" height="3.5" rx="1.75" fill="#475569" />
                <rect x="126" y="67" width="12" height="2.5" rx="1.25" fill="#cbd5e1" />
              </svg>
            </div>
            <div class="flex flex-1 flex-col p-6">
              <div class="flex items-center justify-between gap-3">
                <h3 class="text-base font-bold text-slate-900">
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
                  class="rounded-md bg-brand-50/90 px-2 py-0.5 text-[11px] font-medium text-brand-700"
                >
                  {{ chip }}
                </span>
              </div>
              <RouterLink
                :to="localePath('/papers')"
                class="group mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-brand-600 hover:text-brand-700"
              >
                {{ t('浏览纸型库') }}
                <svg class="size-4 transition-transform group-hover:translate-x-0.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-4-4 4 4-4 4" /></svg>
              </RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 特性（Bento 网格：2 项核心护城河 + 4 项精雕细节） -->
    <section id="features" class="scroll-mt-16 border-b border-[color:var(--border-hairline)] bg-white">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="text-center">
          <p class="section-eyebrow">Features</p>
          <h2 class="section-heading">{{ t('为批量制签和打印交付打磨的细节') }}</h2>
          <p class="section-sub max-w-2xl">
            {{ t('名单解析、字段映射、裁切线与出血、批量导出——按考场与会场实际打印需求逐项打磨') }}
          </p>
        </div>
        <div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div
            v-for="(feature, i) in FEATURES"
            :key="feature.title"
            v-reveal="(i % 3) * 70"
            class="group flex flex-col rounded-xl border shadow-card"
            :class="[
              feature.featured ? 'p-6 lg:col-span-6' : 'p-5 lg:col-span-3',
              feature.tone === 'emerald'
                ? 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/55 via-white to-white'
                : feature.tone === 'brand'
                  ? 'border-brand-200/80 bg-gradient-to-br from-brand-50/55 via-white to-white'
                  : 'border-[color:var(--border-subtle)] bg-stage/55',
            ]"
          >
            <div class="flex items-center justify-between gap-2">
              <span
                class="flex size-10 items-center justify-center rounded-lg border border-[color:var(--border-subtle)] bg-white"
                :class="feature.tone === 'emerald' ? 'text-emerald-600' : 'text-brand-600'"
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
                v-if="feature.featured"
                class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
                :class="feature.tone === 'emerald' ? 'bg-emerald-100/75 text-emerald-700' : 'bg-brand-100/75 text-brand-700'"
              >
                {{ feature.tone === 'emerald' ? (locale === 'en' ? '0 KB uploaded' : '0 KB 出网') : (locale === 'en' ? `${PAPER_COUNT} layouts · ≤0.35mm` : `${PAPER_COUNT} 种版型 · ≤0.35mm`) }}
              </span>
            </div>
            <h3
              class="mt-3.5 font-bold text-slate-900"
              :class="feature.featured ? 'text-base' : 'text-sm'"
            >
              {{ feature.title }}
            </h3>
            <p
              class="mt-1.5 text-pretty text-slate-600"
              :class="feature.featured ? 'text-sm leading-6' : 'text-xs leading-5'"
            >
              {{ feature.desc }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- 隐私实测对比 -->
    <section id="privacy" class="scroll-mt-16 border-b border-[color:var(--border-hairline)] bg-[#fafbfc]">
      <div class="mx-auto w-full max-w-6xl px-4 py-14 sm:py-20">
        <div v-reveal class="text-center">
          <p class="section-eyebrow">Privacy Proof</p>
          <h2 class="section-heading">{{ t('实测网络面板：名单零上传') }}</h2>
          <p class="section-sub">
            {{ t('在电脑上打开浏览器开发者工具（F12 → Network）就能自己验证：在 SeatMark 上传 Excel、生成、导出全程，没有任何一个携带名单数据的网络请求') }}
          </p>
        </div>
        <div class="mt-8 grid gap-5 md:grid-cols-2">
          <div
            v-reveal
            class="rounded-xl border border-emerald-200 bg-white p-6 shadow-card ring-1 ring-emerald-500/10"
          >
            <div class="flex items-center gap-2.5">
              <span
                class="flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"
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
              <h3 class="text-sm font-bold text-slate-900">{{ t('SeatMark：名单只在你的浏览器里') }}</h3>
            </div>
            <!-- F12 Network 零请求可视化微条 -->
            <div
              aria-hidden="true"
              class="mt-3.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/55 px-3 py-2 font-mono text-[11px]"
            >
              <span class="flex min-w-0 items-center gap-1.5 truncate text-slate-600">
                <span class="size-1.5 shrink-0 rounded-full bg-emerald-500"></span>
                <span>F12 Network · roster.xlsx</span>
              </span>
              <span class="shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {{ locale === 'en' ? '0 POST · 0 KB' : '0 请求 · 0 KB' }}
              </span>
            </div>
            <ul class="mt-4 space-y-2.5 text-xs leading-5 text-slate-600">
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Uploading a spreadsheet adds <strong>zero network requests</strong>: parsing runs in local JS</template>
                  <template v-else>上传 Excel 后网络面板<strong>零新增请求</strong>：解析由本地 JS 完成</template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Photos and PDF rendering also stay in local memory — <strong>an already-open page keeps exporting if you go offline</strong></template>
                  <template v-else>照片、PDF 渲染同样在本地内存中进行，<strong>已打开的页面断网后仍可继续导出</strong></template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                <span class="min-w-0">{{ t('名单只暂存在本标签页，关闭即清除；座位表草稿留在本机浏览器，可在隐私页随时清除') }}</span>
              </li>
            </ul>
          </div>
          <div v-reveal="120" class="rounded-xl border border-[color:var(--border-subtle)] bg-white p-6 shadow-card">
            <div class="flex items-center gap-2.5">
              <span
                class="flex size-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600"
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
              <h3 class="text-sm font-bold text-slate-900">{{ t('云端设计类工具：名单需先上云') }}</h3>
            </div>
            <!-- 云端工具对比 Network 微条 -->
            <div
              aria-hidden="true"
              class="mt-3.5 flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 font-mono text-[11px]"
            >
              <span class="flex min-w-0 items-center gap-1.5 truncate text-slate-600">
                <span class="size-1.5 shrink-0 rounded-full bg-amber-500"></span>
                <span>POST /upload/roster.xlsx</span>
              </span>
              <span class="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {{ locale === 'en' ? 'Sent to cloud' : '整表上传云端' }}
              </span>
            </div>
            <ul class="mt-4 space-y-2.5 text-xs leading-5 text-slate-600">
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">
                  <template v-if="locale === 'en'">Bulk merge requires uploading your list — the network panel shows the <strong>whole sheet POSTed out</strong></template>
                  <template v-else>批量套数据需把名单上传到服务器，网络面板可见<strong>整表 POST 出网</strong></template>
                </span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">{{ t('名单在对方服务器的留存时长、访问范围，用户无法自行验证') }}</span>
              </li>
              <li class="flex gap-2">
                <svg class="mt-0.5 size-3.5 flex-none text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span class="min-w-0">{{ t('含身份证号 / 照片的考生名单出网，可能触碰学校与单位的合规红线') }}</span>
              </li>
            </ul>
          </div>
        </div>
        <p v-reveal class="mt-5 text-center text-xs text-slate-600">
          {{ t('完整验证步骤见教程') }}
          <RouterLink
            to="/guides/roster-privacy-network-test"
            class="font-semibold text-brand-600 hover:underline"
          >
            {{ t('《实测网络面板：为什么名单类工具必须零上传》') }}
          </RouterLink>
        </p>
      </div>
    </section>

    <!-- FAQ：干净可折叠手风琴，全文保留在 HTML 中利于 SEO 抓取 -->
    <section id="faq" class="mx-auto w-full max-w-6xl scroll-mt-16 px-4 py-14 sm:py-20">
      <div v-reveal class="text-center">
        <p class="section-eyebrow">{{ locale === 'en' ? 'Help' : 'FAQ' }}</p>
        <h2 class="section-heading">{{ t('常见问题') }}</h2>
        <p class="section-sub">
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
      <div class="mx-auto mt-8 max-w-3xl divide-y divide-slate-900/[0.06] overflow-hidden rounded-xl border border-[color:var(--border-subtle)] bg-white shadow-card">
        <details
          v-for="(faq, i) in FAQS"
          :key="faq.q"
          :open="i < 2"
          class="group"
        >
          <summary class="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50/80 [&::-webkit-details-marker]:hidden">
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
          <p class="px-5 pb-4 text-sm leading-6 text-slate-600">{{ faq.a }}</p>
        </details>
      </div>
    </section>

    <!-- CTA：通透品牌工具蓝收口，与全站浅色清爽体系一致 -->
    <section class="mx-auto w-full max-w-6xl px-4 pb-14 sm:pb-20">
      <div
        v-reveal
        class="relative flex flex-col items-center justify-between gap-6 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 via-brand-600 to-brand-700 px-6 py-10 text-center shadow-float sm:flex-row sm:px-10 sm:py-12 sm:text-left"
      >
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 bg-[radial-gradient(560px_280px_at_88%_-15%,rgba(255,255,255,0.22),transparent)]"
        ></div>
        <div class="relative">
          <h2 class="text-xl font-bold tracking-tight text-white sm:text-2xl">{{ t('开始生成你的标签') }}</h2>
          <p class="mt-1.5 text-sm text-brand-100">
            {{ t('选好纸、挑模板、传名单——普通 A4 自裁或不干胶即打即贴。不用注册，免费开始。') }}
          </p>
        </div>
        <RouterLink
          :to="localePath('/studio')"
          class="group btn btn-lg relative w-full shrink-0 bg-white text-brand-700 hover:bg-brand-50 sm:w-auto"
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
    </section>
  </div>
</template>
