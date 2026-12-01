import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import { extractHeadings, stripHeadingIds } from '@/components/markdown/headings'
import type { ArticleMindmap, MindmapNode } from '../articleMindmapTypes'
import { isArticleMindmap, validateArticleMindmap } from '../articleMindmapValidate'
import { mindmapArticleIds } from '../articleMindmapSource'
import { unitLinksOf } from '../mindmapUnits'
import { ARTICLE_MINDMAP_DATA } from './articleMindmapData'

// articleMindmap<id>Body.md 是各篇文章內文的快照（H2／H3 標題都帶明確的段落 ID `{#sN}`，
// 2026-12-01 取自重新匯入後的文章原稿）。測試時不去抓，免得測試結果跟著線上內容變。
// 文章改版改到標題時，要重抓快照、重對出處。
const bodies = import.meta.glob<string>('./articleMindmap*Body.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const bodyOf = (id: number) => bodies[`./articleMindmap${id}Body.md`]

const PUBLISHED_IDS = [13, 14, 15, 16, 17]
/** 有資料與快照、但不上線的文章（理由見 articleMindmapData.ts），資料一樣要檢查 */
const WITHHELD_IDS = [12]
const CHECKED_IDS = [...WITHHELD_IDS, ...PUBLISHED_IDS]
const WITHHELD_DATA: Readonly<Record<number, () => Promise<unknown>>> = {
  12: async () => (await import('./articleMindmap12.json')).default,
}
const dataOf = (id: number) => (ARTICLE_MINDMAP_DATA[id] ?? WITHHELD_DATA[id])!

// ---- 段落切分與字串比對（只給這個測試用，規則跟產生資料時的一致性檢查相同） ----
// 段落 = 後端切段落的單位：每個 H2／H3 標題行到下一個 H2／H3 標題行之前（H1、H4 以下算在內文裡）。
// 註腳定義從原位置拿掉，改接在引用它的段落後面（含定義裡再引用的）。

interface MdNode {
  type: string
  identifier?: string
  position?: { start: { line: number }; end: { line: number } }
  children?: MdNode[]
}

interface Unit {
  slug: string
  depth: number
  /** 正規化過的段落文字 */
  text: string
}

const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}'

/** 拿掉 Markdown 記號與網址，只留讀者看得到的字 */
function clean(md: string): string {
  return md
    .replace(/^ {0,3}#{1,6}[ \t]+/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<https?:\/\/[^>]*>/g, ' ')
    .replace(/https?:\/\/[^\s\u0080-￿)\]>]+/g, ' ')
    .replace(/\[\^[^\]]+\]/g, ' ')
    .replace(/^\|?[\s:|-]+\|?$/gm, ' ')
    .replace(/\\([|*_`#[\]])/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/`/g, ' ')
    .replace(/\*\*|\*|~~/g, '')
    .replace(/<\/?[A-Za-z][^>]*>/g, ' ')
}

/** 全形轉半形、小寫、橫線統一、空白收成一格，再拿掉緊鄰中日韓文字的空白 */
function norm(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‐-―−－]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`\\s(?=[${CJK}])|(?<=[${CJK}])\\s`, 'gu'), '')
    .trim()
}

const isWord = (c: string | undefined) => c !== undefined && /[a-z0-9_]/.test(c)

/** 詞是否出現在段落裡；詞的頭尾是拉丁字母／數字時要對齊詞界（"CSP" 不算出現在 "CSPs"） */
function appears(term: string, unitText: string): boolean {
  const t = norm(clean(term))
  if (t === '') return false
  for (let i = unitText.indexOf(t); i !== -1; i = unitText.indexOf(t, i + 1)) {
    if (isWord(t[0]) && isWord(unitText[i - 1])) continue
    if (isWord(t[t.length - 1]) && isWord(unitText[i + t.length])) continue
    return true
  }
  return false
}

function splitUnits(source: string): Unit[] {
  const heads = extractHeadings(source)
  const stripped = stripHeadingIds(source).source
  const tree = unified().use(remarkParse).use(remarkGfm).parse(stripped) as unknown as MdNode
  const headLines: number[] = []
  const defs = new Map<string, { start: number; end: number }>()
  const refs: { id: string; line: number }[] = []
  const walk = (n: MdNode, inDef: boolean) => {
    if (n.type === 'footnoteDefinition') {
      if (!defs.has(n.identifier!))
        defs.set(n.identifier!, { start: n.position!.start.line, end: n.position!.end.line })
      ;(n.children ?? []).forEach((c) => walk(c, true))
      return
    }
    if (n.type === 'heading' && !inDef) headLines.push(n.position!.start.line)
    if (n.type === 'footnoteReference') refs.push({ id: n.identifier!, line: n.position!.start.line })
    ;(n.children ?? []).forEach((c) => walk(c, inDef))
  }
  walk(tree, false)
  if (headLines.length !== heads.length) throw new Error('標題數對不上')
  const lines = stripped.split('\n')
  const defOf = (ln: number) =>
    [...defs.entries()].find(([, d]) => ln >= d.start && ln <= d.end)?.[0] ?? null
  const cuts = heads
    .map((h, i) => ({ ...h, line: headLines[i]! }))
    .filter((h) => h.depth === 2 || h.depth === 3)
  return cuts.map((h, i) => {
    const end = (cuts[i + 1]?.line ?? lines.length + 1) - 1
    const own: string[] = []
    for (let ln = h.line; ln <= end; ln++) if (defOf(ln) === null) own.push(lines[ln - 1]!)
    const want: string[] = []
    const queue = refs
      .filter((r) => r.line >= h.line && r.line <= end && defOf(r.line) === null)
      .map((r) => r.id)
    while (queue.length) {
      const id = queue.shift()!
      const d = defs.get(id)
      if (!d || want.includes(id)) continue
      want.push(id)
      for (const r of refs) if (r.line >= d.start && r.line <= d.end) queue.push(r.id)
    }
    const extra = want.map((id) => lines.slice(defs.get(id)!.start - 1, defs.get(id)!.end).join('\n'))
    return { slug: h.slug, depth: h.depth, text: norm(clean([...own, ...extra].join('\n'))) }
  })
}

/**
 * 出處（unit_id）裡沒有任何標題的 id 等於它的那幾個。這些要嘛連不到，要嘛只靠 unitLinksOf 的
 * 標題文字 slug 後備才連得到；資料的出處都該是內文標題上明確的段落 ID，所以這個清單應該是空的。
 */
function notDirectIds(node: MindmapNode, headings: readonly { slug: string }[]): string[] {
  const ids = new Set(headings.map((h) => h.slug))
  return node.units.map((u) => u.unit_id).filter((uid) => !ids.has(uid))
}

function depthOf(map: ArticleMindmap, node: MindmapNode): number {
  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  let d = 0
  for (let c = node; c.parent !== null; c = byId.get(c.parent)!) d++
  return d
}

// ---- 預期值：產生資料時一致性檢查的結果 ----
// C1：概念（第 2 層）的 label 或任一 text_forms 出現在它連到的段落之一裡。
//     沒過的都是有 res_id 的概念（內文寫法之後登記成圖譜那邊的 nomen，不放 text_forms）。
// C2：分枝（第 1 層）至少連到一個 H2 段落。
// text_forms：每個寫法都必須出現在連到的段落之一裡。
const EXPECTED: Record<
  number,
  { units: number; concepts: number; c1Miss: string[]; textForms: number; branches: number }
> = {
  12: { units: 40, concepts: 22, c1Miss: ['n4'], textForms: 24, branches: 6 },
  13: { units: 42, concepts: 19, c1Miss: ['n4', 'n8', 'n18'], textForms: 17, branches: 5 },
  14: { units: 42, concepts: 18, c1Miss: [], textForms: 21, branches: 4 },
  15: { units: 27, concepts: 14, c1Miss: ['n7'], textForms: 13, branches: 4 },
  16: { units: 41, concepts: 21, c1Miss: [], textForms: 14, branches: 6 },
  17: { units: 45, concepts: 21, c1Miss: [], textForms: 24, branches: 5 },
}

describe('ARTICLE_MINDMAP_DATA', () => {
  it('它應該只有上線的 5 篇，正式 build 認得的就是這 5 篇（12 有資料但不上線）', () => {
    expect(Object.keys(ARTICLE_MINDMAP_DATA).map(Number)).toEqual(PUBLISHED_IDS)
    expect([...mindmapArticleIds(false)]).toEqual(PUBLISHED_IDS)
    expect(Object.keys(EXPECTED).map(Number)).toEqual(CHECKED_IDS)
  })

  it('它應該每篇都有內文快照，而且快照沒讀錯（有 H2）', () => {
    expect(Object.keys(bodies)).toHaveLength(CHECKED_IDS.length)
    for (const id of CHECKED_IDS) expect(bodyOf(id)).toMatch(/^## /m)
  })
})

describe.each(CHECKED_IDS)('文章 %i 的心智圖', (id) => {
  const load = async () => {
    const data = await dataOf(id)()
    expect(isArticleMindmap(data)).toBe(true)
    return data as ArticleMindmap
  }
  const body = bodyOf(id)!
  const headings = extractHeadings(body)
  const units = splitUnits(body)
  const unitBySlug = new Map(units.map((u) => [u.slug, u]))

  it('它應該通過格式驗證，而且是這篇的', async () => {
    const data = await dataOf(id)()
    expect(validateArticleMindmap(data)).toEqual([])
    expect((data as ArticleMindmap).article_id).toBe(id)
  })

  it('它應該讓內文每個 H2／H3 標題都帶明確的段落 ID（sN）', () => {
    const sections = headings.filter((h) => h.depth === 2 || h.depth === 3)
    expect(sections).toHaveLength(units.length)
    expect(sections.filter((h) => !/^s\d+$/.test(h.slug)).map((h) => h.text)).toEqual([])
    expect(new Set(sections.map((h) => h.slug)).size).toBe(sections.length)
  })

  it('它應該讓每個出處都是內文裡有的段落 ID，不靠標題文字 slug 的後備', async () => {
    const map = await load()
    const refs = map.nodes.flatMap((n) => n.units.map((u) => u.unit_id))
    expect(refs).toHaveLength(EXPECTED[id]!.units)
    expect(refs.filter((r) => !/^s\d+$/.test(r))).toEqual([])
    expect(map.nodes.flatMap((n) => notDirectIds(n, headings))).toEqual([])
    // 元件實際用的 unitLinksOf 也一個都沒濾掉
    for (const n of map.nodes) expect(unitLinksOf(n, headings)).toHaveLength(n.units.length)
  })

  it('它應該讓概念的詞出現在連到的段落裡（C1），沒過的只有預期的那幾個', async () => {
    const map = await load()
    const concepts = map.nodes.filter((n) => depthOf(map, n) === 2)
    expect(concepts).toHaveLength(EXPECTED[id]!.concepts)
    const miss = concepts.filter((n) => {
      const linked = unitLinksOf(n, headings).map((l) => unitBySlug.get(l.slug)!)
      return ![n.label, ...(n.text_forms ?? [])].some((t) => linked.some((u) => appears(t, u.text)))
    })
    expect(miss.map((n) => n.id)).toEqual(EXPECTED[id]!.c1Miss)
    for (const n of miss) expect(n.res_id).not.toBeNull()
  })

  it('它應該讓每個內文寫法（text_forms）都出現在連到的段落之一裡', async () => {
    const map = await load()
    const forms = map.nodes.flatMap((n) =>
      (n.text_forms ?? []).map((t) => ({
        id: n.id,
        t,
        hit: unitLinksOf(n, headings).some((l) => appears(t, unitBySlug.get(l.slug)!.text)),
      })),
    )
    expect(forms).toHaveLength(EXPECTED[id]!.textForms)
    expect(forms.filter((f) => !f.hit)).toEqual([])
  })

  it('它應該讓每個分枝至少連到一個 H2 段落（C2）', async () => {
    const map = await load()
    const branches = map.nodes.filter((n) => depthOf(map, n) === 1)
    expect(branches).toHaveLength(EXPECTED[id]!.branches)
    const bad = branches.filter(
      (b) => !unitLinksOf(b, headings).some((l) => unitBySlug.get(l.slug)!.depth === 2),
    )
    expect(bad.map((b) => b.label)).toEqual([])
  })
})

describe('出處只靠標題文字 slug 後備的檢查', () => {
  it('它應該抓得出舊的標題 slug 出處（unitLinksOf 連得到、但不是段落 ID）', () => {
    const headings = extractHeadings('## 速查表 {#s1}\n\n內文\n')
    const node: MindmapNode = {
      id: 'n1',
      parent: null,
      label: 'x',
      res_id: null,
      strength: 'primary',
      weight: 1,
      units: [
        { unit_id: '速查表', count: 1 },
        { unit_id: 's1', count: 1 },
        { unit_id: 's9', count: 1 },
      ],
    }
    expect(unitLinksOf({ ...node, units: [node.units[0]!] }, headings)).toHaveLength(1)
    expect(notDirectIds(node, headings)).toEqual(['速查表', 's9'])
  })
})

describe('文章 17 的 n9「內容是最常用的相關性準則」', () => {
  it('它應該連到內文寫了「相關性準則」的速查表', async () => {
    const map = (await ARTICLE_MINDMAP_DATA[17]!()) as ArticleMindmap
    const n9 = map.nodes.find((n) => n.id === 'n9')!
    expect(n9.text_forms).toContain('相關性準則')
    const cheatSheet = extractHeadings(bodyOf(17)!).find((h) => h.text === '速查表')!
    expect(n9.units.map((u) => u.unit_id)).toContain(cheatSheet.slug)
    const units = splitUnits(bodyOf(17)!)
    expect(appears('相關性準則', units.find((u) => u.slug === cheatSheet.slug)!.text)).toBe(true)
  })
})
