import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GraphDto } from '@/api/graph'
import HomeShapeDiagram from './HomeShapeDiagram.vue'
import { buildBehaviorShapes, type BehaviorShape, type BehaviorShapeKey } from './homeBehaviorShapes'
import prodFixture from './homeBehaviorShapesProdFixture.json'
import devFixture from './homeBehaviorShapesDevFixture.json'

const shapeOf = (key: BehaviorShapeKey): BehaviorShape =>
  [
    ...buildBehaviorShapes(structuredClone(devFixture) as unknown as GraphDto),
    ...buildBehaviorShapes(structuredClone(prodFixture) as unknown as GraphDto),
  ].find((s) => s.key === key)!

const router = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
      { path: '/projects', component: { template: '<div />' } },
    ],
  })

let wrappers: VueWrapper[] = []
async function mountDiagram(key: BehaviorShapeKey, mode: 'abstract' | 'instance' = 'instance') {
  const wrapper = mount(HomeShapeDiagram, {
    props: { shape: shapeOf(key), mode, label: '實例' },
    global: { plugins: [router()] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}
const setWidth = (w: number) => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(w)
const nodeEl = (w: VueWrapper, id: string) => w.find(`[data-node-id="${id}"]`)
const hotNodes = (w: VueWrapper) =>
  w
    .findAll('.node.is-hot[data-node-id]')
    .map((n) => n.attributes('data-node-id'))
    .sort()
const readout = (w: VueWrapper) => w.find('p[aria-live="polite"]')

beforeEach(() => setWidth(1072))
afterEach(() => {
  wrappers.forEach((w) => w.unmount())
  wrappers = []
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('HomeShapeDiagram：實例圖點條目標出它的路', () => {
  it('它應該在點技術時標出經過它的路（文章 → 技術 → 它的實作），其他淡掉，讀出列寫類別與名稱', async () => {
    const w = await mountDiagram('diverge')
    const svg = w.find('svg')
    expect(svg.classes()).not.toContain('is-pinned')
    expect(readout(w).text()).toBe('')

    await nodeEl(w, 'technique-45').trigger('click') // vite
    expect(svg.classes()).toContain('is-pinned')
    expect(hotNodes(w)).toEqual(['documentation-13', 'implementation-17', 'implementation-2', 'technique-45'].sort())
    expect(w.findAll('.edge.is-hot')).toHaveLength(3)
    expect(nodeEl(w, 'technique-45').attributes('aria-pressed')).toBe('true')
    expect(nodeEl(w, 'technique-45').classes()).toContain('is-selected')
    // 技術沒有頁面，讀出列只有類別與名稱
    expect(readout(w).text()).toBe('技術 · vite')
    expect(readout(w).find('a').exists()).toBe(false)
  })

  it('它應該在讀出列給文章加書名號與「閱讀這篇文章 →」，實作給「看這個實作 →」', async () => {
    const w = await mountDiagram('diverge')
    await nodeEl(w, 'documentation-13').trigger('click')
    expect(readout(w).text()).toContain('文章 · 〈前端建置工具與部署概念問答整理〉')
    expect(readout(w).find('a').text()).toBe('閱讀這篇文章 →')
    expect(readout(w).find('a').attributes('href')).toBe('/articles/13')

    await nodeEl(w, 'implementation-2').trigger('click')
    expect(readout(w).text()).toContain('實作 · my-dev-grid-front')
    expect(readout(w).find('a').attributes('href')).toBe('/projects?implementation=2')
  })

  it('它應該在官方文件的讀出列給外部連結，另開分頁', async () => {
    const w = await mountDiagram('import')
    await nodeEl(w, 'documentation-110').trigger('click')
    expect(readout(w).text()).toContain('官方文件 · Vite：Why Vite')
    const a = readout(w).find('a')
    expect(a.attributes('href')).toBe('https://vite.dev/guide/why')
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
  })

  it('它應該在再點一次、點空白處、按 Esc 時取消', async () => {
    const w = await mountDiagram('converge')
    const svg = w.find('svg')
    await nodeEl(w, 'technique-29').trigger('click')
    expect(svg.classes()).toContain('is-pinned')
    await nodeEl(w, 'technique-29').trigger('click')
    expect(svg.classes()).not.toContain('is-pinned')

    await nodeEl(w, 'technique-29').trigger('click')
    await svg.trigger('click') // 點空白處（svg 本身，不是條目）
    expect(svg.classes()).not.toContain('is-pinned')
    expect(readout(w).text()).toBe('')

    await nodeEl(w, 'technique-29').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(svg.classes()).not.toContain('is-pinned')
    // 沒有選取時按 Esc 什麼都不做，也不丟錯
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(svg.classes()).not.toContain('is-pinned')
  })

  it('它應該只在按 Esc 時取消：在頁面上按其他鍵不動選取，也不影響另一張圖', async () => {
    const a = await mountDiagram('converge')
    const b = await mountDiagram('diverge')
    await nodeEl(a, 'technique-29').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(a.find('svg').classes()).toContain('is-pinned')
    expect(b.find('svg').classes()).not.toContain('is-pinned')
  })

  it('它應該讓點名稱（含名稱底下的小字）等於點這個條目，名稱那一層不報讀、不在 Tab 順序裡', async () => {
    const w = await mountDiagram('diverge')
    const svg = w.find('svg')
    const hit = w.find('[data-label-hit-for="technique-45"]')
    expect(hit.exists()).toBe(true)
    await hit.trigger('click')
    expect(svg.classes()).toContain('is-pinned')
    expect(nodeEl(w, 'technique-45').attributes('aria-pressed')).toBe('true')
    expect(readout(w).text()).toBe('技術 · vite')
    // 焦點移到那個條目，下次 Tab 從它開始
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe('technique-45')
    expect(nodeEl(w, 'technique-45').attributes('tabindex')).toBe('0')
    // 點擊範圍那一層畫在條目層前面（下面）：跟別的條目疊到時，點圓點還是點到那個條目
    const hitLayer = hit.element.parentElement!
    const nodeLayer = nodeEl(w, 'technique-45').element.parentElement!
    expect(hitLayer.compareDocumentPosition(nodeLayer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // 點名稱不會冒泡成「點空白處」；再點一次名稱取消
    await hit.trigger('click')
    expect(svg.classes()).not.toContain('is-pinned')
    // 點範例文章的名稱
    await w.find('[data-label-hit-for="documentation-13"]').trigger('click')
    expect(readout(w).text()).toContain('〈前端建置工具與部署概念問答整理〉')
    // 名稱那一層 aria-hidden，點擊範圍本身沒有 tabindex、role
    expect(hit.element.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(hit.attributes('tabindex')).toBeUndefined()
    expect(hit.attributes('role')).toBeUndefined()
    // 省略節點沒有名稱點擊範圍；抽象圖也沒有
    const imp = await mountDiagram('import')
    expect(imp.find('[data-label-hit-for="import-ellipsis"]').exists()).toBe(false)
    const abs = await mountDiagram('import', 'abstract')
    expect(abs.find('.label-hit').exists()).toBe(false)
  })

  it('它應該讓省略節點不能點、不報讀，也不在 Tab 順序裡', async () => {
    const w = await mountDiagram('import')
    const more = w.find('.node.is-more')
    expect(more.attributes('aria-hidden')).toBe('true')
    expect(more.attributes('tabindex')).toBeUndefined()
    expect(more.attributes('role')).toBeUndefined()
    expect(w.findAll('[role="button"]').map((n) => n.attributes('aria-label'))).toEqual([
      '官方文件：Vite：Why Vite',
      '官方文件：Vue Router：不同的歷史模式',
      '文件：spa-github-pages',
      '文章：前端建置工具與部署概念問答整理',
    ])
  })
})

describe('HomeShapeDiagram：鍵盤', () => {
  it('它應該讓 Tab 只停在一個條目上，方向鍵與 Home／End 在條目間走，Enter／空白標出路', async () => {
    const w = await mountDiagram('converge')
    const buttons = w.findAll('[role="button"]')
    expect(buttons.filter((b) => b.attributes('tabindex') === '0')).toHaveLength(1)
    expect(buttons[0]!.attributes('tabindex')).toBe('0')

    const first = buttons[0]!.attributes('data-node-id')!
    const second = buttons[1]!.attributes('data-node-id')!
    const last = buttons[buttons.length - 1]!.attributes('data-node-id')!
    ;(buttons[0]!.element as unknown as HTMLElement).focus()
    await buttons[0]!.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe(second)
    await nodeEl(w, second).trigger('keydown', { key: 'End' })
    await flushPromises()
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe(last)
    await nodeEl(w, last).trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe(first)
    await nodeEl(w, first).trigger('keydown', { key: 'ArrowUp' })
    await flushPromises()
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe(last)
    await nodeEl(w, last).trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect((document.activeElement as Element).getAttribute('data-node-id')).toBe(first)

    await nodeEl(w, first).trigger('keydown', { key: 'Enter' })
    expect(w.find('svg').classes()).toContain('is-pinned')
    await nodeEl(w, first).trigger('keydown', { key: ' ' })
    expect(w.find('svg').classes()).not.toContain('is-pinned')
    // 其他按鍵不做事
    await nodeEl(w, first).trigger('keydown', { key: 'a' })
    expect(w.find('svg').classes()).not.toContain('is-pinned')
  })
})

describe('HomeShapeDiagram：畫法', () => {
  it('它應該讓 SVG 寬度等於容器寬度（手機 358 也一樣），不另外放大', async () => {
    setWidth(358)
    const w = await mountDiagram('diverge')
    expect(w.find('svg').attributes('viewBox')).toMatch(/^0 0 358 \d+(\.\d+)?$/)
    expect(w.find('svg').attributes('width')).toBe('358')
  })

  it('它應該在容器量不到寬度時不畫圖', async () => {
    setWidth(0)
    const w = await mountDiagram('diverge')
    expect(w.find('svg').exists()).toBe(false)
  })

  it('它應該用分類色的 class 畫條目圓，抽象圖的線粗跟著 strokeWeight', async () => {
    const w = await mountDiagram('import', 'abstract')
    expect(w.findAll('.disc').map((d) => d.classes().find((c) => c.startsWith('disc-')))).toEqual([
      'disc-documentation',
      'disc-documentation',
      'disc-documentation',
    ])
    const widths = w.findAll('.edge-line').map((p) => parseFloat((p.element as SVGElement).style.getPropertyValue('--sw')))
    expect(widths[0]).toBeGreaterThan(widths[1]!)
    // 抽象圖沒有讀出列
    expect(w.find('p').exists()).toBe(false)
  })

  it('它應該把停住的路畫成一小段虛線加短橫', async () => {
    const w = await mountDiagram('diverge')
    const dead = nodeEl(w, 'technique-46')
    expect(dead.find('.dead-stub').exists()).toBe(true)
    expect(dead.find('.dead-bar').exists()).toBe(true)
    expect(nodeEl(w, 'technique-45').find('.dead-stub').exists()).toBe(false)
  })
})
