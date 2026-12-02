import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { flushPromises } from '@vue/test-utils'
import AuthNotice from './AuthNotice.vue'
import { useAuthStore } from '@/stores/useAuthStore'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/articles', component: { template: '<div />' } },
  ],
})
const mountNotice = () => mount(AuthNotice, { global: { plugins: [router] } })

describe('AuthNotice', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('它應該在沒有提示時只留一個空的 aria-live 區塊', () => {
    const wrapper = mountNotice()
    expect(wrapper.attributes('aria-live')).toBe('polite')
    expect(wrapper.text()).toBe('')
  })

  it('它應該在成功提示時顯示文字，並在 5 秒後自己消失', async () => {
    const auth = useAuthStore()
    const wrapper = mountNotice()
    auth.setNotice({ tone: 'success', text: '已登入：Jerry' })
    await nextTick()
    expect(wrapper.find('[role="status"]').text()).toContain('已登入：Jerry')

    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(auth.notice).toBeNull()
    expect(wrapper.text()).toBe('')
  })

  it('它應該在錯誤提示時使用 role="alert"，不會自己消失，按關閉才收起來', async () => {
    const auth = useAuthStore()
    const wrapper = mountNotice()
    auth.setNotice({ tone: 'error', text: '登入失敗' })
    await nextTick()
    expect(wrapper.find('[role="alert"]').text()).toContain('登入失敗')

    vi.advanceTimersByTime(60000)
    await nextTick()
    expect(auth.notice).not.toBeNull()

    await wrapper.find('button[aria-label="關閉提示"]').trigger('click')
    expect(auth.notice).toBeNull()
  })

  describe('登出失敗卡片', () => {
    const logoutFailed = { tone: 'error', title: '登出沒有完成', text: '目前仍是登入狀態。', action: 'logout' } as const

    it('它應該顯示標題、一句說明與「再按一次登出」，不會自己消失', async () => {
      const auth = useAuthStore()
      const wrapper = mountNotice()
      auth.setNotice(logoutFailed)
      await nextTick()

      const alert = wrapper.get('[role="alert"]')
      expect(alert.text()).toContain('登出沒有完成')
      expect(alert.text()).toContain('目前仍是登入狀態。')
      expect(alert.findAll('button').map((b) => b.text())).toContain('再按一次登出')
      // 圓圈驚嘆號：不只靠顏色
      expect(alert.get('span[aria-hidden="true"]').text()).toBe('!')

      vi.advanceTimersByTime(60000)
      await nextTick()
      expect(auth.notice).not.toBeNull()
    })

    it('它應該在沒有 action 的錯誤提示上不出現「再按一次登出」', async () => {
      const auth = useAuthStore()
      const wrapper = mountNotice()
      auth.setNotice({ tone: 'error', text: '登入失敗' })
      await nextTick()

      expect(wrapper.text()).not.toContain('再按一次登出')
    })

    it('它應該在再按一次登出成功時回首頁並換成「已登出」', async () => {
      vi.useRealTimers()
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: '已登出。' }), { status: 200 })))
      await router.push('/articles')
      const auth = useAuthStore()
      auth.token = 't'
      const wrapper = mountNotice()
      auth.setNotice(logoutFailed)
      await nextTick()

      await wrapper.findAll('button').find((b) => b.text() === '再按一次登出')!.trigger('click')
      await flushPromises()

      expect(auth.isAuthenticated).toBe(false)
      expect(auth.notice).toEqual({ tone: 'success', text: '已登出' })
      expect(router.currentRoute.value.path).toBe('/')
      vi.unstubAllGlobals()
    })

    it('它應該在再按一次仍失敗時留在原頁、保留登入狀態與這張卡片', async () => {
      vi.useRealTimers()
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
      await router.push('/articles')
      const auth = useAuthStore()
      auth.token = 't'
      const wrapper = mountNotice()
      auth.setNotice(logoutFailed)
      await nextTick()

      await wrapper.findAll('button').find((b) => b.text() === '再按一次登出')!.trigger('click')
      await flushPromises()

      expect(auth.isAuthenticated).toBe(true)
      expect(router.currentRoute.value.path).toBe('/articles')
      expect(wrapper.text()).toContain('登出沒有完成')
      vi.unstubAllGlobals()
    })
  })
})
