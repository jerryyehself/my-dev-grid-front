import { describe, expect, it } from 'vitest'
import {
  ApiHttpError,
  ApiRequestError,
  ApiValidationError,
  AuthRefreshUnavailableError,
  AuthSessionChangedError,
} from '@/api/client'
import type { MergeConflict } from './techniqueApi'
import { articleLink, movedArticleLink, projectLink, technique } from './techniqueFixtures'
import {
  isDefiniteRejection,
  isVersionPair,
  linkName,
  linksByKind,
  linkType,
  predicateLabel,
  splitConflicts,
  techniqueSentence,
  versionPairReason,
  writeFailureReason,
} from './techniqueText'

describe('連結的文字', () => {
  it.each([
    ['usedBy', '使用'],
    ['subjectOfProject', '關於'],
    ['assists', 'AI 輔助'],
    ['about', '討論'],
    ['discussesTechnique', '討論'],
    ['techniqueDiscussedBy', '討論'],
    ['specs', '說明'],
    ['somethingNew', '相關'],
    [null, '相關'],
  ])('它應該把述詞 %s 念成 %s', (predicate, label) => {
    expect(predicateLabel(predicate)).toBe(label)
  })

  it.each([
    ['isVersionOf', 'A 是 B 的版本'],
    ['hasVersion', 'B 是 A 的版本'],
    ['requires', 'A 需要 B'],
    ['isRequiredBy', 'B 需要 A'],
    ['broader', 'B 是 A 的上位'],
    ['narrower', 'A 是 B 的上位'],
    ['related', 'A 和 B 相關'],
  ])('它應該照 %s 的方向念技術之間的關係', (predicate, sentence) => {
    expect(techniqueSentence({ subject_title: 'A', object_title: 'B', predicate })).toBe(sentence)
  })

  it('它應該取另一端的名稱與種類', () => {
    expect(linkName(projectLink(1, 3, 9, 'front'))).toBe('front')
    expect(linkType(projectLink(1, 3, 9, 'front'))).toBe('專案，使用')
    expect(linkName(articleLink(2, 5, '一篇文章', 3))).toBe('一篇文章')
    expect(linkType(articleLink(2, 5, '一篇文章', 3))).toBe('文章，討論')
    // 搬過的文章在受詞那一邊，畫面上的字要一樣
    expect(linkName(movedArticleLink(2, 16, '一篇文章', 3))).toBe('一篇文章')
    expect(linkType(movedArticleLink(2, 16, '一篇文章', 3))).toBe('文章，討論')
    expect(linkName({ ...projectLink(1, 3, 9, 'front'), object_title: null })).toBe(
      '（已刪除的項目）',
    )
  })

  it('它應該照另一端的種類分組', () => {
    const grouped = linksByKind([projectLink(1, 3, 9, 'front'), articleLink(2, 5, '文章', 3)])
    expect(grouped.implementation).toHaveLength(1)
    expect(grouped.article).toHaveLength(1)
    expect(grouped.documentation).toEqual([])
    expect(grouped.technique).toEqual([])
  })
})

describe('只差版本的兩個技術', () => {
  const base = technique(1, 'Vue')
  const three = technique(2, 'Vue', { version: '3' })
  const two = technique(3, 'Vue', { version: '2' })
  const all = [base, three, two]

  it('它應該認出同名不同版本，同名同版本不算', () => {
    expect(isVersionPair(base, three)).toBe(true)
    expect(isVersionPair(two, three)).toBe(true)
    expect(isVersionPair(base, technique(9, 'Vue'))).toBe(false)
    expect(isVersionPair(base, technique(9, 'React', { version: '3' }))).toBe(false)
  })

  it('它應該在合併到不分版本時說專案會看不出版本', () => {
    const links = [projectLink(1, 2, 9, 'front'), projectLink(2, 2, 10, 'back')]
    expect(versionPairReason(three, base, links, [], all)).toContain(
      '原本連到 Vue 3 的 2 個專案會看不出是哪一版。',
    )
    expect(versionPairReason(three, base, [], [], all)).toContain('合併之後看不出是哪一版。')
  })

  it('它應該舉「專案實際用的是另一版」的例子，並提到會被掛到新版底下的其他版本', () => {
    const links = [
      projectLink(1, 1, 9, 'front'),
      projectLink(2, 1, 10, 'catalog', 'subjectOfProject', {
        covered_by_versions: [{ id: 3, title: 'Vue 2' }],
      }),
    ]
    expect(versionPairReason(base, three, links, [], all)).toBe(
      'Vue 和 Vue 3 是同一個技術，只差版本，合併會把資料弄錯：Vue 2 會變成 Vue 3 的版本，catalog 會被記成關於 Vue 3。',
    )
  })

  it('它應該略過目標版本已經連到的專案，沒有可舉的就說之後的專案', () => {
    const links = [projectLink(1, 3, 9, 'front')]
    expect(versionPairReason(two, three, links, [projectLink(5, 2, 9, 'front')], all)).toContain(
      '之後連到 Vue 2 的專案都會被記成使用 Vue 3。',
    )
  })
})

describe('splitConflicts', () => {
  const conflict = (extra: Partial<MergeConflict>): MergeConflict => ({
    reason: 'different_predicate',
    message: '後端的說明',
    link: projectLink(1, 10, 9, 'front', 'usedBy'),
    existing_links: [projectLink(2, 20, 9, 'front', 'subjectOfProject')],
    ...extra,
  })

  it('它應該把專案述詞不同的列為可以改', () => {
    const { fixable, messages } = splitConflicts([conflict({})], 20)
    expect(fixable.map((c) => c.name)).toEqual(['front'])
    expect(messages).toEqual([])
  })

  it('它應該把文章述詞不同的也列為可以改', () => {
    const article = articleLink(1, 200, '一篇文章', 10)
    const { fixable } = splitConflicts(
      [
        conflict({
          link: { ...article, end_deleted: false },
          existing_links: [{ ...article, object_id: 20, end_deleted: false }],
        }),
      ],
      20,
    )
    expect(fixable.map((c) => c.name)).toEqual(['一篇文章'])
  })

  it('它應該把搬過的文章也列為可以改，跟目標無關的一樣不列', () => {
    const at = (techniqueId: number) => ({
      ...movedArticleLink(1, 211, '一篇文章', techniqueId),
      end_deleted: false,
    })
    const names = (existing: number) =>
      splitConflicts([conflict({ link: at(10), existing_links: [at(existing)] })], 20).fixable.map(
        (c) => c.name,
      )
    expect(names(20)).toEqual(['一篇文章'])
    expect(names(10)).toEqual([])
  })

  it.each([
    [
      '跟目標無關的兩列（來源自己重複）',
      { existing_links: [projectLink(2, 10, 9, 'front', 'subjectOfProject')] },
    ],
    ['分類不符', { reason: 'scope_mismatch', existing_links: [] }],
    ['上下位成環', { reason: 'cycle', link: null, existing_links: [] }],
    ['官方文件的述詞', { link: { ...projectLink(1, 10, 9, 'x'), kind: 'documentation' as const } }],
  ])('它應該在%s時只給後端的說明', (name, extra) => {
    const { fixable, messages } = splitConflicts([conflict(extra)], 20)
    expect(fixable, name).toEqual([])
    expect(messages).toEqual(['後端的說明'])
  })
})

describe('writeFailureReason', () => {
  it.each([
    [new ApiValidationError({ relation_id: '同一對已經有另一條' }), '同一對已經有另一條'],
    [new ApiValidationError({}), '後端沒有接受這次的內容'],
    [new ApiRequestError(409, '/x', 'PATCH', { message: '分不出要改哪一條' }), '分不出要改哪一條'],
    [new ApiRequestError(500, '/x', 'PATCH', { message: 'Server Error' }), '伺服器錯誤（500）'],
    [new ApiHttpError(404, '/x'), '找不到資料（404）'],
    [new TypeError('Failed to fetch'), '連不上網路'],
    [
      new AuthRefreshUnavailableError(),
      '暫時無法更新登入狀態（伺服器沒有回應），目前仍是登入狀態，請稍後再試一次',
    ],
    [new Error('Unauthorized'), '原因不明'],
    [null, '原因不明'],
  ])('它應該把 %s 講成白話', (error, reason) => {
    expect(writeFailureReason(error)).toBe(reason)
  })
})

describe('isDefiniteRejection', () => {
  it.each([
    ['422', new ApiValidationError({}), true],
    ['403', new ApiRequestError(403, '/x', 'PATCH'), true],
    ['404', new ApiHttpError(404, '/x'), true],
    ['429', new ApiRequestError(429, '/x', 'PATCH'), true],
    ['401 後換發失敗', new AuthRefreshUnavailableError(), true],
    ['401 後登入狀態換了', new AuthSessionChangedError(), true],
    ['408', new ApiRequestError(408, '/x', 'PATCH'), false],
    ['500', new ApiRequestError(500, '/x', 'PATCH'), false],
    ['504', new ApiRequestError(504, '/x', 'PATCH'), false],
    ['斷線', new TypeError('Failed to fetch'), false],
    ['回應讀不懂', new SyntaxError('Unexpected token'), false],
    ['沒有錯誤', null, false],
  ])('它應該分得出 %s 有沒有明確拒絕', (name, error, expected) => {
    expect(isDefiniteRejection(error), name).toBe(expected)
  })
})
