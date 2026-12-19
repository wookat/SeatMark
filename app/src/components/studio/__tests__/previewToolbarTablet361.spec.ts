// @vitest-environment jsdom
/**
 * PreviewArea 缩放默认值与跨端操作栏：全端默认「适应宽度」消除横向滚动条，
 * 桌面端通过底部悬浮药丸切换缩放，移动端提供拇指热区底栏。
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

describe('PreviewArea 全端适应宽度与底部控制栏', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('默认缩放为「适应宽度」并可通过悬浮条切换缩放比例', async () => {
    const wrapper = mountPreview()
    await wrapper.vm.$nextTick()
    const zoom = wrapper.get('[data-testid="preview-zoom-select"]')
    expect(zoom.get('button').text()).toContain('适应宽度')

    await zoom.get('button').trigger('click')
    const option = zoom.findAll('[role="option"]').find((o) => o.text().includes('200%'))!
    await option.trigger('click')
    expect(zoom.get('button').text()).toContain('200%')
    wrapper.unmount()
  })

  it('移动端预览底栏包含选项、PNG 与主导出 PDF 按钮', async () => {
    const wrapper = mountPreview()
    await wrapper.vm.$nextTick()
    const bar = wrapper.get('[data-testid="mobile-preview-bar"]')
    expect(bar.text()).toContain('选项')
    expect(bar.text()).toContain('PNG')
    expect(bar.text()).toContain('导出 PDF')
    wrapper.unmount()
  })
})
