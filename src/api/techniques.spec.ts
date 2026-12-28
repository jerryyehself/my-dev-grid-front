import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchTechniques } from './techniques'

const mockFetch = vi.fn()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
})

const raw = {
  id: 11,
  title: 'Vue',
  version: '3',
  deprecated: true,
  deprecated_at: '2026-12-20 10:00:00',
  replaced_by_id: 3,
  implementations_count: 4,
  articles_count: 1,
  scope: { name: 'framework', full_call_number: '1040' },
}

describe('fetchTechniques', () => {
  it('它應該帶出版本名稱、分類中文名、停用狀態與筆數', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [raw] }) })

    expect(await fetchTechniques()).toEqual([
      {
        id: 11,
        title: 'Vue',
        version: '3',
        label: 'Vue 3',
        category: '框架',
        classNumber: '1040',
        deprecated: true,
        deprecatedAt: '2026-12-20 10:00:00',
        replacedById: 3,
        projectCount: 4,
        articleCount: 1,
      },
    ])
    expect(mockFetch.mock.calls[0]![0]).toMatch(/\/techniques$/)
  })

  it.each([
    {
      scope: { name: 'gadget', full_call_number: '1090' },
      category: 'gadget',
      classNumber: '1090',
    },
    { scope: null, category: '未分類', classNumber: '' },
  ])('它應該在分類是 $category 時不壞掉', async ({ scope, category, classNumber }) => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ ...raw, scope }] }),
    })

    expect((await fetchTechniques())[0]).toMatchObject({ category, classNumber })
  })
})
