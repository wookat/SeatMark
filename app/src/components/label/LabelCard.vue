<script lang="ts">
import type { Directive } from 'vue'

/** 字号自适应下限：不低于基准字号的一半，且不低于 5pt（保证可读性） */
const AUTOFIT_MIN_RATIO = 0.5
const AUTOFIT_MIN_PT = 5

function autofitEl(el: HTMLElement): void {
  const base = Number(el.dataset.autofitBase ?? '0')
  if (!base) return
  const body = el.querySelector<HTMLElement>('.label-field__body')
  if (!body) return
  el.style.fontSize = `${base}pt`
  const cs = getComputedStyle(el)
  const availHeight =
    el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0)
  const overflows = () =>
    body.scrollHeight > body.clientHeight + 1 ||
    body.scrollWidth > body.clientWidth + 1 ||
    body.scrollHeight > availHeight + 1
  if (!overflows()) return
  let lo = Math.max(AUTOFIT_MIN_PT, base * AUTOFIT_MIN_RATIO)
  let hi = base
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2
    el.style.fontSize = `${mid}pt`
    if (overflows()) hi = mid
    else lo = mid
  }
  el.style.fontSize = `${lo}pt`
  if (overflows()) el.style.fontSize = `${Math.max(AUTOFIT_MIN_PT, base * AUTOFIT_MIN_RATIO)}pt`
}

/**
 * 分散对齐仅对单行内容生效：折成多行时（如长公司名在窄字段换行）
 * 回退居中，避免短行被拉满字段宽度出现大片字间空白；
 * 导出预栅格化（rasterizeJustifiedText）同样只处理单行，两端口径一致。
 */
export function adjustJustify(el: HTMLElement): void {
  if (el.dataset.justify !== '1') return
  const body = el.querySelector<HTMLElement>('.label-field__body')
  if (!body) return
  el.style.textAlign = 'justify'
  el.style.textAlignLast = 'justify'
  const cs = getComputedStyle(body)
  const lineHeight = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 0) * 1.15
  if (lineHeight > 0 && body.scrollHeight > lineHeight * 1.5) {
    el.style.textAlign = 'center'
    el.style.textAlignLast = 'center'
  }
}

/** 已挂载的自适应字段：在线字体就绪后统一重排（字形宽度可能变化） */
const autofitRegistry = new Set<HTMLElement>()
let fontsListenerBound = false

function bindFontsListener(): void {
  if (fontsListenerBound || typeof document === 'undefined' || !('fonts' in document)) return
  fontsListenerBound = true
  document.fonts.addEventListener('loadingdone', () => {
    for (const el of autofitRegistry) {
      autofitEl(el)
      adjustJustify(el)
    }
  })
}

/**
 * SVG 内部 id（渐变/图案等 paint server）全局唯一化：
 * 同一模板会同时渲染多份（缩略图 / 预览 / 打印宿主），重复 id 会让 url(#id)
 * 解析到文档中第一个同名节点；打印时屏幕预览所在的 #app 被 display:none，
 * 引用到隐藏子树里的渐变会整体失效，导致彩色装饰打印丢色甚至整卡空白。
 */
let decorInstanceSeq = 0

export function uniquifySvgIds(svg: string, suffix: string): string {
  const ids = new Set<string>()
  for (const m of svg.matchAll(/\sid="([^"]+)"/g)) ids.add(m[1]!)
  let out = svg
  for (const id of ids) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out
      .replace(new RegExp(`(\\sid=")${esc}(")`, 'g'), `$1${id}-${suffix}$2`)
      .replace(new RegExp(`(url\\(#)${esc}(\\))`, 'g'), `$1${id}-${suffix}$2`)
  }
  return out
}

/**
 * v-autofit：文本超出字段框时按比例缩小字号直至放得下（或到达下限），
 * 预览 / 缩略图 / 设计器 / 导出共用同一套缩放逻辑。
 */
const vAutofit: Directive<HTMLElement, number> = {
  mounted(el, binding) {
    el.dataset.autofitBase = String(binding.value)
    autofitRegistry.add(el)
    bindFontsListener()
    autofitEl(el)
    adjustJustify(el)
  },
  updated(el, binding) {
    el.dataset.autofitBase = String(binding.value)
    autofitEl(el)
    adjustJustify(el)
  },
  unmounted(el) {
    autofitRegistry.delete(el)
  },
}
</script>

<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'

import { localizeSampleText } from '@/data/demoDatasets'
import { combineFontStacks, DEFAULT_FONT_STACK, withRareCJKFallback } from '@/data/fonts'
import { currentLocale, t, t as tr } from '@/i18n'
import BrandMark from '@/components/ui/BrandMark.vue'
import { qrToSvg } from '@/utils/qrcode'
import { sanitizeDecorSvg } from '@/utils/svgSanitize'
import { watermarkPlacement, watermarkToneFor, type WatermarkContent } from '@/utils/watermark'
import type { LabelTemplate, TemplateField } from '@/types/template'

const props = withDefaults(
  defineProps<{
    template: LabelTemplate
    /** 字段 id -> 实际文本；sampleMode 下忽略 */
    texts?: Record<string, string>
    photoSrc?: string | null
    /** 使用模板示例数据渲染（缩略图 / 设计器） */
    sampleMode?: boolean
    highlightMissing?: boolean
    /** 未映射字段 id 集合：预览时展示轻量占位提示（导出 / 打印宿主不传，成品不含占位） */
    unmappedFields?: Set<string>
    /** 品牌水印：渲染在标签内部底部居中（带水印导出/打印时开启） */
    watermark?: boolean
  }>(),
  {
    texts: undefined,
    photoSrc: null,
    sampleMode: false,
    highlightMissing: false,
    unmappedFields: undefined,
    watermark: false,
  },
)

/** 水印色调随模板底色自适应：深色模板浅水印、浅色模板深灰水印 */
const watermarkTone = computed(() =>
  watermarkToneFor({
    background: props.template.label.background,
    decorSvg: props.template.label.decorSvg,
  }),
)

/** 品牌图形标定位点：浅色水印下用深色点保证可辨识 */
const watermarkDot = computed(() => (watermarkTone.value === 'light' ? '#1e293b' : '#ffffff'))

/**
 * 水印落位自适应：优先底边签名带（印刷厂版权脚注式），依次退到顶边、
 * 右边、左边竖排签名带；四边都被字段占用时用斜向浅水印兜底，
 * 低透明度压在字段上但不遮挡辨识，任何模板都不再出现文字级重叠。
 * 内容形态（纯图标 / 图标+名称 / 图标+域名 / 名称上下排 / 纯文字）
 * 按模板 id 在候选池中轮换，不同模板呈现不同形式。
 */
const watermarkLayout = computed<{
  variant: 'bottom' | 'top' | 'right' | 'left' | 'diagonal'
  content: WatermarkContent
  style: CSSProperties
  innerStyle: CSSProperties
}>(() => {
  const p = watermarkPlacement({
    width: props.template.label.width,
    height: props.template.label.height,
    fields: props.template.fields,
    seed: props.template.id,
  })
  const style: CSSProperties = {
    left: `${p.leftMm}mm`,
    top: `${p.topMm}mm`,
    width: `${p.widthMm}mm`,
    height: `${p.heightMm}mm`,
    fontSize: `${p.fontSizeMm}mm`,
  }
  const innerStyle: CSSProperties = {}
  if (p.variant === 'diagonal') {
    // 全幅容器内文本沿对角线斜放（纯图标幽灵印不旋转）
    if (p.content.kind !== 'icon') innerStyle.transform = `rotate(${-p.rotateDeg}deg)`
  } else if (p.rotateDeg) {
    // 左右竖排签名带：整条带绕左上原点旋转贴边（比 writing-mode 导出更可靠）
    style.transform = `rotate(${p.rotateDeg}deg)`
    style.transformOrigin = '0 0'
  }
  return { variant: p.variant, content: p.content, style, innerStyle }
})

const SAMPLE_FALLBACK: Record<string, string> = {
  seatNo: '12',
  name: '张同学',
  room: '考场-1',
  examId: '2025053002',
}

const decorUid = `u${++decorInstanceSeq}`

const decorSvg = computed(() => {
  const svg = props.template.label.decorSvg
  if (!svg) return null
  const safe = sanitizeDecorSvg(svg)
  return safe ? uniquifySvgIds(safe, decorUid) : null
})

const templateFontStack = computed(() =>
  withRareCJKFallback(
    combineFontStacks(
      props.template.fontFamilyEn,
      props.template.fontFamily ?? DEFAULT_FONT_STACK,
    ),
  ),
)

const rootStyle = computed<CSSProperties>(() => {
  const { label, showLabelBorder } = props.template
  return {
    position: 'relative',
    width: `${label.width}mm`,
    height: `${label.height}mm`,
    borderRadius: `${label.radius ?? 0}mm`,
    background: label.background ?? '#ffffff',
    border: showLabelBorder
      ? `${label.borderWidth ?? 0.2}mm solid ${label.borderColor ?? '#334155'}`
      : 'none',
    boxSizing: 'border-box',
    overflow: 'hidden',
    // 模板级默认字体放在卡片根节点由各字段自然继承，避免每个字段内联重复数百字节的 font-family
    fontFamily: templateFontStack.value,
  }
})

function textOf(field: TemplateField): string {
  if (field.fixedText != null) return field.fixedText
  // 镜像字段：取源字段的内容（如折叠桌牌上半区重复下半区数据）
  const source = field.mirrorOf
    ? (props.template.fields.find((f) => f.id === field.mirrorOf) ?? field)
    : field
  if (props.sampleMode) {
    const sample =
      source.sample && source.sample !== 'photo'
        ? source.sample
        : (props.template.sampleData?.[source.id] ??
          SAMPLE_FALLBACK[source.id] ??
          source.label ??
          source.id)
    return currentLocale() === 'en'
      ? localizeSampleText(sample, source.label ?? source.id, tr)
      : sample
  }
  return props.texts?.[source.id] ?? ''
}

/**
 * 二维码字段：取该行单元格文本本地编码（纠错 M），空值不渲染；
 * 文本过长（超出 QR 容量）时也不渲染，不让单张卡拖垮整页
 */
function qrSvgOf(field: TemplateField): string | null {
  const value = textOf(field).trim()
  if (!value) return null
  try {
    return qrToSvg(value, 'M')
  } catch {
    return null
  }
}

/** 字段 id → 二维码 SVG（仅有值的 qr 字段），每次渲染只编码一遍 */
const qrSvgs = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const field of props.template.fields) {
    if (field.type !== 'qr') continue
    const svg = qrSvgOf(field)
    if (svg) out[field.id] = svg
  }
  return out
})

/** 二维码按字段内框短边取方 */
function qrBoxStyle(field: TemplateField): CSSProperties {
  const pad = field.padding ?? 0.8
  const side = Math.max(0, Math.min(field.width, field.height) - pad * 2)
  return { width: `${side}mm`, height: `${side}mm` }
}

function imageSrcOf(field: TemplateField): string | null {
  if (field.imageSrc) return field.imageSrc
  if (props.sampleMode) return null
  return props.photoSrc ?? null
}

function fieldStyle(field: TemplateField): CSSProperties {
  const pad = field.padding ?? 0.8
  const align = field.align ?? 'center'
  const lineHeight = field.lineHeight ?? 1.15
  const maxLines = field.maxLines ?? 1
  return {
    left: `${field.x}mm`,
    top: `${field.y}mm`,
    width: `${field.width}mm`,
    height: `${field.height}mm`,
    fontSize: `${field.fontSize ?? 12}pt`,
    ...(field.fontWeight && field.fontWeight !== 'normal' ? { fontWeight: field.fontWeight } : {}),
    ...(align !== 'center' ? { textAlign: align } : {}),
    // 分散对齐：最后一行（含单行姓名）也拉满字段宽度，两字名与三字名等宽对齐
    ...(align === 'justify' ? { textAlignLast: 'justify' as const } : {}),
    color: field.color ?? (field.fontWeight === 'bold' ? '#0f172a' : '#334155'),
    // 仅在字段覆盖模板默认字体时才输出内联 fontFamily，其余由卡片根节点继承
    ...(field.fontFamily != null || field.fontFamilyEn != null
      ? {
          fontFamily: withRareCJKFallback(
            combineFontStacks(
              field.fontFamilyEn ?? props.template.fontFamilyEn,
              field.fontFamily ?? props.template.fontFamily ?? DEFAULT_FONT_STACK,
            ),
          ),
        }
      : {}),
    ...(field.letterSpacing != null ? { letterSpacing: `${field.letterSpacing}em` } : {}),
    ...(lineHeight !== 1.15 ? { lineHeight: String(lineHeight) } : {}),
    padding: `${pad}mm`,
    ...(field.border
      ? { border: `${field.borderWidth ?? 0.2}mm solid ${field.borderColor ?? '#64748b'}` }
      : {}),
    ...(field.radius ? { borderRadius: `${field.radius}mm` } : {}),
    ...(field.background ? { background: field.background } : {}),
    ...(field.rotate ? { transform: `rotate(${field.rotate}deg)` } : {}),
    ...(field.verticalAlign === 'top'
      ? { justifyContent: 'flex-start' }
      : field.verticalAlign === 'bottom'
        ? { justifyContent: 'flex-end' }
        : {}),
    ...(maxLines !== 1 ? { '--max-lines': String(maxLines) } : {}),
  }
}

/** 未映射字段：预览中浅色虚线框 + 「字段名 未映射」小字，无需勾选高亮也能一眼看出 */
function isUnmapped(field: TemplateField): boolean {
  return (
    !props.sampleMode &&
    (field.type === 'text' || field.type === 'qr') &&
    field.fixedText == null &&
    field.mirrorOf == null &&
    !!props.unmappedFields?.has(field.id) &&
    !textOf(field).trim()
  )
}

function fieldClasses(field: TemplateField): Record<string, boolean> {
  const empty = !props.sampleMode && props.highlightMissing
  return {
    'label-field--hero': field.emphasis === 'hero',
    'label-field--unmapped': isUnmapped(field),
    'label-field--empty':
      empty &&
      (field.type === 'text' || field.type === 'qr') &&
      field.fixedText == null &&
      !textOf(field).trim(),
    'label-field--photo-missing': empty && field.type === 'image' && !imageSrcOf(field),
    // 矢量图标（SVG data URL）：完整等比显示且无照片底色
    'label-field--vector':
      field.type === 'image' && !!field.imageSrc?.startsWith('data:image/svg'),
  }
}
</script>

<template>
  <div :style="rootStyle">
    <div v-if="decorSvg" class="label-decor" aria-hidden="true" v-html="decorSvg"></div>
    <template v-for="field in template.fields" :key="field.id">
      <div
        v-if="field.type === 'text'"
        v-autofit="field.fontSize ?? 12"
        :data-justify="field.align === 'justify' ? '1' : undefined"
        class="label-field label-field--text"
        :class="fieldClasses(field)"
        :style="fieldStyle(field)"
      >
        <span class="label-field__body">
          <span v-if="field.caption" class="label-field__caption">{{ tr(field.caption) }}</span>
          <span class="label-field__content">{{ textOf(field) }}</span>
        </span>
        <span v-if="isUnmapped(field)" class="label-field__unmapped" aria-hidden="true">{{ t('（空）') }}</span>
      </div>
      <div
        v-else-if="field.type === 'qr'"
        class="label-field label-field--qr"
        :class="fieldClasses(field)"
        :style="fieldStyle(field)"
      >
        <div
          v-if="qrSvgs[field.id]"
          class="label-field__qr"
          :style="qrBoxStyle(field)"
          role="img"
          :aria-label="t('二维码')"
          v-html="qrSvgs[field.id]"
        ></div>
        <span v-if="isUnmapped(field)" class="label-field__unmapped" aria-hidden="true">{{ t('（空）') }}</span>
      </div>
      <div
        v-else
        class="label-field label-field--image"
        :class="fieldClasses(field)"
        :style="fieldStyle(field)"
      >
        <img
          v-if="imageSrcOf(field)"
          :src="imageSrcOf(field)!"
          :alt="field.imageSrc != null ? t('模板图片素材') : t('标签照片')"
        />
        <span v-else class="label-field__placeholder">{{ field.imageSrc != null ? tr('图片') : tr('照片') }}</span>
      </div>
    </template>
    <div
      v-if="watermark"
      class="label-watermark"
      :class="{
        'label-watermark--light': watermarkTone === 'light',
        'label-watermark--diagonal': watermarkLayout.variant === 'diagonal',
        'label-watermark--ghost-icon':
          watermarkLayout.variant === 'diagonal' && watermarkLayout.content.kind === 'icon',
      }"
      :style="watermarkLayout.style"
      :data-variant="watermarkLayout.variant"
      :data-kind="watermarkLayout.content.kind"
      aria-hidden="true"
    >
      <template v-if="watermarkLayout.variant === 'diagonal'">
        <!-- 纯图标幽灵印：不旋转，整幅居中 -->
        <BrandMark
          v-if="watermarkLayout.content.kind === 'icon'"
          class="label-watermark__glyph"
          :dot="watermarkDot"
        />
        <span v-else class="label-watermark__diag" :style="watermarkLayout.innerStyle">
          <span
            v-if="watermarkLayout.content.kind === 'stacked'"
            class="label-watermark__stack"
          >
            <span>{{ watermarkLayout.content.line1 }}</span>
            <span>{{ watermarkLayout.content.line2 }}</span>
          </span>
          <span
            v-else-if="watermarkLayout.content.kind === 'iconStacked'"
            class="label-watermark__stack"
          >
            <BrandMark class="label-watermark__icon label-watermark__icon--lg" :dot="watermarkDot" />
            <span>{{ watermarkLayout.content.text }}</span>
          </span>
          <template v-else>
            <BrandMark
              v-if="watermarkLayout.content.kind === 'iconLine'"
              class="label-watermark__icon"
              :dot="watermarkDot"
            />
            <span>{{ watermarkLayout.content.text }}</span>
          </template>
        </span>
      </template>
      <template v-else>
        <span class="label-watermark__rule" />
        <BrandMark
          v-if="watermarkLayout.content.kind === 'icon' || watermarkLayout.content.kind === 'iconLine'"
          class="label-watermark__icon"
          :dot="watermarkDot"
        />
        <span v-if="watermarkLayout.content.kind !== 'icon'" class="label-watermark__text">{{
          'text' in watermarkLayout.content ? watermarkLayout.content.text : ''
        }}</span>
        <span class="label-watermark__rule" />
      </template>
    </div>
  </div>
</template>
