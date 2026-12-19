import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import GraphPoc3D from './GraphPoc3D.vue'

const mocks = vi.hoisted(() => ({ fetchGraphPocData: vi.fn() }))

vi.mock('./graphPocData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./graphPocData')>()),
  fetchGraphPocData: mocks.fetchGraphPocData,
}))

describe('GraphPoc3D 的載入失敗提示（給訪客看，不露技術細節）', () => {
  beforeEach(() => {
    mocks.fetchGraphPocData.mockReset()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('它應該在資料轉換丟出內部錯誤時只顯示固定的一句，不露原始訊息', async () => {
    mocks.fetchGraphPocData.mockRejectedValue(new Error('Cannot read properties of undefined (reading "id")'))
    const wrapper = mount(GraphPoc3D)
    await flushPromises()

    expect(wrapper.text()).toContain('載入知識圖譜資料失敗')
    expect(wrapper.text()).not.toContain('Cannot read')
  })
})
