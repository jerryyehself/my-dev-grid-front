import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ApiHttpError } from '@/api/client'
import { fetchTechniques } from '@/api/techniques'
import { technique } from './techniqueFixtures'
import { listFilters } from './techniqueState'
import { mountAt } from './techniqueTestMount'

vi.mock('@/api/techniques', () => ({ fetchTechniques: vi.fn() }))

const LIST = [
  technique(1, 'Grunt', { deprecated: true, category: '套件與工具', classNumber: '1030' }),
  technique(2, 'Tailwind CSS', { projectCount: 3, articleCount: 1 }),
  technique(3, 'tailwind', {
    deprecated: true,
    replacedById: 2,
    category: '套件與工具',
    classNumber: '1030',
  }),
]

beforeEach(() => {
  vi.mocked(fetchTechniques).mockReset()
  vi.mocked(fetchTechniques).mockResolvedValue(LIST)
  Object.assign(listFilters, { status: 'all', classNumber: '', query: '' })
})

const names = (w: Awaited<ReturnType<typeof mountAt>>) =>
  w.wrapper.findAll('.ta-name').map((a) => a.text())

describe('TechniqueListView', () => {
  it('它應該在讀取中顯示載入中', async () => {
    vi.mocked(fetchTechniques).mockReturnValue(new Promise(() => {}))
    const v = await mountAt('/admin/techniques')
    expect(v.text()).toContain('載入中…')
  })

  it('它應該在讀取失敗時顯示原因，按重新載入再讀一次', async () => {
    vi.mocked(fetchTechniques).mockRejectedValueOnce(new ApiHttpError(500, '/techniques'))
    const v = await mountAt('/admin/techniques')
    expect(v.text()).toContain('技術清單暫時載不到')
    expect(v.text()).toContain('伺服器錯誤（500）')

    await v.click('重新載入')
    expect(names(v)).toEqual(['Grunt', 'Tailwind CSS', 'tailwind'])
  })

  it('它應該列出筆數、狀態與合併到哪裡', async () => {
    const v = await mountAt('/admin/techniques')
    expect(v.text()).toContain('全部 3')
    expect(v.text()).toContain('啟用中 1')
    expect(v.text()).toContain('已停用 2')
    expect(v.text()).toContain('已合併到 Tailwind CSS')
    const row = v.wrapper.findAll('.ta-row')[2]!.text().replace(/\s+/g, ' ')
    expect(row).toContain('專案 3')
    expect(row).toContain('文章 1')
  })

  it('它應該讓桌機的筆數也念得出是專案還是文章', async () => {
    const v = await mountAt('/admin/techniques')
    const labels = v.wrapper.findAll('.ta-row')[2]!.findAll('i')
    expect(labels.map((i) => i.text())).toEqual(['專案', '文章'])
    // 寬螢幕只在視覺上藏起來，不用 display:none
    for (const i of labels) expect(i.classes()).toEqual(['md:sr-only'])
  })

  it('它應該照狀態、分類與名稱篩選，清除條件回到全部', async () => {
    const v = await mountAt('/admin/techniques')
    await v.click('已停用 2')
    expect(names(v)).toEqual(['Grunt', 'tailwind'])

    await v.wrapper.get('select').setValue('1040')
    expect(v.text()).toContain('沒有符合的技術。')
    await v.click('清除條件')
    expect(names(v)).toHaveLength(3)

    await v.wrapper.get('input[type="search"]').setValue('TAIL')
    expect(names(v)).toEqual(['Tailwind CSS', 'tailwind'])
  })

  it.each([
    {
      list: [],
      status: 'all' as const,
      message: '還沒有任何技術。GitHub 同步之後，專案用到的技術會列在這裡。',
    },
    { list: [technique(2, 'CSS')], status: 'off' as const, message: '目前沒有停用的技術。' },
  ])('它應該在空清單時說明原因：$message', async ({ list, status, message }) => {
    vi.mocked(fetchTechniques).mockResolvedValue(list)
    listFilters.status = status
    const v = await mountAt('/admin/techniques')
    expect(v.text()).toContain(message)
    expect(v.button('清除條件')).toBeUndefined()
  })

  it('它應該在看完單一技術回來時保留篩選條件', async () => {
    const v = await mountAt('/admin/techniques')
    await v.click('已停用 2')
    await v.router.push('/admin')
    await v.router.push('/admin/techniques')
    await flushPromises()
    expect(names(v)).toEqual(['Grunt', 'tailwind'])
  })
})
