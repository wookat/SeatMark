// @vitest-environment jsdom
/**
 * PreviewArea 导出按钮排版：唯一主 CTA「导出 PDF」单行不换行、额度角标内联在按钮内不骑压边缘。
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

describe('PreviewArea 导出按钮排版', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('PDF 主按钮 whitespace-nowrap，额度角标内联不绝对定位骑压边缘', async () => {
    useWorkspaceStore().useDemoData()
    const wrapper = mount(PreviewArea, {
      global: { stubs: { LabelSheet: true, CalibrationDialog: true, DuplexGuideDialog: true, Teleport: true } },
    })
    await wrapper.vm.$nextTick()
    const pdf = wrapper.get('[data-testid="export-pdf-button"]')
    expect(pdf.classes()).toContain('whitespace-nowrap')
    expect(pdf.classes()).toContain('btn-primary')
    const badge = pdf.find('[data-testid="export-quota-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.classes()).not.toContain('absolute')
    expect(badge.classes().some((c) => /^-?(top|right)-/.test(c))).toBe(false)
    expect(pdf.findAll('span').some((s) => s.classes().includes('absolute'))).toBe(false)
    wrapper.unmount()
  })
})
