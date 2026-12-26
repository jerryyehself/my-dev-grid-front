import { describe, expect, it } from 'vitest'
import { oldArticleId, otherArticleId } from './articleIds'

// 11 篇文章的新舊編號，逐一列出來，不用公式算
const PAIRS = [
  [12, 23],
  [13, 24],
  [14, 25],
  [15, 26],
  [16, 27],
  [17, 28],
  [18, 29],
  [19, 30],
  [20, 31],
  [21, 32],
  [22, 33],
] as const

const NOT_MOVED = [0, 1, 11, 34, 170, -12, 12.5, NaN, Infinity]

describe('otherArticleId', () => {
  it.each(PAIRS)('它應該把 %i 與 %i 互相對上', (oldId, newId) => {
    expect(otherArticleId(oldId)).toBe(newId)
    expect(otherArticleId(newId)).toBe(oldId)
  })

  it.each(NOT_MOVED)('它應該在編號是 %d 時回 null', (id) => {
    expect(otherArticleId(id)).toBeNull()
  })
})

describe('oldArticleId', () => {
  it.each(PAIRS)('它應該只把新編號換成舊編號（%i、%i）', (oldId, newId) => {
    expect(oldArticleId(newId)).toBe(oldId)
    expect(oldArticleId(oldId)).toBeNull()
  })

  it.each(NOT_MOVED)('它應該在編號是 %d 時回 null', (id) => {
    expect(oldArticleId(id)).toBeNull()
  })
})
