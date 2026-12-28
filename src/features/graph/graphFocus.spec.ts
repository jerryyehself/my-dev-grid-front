import { describe, expect, it } from 'vitest'
import type { GraphNodeDto } from '@/api/graph'
import { resolveFocusNodeId } from './graphFocus'

const node = (id: string, type: GraphNodeDto['type'], subtype: string | null = null): GraphNodeDto => ({
  id,
  type,
  label: id,
  created_at: null,
  subtype,
})
// 14 與 19 同時也是專案的編號，23 同時也是一份參考資料的編號
const others = [
  node('implementation-14', 'implementation'),
  node('documentation-23', 'documentation', 'repository'),
  node('technique-14', 'technique'),
]
const before = [...others, node('documentation-14', 'documentation', 'post')]
// unifyArticleNodes() 之後的樣子：id 是新的，類別仍是文件
const after = [...others, node('implementation-25', 'documentation', 'post')]

describe('resolveFocusNodeId', () => {
  it.each([
    ['搬移前，舊 id', before, 'documentation-14', 'documentation-14'],
    ['搬移前，新 id', before, 'implementation-25', 'documentation-14'],
    ['搬移後，舊 id', after, 'documentation-14', 'implementation-25'],
    ['搬移後，新 id', after, 'implementation-25', 'implementation-25'],
  ])('它應該找到同一篇文章：%s', (caseName, nodes, focus, expected) => {
    expect(resolveFocusNodeId(nodes, focus), caseName).toBe(expected)
  })

  it('它應該讓跟文章撞號的專案與參考資料指到自己', () => {
    expect(resolveFocusNodeId(after, 'implementation-14')).toBe('implementation-14')
    expect(resolveFocusNodeId(after, 'documentation-23')).toBe('documentation-23')
  })

  it.each([
    ['不在圖上的專案，數字跟文章相同', 'implementation-19'],
    ['換過去剛好是專案', 'documentation-25'],
    ['換過去剛好是參考資料', 'implementation-12'],
    ['另一個編號也不在圖上', 'documentation-15'],
    ['沒有另一個編號', 'documentation-34'],
    ['技術', 'technique-25'],
    ['前後多了字', 'xdocumentation-14'],
    ['後面多了字', 'documentation-14x'],
    ['前導零', 'documentation-014'],
    ['只有數字', '14'],
  ])('它應該回 null：%s（%s）', (caseName, focus) => {
    expect(resolveFocusNodeId(after, focus), caseName).toBeNull()
  })
})
