import { describe, expect, it } from 'vitest'
import { computeDerivedEdges, derivedStrength } from './derivedEdges'

const n = (id: string, domainType: 'documentation' | 'technique' | 'implementation') => ({
  id,
  domainType,
})

describe('computeDerivedEdges', () => {
  it('它應該推出一條間接關聯並以 via 記錄共同鄰居，當兩份文件連到同一項技術時', () => {
    const nodes = [n('d1', 'documentation'), n('d2', 'documentation'), n('t1', 'technique')]
    const links = [
      { source: 'd1', target: 't1' },
      { source: 'd2', target: 't1' },
    ]
    expect(computeDerivedEdges(nodes, links)).toEqual([
      { source: 'd1', target: 'd2', predicate: null, derived: true, via: ['t1'] },
    ])
  })

  it('它應該在實作共用至少 3 項技術時才算間接關聯', () => {
    const nodes = [
      n('i1', 'implementation'),
      n('i2', 'implementation'),
      n('t1', 'technique'),
      n('t2', 'technique'),
      n('t3', 'technique'),
    ]
    const two = [
      { source: 't1', target: 'i1' },
      { source: 't1', target: 'i2' },
      { source: 't2', target: 'i1' },
      { source: 't2', target: 'i2' },
    ]
    expect(computeDerivedEdges(nodes, two)).toEqual([])
    const three = [...two, { source: 't3', target: 'i1' }, { source: 't3', target: 'i2' }]
    expect(computeDerivedEdges(nodes, three)).toHaveLength(1)
  })

  it('它應該不推導技術之間的關聯，並跳過已有真實同類關係的配對', () => {
    const nodes = [
      n('t1', 'technique'),
      n('t2', 'technique'),
      n('d1', 'documentation'),
      n('d2', 'documentation'),
    ]
    const links = [
      { source: 'd1', target: 't1' },
      { source: 'd2', target: 't1' },
      { source: 'd1', target: 'd2' },
      { source: 't1', target: 't2' },
    ]
    expect(computeDerivedEdges(nodes, links)).toEqual([])
  })

  it('它應該只在兩份文件共用技術時推出間接關聯，當另外兩份只是被同一篇文章引用時不算', () => {
    const nodes = [
      n('post', 'documentation'),
      n('cited1', 'documentation'),
      n('cited2', 'documentation'),
      n('d1', 'documentation'),
      n('d2', 'documentation'),
      n('t1', 'technique'),
    ]
    const links = [
      { source: 'post', target: 'cited1' },
      { source: 'post', target: 'cited2' },
      { source: 'd1', target: 't1' },
      { source: 'd2', target: 't1' },
    ]
    expect(computeDerivedEdges(nodes, links)).toEqual([
      { source: 'd1', target: 'd2', predicate: null, derived: true, via: ['t1'] },
    ])
  })

  // shared 是兩份文件都連到、但不是技術的東西；'gone' 是節點清單裡沒有的 id
  it.each(['documentation', 'implementation', 'gone'])(
    '它應該不推出間接關聯，當兩份文件唯一的共同鄰居是 %s',
    (kind) => {
      const nodes = [n('d1', 'documentation'), n('d2', 'documentation')]
      if (kind !== 'gone') nodes.push(n('shared', kind as 'documentation' | 'implementation'))
      const links = [
        { source: 'd1', target: 'shared' },
        { source: 'd2', target: 'shared' },
      ]
      expect(computeDerivedEdges(nodes, links)).toEqual([])
    },
  )

  it('它應該讓門檻與 via 只算技術，當兩邊還共同連到文件時', () => {
    const nodes = [
      n('i1', 'implementation'),
      n('i2', 'implementation'),
      n('d1', 'documentation'),
      n('t1', 'technique'),
      n('t2', 'technique'),
      n('t3', 'technique'),
    ]
    const shared = (...ids: string[]) =>
      ids.flatMap((id) => [
        { source: id, target: 'i1' },
        { source: id, target: 'i2' },
      ])
    expect(computeDerivedEdges(nodes, shared('d1', 't1', 't2'))).toEqual([])
    expect(computeDerivedEdges(nodes, shared('d1', 't1', 't2', 't3'))).toEqual([
      { source: 'i1', target: 'i2', predicate: null, derived: true, via: ['t1', 't2', 't3'] },
    ])
  })

  it('它應該認得被力模擬改寫成物件的端點', () => {
    const nodes = [n('d1', 'documentation'), n('d2', 'documentation'), n('t1', 'technique')]
    const links = [
      { source: { id: 'd1' }, target: { id: 't1' } },
      { source: { id: 'd2' }, target: { id: 't1' } },
    ]
    expect(computeDerivedEdges(nodes, links)).toHaveLength(1)
  })
})

describe('derivedStrength', () => {
  it('它應該在剛好壓線時為 0，門檻 +3 封頂時為 1', () => {
    expect(derivedStrength(1, 'documentation')).toBe(0)
    expect(derivedStrength(4, 'documentation')).toBe(1)
    expect(derivedStrength(3, 'implementation')).toBe(0)
    expect(derivedStrength(9, 'implementation')).toBe(1)
    expect(derivedStrength(4, 'implementation')).toBeCloseTo(1 / 3)
  })
})
