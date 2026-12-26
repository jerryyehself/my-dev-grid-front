import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { CHUNK_ERROR_TITLE } from './chunkReload'
import router from './index'
import { useAuthStore } from '@/stores/useAuthStore'

// /admin 是後台入口，跟其他寫入頁一樣掛 requiresAuth：沒登入就被導去登入頁，帶著原本要去的路徑。

describe('router：/admin', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    await router.push('/about')
  })

  it('它應該在路由設定標上 requiresAuth', () => {
    const resolved = router.resolve('/admin')
    expect(resolved.name).toBe('admin')
    expect(resolved.meta.requiresAuth).toBe(true)
  })

  it('它應該在沒登入時導去登入頁，redirect 帶回 /admin', async () => {
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin')
  })

  it('它應該在登入後進入 /admin', async () => {
    useAuthStore().token = 'test-token'
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('admin')
  })
})

// 本體論的一覽與詳情頁是管理用的頁面（唯一入口是 /admin），跟新增/編輯頁一樣要登入
describe.each([
  ['/ontology/scopes', 'ontology-scopes'],
  ['/ontology/scopes/1', 'ontology-scope'],
  ['/ontology/relations', 'ontology-relations'],
  ['/ontology/relations/1', 'ontology-relation'],
  // 技術管理三頁讀得到草稿與不公開的專案，同樣要登入
  ['/admin/techniques', 'technique-list'],
  ['/admin/techniques/1', 'technique-detail'],
  ['/admin/techniques/1/merge', 'technique-merge'],
])('router：%s', (path, name) => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    await router.push('/about')
  })

  it('它應該在路由設定標上 requiresAuth', () => {
    const resolved = router.resolve(path)
    expect(resolved.name).toBe(name)
    expect(resolved.meta.requiresAuth).toBe(true)
  })

  it('它應該在沒登入時導去登入頁，redirect 帶回原本的路徑', async () => {
    await router.push(path)
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe(path)
  })

  it('它應該在登入後進入該頁', async () => {
    useAuthStore().token = 'test-token'
    await router.push(path)
    expect(router.currentRoute.value.name).toBe(name)
  })
})

// /articles/import 是匯入文章頁：跟 /articles/manage 一樣要登入，也不能被 /articles/:id 搶走
describe('router：/articles/import', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    await router.push('/about')
  })

  it('它應該解析到 article-import 並標上 requiresAuth，不被 /articles/:id 搶走', () => {
    const resolved = router.resolve('/articles/import')
    expect(resolved.name).toBe('article-import')
    expect(resolved.meta.requiresAuth).toBe(true)
  })

  it('它應該在沒登入時導去登入頁，redirect 帶回 /articles/import', async () => {
    await router.push('/articles/import')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/articles/import')
  })
})

// 後端 OAuth 失敗導回 `/?auth_error=…`，前端要轉去登入頁說明原因（2026-10-03 使用者回報畫面沒反應）
describe('router：auth_error', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    await router.push('/about')
  })

  it('它應該在首頁帶 auth_error 時轉去登入頁，錯誤代碼一起帶過去', async () => {
    await router.push('/?auth_error=not_authorized')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.auth_error).toBe('not_authorized')
  })

  it('它應該在沒有 auth_error 時照常顯示首頁', async () => {
    await router.push('/')
    expect(router.currentRoute.value.name).not.toBe('login')
  })
})

// 整頁重新整理後 token 不在記憶體裡，requiresAuth 的頁面要等 restore() 用 refresh cookie
// 換回登入狀態，不然重新整理 /admin 會被當成沒登入、導去 /login
describe('router：等 restore() 做完再判斷', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    window.localStorage.clear()
    await router.push('/about')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('它應該在上次是登入狀態且 cookie 有效時等換發完成才導頁，完成後進入 /admin', async () => {
    window.localStorage.setItem('mdg_auth_session', '1')
    let resolve!: (r: Response) => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => (resolve = r))),
    )
    // 模擬 main.ts 開機時就先開始 restore
    const auth = useAuthStore()
    void auth.restore()

    const navigation = router.push('/admin')
    await Promise.resolve()
    expect(auth.restoring).toBe(true)
    expect(router.currentRoute.value.name).toBe('about')

    resolve(Response.json({ token: 'restored', data: { id: 1, name: 'J', email: 'j@x' } }))
    await navigation

    expect(router.currentRoute.value.name).toBe('admin')
  })

  it('它應該在 cookie 無效時等換發失敗才導去登入頁', async () => {
    window.localStorage.setItem('mdg_auth_session', '1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 401 })),
    )

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin')
  })

  it('它應該在頁面不需要登入時不等 restore', async () => {
    window.localStorage.setItem('mdg_auth_session', '1')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    void useAuthStore().restore()

    await router.push('/')

    expect(router.currentRoute.value.name).toBe('home')
  })
})

// 對不到任何路由的網址：兜底到 404 頁（以前只剩空白頁）
describe('router：not-found', () => {
  it('它應該將不存在的網址解析到 not-found，並將原路徑保留在網址上', () => {
    const resolved = router.resolve('/no/such/page?x=1')
    expect(resolved.name).toBe('not-found')
    expect(resolved.fullPath).toBe('/no/such/page?x=1')
  })

  it('它應該讓既有的頁面不被兜底路由搶走', () => {
    expect(router.resolve('/articles/12').name).toBe('article-detail')
    expect(router.resolve('/graph').name).toBe('graph')
  })
})

// 文章署名：文章清單的標題下面那一行，放在副標的位置，貼在標題正下方
describe('router：/articles 的署名', () => {
  it('它應該把署名放在副標，字句與關於頁、文章結尾是同一句', () => {
    expect(router.resolve('/articles').meta.subtitle).toBe('由 Claude 撰寫，Jerry Yeh 發想並審定')
  })

  it('它應該只有文章清單帶署名，文章內頁與其他頁面的副標不受影響', () => {
    expect(router.resolve('/articles/12').meta.subtitle).toBeUndefined()
    expect(router.resolve('/projects').meta.subtitle).toBeUndefined()
  })
})


// 首頁 C 版：主題句就是 H1（HomeView 自己畫），沒有 kicker、沒有副標，通用表頭不再畫一次
describe('router：首頁表頭', () => {
  it('它應該隱藏通用表頭、沒有副標，分頁標題用的 title 仍在', () => {
    const meta = router.resolve('/').meta
    expect(meta.hideHeader).toBe(true)
    expect(meta.subtitle).toBeUndefined()
    expect(meta.title).toBe('IN / ARCHIVE')
  })
})

describe('router：頁面檔案載不到', () => {
  const chunkMissing = () => {
    const error = new TypeError('Failed to fetch dynamically imported module')
    window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }))
    return Promise.reject(error)
  }
  let fail: () => void
  let removeRoute: () => void

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await router.push('/about')
    removeRoute = router.addRoute({
      path: '/stale',
      component: () => new Promise<void>((resolve) => (fail = resolve)).then(chunkMissing),
    })
    router.push('/stale').catch(() => {})
    await flushPromises()
  })

  afterEach(() => {
    removeRoute()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('它應該顯示訊息，不是沒有反應', async () => {
    fail()
    await flushPromises()
    expect(useAuthStore().notice?.title).toBe(CHUNK_ERROR_TITLE)
  })

  it('它應該在使用者已經改去要登入的頁面、還在等登入檢查時不顯示', async () => {
    vi.spyOn(useAuthStore(), 'restore').mockReturnValue(new Promise(() => {}))
    router.push('/admin')
    await flushPromises()
    fail()
    await flushPromises()
    expect(useAuthStore().notice).toBeNull()
  })
})
