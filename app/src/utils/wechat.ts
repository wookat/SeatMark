import { reactive } from 'vue'

/** 微信内置浏览器 UA 检测（micromessenger）；不含微信开发者工具 */
export function isWeChatBrowser(ua?: string): boolean {
  const value = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  return /micromessenger/i.test(value)
}

/** 微信引导浮层「本次会话已看过」的 sessionStorage 键（保留导出兼容） */
export const WECHAT_GUIDE_SEEN_KEY = 'seatmark.wechat-guide-seen.v1'

export interface WeChatExportSheetOptions {
  /** 微信内优先推荐：转成高清 PNG 图片长按保存或转发给打印店 */
  onExportPng?: () => void
  /** 仍需继续执行 PDF/打印时的回调 */
  onContinuePdf?: () => void
  /** 复制给电脑端打开的链接（默认当前页 URL） */
  shareUrl?: string
}

/**
 * 微信端按需导出分流面板状态：
 * 不再在进站时弹全屏遮罩劝退访客，仅当微信用户真正点击导出 PDF/打印时唤起，
 * 提供「转高清图长按保存」「复制链接发文件传输助手到电脑打印」「右上角在浏览器打开」三条闭环路径。
 */
export const wechatExportSheet = reactive<{
  open: boolean
  onExportPng: (() => void) | null
  onContinuePdf: (() => void) | null
  shareUrl: string
}>({
  open: false,
  onExportPng: null,
  onContinuePdf: null,
  shareUrl: '',
})

export function openWeChatExportSheet(options: WeChatExportSheetOptions = {}): void {
  wechatExportSheet.onExportPng = options.onExportPng ?? null
  wechatExportSheet.onContinuePdf = options.onContinuePdf ?? null
  wechatExportSheet.shareUrl =
    options.shareUrl ?? (typeof window !== 'undefined' ? window.location.href : 'https://www.seatmark.cn/studio')
  wechatExportSheet.open = true
}

export function closeWeChatExportSheet(): void {
  wechatExportSheet.open = false
}
