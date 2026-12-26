import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, type EffectScope } from 'vue'
import { createMemoryHistory, createRouter, createWebHistory, type Router } from 'vue-router'
import {
  CHUNK_ERROR_RETRY,
  CHUNK_ERROR_TITLE,
  CHUNK_ERROR_UNSAVED,
  installChunkReload,
} from './chunkReload'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'
import { useAuthStore } from '@/stores/useAuthStore'

const Page = { template: '<div />' }

/** 跟 Vite 建置後的動態載入一樣：先送出事件，再把同一個錯誤丟出去 */
const chunkMissing = () => {
  const error = new TypeError('Failed to fetch dynamically imported module')
  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }))
  return Promise.reject(error)
}

let graph: () => Promise<typeof Page>
/** 網站的守衛（例如要登入），跟 router/index.ts 一樣排在 installChunkReload 後面 */
let siteGuard: (path: string) => string | true | Promise<string | true>
let router: Router
const page = { assign: vi.fn(), replace: vi.fn(), reload: vi.fn() }
const reach = vi.fn<typeof fetch>()
const reloads = () => [page.assign, page.replace, page.reload].map((f) => f.mock.calls.length)
const message = () => {
  const { notice } = useAuthStore()
  return notice && { title: notice.title, text: notice.text }
}
const failedWith = (text: string) => ({ title: CHUNK_ERROR_TITLE, text })

function install(history = createMemoryHistory()) {
  router = createRouter({
    history,
    routes: [
      { path: '/', component: Page },
      { path: '/about', component: Page },
      { path: '/graph', component: () => graph() },
      { path: '/broken', component: () => Promise.reject(new Error('程式錯誤')) },
      { path: '/guarded', component: Page, beforeEnter: () => '/graph' },
    ],
  })
  installChunkReload(router, page)
  router.beforeEach((to) => siteGuard(to.path))
}

const go = async (path: string) => {
  await router.push(path).catch(() => {})
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  window.sessionStorage.clear()
  graph = chunkMissing
  siteGuard = () => true
  reach.mockReset().mockResolvedValue(new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', reach)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const f of Object.values(page)) f.mockReset()
  install()
})

afterEach(() => {
  router.options.history.destroy()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('installChunkReload', () => {
  it('它應該在頁面檔案載不到時，重新載入一次並直接開到要去的網址', async () => {
    await go('/')
    await go('/graph?focus=1#a')
    expect(page.assign.mock.calls).toEqual([['http://localhost:3000/graph?focus=1#a']])
    expect(reloads()).toEqual([1, 0, 0])
    expect(message()).toBeNull()
  })

  it('它應該在重新載入之後還是載不到時只顯示訊息，不再重新載入', async () => {
    await go('/')
    await go('/graph')
    install() // 重新載入之後的新頁面
    await go('/graph')
    await go('/graph')
    expect(reloads()).toEqual([1, 0, 0])
    expect(message()).toEqual(failedWith(CHUNK_ERROR_RETRY))
  })

  it('它應該在之後換頁成功時收起訊息，下一次載不到可以再重新載入一次', async () => {
    window.sessionStorage.setItem('mdg_chunk_reload', '1')
    await go('/graph')
    expect(message()).not.toBeNull()
    await go('/about')
    expect(message()).toBeNull()
    await go('/graph')
    expect(reloads()).toEqual([1, 0, 0])
  })

  it('它應該在換頁成功時留著別的提示', async () => {
    useAuthStore().setNotice({ tone: 'error', title: '登出沒有完成', text: '目前仍是登入狀態。' })
    await go('/about')
    expect(message()?.title).toBe('登出沒有完成')
  })

  it.each([
    ['斷線', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['逾時', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
    ['伺服器錯誤', () => Promise.resolve(new Response(null, { status: 503 }))],
  ])('它應該在%s時留在原本的頁面並顯示訊息', async (name, answer) => {
    reach.mockImplementation(answer)
    await go('/about')
    await go('/graph')
    expect(reloads()).toEqual([0, 0, 0])
    expect(router.currentRoute.value.path).toBe('/about')
    expect(message()).toEqual(failedWith(CHUNK_ERROR_RETRY))
  })

  it('它應該在記不住有沒有重新載入過時只顯示訊息', async () => {
    vi.stubGlobal('sessionStorage', undefined)
    await go('/')
    await go('/graph')
    expect(reloads()).toEqual([0, 0, 0])
    expect(message()).toEqual(failedWith(CHUNK_ERROR_RETRY))
  })

  it('它應該在寫不進儲存空間時只顯示訊息', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await go('/')
    await go('/graph')
    expect(reloads()).toEqual([0, 0, 0])
    expect(message()).toEqual(failedWith(CHUNK_ERROR_RETRY))
  })

  it('它應該不處理其他換頁錯誤，只照原本印出來', async () => {
    await go('/')
    await go('/broken')
    expect(reach).not.toHaveBeenCalled()
    expect(reloads()).toEqual([0, 0, 0])
    expect(message()).toBeNull()
    expect(console.error).toHaveBeenCalledWith(new Error('程式錯誤'))
  })

  it('它應該在確認連線的期間使用者去了別頁時，留在那一頁', async () => {
    let answer!: (r: Response) => void
    reach.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await go('/')
    await go('/graph')
    await go('/about')
    answer(new Response(null, { status: 200 }))
    await flushPromises()
    expect(reloads()).toEqual([0, 0, 0])
    expect(router.currentRoute.value.path).toBe('/about')
    expect(message()).toBeNull()
  })

  describe('檔案過一陣子才載入失敗', () => {
    let fail: () => void
    beforeEach(async () => {
      graph = () =>
        new Promise<void>((resolve) => (fail = resolve)).then(chunkMissing)
      await go('/')
      router.push('/graph').catch(() => {})
      await flushPromises()
    })

    it('它應該在使用者還在等時重新載入', async () => {
      fail()
      await flushPromises()
      expect(reloads()).toEqual([1, 0, 0])
    })

    it.each([
      ['已經打開別頁', '/about', () => true as const],
      ['又點了目前這一頁', '/', () => true as const],
      ['正要去的別頁還在等登入檢查', '/about', () => new Promise<true>(() => {})],
    ])('它應該在使用者%s時什麼都不做', async (name, path, guard) => {
      siteGuard = guard
      router.push(path)
      await flushPromises()
      const { path: shown } = router.currentRoute.value
      fail()
      await flushPromises()
      expect(reach).not.toHaveBeenCalled()
      expect(reloads()).toEqual([0, 0, 0])
      expect(message()).toBeNull()
      expect(router.currentRoute.value.path).toBe(shown)
    })
  })

  it('它應該在 replace 載不到時也用取代的，被守衛轉走也一樣；之後的一般換頁不受影響', async () => {
    await go('/')
    await router.replace('/guarded').catch(() => {})
    await flushPromises()
    expect(page.replace.mock.calls).toEqual([['http://localhost:3000/graph']])

    window.sessionStorage.clear()
    await router.replace('/graph').catch(() => {})
    await flushPromises()
    expect(reloads()).toEqual([0, 2, 0])

    window.sessionStorage.clear()
    await go('/graph')
    expect(reloads()).toEqual([1, 2, 0])
  })

  it('它應該在兩個 replace 同時進行時，前一個結束不影響後一個', async () => {
    let redirect!: (path: string) => void
    siteGuard = (path) =>
      path === '/guarded' ? new Promise<string>((resolve) => (redirect = resolve)) : true
    await go('/')
    const first = router.replace('/about')
    const second = router.replace('/guarded').catch(() => {})
    await first
    await flushPromises()
    redirect('/graph')
    await second
    await flushPromises()
    expect(page.replace.mock.calls).toEqual([['http://localhost:3000/graph']])
    expect(reloads()).toEqual([0, 1, 0])
  })

  it.each(['//example.com/x', '/\\example.com/x', '///example.com'])(
    '它應該只開自己網域的網址：%s',
    async (path) => {
      router.addRoute({ path: '/:all(.*)*', component: () => graph() })
      await go('/')
      await go(path)
      const urls = [reach.mock.calls[0]?.[0], page.assign.mock.calls[0]?.[0]]
      expect(urls.map((url) => new URL(String(url)).origin)).toEqual([
        'http://localhost:3000',
        'http://localhost:3000',
      ])
    },
  )

  it('它應該在開網站的第一頁就載不到時重新載入目前的網址，#段落 不影響', async () => {
    window.history.replaceState(null, '', '/graph#a')
    await go('/graph#a')
    expect(reloads()).toEqual([0, 0, 1])
    window.history.replaceState(null, '', '/')
  })

  it('它應該在第一頁被轉到載不到的頁面時，取代目前這一筆瀏覽紀錄', async () => {
    await go('/guarded')
    expect(page.replace.mock.calls).toEqual([['http://localhost:3000/graph']])
    expect(reloads()).toEqual([0, 1, 0])
  })

  describe('有還沒儲存的內容', () => {
    let form: EffectScope
    let unsaved: boolean
    beforeEach(async () => {
      form = effectScope()
      form.run(() => useUnsavedChanges(() => unsaved))
      unsaved = true
      await go('/')
    })
    afterEach(() => form.stop())

    it('它應該不重新載入、請使用者先儲存；儲存之後再開就會重新載入', async () => {
      await go('/graph')
      expect(reloads()).toEqual([0, 0, 0])
      expect(message()).toEqual(failedWith(CHUNK_ERROR_UNSAVED))
      unsaved = false
      await go('/graph')
      expect(reloads()).toEqual([1, 0, 0])
    })

    it('它應該連確認連線期間才打的字也算', async () => {
      unsaved = false
      reach.mockImplementation(async () => {
        unsaved = true
        return new Response(null, { status: 200 })
      })
      await go('/graph')
      expect(reloads()).toEqual([0, 0, 0])
      expect(message()).toEqual(failedWith(CHUNK_ERROR_UNSAVED))
    })

    it('它應該在表單卸載之後不再算', async () => {
      form.stop()
      await go('/graph')
      expect(reloads()).toEqual([1, 0, 0])
    })
  })

  // 舊的瀏覽紀錄是這個分頁重新整理之前留下的，所以走回去時那一頁的檔案還沒載入過
  describe('上一頁', () => {
    const popped = () =>
      new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    const settle = async () => {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 10))
    }

    async function openAboutAfter(path: string) {
      graph = () => Promise.resolve(Page)
      install(createWebHistory())
      await go(path)
      await go('/about')
      router.options.history.destroy()
      graph = chunkMissing
      install(createWebHistory())
      await go('/about')
    }

    it('它應該走到上一頁那一筆紀錄再重新載入，不多留一筆', async () => {
      await openAboutAfter('/graph')
      const load = vi.fn(chunkMissing)
      graph = load
      const length = window.history.length
      window.history.back()
      await popped()
      await settle()
      expect(reloads()).toEqual([0, 0, 1])
      expect(load).toHaveBeenCalledTimes(1)
      expect(message()).toBeNull()
      expect(window.location.pathname).toBe('/graph')
      expect(window.history.length).toBe(length)
    })

    it('它應該在有還沒儲存的內容時留在原本的頁面，網址也是', async () => {
      await openAboutAfter('/graph')
      const form = effectScope()
      form.run(() => useUnsavedChanges(() => true))
      window.history.back()
      await popped()
      await settle()
      form.stop()
      expect(reloads()).toEqual([0, 0, 0])
      expect(window.location.pathname).toBe('/about')
      expect(message()).toEqual(failedWith(CHUNK_ERROR_UNSAVED))
    })

    describe.each(['/graph', '/projects'])('第一頁還在載入時按過上一頁，之後點 %s', (path) => {
      let settleFirst: (page: Promise<typeof Page>) => Promise<unknown>
      beforeEach(async () => {
        await go('/')
        router.options.history.destroy()
        window.history.pushState({ position: 0 }, '', '/projects')
        window.history.pushState({ position: 1 }, '', '/slow')
        install(createWebHistory())
        let answer!: (page: Promise<typeof Page>) => void
        const slow = new Promise<typeof Page>((resolve) => (answer = resolve))
        router.addRoute({ path: '/slow', component: () => slow })
        router.addRoute({ path: '/projects', component: chunkMissing })
        const first = router.push('/slow').catch(() => {})
        settleFirst = async (result) => {
          answer(result)
          await first
          await settle()
        }
        await flushPromises()
        window.history.back()
        await popped()
      })

      const expectReload = () => {
        expect(reloads().reduce((sum, n) => sum + n)).toBe(1)
        expect(message()).toBeNull()
      }

      it('它應該在第一頁載好之後照樣重新載入', async () => {
        await settleFirst(Promise.resolve(Page))
        await go(path)
        expectReload()
      })

      it('它應該在第一頁載入失敗之後照樣重新載入', async () => {
        await settleFirst(Promise.reject(new Error('程式錯誤')))
        await go(path)
        expectReload()
      })

      it('它應該在第一頁還沒載好時照樣重新載入', async () => {
        await go(path)
        expectReload()
      })
    })

    it('它應該在第一頁載入失敗之後，按上一頁照樣走到那一筆紀錄再重新載入', async () => {
      router.options.history.destroy()
      window.history.pushState({ position: 0 }, '', '/graph')
      window.history.pushState({ position: 1 }, '', '/broken')
      install(createWebHistory())
      await go('/broken')
      window.history.back()
      await popped()
      await settle()
      expect(reloads()).toEqual([0, 0, 1])
      expect(window.location.pathname).toBe('/graph')
    })

    it('它應該在上一頁被轉到載不到的頁面時直接開那一頁', async () => {
      await openAboutAfter('/')
      siteGuard = (path) => (path === '/' ? '/graph' : true)
      window.history.back()
      await popped()
      await settle()
      expect(page.assign.mock.calls).toEqual([['http://localhost:3000/graph']])
      expect(reloads()).toEqual([1, 0, 0])
    })
  })
})
