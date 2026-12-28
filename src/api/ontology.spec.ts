import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  createScope,
  fetchDocumentationOptions,
  fetchImplementationOptions,
  fetchTechniqueOptions,
  previewFullCallNumber,
  updateScope,
} from './ontology'
import { ApiValidationError } from './client'

const mockFetch = vi.fn()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
})

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

describe('previewFullCallNumber', () => {
  // 這個函式存在的唯一理由是「跟後端的推導一致」,所以測的就是那個一致性。
  // 後端是 SetCURIEAttribute::getFullCallNumberAttribute():class_number . call_number,
  // 字串相接,沒有分隔符也沒有補零。
  it('它應該將分類號接上子類號且不加分隔符', () => {
    expect(previewFullCallNumber('00', '30')).toBe('0030')
    expect(previewFullCallNumber('10', '40')).toBe('1040')
  })

  it('它應該在子類號留空時只保留分類號兩碼，不自己補 00', () => {
    // 補 '00' 會讓預覽顯示成 '0000',而後端實際存出來是 '00'。
    // 預覽說謊比預覽不完整糟糕得多。
    expect(previewFullCallNumber('00', '')).toBe('00')
    expect(previewFullCallNumber('20', '   ')).toBe('20')
  })
})

describe('createScope / updateScope', () => {
  it('它應該讓兩個動詞送同一份 payload，欄位名是 parent_class（D-51／#61）', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ data: { id: 9 }, message: 'Scope created.' }, 201))

    const payload = {
      parent_class: 3,
      call_number: '40',
      name: 'framework',
      comment: '框架',
      note: '',
    }
    await createScope(payload)
    await updateScope(9, payload)

    const [createUrl, createInit] = mockFetch.mock.calls[0]!
    const [updateUrl, updateInit] = mockFetch.mock.calls[1]!

    expect(createUrl).toContain('/scopes')
    expect(createInit.method).toBe('POST')
    expect(updateUrl).toContain('/scopes/9')
    expect(updateInit.method).toBe('PUT')

    // 重點不是「有送出去」,是**兩個動詞的 body 一模一樣**。在 D-51 之前
    // class_number 在 POST 是父層 id、在 PUT 是字面分類號,這個斷言會失敗。
    expect(JSON.parse(createInit.body)).toEqual(JSON.parse(updateInit.body))
    expect(JSON.parse(createInit.body)).toMatchObject({ parent_class: 3 })
    expect(JSON.parse(createInit.body)).not.toHaveProperty('class_number')
  })

  it('它應該在 422 時攤平成欄位錯誤並丟 ApiValidationError 而不是一般 Error', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(
        {
          errors: {
            name: ['The name has already been taken.', '第二句會被丟掉'],
            comment: ['The comment field is required.'],
          },
        },
        422,
      ),
    )

    // 呼叫端要分得出「欄位填錯」跟「伺服器壞掉」——前者渲染在欄位旁邊,
    // 後者只能整頁報錯。用 message 字串去猜是之後一定會出錯的寫法。
    await expect(
      createScope({ parent_class: 3, call_number: '', name: 'post', comment: '', note: '' }),
    ).rejects.toBeInstanceOf(ApiValidationError)

    try {
      await createScope({ parent_class: 3, call_number: '', name: 'post', comment: '', note: '' })
    } catch (error) {
      expect((error as ApiValidationError).fieldErrors).toEqual({
        name: 'The name has already been taken.',
        comment: 'The comment field is required.',
      })
    }
  })

  it('它應該在非 422/401 的失敗時仍丟一般 Error，不會誤當成驗證失敗', async () => {
    // 401 現在有自己專門的處理（client.ts 的 handleUnauthorized，
    // D-56 上線後：導去登入頁，見 client.spec.ts），
    // 不再落到這條「一般 Error」路徑，這裡改用 500 驗證同一件事：
    // 非 422、也不是登入過期，一樣不能被歸進欄位錯誤。
    mockFetch.mockResolvedValue(jsonResponse({ message: 'Server Error.' }, 500))

    const promise = createScope({
      parent_class: 3,
      call_number: '',
      name: 'post',
      comment: '說明',
      note: '',
    })
    await expect(promise).rejects.toThrow('500')
    await expect(promise).rejects.not.toBeInstanceOf(ApiValidationError)
  })
})

describe('fetchTechniqueOptions', () => {
  // 版本是獨立的一筆、title 相同（後端 2026-09-30）：挑選器上只顯示 title 的話 Vue 和 Vue 3 分不出來
  it('它應該讓技術名稱帶版本，在版本留空時只保留 title', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({
        type: 'techniques',
        data: [
          { id: 1, title: 'Vue', version: null, scope: { full_call_number: '1040', name: 'framework' } },
          { id: 2, title: 'Vue', version: '3', scope: { full_call_number: '1040', name: 'framework' } },
        ],
      }),
    )
    expect(await fetchTechniqueOptions()).toEqual([
      { id: 1, title: 'Vue', scope: '1040 framework' },
      { id: 2, title: 'Vue 3', scope: '1040 framework' },
    ])
  })

  it('它應該在族（文件）沒有 version 欄位時保留名稱不變', async () => {
    mockFetch.mockImplementation(async (url: string) =>
      jsonResponse({ data: url.endsWith('/documentations') ? [{ id: 5, title: 'Vue 官方文件', scope: null }] : [] }),
    )
    expect(await fetchDocumentationOptions()).toEqual([{ id: 5, title: 'Vue 官方文件', scope: null }])
  })
})

describe('文章搬到 implementations 前後的挑選清單', () => {
  const POST = { id: 4, name: 'post', full_call_number: '0030' }
  const WORK = { id: 13, name: 'work', full_call_number: '2010' }
  const PROJECT = { id: 14, name: 'project', full_call_number: '2020' }
  const REPO = { id: 17, name: 'repository', full_call_number: '0050' }
  const row = (id: number, title: string, scope: typeof POST) => ({ id, type: scope.id, title, scope })
  const repo23 = row(23, '某個 repo', REPO)

  /** 照後端的規則回應：/implementations 有帶 type 就只回那個分類 */
  function mockApi(data: { documentations: unknown[]; articles: unknown[]; implementations: { type: number }[] }) {
    mockFetch.mockImplementation(async (input: string) => {
      const url = new URL(input)
      const name = url.pathname.split('/').pop()!
      if (name === 'scopes') return jsonResponse({ data: [POST, WORK, PROJECT, REPO] })
      const type = url.searchParams.get('type')
      const rows = data[name as keyof typeof data] as { type: number }[]
      return jsonResponse({ data: type ? rows.filter((r) => r.type === Number(type)) : rows })
    })
  }

  it('它應該在專案清單只列專案，不列搬過去的文章', async () => {
    mockApi({
      documentations: [],
      articles: [],
      implementations: [row(14, 'shorturl', PROJECT), row(25, '搬過的文章', WORK)],
    })
    expect((await fetchImplementationOptions()).map((o) => o.title)).toEqual(['shorturl'])
  })

  it('它應該在文章還沒搬時跟 /documentations 一樣，不重複', async () => {
    const documentations = [repo23, row(12, '一篇文章', POST)]
    mockApi({ documentations, articles: [documentations[1]!], implementations: [] })
    expect((await fetchDocumentationOptions()).map((o) => o.title)).toEqual(['某個 repo', '一篇文章'])
  })

  it('它應該補上搬過的文章，編號剛好跟別的文件相同也兩筆都留', async () => {
    mockApi({ documentations: [repo23], articles: [row(23, '一篇文章', WORK)], implementations: [] })
    expect((await fetchDocumentationOptions()).map((o) => o.title)).toEqual(['一篇文章', '某個 repo'])
  })
})
