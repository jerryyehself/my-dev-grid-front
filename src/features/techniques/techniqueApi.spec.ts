import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchMergePreview,
  fetchTechniqueLinks,
  mergeTechnique,
  releaseLinkToSync,
  setDeprecated,
  setLinkPredicate,
} from './techniqueApi'

const mockFetch = vi.fn()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      data: {
        id: 1,
        title: 'Vue',
        version: null,
        deprecated: true,
        deprecated_at: null,
        replaced_by_id: 2,
      },
    }),
  })
})

/** 最後一次請求的方法、/api 之後的路徑與內容 */
function sent() {
  const [url, init] = mockFetch.mock.calls.at(-1) as [string, RequestInit | undefined]
  return {
    method: init?.method ?? 'GET',
    path: url.replace(/^.*?\/api/, ''),
    body: init?.body ? JSON.parse(init.body as string) : undefined,
  }
}

describe('技術管理的端點', () => {
  it.each([
    ['讀連結', () => fetchTechniqueLinks(5), 'GET', '/techniques/5/links', undefined],
    [
      '合併預覽',
      () => fetchMergePreview(5, 7),
      'GET',
      '/techniques/5/merge-preview?replaced_by_id=7',
      undefined,
    ],
    [
      '停用',
      () => setDeprecated(5, true),
      'PATCH',
      '/techniques/5/deprecation',
      { deprecated: true },
    ],
    [
      '取消停用',
      () => setDeprecated(5, false),
      'PATCH',
      '/techniques/5/deprecation',
      { deprecated: false },
    ],
    [
      '合併',
      () => mergeTechnique(5, 7),
      'PATCH',
      '/techniques/5/deprecation',
      { deprecated: true, replaced_by_id: 7 },
    ],
    [
      '改述詞',
      () => setLinkPredicate(9, 5, 8),
      'PATCH',
      '/implementations/9/techniques/5',
      { relation_id: 8 },
    ],
    [
      '交還同步',
      () => releaseLinkToSync(9, 5),
      'DELETE',
      '/implementations/9/techniques/5/manual',
      undefined,
    ],
  ])('它應該用正確的方法與路徑%s', async (name, call, method, path, body) => {
    await call()
    expect(sent(), name).toEqual({ method, path, body })
  })

  it('它應該回傳後端回應裡的停用狀態', async () => {
    expect(await mergeTechnique(1, 2)).toMatchObject({ deprecated: true, replacedById: 2 })
  })
})
