// @vitest-environment jsdom
/**
 * PreviewArea 显示选项悬浮弹层：低频显示开关（裁切线 / 高亮缺失 / 裁切排序 / 打印校准）
 * 统一收纳进点击展开的悬浮弹层，永不撑高单行顶部工具栏。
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

describe('PreviewArea 显示选项悬浮弹层', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('默认收起不占位，点击后展开悬浮面板含低频复选框与打印校准，主导出按钮留在工具栏外部', async () => {
    useWorkspaceStore().useDemoData()
    const wrapper = mount(PreviewArea, {
      global: { stubs: { LabelSheet: true, CalibrationDialog: true, DuplexGuideDialog: true, Teleport: true } },
    })
    await wrapper.vm.$nextTick()

    const toggle = wrapper.get('[data-testid="display-options-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="display-options-panel"]').exists()).toBe(false)

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const panel = wrapper.get('[data-testid="display-options-panel"]')
    expect(panel.findAll('input[type="checkbox"]').length).toBeGreaterThanOrEqual(3)
    expect(panel.text()).toContain('打印校准')

    const pdf = wrapper.get('[data-testid="export-pdf-button"]')
    expect(panel.element.contains(pdf.element)).toBe(false)
    const vectorPdf = wrapper.findAll('span').find((s) => s.text().includes('矢量 PDF'))
    expect(vectorPdf).toBeTruthy()
    wrapper.unmount()
  })
})
