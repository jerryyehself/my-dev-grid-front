import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { hasUnsavedChanges } from '@/composables/useUnsavedChanges'
import { ApiHttpError, ApiRequestError, ApiValidationError } from '@/api/client'
import { fetchRelations } from '@/api/ontology'
import { fetchTechniques, type Technique } from '@/api/techniques'
import {
  fetchTechniqueLinks,
  releaseLinkToSync,
  setDeprecated,
  setLinkPredicate,
  type TechniqueLink,
} from './techniqueApi'
import { articleLink, movedArticleLink, projectLink, RELATIONS, technique } from './techniqueFixtures'
import { mountAt } from './techniqueTestMount'

// 每個案例結束就卸載：有表單的元件掛著的時候會登記「還沒儲存」
enableAutoUnmount(afterEach)

vi.mock('@/api/techniques', () => ({ fetchTechniques: vi.fn() }))
vi.mock('@/api/ontology', () => ({ fetchRelations: vi.fn() }))
vi.mock('./techniqueApi', () => ({
  fetchTechniqueLinks: vi.fn(),
  setDeprecated: vi.fn(),
  setLinkPredicate: vi.fn(),
  releaseLinkToSync: vi.fn(),
}))

/** 假後端：寫入改這兩份，之後的讀取就讀到改過的 */
let list: Technique[]
let links: TechniqueLink[]

beforeEach(() => {
  list = [technique(1, 'Vue'), technique(2, 'Vue', { version: '3' })]
  links = [
    projectLink(10, 1, 100, 'front', 'usedBy', {
      covered_by_versions: [{ id: 2, title: 'Vue 3' }],
      skipped_in_reads: true,
    }),
    projectLink(11, 1, 101, 'back', 'subjectOfProject'),
    articleLink(12, 200, '一篇文章', 1),
  ]
  vi.mocked(fetchTechniques)
    .mockReset()
    .mockImplementation(async () => structuredClone(list))
  vi.mocked(fetchTechniqueLinks)
    .mockReset()
    .mockImplementation(async () => structuredClone(links))
  vi.mocked(fetchRelations)
    .mockReset()
    .mockResolvedValue(RELATIONS as never)
  vi.mocked(setDeprecated).mockReset()
  vi.mocked(setLinkPredicate).mockReset()
  vi.mocked(releaseLinkToSync).mockReset()
})

const serverSets = (linkId: number, patch: Partial<TechniqueLink>) => {
  links = links.map((l) => (l.id === linkId ? { ...l, ...patch } : l))
}

async function openEditor(
  v: Awaited<ReturnType<typeof mountAt>>,
  linkId: number,
  relationId: number,
) {
  await v.wrapper.get(`[data-edit="${linkId}"]`).trigger('click')
  await v.wrapper.get('.ta-editor select').setValue(relationId)
}

describe('TechniqueDetailView 內容', () => {
  it('它應該列出各種連結、同名的技術與被版本蓋掉的提示', async () => {
    const v = await mountAt('/admin/techniques/1')
    expect(v.text()).toContain('專案 · 2')
    expect(v.text()).toContain('文章 · 1')
    expect(v.text()).toContain('也連到 Vue 3，專案頁只顯示 Vue 3')
    expect(v.text()).toContain('同名的還有：Vue 3')
    expect(v.text()).not.toContain('官方文件和其他技術只列出來')
  })

  it('它應該讓文章連到那篇的編輯頁，搬過的（技術在主詞）跟還沒搬的都一樣', async () => {
    // 兩種來自不同的連結表，連結自己的 id 可能相同
    links = [articleLink(12, 13, '沒搬的', 1), movedArticleLink(12, 25, '搬過的', 1)]
    const v = await mountAt('/admin/techniques/1')
    expect(v.text()).toContain('文章 · 2')
    expect(v.text()).toContain('專案 · 0')
    const rows = v.wrapper
      .findAll('a[href$="/edit"]')
      .map((a) => [a.attributes('aria-label'), a.attributes('href')])
    expect(rows).toEqual([
      ['編輯文章 沒搬的', '/articles/13/edit'],
      ['編輯文章 搬過的', '/articles/25/edit'],
    ])
  })

  it.each([
    ['/admin/techniques/999', '清單裡沒有'],
    ['/admin/techniques/1', '連結端點回 404'],
  ])('它應該在找不到時說找不到（%s：%s）', async (path, why) => {
    if (path.endsWith('/1'))
      vi.mocked(fetchTechniqueLinks).mockRejectedValue(new ApiHttpError(404, '/x'))
    const v = await mountAt(path)
    expect(v.text(), why).toContain('找不到這個技術。')
  })

  it('它應該在讀取中與讀取失敗時各有自己的畫面', async () => {
    vi.mocked(fetchTechniqueLinks).mockReturnValueOnce(new Promise(() => {}))
    expect((await mountAt('/admin/techniques/1')).text()).toContain('載入中…')

    vi.mocked(fetchTechniqueLinks).mockRejectedValueOnce(new ApiHttpError(500, '/x'))
    const v = await mountAt('/admin/techniques/1')
    expect(v.text()).toContain('技術資料暫時載不到')
    await v.click('重新載入')
    expect(v.text()).toContain('專案 · 2')
  })

  it('它應該在換到另一個技術時重新讀', async () => {
    const v = await mountAt('/admin/techniques/1')
    await v.router.push('/admin/techniques/2')
    await flushPromises()
    expect(vi.mocked(fetchTechniqueLinks).mock.calls.at(-1)).toEqual([2])
    expect(v.wrapper.get('h1').text()).toBe('Vue 3')
  })
})

describe('TechniqueDetailView 改述詞', () => {
  it('它應該在值沒變時不能按儲存', async () => {
    const v = await mountAt('/admin/techniques/1')
    await v.wrapper.get('[data-edit="11"]').trigger('click')
    expect(v.button('儲存')!.attributes('disabled')).toBeDefined()
  })

  it('它應該畫出後端重讀到的述詞，不是剛才選的', async () => {
    vi.mocked(setLinkPredicate).mockImplementation(async () =>
      serverSets(11, { relation_id: 8, predicate: 'assists', manually_set_at: 'x' }),
    )
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 8)
    await v.click('儲存')

    expect(setLinkPredicate).toHaveBeenCalledWith(101, 1, 8)
    expect(v.wrapper.get('.ta-saved').text()).toContain('已儲存，改成「AI 輔助」。')
    expect(v.wrapper.find('.ta-editor').exists()).toBe(false)
  })

  it('它應該在同一對已經有那個述詞時說明這一條維持原狀', async () => {
    links.push(projectLink(13, 1, 101, 'back', 'assists'))
    vi.mocked(setLinkPredicate).mockRejectedValue(
      new ApiValidationError({ relation_id: '已經有另一條' }),
    )
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 8)
    await v.click('儲存')

    expect(v.text()).toContain(
      '沒有儲存。back 和 Vue 之間已經另外有一條「AI 輔助」，同樣的不能有兩條。這一條維持「關於」。',
    )
    expect(v.wrapper.find('.ta-editor').exists()).toBe(true)
  })

  it.each([
    [
      new ApiValidationError({ relation_id: '分類不符。' }),
      '沒有儲存：分類不符。這一條維持「關於」。',
    ],
    [new ApiRequestError(409, '/x', 'PATCH'), '沒有儲存：請求失敗（409）。這一條維持「關於」。'],
    [
      new ApiRequestError(500, '/x', 'PATCH'),
      '不確定有沒有儲存成功：伺服器錯誤（500）。剛重新讀到的這一條是「關於」。重新整理頁面確認。',
    ],
    [
      new ApiRequestError(504, '/x', 'PATCH'),
      '不確定有沒有儲存成功：回應逾時（504）。剛重新讀到的這一條是「關於」。重新整理頁面確認。',
    ],
    [
      new TypeError('Failed to fetch'),
      '不確定有沒有儲存成功：連不上網路。剛重新讀到的這一條是「關於」。重新整理頁面確認。',
    ],
  ])('它應該只在後端明確拒絕時說沒有儲存：%s', async (error, message) => {
    vi.mocked(setLinkPredicate).mockRejectedValue(error)
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    await v.click('儲存')
    expect(v.wrapper.get('#predicate-error').text()).toBe(message)
  })

  it('它應該在回了錯誤但其實寫成功時照成功顯示', async () => {
    vi.mocked(setLinkPredicate).mockImplementation(async () => {
      serverSets(11, { relation_id: 4, predicate: 'usedBy' })
      throw new ApiRequestError(504, '/x', 'PATCH')
    })
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    await v.click('儲存')
    expect(v.wrapper.get('.ta-saved').text()).toContain('已儲存，改成「使用」。')
  })

  it('它應該在同一個專案本來就有那個述詞時，不把寫入失敗當成功', async () => {
    links.push(projectLink(13, 1, 101, 'back', 'assists'))
    vi.mocked(setLinkPredicate).mockRejectedValue(new TypeError('Failed to fetch'))
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 8)
    await v.click('儲存')
    expect(v.wrapper.find('.ta-saved').exists()).toBe(false)
    expect(v.wrapper.get('#predicate-error').text()).toBe(
      '不確定有沒有儲存成功：連不上網路。剛重新讀到的這一條是「關於」。重新整理頁面確認。',
    )
  })

  it('它應該在寫入失敗又讀不到時說不確定', async () => {
    vi.mocked(setLinkPredicate).mockRejectedValue(new TypeError('Failed to fetch'))
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    vi.mocked(fetchTechniqueLinks).mockRejectedValue(new TypeError('Failed to fetch'))
    await v.click('儲存')
    expect(v.wrapper.get('#predicate-error').text()).toBe(
      '不確定有沒有儲存成功：連不上網路。重新整理頁面確認。',
    )
  })

  it('它應該在那一條已經不見時關掉編輯，把原因寫在專案那一區', async () => {
    vi.mocked(setLinkPredicate).mockImplementation(async () => {
      links = links.filter((l) => l.id !== 11)
      throw new ApiRequestError(404, '/x', 'PATCH', { message: '這個專案與技術之間沒有邊。' })
    })
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    await v.click('儲存')
    expect(v.wrapper.find('.ta-editor').exists()).toBe(false)
    expect(v.text()).toContain('沒有儲存：這個專案與技術之間沒有邊。')
  })

  it('它應該只對改過而且不是 AI 輔助的連結給「交還給同步」', async () => {
    serverSets(11, { manually_set_at: '2026-12-01 00:00:00' })
    vi.mocked(releaseLinkToSync).mockImplementation(async () =>
      serverSets(11, { manually_set_at: null }),
    )
    const v = await mountAt('/admin/techniques/1')
    await v.wrapper.get('[data-edit="10"]').trigger('click')
    expect(v.button('改回由 GitHub 同步決定')).toBeUndefined()
    await v.click('取消')

    await v.wrapper.get('[data-edit="11"]').trigger('click')
    await v.click('改回由 GitHub 同步決定')
    expect(releaseLinkToSync).toHaveBeenCalledWith(101, 1)
    expect(v.wrapper.get('.ta-saved').text()).toContain(
      '已改回由 GitHub 同步決定，目前是「關於」。',
    )
  })

  it('它應該照網址的 edit 打開那一條，back 給「回到合併」', async () => {
    const v = await mountAt('/admin/techniques/1?edit=101&back=2')
    const editor = v.wrapper.get('.ta-editor')
    expect(editor.text()).toContain('回到合併')
    expect(editor.get('a').attributes('href')).toBe('/admin/techniques/1/merge?into=2')
  })
})

/** 按確認面板裡的「停用」 */
async function confirmOff(v: Awaited<ReturnType<typeof mountAt>>) {
  await v.wrapper
    .findAll('.ta-form button')
    .find((b) => b.text() === '停用')!
    .trigger('click')
  await flushPromises()
}

describe('TechniqueDetailView 停用與取消停用', () => {
  const updated = (deprecated: boolean) => ({
    ...list[0]!,
    deprecated,
    deprecatedAt: deprecated ? '2026-12-26 10:00:00' : null,
  })

  it('它應該先出確認面板，確認後照後端的回應顯示已停用', async () => {
    vi.mocked(setDeprecated).mockImplementation(async () => {
      list = [updated(true), list[1]!]
      return updated(true)
    })
    const v = await mountAt('/admin/techniques/1')
    await v.click('停用')
    expect(setDeprecated).not.toHaveBeenCalled()
    expect(v.text()).toContain('現有的 3 條連結都留著。')

    await v.wrapper
      .findAll('.ta-form button')
      .find((b) => b.text() === '停用')!
      .trigger('click')
    await flushPromises()
    expect(setDeprecated).toHaveBeenCalledWith(1, true)
    expect(v.text()).toContain('Vue 已停用。')
    expect(v.text()).toContain('停用日期 2026-12-26')
    expect(v.button('取消停用')).toBeDefined()
  })

  it('它應該在沒有任何連結時說圖譜上不會再顯示', async () => {
    links = []
    const v = await mountAt('/admin/techniques/1')
    await v.click('停用')
    expect(v.text()).toContain('它沒有任何連結，停用後圖譜上不會再顯示。')
  })

  it.each([
    {
      status: 403,
      refetch: true,
      message: '沒有停用成功：請求失敗（403）。資料沒有變，過一會兒再試一次。',
    },
    {
      status: 500,
      refetch: true,
      message:
        '不確定有沒有停用成功：伺服器錯誤（500）。剛重新讀到的還是「啟用中」，過一會兒重新整理頁面確認。',
    },
    {
      status: 500,
      refetch: false,
      message: '不確定有沒有停用成功：伺服器錯誤（500）。重新整理頁面確認。',
    },
  ])(
    '它應該在停用失敗時只在明確拒絕時說資料沒有變（$status，重讀 $refetch）',
    async ({ status, refetch, message }) => {
      vi.mocked(setDeprecated).mockRejectedValue(new ApiRequestError(status, '/x', 'PATCH'))
      const v = await mountAt('/admin/techniques/1')
      await v.click('停用')
      if (!refetch) vi.mocked(fetchTechniques).mockRejectedValue(new TypeError('Failed to fetch'))
      await confirmOff(v)
      expect(v.wrapper.get('.ta-form .ta-err').text()).toBe(message)
    },
  )

  it('它應該在取消停用斷線時說不確定，並寫出重讀到的狀態', async () => {
    list = [updated(true), list[1]!]
    vi.mocked(setDeprecated).mockRejectedValue(new TypeError('Failed to fetch'))
    const v = await mountAt('/admin/techniques/1')
    await v.click('取消停用')
    await v.click('取消停用')
    expect(v.wrapper.get('.ta-form .ta-err').text()).toBe(
      '不確定有沒有取消停用成功：連不上網路。剛重新讀到的還是「已停用」，過一會兒重新整理頁面確認。',
    )
  })

  it('它應該在停用回了錯誤、重讀發現已停用時算成功', async () => {
    vi.mocked(setDeprecated).mockImplementation(async () => {
      list = [updated(true), list[1]!]
      throw new ApiRequestError(504, '/x', 'PATCH')
    })
    const v = await mountAt('/admin/techniques/1')
    await v.click('停用')
    await confirmOff(v)
    expect(v.wrapper.get('.ta-ok').text()).toBe('Vue 已停用。')
  })

  it('它應該在停用回了成功、重讀卻還是啟用中時不算成功', async () => {
    vi.mocked(setDeprecated).mockResolvedValue(updated(true))
    const v = await mountAt('/admin/techniques/1')
    await v.click('停用')
    await confirmOff(v)
    expect(v.wrapper.find('.ta-ok').exists()).toBe(false)
    expect(v.wrapper.get('.ta-form .ta-err').text()).toBe(
      '不確定有沒有停用成功：後端回應的結果和預期不同。剛重新讀到的還是「啟用中」，過一會兒重新整理頁面確認。',
    )
  })

  it('它應該在寫入成功但重讀失敗時照寫入的回應畫', async () => {
    vi.mocked(setDeprecated).mockResolvedValue(updated(true))
    const v = await mountAt('/admin/techniques/1')
    await v.click('停用')
    vi.mocked(fetchTechniques).mockRejectedValue(new TypeError('Failed to fetch'))
    await v.wrapper
      .findAll('.ta-form button')
      .find((b) => b.text() === '停用')!
      .trigger('click')
    await flushPromises()
    expect(v.text()).toContain('Vue 已停用。')
    expect(v.wrapper.get('.ta-tag').text()).toBe('已停用')
  })

  it('它應該對合併掉的技術說明連結不會回來', async () => {
    list = [
      technique(1, 'tailwind', { deprecated: true, replacedById: 2 }),
      technique(2, 'Tailwind CSS'),
    ]
    vi.mocked(setDeprecated).mockImplementation(async () => {
      list = [technique(1, 'tailwind'), list[1]!]
      return list[0]!
    })
    const v = await mountAt('/admin/techniques/1')
    expect(v.text()).toContain('已合併到 Tailwind CSS')
    await v.click('取消停用')
    expect(v.text()).toContain('合併時搬到 Tailwind CSS 的連結和刪掉的連結都不會回來。')
    await v.click('取消停用')
    expect(setDeprecated).toHaveBeenCalledWith(1, false)
    expect(v.text()).toContain('tailwind 已取消停用。')
  })
})

describe('TechniqueDetailView 換頁之後才回來的回應', () => {
  function later<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((done) => (resolve = done))
    return { promise, resolve }
  }
  const goto2 = async (v: Awaited<ReturnType<typeof mountAt>>) => {
    await v.router.push('/admin/techniques/2')
    await flushPromises()
  }

  it('它應該丟掉前一個技術晚到的讀取', async () => {
    const first = later<TechniqueLink[]>()
    vi.mocked(fetchTechniqueLinks).mockReturnValueOnce(first.promise)
    const v = await mountAt('/admin/techniques/1')
    links = []
    await goto2(v)
    first.resolve([projectLink(10, 1, 100, 'front')])
    await flushPromises()
    expect(v.text()).toContain('專案 · 0')
  })

  it('它應該丟掉寫入後晚到的重讀', async () => {
    vi.mocked(setLinkPredicate).mockResolvedValue()
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    const reread = later<TechniqueLink[]>()
    vi.mocked(fetchTechniqueLinks).mockReturnValueOnce(reread.promise)
    await v.click('儲存')
    links = []
    await goto2(v)
    reread.resolve([projectLink(10, 1, 100, 'front')])
    await flushPromises()
    expect(v.text()).toContain('專案 · 0')
  })

  it('它應該在寫入晚到時不動現在這一頁打開的編輯', async () => {
    const write = later<void>()
    vi.mocked(setLinkPredicate).mockReturnValue(write.promise)
    const v = await mountAt('/admin/techniques/1')
    await openEditor(v, 11, 4)
    await v.click('儲存')
    await goto2(v)
    await v.wrapper.get('[data-edit="10"]').trigger('click')
    write.resolve()
    await flushPromises()
    expect(v.wrapper.find('.ta-editor').exists()).toBe(true)
  })

  it.each(['成功', '失敗'])(
    '它應該在停用晚到時不在另一個技術的頁面報成功（寫入%s）',
    async (outcome) => {
      list = [list[0]!, { ...list[1]!, deprecated: true }]
      const write = later<void>()
      vi.mocked(setDeprecated).mockImplementation(async () => {
        await write.promise
        if (outcome === '失敗') throw new TypeError('Failed to fetch')
        return { ...list[0]!, deprecated: true }
      })
      const v = await mountAt('/admin/techniques/1')
      await v.click('停用')
      await confirmOff(v)
      await goto2(v)
      write.resolve()
      await flushPromises()
      expect(v.wrapper.find('.ta-ok').exists()).toBe(false)
    },
  )
})

describe('TechniqueDetailView 還沒儲存的述詞', () => {
  it('它應該在選了別的述詞時算有，取消之後算沒有', async () => {
    const v = await mountAt('/admin/techniques/1')
    await v.wrapper.get('[data-edit="11"]').trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await v.wrapper.get('.ta-editor select').setValue(4)
    expect(hasUnsavedChanges()).toBe(true)
    await v.click('取消')
    expect(hasUnsavedChanges()).toBe(false)
  })
})
