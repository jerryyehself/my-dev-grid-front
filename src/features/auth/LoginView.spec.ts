import { describe, it, expect } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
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
    // 這裡只守住「兩個 <p> 都帶 mb-0」，避免有人拿掉後又疊出 44px。
    // 用會同時顯示說明與錯誤框、又保留登入鈕的情況（不認得的錯誤代碼）
    const wrapper = await mountLogin('?auth_error=xyz')

    expect(wrapper.find('h1 + p').classes()).toContain('mb-0')
    expect(wrapper.find('[role="alert"]').classes()).toContain('mb-0')
  })

  describe('帳號沒有開放登入（?auth_error=not_authorized）', () => {
    it('它應該只說一句「這個帳號沒有開放登入。」', async () => {
      const wrapper = await mountLogin('?auth_error=not_authorized')

      expect(wrapper.find('[role="alert"]').text()).toBe('這個帳號沒有開放登入。')
      // 舊文案「登入失敗」會讓人以為重試有用
      expect(wrapper.text()).not.toContain('登入失敗')
      expect(wrapper.text()).not.toContain('綁定')
    })

    it('它應該沒有任何登入鈕（重新登入同一個帳號沒有用），只給回首頁', async () => {
      const wrapper = await mountLogin('?auth_error=not_authorized')

      const links = wrapper.findAll('a')
      expect(links.map((a) => a.text())).toEqual(['回首頁'])
      expect(links[0]?.attributes('href')).toBe('/')
      expect(wrapper.text()).not.toContain('用 Google 登入')
      expect(wrapper.text()).not.toContain('用 LINE 登入')
      expect(wrapper.html()).not.toMatch(/\/auth\/token\//)
      expect(wrapper.find('button').exists()).toBe(false)
    })

    it('它應該把錯誤框用 mb-0 蓋掉全站 p 的下距', async () => {
      const wrapper = await mountLogin('?auth_error=not_authorized')

      expect(wrapper.find('[role="alert"]').classes()).toContain('mb-0')
    })

    it('它應該在同時帶 redirect 時仍只顯示拒絕訊息，不顯示「需要登入」', async () => {
      const wrapper = await mountLogin('?auth_error=not_authorized&redirect=/admin')

      expect(wrapper.text()).not.toContain('需要登入')
      expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['回首頁'])
    })
  })

  describe('沒登入就開後台網址、被導來（?redirect=…）', () => {
    it('它應該加一句說明這個頁面需要登入，登入鈕照舊在', async () => {
      const wrapper = await mountLogin('?redirect=/admin')

      expect(wrapper.find('[role="status"]').text()).toBe('這個頁面需要登入。')
      // 這不是錯誤：不用 alert
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['用 Google 登入', '用 LINE 登入'])
    })

    it('它應該不承諾「登入後會回到原本的頁面」，因為登入成功目前一律去 /admin', async () => {
      const wrapper = await mountLogin('?redirect=/articles/manage')

      expect(wrapper.text()).not.toContain('回到原本的頁面')
    })

    it.each([
      { label: '沒有 redirect', query: '' },
      { label: 'redirect 是空字串', query: '?redirect=' },
      { label: '外部網址', query: '?redirect=https://example.com' },
      { label: '協定相對網址', query: '?redirect=//example.com' },
      { label: '反斜線', query: '?redirect=/%5Cexample.com' },
      { label: '含換行的值', query: '?redirect=/admin%0A' },
    ])('它應該在 $label 時不顯示說明（只有站內路徑才算被導來）', async ({ query }) => {
      const wrapper = await mountLogin(query)

      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })
  })

  it('它應該在認得的錯誤代碼 state_expired 時顯示它自己的說明，登入鈕留著', async () => {
    const wrapper = await mountLogin('?auth_error=state_expired')

    expect(wrapper.find('[role="alert"]').text()).toBe('登入沒有完成，請再試一次。')
    expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['用 Google 登入', '用 LINE 登入'])
  })

  it.each([
    { label: '一般字串', code: 'xyz' },
    { label: 'HTML 片段', code: '<script>x' },
    { label: '近似已知代碼', code: 'not_authorized2' },
    { label: '大小寫不同的已知代碼', code: 'STATE_EXPIRED' },
    { label: 'Object 原型上的屬性名', code: 'constructor' },
    { label: '很長的字串', code: 'a'.repeat(300) },
    { label: '中文', code: '假的錯誤訊息' },
  ])('它應該在不認得的錯誤代碼（$label）時只顯示同一句通用說明，不回顯代碼', async ({ code }) => {
    const wrapper = await mountLogin(`?auth_error=${encodeURIComponent(code)}`)

    expect(wrapper.find('[role="alert"]').text()).toBe('登入失敗，請再試一次。')
    expect(wrapper.text()).not.toContain(code)
    expect(wrapper.html()).not.toContain(code)
    expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['用 Google 登入', '用 LINE 登入'])
  })

  it('它應該在 auth_error 重複出現（陣列）時當成沒有錯誤代碼', async () => {
    const wrapper = await mountLogin('?auth_error=a&auth_error=b')

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('它應該在沒有錯誤時不顯示錯誤框', async () => {
    const wrapper = await mountLogin()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  // RouterView 沒有 key：同一個登入頁元件在 /login 的不同網址之間換時不會重建，畫面要跟著網址走
  describe('同一個元件換網址（不重新掛載）', () => {
    async function navigate(wrapper: Awaited<ReturnType<typeof mountLogin>>, to: string) {
      await wrapper.vm.$router.push(to)
      await flushPromises()
    }

    it('它應該從 ?redirect= 換到普通登入網址時拿掉「這個頁面需要登入。」', async () => {
      const wrapper = await mountLogin('?redirect=%2Fadmin')
      expect(wrapper.find('[role="status"]').text()).toBe('這個頁面需要登入。')

      await navigate(wrapper, '/login')

      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })

    it('它應該從普通登入網址換到 ?redirect= 時顯示「這個頁面需要登入。」', async () => {
      const wrapper = await mountLogin()

      await navigate(wrapper, '/login?redirect=%2Fadmin')

      expect(wrapper.find('[role="status"]').text()).toBe('這個頁面需要登入。')
    })

    it('它應該從帳號被拒換回普通登入網址時，拿掉拒絕訊息並把登入鈕放回來', async () => {
      const wrapper = await mountLogin('?auth_error=not_authorized')
      expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['回首頁'])

      await navigate(wrapper, '/login')

      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['用 Google 登入', '用 LINE 登入'])
    })

    it('它應該從普通登入網址換到帳號被拒時，換成拒絕畫面、拿掉登入鈕', async () => {
      const wrapper = await mountLogin()

      await navigate(wrapper, '/login?auth_error=not_authorized')

      expect(wrapper.find('[role="alert"]').text()).toBe('這個帳號沒有開放登入。')
      expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['回首頁'])
    })

    it('它應該在錯誤代碼換掉時跟著換說明（state_expired → 不認得的代碼 → 沒有）', async () => {
      const wrapper = await mountLogin('?auth_error=state_expired')
      expect(wrapper.find('[role="alert"]').text()).toBe('登入沒有完成，請再試一次。')

      await navigate(wrapper, '/login?auth_error=xyz')
      expect(wrapper.find('[role="alert"]').text()).toBe('登入失敗，請再試一次。')

      await navigate(wrapper, '/login')
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    })
  })
})
