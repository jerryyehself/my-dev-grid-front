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
import { projectLink, technique } from './techniqueFixtures'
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

  it('它應該在 422 時顯示原因，並換成重新預覽的結果', async () => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      vi.mocked(fetchMergePreview).mockRejectedValue(rejected('技術「B」也已停用。'))
      throw new ApiValidationError({ replaced_by_id: '技術「B」也已停用。' })
    })
    const v = await confirm()
    expect(v.text()).toContain('沒有合併，什麼都沒有改。')
    expect(v.text().match(/技術「B」也已停用。/g)).toHaveLength(1)
    expect(confirmButton(v)).toBeUndefined()
    expect(v.router.currentRoute.value.name).toBe('technique-merge')
  })

  it.each([
    { refetch: true, message: '沒有合併成功。伺服器錯誤（500）。資料沒有變，過一會兒再試一次。' },
    { refetch: false, message: '不確定有沒有合併成功。伺服器錯誤（500）。重新整理頁面確認。' },
  ])('它應該在其他失敗時照重讀得到與否說明（重讀 $refetch）', async ({ refetch, message }) => {
    vi.mocked(mergeTechnique).mockImplementation(async () => {
      if (!refetch) vi.mocked(fetchTechniques).mockRejectedValue(new TypeError('Failed to fetch'))
      throw new ApiRequestError(500, '/x', 'PATCH')
    })
    const v = await confirm()
    expect(
      v.wrapper
        .get('.ta-result .ta-errbox')
        .findAll('p')
        .map((p) => p.text())
        .join(''),
    ).toBe(message)
    expect(v.router.currentRoute.value.name).toBe('technique-merge')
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
