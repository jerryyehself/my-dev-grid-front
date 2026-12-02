import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import BaseButton from './BaseButton.vue'

describe('BaseButton', () => {
  it('它應該將 slot 內容顯示在按鈕裡', () => {
    const wrapper = mount(BaseButton, { slots: { default: '<span>儲存變更</span>' } })

    expect(wrapper.get('button span').text()).toBe('儲存變更')
  })

  it('它應該預設套用 primary 的代表 class', () => {
    const wrapper = mount(BaseButton)

    expect(wrapper.get('button').classes()).toContain('rounded-full')
  })

  it.each([
    { variant: 'primary', representative: 'rounded-full' },
    { variant: 'ghost', representative: 'px-1' },
    { variant: 'tab', representative: 'rounded-t' },
    { variant: 'page', representative: 'rounded-xs' },
    { variant: 'add', representative: 'border-dashed' },
    { variant: 'solid', representative: 'bg-(--bg-selected)' },
  ] as const)('它應該為 $variant 套用對應的代表 class', ({ variant, representative }) => {
    const wrapper = mount(BaseButton, { props: { variant } })

    expect(wrapper.get('button').classes()).toContain(representative)
  })

  it.each(['tab', 'page'] as const)('它應該讓 %s 樣式隨 active 切換', async (variant) => {
    const wrapper = mount(BaseButton, { props: { variant, active: false } })
    const button = wrapper.get('button')

    expect(button.classes()).not.toContain('font-bold')
    await wrapper.setProps({ active: true })
    expect(button.classes()).toContain('font-bold')
    await wrapper.setProps({ active: false })
    expect(button.classes()).not.toContain('font-bold')
  })

  it('它應該將 disabled 與 aria-label 傳到原生 button', () => {
    const wrapper = mount(BaseButton, {
      attrs: { disabled: true, 'aria-label': '儲存文章' },
    })
    const button = wrapper.get('button')

    expect(button.element.disabled).toBe(true)
    expect(button.attributes()).toHaveProperty('disabled')
    expect(button.attributes('aria-label')).toBe('儲存文章')
  })

  it('它應該將原生 click 事件傳給呼叫端', async () => {
    const onClick = vi.fn()
    const wrapper = mount(BaseButton, { attrs: { onClick } })

    await wrapper.get('button').trigger('click')

    expect(onClick).toHaveBeenCalledOnce()
    expect(onClick.mock.calls[0]?.[0]).toBeInstanceOf(MouseEvent)
  })

  it('它應該記錄未傳 type 時沒有該屬性，原生 type 預設為 submit', () => {
    const wrapper = mount(BaseButton)
    const button = wrapper.get('button')

    expect(button.attributes('type')).toBeUndefined()
    expect(button.element.type).toBe('submit')
  })

  it('它應該保留呼叫端明確指定的 button type', () => {
    const wrapper = mount(BaseButton, { attrs: { type: 'button' } })

    expect(wrapper.get('button').attributes('type')).toBe('button')
    expect(wrapper.get('button').element.type).toBe('button')
  })

  describe('solid（實心主按鈕）', () => {
    it('它應該是 44px 高、6px 圓角、實心的 --bg-selected 配 --text-on-selected，不帶其他變體的等寬字', () => {
      const classes = mount(BaseButton, { props: { variant: 'solid' } }).get('button').classes()

      expect(classes).toEqual(
        expect.arrayContaining(['min-h-11', 'rounded-[6px]', 'bg-(--bg-selected)', 'text-(--text-on-selected)', 'font-sans']),
      )
      expect(classes).not.toContain('font-mono')
      expect(classes).not.toContain('rounded-full')
    })

    it('它應該讓其他變體照舊用等寬字', () => {
      expect(mount(BaseButton, { props: { variant: 'primary' } }).get('button').classes()).toContain('font-mono')
    })

    it('它應該在給 to 時畫成站內連結（a），外觀一樣；沒給時是 button', async () => {
      const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
      const link = mount(BaseButton, { props: { variant: 'solid', to: '/' }, slots: { default: '回首頁' }, global: { plugins: [router] } })

      expect(link.element.tagName).toBe('A')
      expect(link.attributes('href')).toBe('/')
      expect(link.classes()).toContain('bg-(--bg-selected)')
      expect(mount(BaseButton, { props: { variant: 'solid' } }).element.tagName).toBe('BUTTON')
    })
  })
})
