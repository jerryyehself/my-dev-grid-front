import { describe, expect, it, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import LoadFailedNotice from './LoadFailedNotice.vue'

describe('LoadFailedNotice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('notice（有示範資料頂替）', () => {
    it('它應該顯示標題、示範資料說明、技術細節小字與重新載入，且是 alert', () => {
      const wrapper = mount(LoadFailedNotice, {
        props: { title: '文章清單暫時載不到', message: '伺服器錯誤（500）' },
      })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.text()).toContain('文章清單暫時載不到')
      expect(wrapper.text()).toContain('以下是示範資料，不是最新內容。')
      expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe('伺服器錯誤（500）')
      expect(wrapper.get('button').text()).toBe('重新載入')
    })

    it('它應該在 message 是空字串時整行不畫細節小字，其餘（標題、說明、重新載入）照舊', () => {
      const wrapper = mount(LoadFailedNotice, { props: { title: '文章清單暫時載不到', message: '' } })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.text()).toContain('文章清單暫時載不到')
      expect(wrapper.text()).toContain('以下是示範資料，不是最新內容。')
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
      expect(wrapper.get('button').text()).toBe('重新載入')
    })

    it('它應該 panel 樣式可以換說明句、沒給就用通用那句；notice 樣式不看 text', () => {
      const custom = mount(LoadFailedNotice, { props: { variant: 'panel', message: '', title: '標題', text: '請稍後再按重新載入。' } })
      expect(custom.findAll('p').map((p) => p.text())).toEqual(['標題', '請稍後再按重新載入。'])
      const plain = mount(LoadFailedNotice, { props: { variant: 'panel', message: '', title: '標題' } })
      expect(plain.text()).toContain('資料暫時取不到，過一會兒再試一次。')
      const notice = mount(LoadFailedNotice, { props: { variant: 'notice', message: '', title: '標題', text: '不會出現' } })
      expect(notice.text()).toContain('以下是示範資料，不是最新內容。')
      expect(notice.text()).not.toContain('不會出現')
    })

    it('它應該在沒給標題時用通用標題（首頁知識網路面板沒有傳標題）', () => {
      const wrapper = mount(LoadFailedNotice, { props: { message: 'x' } })

      expect(wrapper.text()).toContain('資料暫時載不到')
    })

    it('它應該不只靠顏色：有圓圈驚嘆號（對報讀器隱藏）', () => {
      const wrapper = mount(LoadFailedNotice, { props: { message: 'x' } })
      const bang = wrapper.get('span[aria-hidden="true"]')

      expect(bang.text()).toBe('!')
    })

    it('它應該在按重新載入時呼叫 retry', async () => {
      const retry = vi.fn()
      const wrapper = mount(LoadFailedNotice, { props: { message: 'x', retry } })

      await wrapper.get('button').trigger('click')

      expect(retry).toHaveBeenCalledOnce()
    })

    it('它應該在沒給 retry 時重新整理整個頁面', async () => {
      const reload = vi.fn()
      vi.stubGlobal('location', { ...window.location, reload })
      const wrapper = mount(LoadFailedNotice, { props: { message: 'x' } })

      await wrapper.get('button').trigger('click')

      expect(reload).toHaveBeenCalledOnce()
    })
  })

  describe('panel（沒有示範資料可頂替）', () => {
    it('它應該說資料取不到，不提示範資料，主要動作是實心主按鈕', () => {
      const wrapper = mount(LoadFailedNotice, {
        props: { variant: 'panel', title: '實作清單暫時載不到', message: '伺服器錯誤（503）' },
      })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.text()).toContain('實作清單暫時載不到')
      expect(wrapper.text()).toContain('資料暫時取不到，過一會兒再試一次。')
      expect(wrapper.text()).not.toContain('示範資料')
      const button = wrapper.get('button')
      expect(button.text()).toBe('重新載入')
      expect(button.classes()).toContain('bg-(--bg-selected)')
      expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe('伺服器錯誤（503）')
    })

    it('它應該在 message 是空字串時整行不畫細節小字，其餘照舊', () => {
      const wrapper = mount(LoadFailedNotice, { props: { variant: 'panel', title: '實作清單暫時載不到', message: '' } })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.text()).toContain('實作清單暫時載不到')
      expect(wrapper.text()).toContain('資料暫時取不到，過一會兒再試一次。')
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
      expect(wrapper.get('button').text()).toBe('重新載入')
    })

    it('它應該在按重新載入時呼叫 retry', async () => {
      const retry = vi.fn()
      const wrapper = mount(LoadFailedNotice, { props: { variant: 'panel', message: 'x', retry } })

      await wrapper.get('button').trigger('click')

      expect(retry).toHaveBeenCalledOnce()
    })
  })
})
