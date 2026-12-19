import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ApiHttpError } from '@/api/client'
import GraphPathSearch from './GraphPathSearch.vue'

const mocks = vi.hoisted(() => ({
  fetchGraphPath: vi.fn(),
  fetchGraphPocData: vi.fn(),
}))

vi.mock('@/api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/graph')>()),
  fetchGraphPath: mocks.fetchGraphPath,
}))
vi.mock('./graphPocData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./graphPocData')>()),
  fetchGraphPocData: mocks.fetchGraphPocData,
}))

const NODES = [
  { id: 'documentation-1', label: '文章一', domainType: 'documentation' },
  { id: 'technique-1', label: '技術一', domainType: 'technique' },
]

// 兩個起訖點都選好，才會打 /graph/path
async function pickBothEnds(wrapper: ReturnType<typeof mount>) {
  for (const label of ['文章一', '技術一']) {
    await wrapper.findAll('input')[0]!.trigger('focus')
    const option = wrapper.findAll('div.cursor-pointer').find((d) => d.text().includes(label))!
    await option.trigger('mousedown')
    await flushPromises()
  }
}

describe('GraphPathSearch 的失敗提示（給訪客看，不露技術細節）', () => {
  beforeEach(() => {
    mocks.fetchGraphPath.mockReset()
    mocks.fetchGraphPocData.mockReset()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it.each([
    { label: '伺服器 500（訊息含 API 路徑）', error: new ApiHttpError(500, '/graph/path?start=a&end=b') },
    { label: '斷線（英文錯誤訊息）', error: new TypeError('Failed to fetch') },
    { label: '內部 Error', error: new Error('SQLSTATE[HY000] boom') },
  ])('它應該在查詢路徑失敗（$label）時只顯示固定的一句', async ({ error }) => {
    mocks.fetchGraphPocData.mockResolvedValue({ nodes: NODES, links: [], loadError: null })
    mocks.fetchGraphPath.mockRejectedValue(error)
    const wrapper = mount(GraphPathSearch)
    await flushPromises()
    await pickBothEnds(wrapper)

    expect(mocks.fetchGraphPath).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('查詢路徑失敗')
    expect(wrapper.text()).not.toContain('/graph/path')
    expect(wrapper.text()).not.toContain('API')
    expect(wrapper.text()).not.toContain('Failed to fetch')
    expect(wrapper.text()).not.toContain('SQLSTATE')
  })

  it('它應該在載入節點清單失敗時只顯示固定的一句', async () => {
    mocks.fetchGraphPocData.mockRejectedValue(new Error('Cannot read properties of undefined'))
    const wrapper = mount(GraphPathSearch)
    await flushPromises()

    expect(wrapper.text()).toContain('載入節點清單失敗')
    expect(wrapper.text()).not.toContain('Cannot read')
  })
})
