import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ApiHttpError, ApiRequestError, ApiValidationError } from '@/api/client'
import { fetchRelations } from '@/api/ontology'
import { fetchTechniques, type Technique } from '@/api/techniques'
import {
  fetchMergePreview,
  fetchTechniqueLinks,
  mergeTechnique,
  type MergePreview,
} from './techniqueApi'
import { articleLink, movedArticleLink, projectLink, technique } from './techniqueFixtures'
import { mountAt } from './techniqueTestMount'

vi.mock('@/api/techniques', () => ({ fetchTechniques: vi.fn() }))
vi.mock('@/api/ontology', () => ({ fetchRelations: vi.fn() }))
vi.mock('./techniqueApi', () => ({
  fetchTechniqueLinks: vi.fn(),
  fetchMergePreview: vi.fn(),
  mergeTechnique: vi.fn(),
}))

let list: Technique[]

const OK: MergePreview = {
  can_merge: true,
  conflicts: [],
  moved: [
    {
      ...projectLink(1, 1, 100, 'front'),
      after: { subject_id: 2, subject_title: 'B', object_id: 100, object_title: 'front' },
    },
  ],
  removed: [{ ...projectLink(2, 1, 101, 'back'), reason: 'duplicate' }],
}

beforeEach(() => {
  list = [
    technique(1, 'A'),
    technique(2, 'B'),
    technique(3, 'C', { deprecated: true }),
    technique(4, 'A', { version: '2' }),
  ]
  vi.mocked(fetchTechniques)
    .mockReset()
    .mockImplementation(async () => structuredClone(list))
  vi.mocked(fetchTechniqueLinks).mockReset().mockResolvedValue([])
  vi.mocked(fetchMergePreview).mockReset().mockResolvedValue(OK)
  vi.mocked(mergeTechnique).mockReset()
  vi.mocked(fetchRelations).mockReset().mockResolvedValue([])
})

const confirmButton = (v: Awaited<ReturnType<typeof mountAt>>) =>
  v.wrapper.findAll('button').find((b) => b.text().startsWith('合併到 ') || b.text() === '合併中…')

const rejected = (message: string) =>
  new ApiHttpError(422, '/x', 'GET', { errors: { replaced_by_id: [message] } })

describe('TechniqueMergeView 預覽', () => {
  it('它應該只列啟用中的其他技術，沒選之前不打預覽', async () => {
    const v = await mountAt('/admin/techniques/1/merge')
    expect(v.wrapper.findAll('optgroup option').map((o) => o.text())).toEqual(['B', 'A 2'])
    expect(fetchMergePreview).not.toHaveBeenCalled()
    expect(confirmButton(v)).toBeUndefined()
  })

  it('它應該在預覽回來之前沒有合併按鈕，回來之後列出搬與刪', async () => {
    let answer!: (p: MergePreview) => void
    vi.mocked(fetchMergePreview).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const v = await mountAt('/admin/techniques/1/merge')
    await v.wrapper.get('select').setValue('2')
    await flushPromises()
    expect(v.text()).toContain('正在檢查哪些連結會搬動…')
    expect(confirmButton(v)).toBeUndefined()

    answer(OK)
    await flushPromises()
    expect(v.text()).toContain('搬 1 條連結，刪 1 條重複的；A 會停用。')
    expect(v.text()).toContain('專案，使用；B 已經有同一條')
    expect(confirmButton(v)!.text()).toBe('合併到 B')
  })

  it('它應該丟掉前一個對象晚到的預覽', async () => {
    let first!: (p: MergePreview) => void
    vi.mocked(fetchMergePreview).mockReturnValueOnce(new Promise((resolve) => (first = resolve)))
    vi.mocked(fetchMergePreview).mockReturnValueOnce(new Promise(() => {}))
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    await v.wrapper.get('select').setValue('4')
    await flushPromises()
    first(OK)
    await flushPromises()
    expect(confirmButton(v)).toBeUndefined()
  })

  it('它應該列出述詞不同的衝突，給改述詞的入口，沒有合併按鈕', async () => {
    vi.mocked(fetchMergePreview).mockResolvedValue({
      can_merge: false,
      moved: [],
      removed: [],
      conflicts: [
        {
          reason: 'different_predicate',
          message: 'x',
          link: projectLink(1, 1, 100, 'front', 'usedBy'),
          existing_links: [projectLink(2, 2, 100, 'front', 'subjectOfProject')],
        },
        { reason: 'cycle', message: '上下位會繞成環', link: null, existing_links: [] },
      ],
    })
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    expect(v.text()).toContain('front 同時連到 A 和 B，兩邊述詞不同。')
    expect(v.text()).toContain('A：使用 B：關於')
    expect(v.text()).toContain('上下位會繞成環')
    expect(confirmButton(v)).toBeUndefined()
    expect(
      v.wrapper
        .findAll('a')
        .find((a) => a.text() === '改 A 的述詞')!
        .attributes('href'),
    ).toBe('/admin/techniques/1?edit=100&back=2')
  })

  it.each([
    ['還沒搬的', articleLink(1, 14, '一篇文章', 1), articleLink(2, 14, '一篇文章', 2), 14],
    ['搬過的', movedArticleLink(1, 25, '一篇文章', 1), movedArticleLink(2, 25, '一篇文章', 2), 25],
  ])('它應該讓%s文章的衝突連到那篇的編輯頁', async (...[, link, existing, id]) => {
    vi.mocked(fetchMergePreview).mockResolvedValue({
      can_merge: false,
      moved: [],
      removed: [],
      conflicts: [
        {
          reason: 'different_predicate',
          message: 'x',
          link: { ...link, end_deleted: false },
          existing_links: [{ ...existing, end_deleted: false }],
        },
      ],
    })
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    expect(v.text()).toContain('一篇文章 同時連到 A 和 B，兩邊述詞不同。')
    expect(
      v.wrapper
        .findAll('a')
        .find((a) => a.text() === '編輯文章')!
        .attributes('href'),
    ).toBe(`/articles/${id}/edit`)
  })

  it('它應該照後端的 422 原因說明', async () => {
    vi.mocked(fetchMergePreview).mockRejectedValue(rejected('技術「B」已刪除或已停用。'))
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    expect(v.text()).toContain('A 和 B 不能合併')
    expect(v.text()).toContain('技術「B」已刪除或已停用。')
    expect(confirmButton(v)).toBeUndefined()
  })

  it('它應該在只差版本時用兩邊的連結講清楚，抓不到連結就用後端的原句', async () => {
    vi.mocked(fetchMergePreview).mockRejectedValue(rejected('只差版本，不能合併。'))
    vi.mocked(fetchTechniqueLinks).mockImplementation(async (id) =>
      id === 1 ? [projectLink(1, 1, 100, 'front')] : [],
    )
    const v = await mountAt('/admin/techniques/1/merge?into=4')
    expect(v.text()).toContain('front 會被記成使用 A 2')

    vi.mocked(fetchTechniqueLinks).mockRejectedValue(new TypeError('Failed to fetch'))
    const w = await mountAt('/admin/techniques/1/merge?into=4')
    expect(w.text()).toContain('只差版本，不能合併。')
  })

  it('它應該在預覽讀不到時給重新載入，不給合併', async () => {
    vi.mocked(fetchMergePreview).mockRejectedValueOnce(new ApiHttpError(500, '/x'))
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    expect(v.text()).toContain('合併預覽暫時載不到')
    expect(confirmButton(v)).toBeUndefined()
    await v.click('重新載入')
    expect(confirmButton(v)).toBeDefined()
  })

  it('它應該把已經停用的來源導回單一技術頁', async () => {
    const v = await mountAt('/admin/techniques/3/merge')
    expect(v.router.currentRoute.value.fullPath).toBe('/admin/techniques/3')
  })
})

describe('TechniqueMergeView 合併', () => {
  const merged = () => technique(1, 'A', { deprecated: true, replacedById: 2 })
  const serverMerges = () => {
    list = list.map((t) => (t.id === 1 ? merged() : t))
  }

  async function confirm() {
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    await confirmButton(v)!.trigger('click')
    await flushPromises()
    return v
  }

  it('它應該在後端回應已合併時到目標頁並說明', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      serverMerges()
      return merged()
    })
    const v = await confirm()
    expect(mergeTechnique).toHaveBeenCalledWith(1, 2)
    expect(v.router.currentRoute.value.fullPath).toBe('/admin/techniques/2')
    expect(v.text()).toContain('A 已合併到 B。')
  })

  it('它應該在回了錯誤但重讀發現已合併時照成功處理', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      serverMerges()
      throw new TypeError('Failed to fetch')
    })
    const v = await confirm()
    expect(v.router.currentRoute.value.fullPath).toBe('/admin/techniques/2')
  })

  const afterSubmit422 = async (change: () => void, message: string) => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      change()
      throw new ApiValidationError({ replaced_by_id: message })
    })
    return confirm()
  }
  const errorText = (v: Awaited<ReturnType<typeof mountAt>>) =>
    v.wrapper.get('.ta-panel .ta-errbox').findAll('p')[1]!.text()

  it.each([
    {
      name: '對象被停用',
      change: () => (list = list.map((t) => (t.id === 2 ? { ...t, deprecated: true } : t))),
    },
    { name: '對象整筆不見', change: () => (list = list.filter((t) => t.id !== 2)) },
  ])('它應該在送出後被擋下時留著預覽、停用按鈕並請人改選（$name）', async ({ change }) => {
    const v = await afterSubmit422(change, '技術「B」已刪除或已停用。')

    expect(v.text()).toContain('沒有合併，什麼都沒有改。')
    expect(errorText(v)).toBe('B 已經停用或不存在，請在上面的選單改選。')
    expect(v.text()).toContain('把 A 合併到 B')
    expect(confirmButton(v)!.attributes('disabled')).toBeDefined()
    await confirmButton(v)!.trigger('click')
    expect(mergeTechnique).toHaveBeenCalledTimes(1)
    // 打開時一次、送出前一次；被擋下之後不再重讀預覽
    expect(fetchMergePreview).toHaveBeenCalledTimes(2)
    expect(v.router.currentRoute.value.name).toBe('technique-merge')
  })

  it('它應該在兩邊變成只差版本時請人改選', async () => {
    const v = await afterSubmit422(
      () => (list = list.map((t) => (t.id === 2 ? { ...t, title: 'A', version: '3' } : t))),
      '只差版本，不能合併。',
    )
    expect(errorText(v)).toBe('只差版本，不能合併。請在上面的選單改選。')
  })

  it('它應該在其他衝突時請人重新整理看要處理什麼，不叫人改選', async () => {
    const v = await afterSubmit422(() => {}, '兩邊述詞不同。')
    expect(errorText(v)).toBe('兩邊述詞不同。重新整理頁面，看哪些地方要先處理。')
    expect(confirmButton(v)!.attributes('disabled')).toBeDefined()
  })

  it('它應該在改選別的對象後清掉原因並可以再合併', async () => {
    const v = await afterSubmit422(() => {}, '兩邊述詞不同。')
    await v.wrapper.get('select').setValue('4')
    await flushPromises()
    expect(v.text()).not.toContain('沒有合併，什麼都沒有改。')
    expect(confirmButton(v)!.attributes('disabled')).toBeUndefined()
  })

  const errorBox = (v: Awaited<ReturnType<typeof mountAt>>) =>
    v.wrapper
      .get('.ta-result .ta-errbox')
      .findAll('p')
      .map((p) => p.text())
      .join('')

  it.each([
    {
      name: '403',
      error: new ApiRequestError(403, '/x', 'PATCH'),
      message: '沒有合併，什麼都沒有改。請求失敗（403）。過一會兒再試一次。',
    },
    {
      name: '斷線',
      error: new TypeError('Failed to fetch'),
      message:
        '不確定有沒有合併成功。連不上網路。剛重新讀到的資料裡還沒有合併，過一會兒重新整理頁面確認。',
    },
    {
      name: '500',
      error: new ApiRequestError(500, '/x', 'PATCH'),
      message:
        '不確定有沒有合併成功。伺服器錯誤（500）。剛重新讀到的資料裡還沒有合併，過一會兒重新整理頁面確認。',
    },
    {
      name: '504',
      error: new ApiRequestError(504, '/x', 'PATCH'),
      message:
        '不確定有沒有合併成功。回應逾時（504）。剛重新讀到的資料裡還沒有合併，過一會兒重新整理頁面確認。',
    },
  ])('它應該只在後端明確拒絕時說沒有改（$name）', async ({ error, message }) => {
    vi.mocked(mergeTechnique).mockRejectedValue(error)
    const v = await confirm()
    expect(errorBox(v)).toBe(message)
    expect(v.router.currentRoute.value.name).toBe('technique-merge')
  })

  it('它應該在結果不確定時重讀預覽，畫出後端現在的樣子', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      vi.mocked(fetchMergePreview).mockResolvedValue({ ...OK, moved: [] })
      throw new TypeError('Failed to fetch')
    })
    const v = await confirm()
    expect(v.text()).toContain('搬 0 條連結')
  })

  it('它應該在斷線又讀不到時只說不確定', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      const offline = new TypeError('Failed to fetch')
      vi.mocked(fetchTechniques).mockRejectedValue(offline)
      vi.mocked(fetchMergePreview).mockRejectedValue(offline)
      throw offline
    })
    const v = await confirm()
    expect(errorBox(v)).toBe('不確定有沒有合併成功。連不上網路。重新整理頁面確認。')
    expect(confirmButton(v)).toBeUndefined()
  })

  it.each([
    { name: '寫入的回應', respond: true },
    { name: '重讀的清單', respond: false },
  ])('它應該在合併對象不是選的那個時不算成功（$name）', async ({ respond }) => {
    const elsewhere = technique(1, 'A', { deprecated: true, replacedById: 4 })
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      // 回應那一案：回應指到別的對象，清單還沒有合併
      if (respond) return elsewhere
      list = list.map((t) => (t.id === 1 ? elsewhere : t))
      throw new TypeError('Failed to fetch')
    })
    const v = await confirm()
    expect(v.text()).not.toContain('A 已合併到 B。')
    if (respond) expect(errorBox(v)).toContain('後端回應的結果和預期不同')
    else {
      expect(v.router.currentRoute.value.fullPath).toBe('/admin/techniques/1')
      expect(v.text()).toContain('A 已經合併到 A 2，沒有合併到 B。')
    }
  })

  it('它應該讓成功的那句話只顯示一次', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      serverMerges()
      return merged()
    })
    const v = await confirm()
    expect(v.text()).toContain('A 已合併到 B。')
    await v.router.push('/admin/techniques/4')
    await flushPromises()
    await v.router.push('/admin/techniques/2')
    await flushPromises()
    expect(v.text()).not.toContain('A 已合併到 B。')
  })

  it('它應該在送出後離開時，晚到的成功不把人帶走', async () => {
    let answer!: (t: Technique) => void
    vi.mocked(mergeTechnique).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const v = await confirm()
    await v.router.push('/admin')
    answer(merged())
    await flushPromises()
    expect(v.router.currentRoute.value.fullPath).toBe('/admin')
  })

  it('它應該在送出中鎖住選單與按鈕', async () => {
    vi.mocked(mergeTechnique).mockReturnValue(new Promise(() => {}))
    const v = await confirm()
    expect(confirmButton(v)!.text()).toBe('合併中…')
    expect(confirmButton(v)!.attributes('disabled')).toBeDefined()
    expect(v.wrapper.get('select').attributes('disabled')).toBeDefined()
    await confirmButton(v)!.trigger('click')
    expect(mergeTechnique).toHaveBeenCalledTimes(1)
  })
})

describe('TechniqueMergeView 送出前重讀', () => {
  /** 打開確認畫面，資料在按下合併之前被別處改掉 */
  async function confirmAfter(change: () => void) {
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    change()
    await confirmButton(v)!.trigger('click')
    await flushPromises()
    expect(mergeTechnique).not.toHaveBeenCalled()
    return v
  }
  const patch = (id: number, changes: Partial<Technique>) => () => {
    list = list.map((t) => (t.id === id ? { ...t, ...changes } : t))
  }

  it.each([
    { name: '停用', changes: { deprecated: true }, message: 'A 已經停用，沒有合併到 B。' },
    {
      name: '合併到別的',
      changes: { deprecated: true, replacedById: 4 },
      message: 'A 已經合併到 A 2，沒有合併到 B。',
    },
    {
      name: '合併到同一個',
      changes: { deprecated: true, replacedById: 2 },
      message: 'A 已經合併到 B，這次沒有再送出。',
    },
  ])('它應該在來源已經$name時不送，回單一技術頁說明', async ({ changes, message }) => {
    const v = await confirmAfter(patch(1, changes))
    expect(v.router.currentRoute.value.fullPath).toBe('/admin/techniques/1')
    expect(v.text()).toContain(message)
  })

  it('它應該在來源不見時不送', async () => {
    const v = await confirmAfter(() => (list = list.filter((t) => t.id !== 1)))
    expect(v.text()).toContain('找不到這個技術。')
  })

  it('它應該在對象已經停用時不送，留著預覽並停用按鈕', async () => {
    const v = await confirmAfter(patch(2, { deprecated: true }))
    expect(v.text()).toContain('B 已經停用或不存在，請在上面的選單改選。')
    expect(confirmButton(v)!.attributes('disabled')).toBeDefined()
  })

  it.each([
    {
      name: '搬刪的數量',
      next: { ...OK, moved: [] },
      message:
        '預覽之後要搬的連結從 1 條變成 0 條，要刪的從 1 條變成 1 條。下面是現在的預覽，確認後再按一次。',
      shows: '搬 0 條連結',
    },
    {
      name: '連結內容',
      next: { ...OK, removed: [{ ...OK.removed[0]!, reason: 'self_link' as const }] },
      message: '預覽之後連結內容有變動。下面是現在的預覽，確認後再按一次。',
      shows: '合併後兩端會是同一個技術',
    },
    {
      name: '出現衝突',
      next: {
        can_merge: false,
        moved: [],
        removed: [],
        conflicts: [{ reason: 'cycle', message: '會繞成環', link: null, existing_links: [] }],
      },
      message: '預覽之後出現了衝突，下面是現在的狀態。',
      shows: '還不能合併',
    },
  ])('它應該在預覽變了時不送，畫出新的並說明（$name）', async ({ next, message, shows }) => {
    const v = await confirmAfter(() => vi.mocked(fetchMergePreview).mockResolvedValue(next))
    expect(v.text()).toContain('沒有送出合併。')
    expect(v.text()).toContain(message)
    expect(v.text()).toContain(shows)
  })

  it('它應該在看過新的預覽後再按一次才送出', async () => {
    const v = await confirmAfter(() =>
      vi.mocked(fetchMergePreview).mockResolvedValue({ ...OK, moved: [] }),
    )
    vi.mocked(mergeTechnique).mockReturnValue(new Promise(() => {}))
    await confirmButton(v)!.trigger('click')
    await flushPromises()
    expect(mergeTechnique).toHaveBeenCalledWith(1, 2)
  })

  it('它應該在新的預覽回 422 時不送，顯示原因', async () => {
    const v = await confirmAfter(() =>
      vi.mocked(fetchMergePreview).mockRejectedValue(rejected('不能合併的原因。')),
    )
    expect(v.text()).toContain('預覽之後資料變了，下面是現在的狀態。')
    expect(v.text()).toContain('不能合併的原因。')
    expect(confirmButton(v)).toBeUndefined()
  })

  it.each([
    { name: '清單', fail: () => vi.mocked(fetchTechniques) },
    { name: '預覽', fail: () => vi.mocked(fetchMergePreview) },
  ])('它應該在送出前讀不到$name時不送', async ({ fail }) => {
    const v = await confirmAfter(() => fail().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(v.text()).toContain('送出前讀不到最新的資料：連不上網路。過一會兒再試一次。')
    expect(confirmButton(v)!.attributes('disabled')).toBeUndefined()
  })

  it.each([
    { name: '離開這一頁', to: '/admin' },
    { name: '換了對象', to: '/admin/techniques/1/merge?into=4' },
  ])('它應該在重讀期間$name時不送', async ({ to }) => {
    const v = await mountAt('/admin/techniques/1/merge?into=2')
    let answer!: (p: MergePreview) => void
    vi.mocked(fetchMergePreview).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    await confirmButton(v)!.trigger('click')
    await flushPromises()
    await v.router.push(to)
    await flushPromises()
    answer(OK)
    await flushPromises()
    expect(mergeTechnique).not.toHaveBeenCalled()
    expect(v.router.currentRoute.value.fullPath).toBe(to)
  })
})
