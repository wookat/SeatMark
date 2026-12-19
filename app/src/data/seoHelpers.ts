/**
 * 模板页（/templates/:slug）与纸型页（/papers/:slug）的程序化 SEO/GEO 内容辅助：
 * - 为全部内置模板补齐基于真实物理参数与字段的 FAQ（页面可见内容与 FAQPage JSON-LD 1:1 同步）；
 * - 为偏短的模板 meta description 补充精确毫米规格与本地隐私口径（保持唯一且 ≤160 字）；
 * - 按模板场景分类输出上下文相关的教程内链，消除低入链教程孤岛；
 * - 为全部不干胶纸型页输出规格 FAQ 与 HowTo 步骤。
 */

import type { LabelPaperSpec } from './labelPapers'
import { findLabelPaper, sheetKeyOf, sheetOf } from './labelPapers'
import type { TemplateDetail } from './templateDetails'
import type { LabelTemplate, TemplateCategory } from '@/types/template'
import { labelPaperGeometry } from '@/utils/labelPaper'
import { paperName } from '@/utils/paperName'

export interface SeoFaqItem {
  q: string
  a: string
  guide?: string
}

export interface SeoStepItem {
  name: string
  text: string
}

export interface RelatedGuideLink {
  slug: string
  label: string
}

/**
 * 模板页 FAQ：优先使用手工撰写的 detail.faqs；
 * 缺省时依据模板实际毫米尺寸、排版行列、可映射字段与专用纸型生成 3 条准确问答。
 */
export function resolveTemplateFaqs(template: LabelTemplate, detail: TemplateDetail): SeoFaqItem[] {
  if (detail.faqs?.length) return detail.faqs

  const { label, page } = template
  const perPage = page.cols * page.rows
  const sheetLabel = paperName(page)
  const dedicatedPaper = template.designedForPaper ? findLabelPaper(template.designedForPaper) : undefined

  const mappableFields = template.fields.filter(
    (f) => !f.fixedText && !f.mirrorOf && !f.imageSrc,
  )
  const fieldNames = [...new Set(mappableFields.map((f) => f.label).filter(Boolean))]
  const hasPhoto = mappableFields.some((f) => f.type === 'image')
  const hasQr = mappableFields.some((f) => f.type === 'qr')

  const fieldSummary =
    fieldNames.length > 0
      ? `该模板包含「${fieldNames.slice(0, 5).join('、')}」${fieldNames.length > 5 ? `等 ${fieldNames.length} 个` : ''}可映射字段，Excel 第一行写对应表头即可自动匹配，也支持直接粘贴姓名列表。`
      : '上传 Excel/CSV 后首行表头会自动对应到卡片文字位，也可直接逐行粘贴名单。'

  const mediaHint = hasPhoto
    ? '含照片位，把证件照按姓名或编号命名后批量导入即可自动逐行匹配。'
    : hasQr
      ? '含二维码字段，按名单中的编号或链接每枚独立生成。'
      : '所有名单数据只在浏览器本地解析排版，不上传服务器。'

  return [
    {
      q: `「${template.name}」的打印尺寸和每页排几枚？`,
      a: dedicatedPaper
        ? `单枚标签 ${label.width}×${label.height} mm，${page.cols} 列 × ${page.rows} 行，每页排 ${perPage} 枚，专为「${dedicatedPaper.name}」不干胶模切版型设计；进入标签工坊后自动锁定行列与页边距，打印后可直接撕贴。`
        : `单枚标签 ${label.width}×${label.height} mm，在 ${sheetLabel}（${page.paperWidth}×${page.paperHeight} mm）上按 ${page.cols} 列 × ${page.rows} 行拼版，每页 ${perPage} 枚；普通纸打印后沿自带裁切线裁开即用，也可在工坊切换适配的不干胶纸型。`,
      guide: dedicatedPaper ? 'sticker-paper-size-picker' : 'a4-seat-card-size-layout',
    },
    {
      q: `用 Excel 名单套用「${template.name}」需要准备哪些列？`,
      a: `${fieldSummary}${mediaHint}`,
      guide: hasPhoto ? 'batch-photo-naming-guide' : 'excel-list-format-cleanup',
    },
    {
      q: `打印「${template.name}」时怎么避免缩放偏位？`,
      a: '导出 PDF 或直接浏览器打印时，请将打印缩放设为「实际大小 / 100%」并关闭「适应页面」；若打印机本身存在轻微进纸偏移，可用内置打印校准向导量两条标尺线，实测可将偏差补偿至 0.35 mm 以内。',
      guide: 'print-margin-calibration',
    },
  ]
}

/**
 * 模板页 meta description 增厚：
 * 已有 ≥68 字的高密度描述保持不变；短于 68 字的模板补足毫米尺寸、每页枚数与本地隐私说明，
 * 保证全站唯一且严格处于 60–160 字符区间。
 */
export function enrichTemplateSeoDescription(template: LabelTemplate, detail: TemplateDetail): string {
  const base = detail.seoDescription.trim()
  if ([...base].length >= 68) return base

  const { label, page } = template
  const perPage = page.cols * page.rows
  const sep = /[。！？.]$/.test(base) ? '' : '。'
  const sizePart = base.includes(`${label.width}×${label.height}`)
    ? `每页 ${perPage} 枚`
    : `单枚 ${label.width}×${label.height} mm，每页 ${perPage} 枚`
  const extra = `${sep}${sizePart}，导入 Excel 名单自动拼版导出 PDF，数据本地处理无需注册。`
  const combined = `${base}${extra}`
  if ([...combined].length <= 160) return combined

  const compact = `${base}${sep}支持 Excel 名单批量导入与 PDF 导出，数据本地处理免注册。`
  return [...compact].length <= 160 ? compact : base
}

/** 按模板分类维护的上下文相关教程池（覆盖全站低入链教程，提升内链均衡度） */
const CATEGORY_GUIDE_POOLS: Record<TemplateCategory, RelatedGuideLink[]> = {
  exam: [
    { slug: 'exam-seat-label-batch-print', label: '考场座位贴 5 步批量打印教程' },
    { slug: 'seat-sticker-placement-tips', label: '考场座签粘贴位置与防脱落技巧' },
    { slug: 'calibration-page-measurement-tips', label: '打印校准页两条标尺线精准测量技巧' },
    { slug: 'excel-list-format-cleanup', label: 'Excel 名单导入前 5 个格式避坑' },
    { slug: 'esports-tournament-seat-card', label: '竞赛与赛事选手座签批量制作' },
  ],
  teaching: [
    { slug: 'class-seating-chart-print', label: '班级座位表在线制作与课桌贴联动' },
    { slug: 'seating-random-shuffle-swap', label: '班级排座随机打乱与同桌互换技巧' },
    { slug: 'student-id-card-batch', label: '学生证与校园卡带照片批量打印' },
    { slug: 'word-desk-card-making', label: 'Word 做桌牌与在线批量生成对照' },
    { slug: 'parent-meeting-desk-card', label: '家长会桌牌与班级席卡批量制作' },
  ],
  kids: [
    { slug: 'waterproof-name-sticker', label: '幼儿园防水姓名贴纸张与打印指南' },
    { slug: 'kindergarten-primary-name-sticker', label: '幼儿园与小学物品姓名贴批量制作' },
    { slug: 'sticker-paper-size-picker', label: 'A4 不干胶标签纸常见切数与选型' },
    { slug: 'calibration-page-measurement-tips', label: '打印校准页测量与对版防偏位指南' },
  ],
  event: [
    { slug: 'leader-desk-card-order', label: '会议主席台领导桌牌座次排序规范' },
    { slug: 'bilingual-desk-card-guide', label: '中英双语会议桌牌字号与排版指南' },
    { slug: 'government-service-window-plate', label: '政务大厅窗口牌与工号牌批量打印' },
    { slug: 'esports-tournament-seat-card', label: '活动赛事选手席卡与编号牌制作' },
    { slug: 'word-desk-card-making', label: '不用 Word 邮件合并：批量桌牌快捷方案' },
    { slug: 'meeting-desk-card-size-guide', label: '会议桌牌常见尺寸与纸克重选择' },
  ],
  wedding: [
    { slug: 'wedding-place-card-guide', label: '婚礼席位卡尺寸、纸张与批量制作指南' },
    { slug: 'free-place-card-print-template', label: '免费席位卡打印模板与裁折要点' },
    { slug: 'bilingual-desk-card-guide', label: '中英双语婚礼席卡姓名排版技巧' },
    { slug: 'double-sided-tent-card-print', label: '双面对折席卡 180° 镜像打印教程' },
  ],
  life: [
    { slug: 'archive-box-file-label', label: '档案盒盒脊标签尺寸规范与批量打印' },
    { slug: 'hospital-ward-bed-card-standard', label: '医院病房床头卡规范尺寸与批量打印' },
    { slug: 'government-service-window-plate', label: '窗口岗位牌与办公工位铭牌批量制作' },
    { slug: 'waterproof-name-sticker', label: '耐水防刮标签纸选购与家庭收纳贴' },
    { slug: 'calibration-page-measurement-tips', label: '不干胶对版偏差校准与实测方法' },
  ],
}

/** 确定性字符串哈希，用于在分类教程池内稳定轮换推荐，确保每篇教程获得均衡入链 */
function stableHash(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 为指定模板返回 3 篇与所属场景强相关的中文教程内链 */
export function relatedGuidesForTemplate(category: TemplateCategory | undefined, slug: string): RelatedGuideLink[] {
  const pool = CATEGORY_GUIDE_POOLS[category ?? 'exam']
  if (pool.length <= 3) return pool
  const start = stableHash(slug) % pool.length
  const out: RelatedGuideLink[] = []
  for (let i = 0; i < 3; i++) {
    out.push(pool[(start + i) % pool.length]!)
  }
  return out
}

/** 纸型详情页 FAQ（页面可见内容与 FAQPage JSON-LD 共用） */
export function resolvePaperFaqs(paper: LabelPaperSpec): SeoFaqItem[] {
  const geo = labelPaperGeometry(paper)
  const sheet = sheetOf(paper)
  const sheetName = sheetKeyOf(paper)
  const cornerText =
    paper.corner === 'rounded'
      ? `圆角模切（圆角半径约 ${paper.cornerRadius ?? 2} mm）`
      : '直角满切'
  const gapText =
    paper.gapX === 0 && paper.gapY === 0
      ? '满切无间距（横向 0 mm、纵向 0 mm）'
      : `横向间距 ${paper.gapX} mm、纵向间距 ${paper.gapY} mm`
  const aliasNote = paper.aliases.length
    ? `常见电商叫法包括「${paper.aliases.slice(0, 3).join(' / ')}」。`
    : ''

  return [
    {
      q: `${paper.name} 的精确尺寸和页边距是多少？`,
      a: `整张为 ${sheetName}（${sheet.width}×${sheet.height} mm），按 ${paper.cols} 列 × ${paper.rows} 行排列，每页 ${geo.perPage} 枚；单枚标签 ${paper.labelWidth}×${paper.labelHeight} mm，${cornerText}，${gapText}，参考页边距左 ${geo.marginX} mm / 上 ${geo.marginY} mm。${aliasNote}`,
      guide: 'sticker-paper-size-picker',
    },
    {
      q: `怎么把 Excel 名单直接批量打印到 ${paper.name} 上？`,
      a: `点击本页「用此纸型开始排版」进入标签工坊，系统会自动锁定 ${paper.cols}×${paper.rows} 行列、单格毫米宽高与边距；选择任意适配模板并上传 Excel 名单，即可直接导出对版 PDF，数据全程在浏览器本地处理，无需注册。`,
      guide: 'excel-list-format-cleanup',
    },
    {
      q: `用 ${paper.name} 打印不干胶出现上下或左右偏位怎么办？`,
      a: '请先确认打印对话框选择了「实际大小 / 100%」且未勾选「适应纸张边距」；如果不同批次标签纸或打印机进纸仍有 1–2 mm 偏移，可在标签工坊打开「打印校准向导」打一张校准页并输入实测偏移值，自动补偿后偏差可控制在 0.35 mm 以内。',
      guide: 'print-margin-calibration',
    },
  ]
}

/** 纸型详情页 HowTo JSON-LD 步骤 */
export function resolvePaperHowTo(paper: LabelPaperSpec): { name: string; steps: SeoStepItem[] } {
  const geo = labelPaperGeometry(paper)
  const sheetName = sheetKeyOf(paper)
  return {
    name: `使用「${paper.name}」在线对版并批量打印不干胶标签`,
    steps: [
      {
        name: '锁定纸型规格',
        text: `点击「用此纸型开始排版」进入标签工坊，自动锁定 ${sheetName} ${paper.cols} 列 × ${paper.rows} 行（单枚 ${paper.labelWidth}×${paper.labelHeight} mm，每页 ${geo.perPage} 枚）与对应页边距。`,
      },
      {
        name: '选择匹配模板',
        text: '挑选本页标注「专用」或推荐的标签模板，按需在设计器中微调字号、边框或固定文字。',
      },
      {
        name: '导入 Excel 名单',
        text: '上传 Excel/CSV 文件或粘贴姓名列表，表头自动映射到卡片字段，逐页预览每一枚不干胶内容。',
      },
      {
        name: '100% 实际大小打印',
        text: '导出 PDF 或直接矢量打印，将缩放设为「100% / 实际大小」（必要时先用普通纸打一页逆光对版），确认对齐后装入不干胶纸打印撕贴。',
      },
    ],
  }
}
