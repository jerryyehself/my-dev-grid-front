import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import NotFoundView from './NotFoundView.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
})

const robotsMeta = () => document.head.querySelector('meta[name="robots"]')

// vue-router 的 web history 在每一筆 history.state 記 back（上一個站內位置），整頁載入的第一筆是 null
const setHistoryState = (state: unknown) => window.history.replaceState(state, '')
const primaryAction = (w: ReturnType<typeof mount>) => w.findAll('a, button').find((el) => /^回(上一頁|首頁)$/.test(el.text()))!

describe('NotFoundView', () => {
  afterEach(() => {
    setHistoryState(null)
    vi.restoreAllMocks()
  })

  it('它應該說明找不到、不寫小字 404，也不列去處清單', () => {
    const wrapper = mount(NotFoundView, { global: { plugins: [router] } })
    expect(wrapper.find('h1').text()).toBe('找不到這個頁面')
    expect(wrapper.text()).not.toContain('404')
    expect(wrapper.find('nav').exists()).toBe(false)
    expect(wrapper.find('ul').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('可以從這裡繼續')
    // 唯一的連結或按鈕就是主要動作
    expect(wrapper.findAll('a, button')).toHaveLength(1)
    // 用詞：PROJECTS 一律是「實作」，不是「專案」
    expect(wrapper.text()).not.toContain('專案')
    wrapper.unmount()
  })

  describe('主要動作：回上一頁 或 回首頁', () => {
    it('它應該在有站內上一頁時顯示「回上一頁」，按下去呼叫 router.back()', async () => {
      setHistoryState({ back: '/articles' })
      const back = vi.spyOn(router, 'back').mockImplementation(() => {})
      const wrapper = mount(NotFoundView, { global: { plugins: [router] } })
      const action = primaryAction(wrapper)

      expect(action.text()).toBe('回上一頁')
      expect(action.element.tagName).toBe('BUTTON')
      expect(wrapper.text()).not.toContain('回首頁')
      await action.trigger('click')
      expect(back).toHaveBeenCalledOnce()
      wrapper.unmount()
    })

    it.each([
      { label: '整頁載入的第一筆（back 是 null）', state: { back: null } },
      { label: '沒有 history.state', state: null },
      { label: 'back 不是字串', state: { back: 3 } },
      { label: 'back 是空物件', state: {} },
    ])('它應該在直接進來、沒有站內上一頁（$label）時改顯示「回首頁」連到 /，沒有「回上一頁」', ({ state }) => {
      setHistoryState(state)
      const back = vi.spyOn(router, 'back').mockImplementation(() => {})
      const wrapper = mount(NotFoundView, { global: { plugins: [router] } })
      const action = primaryAction(wrapper)

      expect(action.text()).toBe('回首頁')
      expect(action.element.tagName).toBe('A')
      expect(action.attributes('href')).toBe('/')
      expect(wrapper.text()).not.toContain('回上一頁')
      expect(back).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('它應該只放一顆實心主按鈕', () => {
      setHistoryState({ back: '/articles' })
      const wrapper = mount(NotFoundView, { global: { plugins: [router] } })

      expect(wrapper.findAll('.bg-\\(--bg-selected\\)')).toHaveLength(1)
      wrapper.unmount()
    })
  })

  it('它應該在掛載時加上 robots noindex，離開時拿掉', () => {
    const wrapper = mount(NotFoundView, { global: { plugins: [router] } })
    expect(robotsMeta()?.getAttribute('content')).toBe('noindex')
    wrapper.unmount()
    expect(robotsMeta()).toBeNull()
  })
})
