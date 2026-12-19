// @vitest-environment jsdom
/**
 * PreviewArea 单行顶部工具栏与悬浮画布控制条（Canva / Figma 工作台布局）：
 * 顶部单行固定展示文档汇总 + 导出动作；翻页与缩放下沉至画布底部悬浮药丸条，任意平板/桌面宽度永不折行。
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import PreviewArea from '@/components/studio/PreviewArea.vue'
import { useWorkspaceStore } from '@/stores/workspace'

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function mountPreview() {
  useWorkspaceStore().useDemoData()
  return mount(PreviewArea, {
    global: { stubs: { LabelSheet: true, CalibrationDialog: true, DuplexGuideDialog: true, Teleport: true } },
  })
}

describe('PreviewArea 单行工具栏与悬浮画布控制条', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('顶部摘要展示「N 个标签 · P 页 · 纸张」且演示数据时自带内联清空胶囊', async () => {
    const wrapper = mountPreview()
    await wrapper.vm.$nextTick()
    const ws = useWorkspaceStore()
    const summary = wrapper.get('[data-testid="preview-toolbar-summary"]')
    const text = summary.text()
    expect(text).toContain(`${ws.excel.rows.length} 个标签`)
    expect(text).toContain(`${ws.totalPages} 页`)
    expect(text.endsWith(' · A4')).toBe(true)
    expect(wrapper.find('[data-testid="studio-demo-pill"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('工具栏保持 sticky 单行；导出按钮保留完整 aria-label 与 testid', async () => {
    const wrapper = mountPreview()
    await wrapper.vm.$nextTick()
    const toolbar = wrapper.get('[data-testid="preview-toolbar"]')
    expect(toolbar.classes()).toContain('sticky')

    const pdf = wrapper.get('[data-testid="export-pdf-button"]')
    expect(pdf.attributes('aria-label')).toBe('图片版 PDF（推荐）')
    expect(pdf.attributes('title')).toContain('PDF')
    expect(pdf.find('[data-testid="export-quota-badge"]').exists()).toBe(true)

    const png = wrapper.get('[data-testid="export-png-button"]')
    expect(png.attributes('aria-label')).toBe('图片 PNG')

    const print = wrapper.findAll('button').find((b) => b.text().includes('矢量 PDF'))!
    expect(print.attributes('aria-label')).toBe('打印 / 矢量 PDF')
    wrapper.unmount()
  })

  it('翻页器与缩放控件位于画布底部悬浮条，不挤占顶部工具栏', async () => {
    const wrapper = mountPreview()
    await wrapper.vm.$nextTick()
    const bar = wrapper.get('[data-testid="canvas-floating-bar"]')
    expect(bar.find('input[type="number"]').exists()).toBe(true)
    expect(bar.find('[data-testid="preview-zoom-select"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
