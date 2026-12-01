import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import LoginView from './LoginView.vue'

const Stub = { template: '<div />' }

async function mountLogin(query = '') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/login', name: 'login', component: Stub }],
  })
  router.push(`/login${query}`)
  await router.isReady()
  return mount(LoginView, { global: { plugins: [router] } })
}

describe('LoginView：只用 Google／LINE 登入', () => {
  it('它應該只有 Google、LINE 兩個登入連結，沒有 email／密碼表單', async () => {
    const wrapper = await mountLogin()

    const links = wrapper.findAll('a')
    expect(links.map((a) => a.text())).toEqual(['用 Google 登入', '用 LINE 登入'])
    expect(links[0]?.attributes('href')).toMatch(/\/auth\/token\/google\/redirect$/)
    expect(links[1]?.attributes('href')).toMatch(/\/auth\/token\/line\/redirect$/)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('它應該讓說明文字跟錯誤框用 mb-0 蓋掉全站 p 的下距，間距只留 card 的 gap-6', async () => {
    // jsdom 不載入 base.css，量不到實際 px；實際 24px 由瀏覽器量過（見 PR 說明）。
    // 這裡只守住「兩個 <p> 都帶 mb-0」，避免有人拿掉後又疊出 44px
    const wrapper = await mountLogin('?auth_error=not_authorized')

    expect(wrapper.find('h1 + p').classes()).toContain('mb-0')
    expect(wrapper.find('[role="alert"]').classes()).toContain('mb-0')
  })

  it('它應該在 OAuth 帳號沒綁定時顯示說明', async () => {
    const wrapper = await mountLogin('?auth_error=not_authorized')

    expect(wrapper.find('[role="alert"]').text()).toBe(
      '登入失敗：這個 Google／LINE 帳號還沒綁定管理員帳號。',
    )
  })

  it('它應該在不認得的錯誤代碼時帶出代碼', async () => {
    const wrapper = await mountLogin('?auth_error=xyz')

    expect(wrapper.find('[role="alert"]').text()).toBe('登入失敗（錯誤代碼：xyz），請再試一次。')
  })

  it('它應該在沒有錯誤時不顯示錯誤框', async () => {
    const wrapper = await mountLogin()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
