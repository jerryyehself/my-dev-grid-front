import { apiGet, apiPut, describeLoadError } from './client'
import { techniqueLabel } from './techniqueLabel'

/** 專案用到的一個技術。版本是後端獨立的一筆技術（title 相同、version 填主版號，2026-09-30） */
export interface ProjectTechnique {
  name: string
  version: string | null
  /** 後端的技術子類 scope 名稱（language、framework、packagetool…），查不到時是空字串 */
  category: string
}

export interface Project {
  /** 後端 Implementation 的 id（字串化）。列表選取、`?project=`／`?implementation=` 深層連結都用它。
   *  以前是前端算的 PROJ-YYYY-NN 顯示編號，畫面不再顯示編號後拿掉了 */
  id: string
  title: string
  status?: string
  statusType?: 'active' | 'archived'
  desc: string
  /** 顯示用的標籤，帶版本（例如「Vue 3」） */
  tags: string[]
  /** 篩選用。2026-10-04 以前的示範資料快照沒有這個欄位，篩選時退回用 tags */
  techniques?: ProjectTechnique[]
  started: string
  /** GitHub 建立日（YYYY-MM-DD），首頁「最新收錄」排序用；沒有日期（或舊快照）是空字串 */
  createdDate?: string
  repo: string
  role?: string
  /** 是否公開。後端只在登入時才回這個欄位，沒登入是 undefined（沒登入的人本來就只看得到公開的專案）；
   *  2026-10-04 以前的示範資料快照也沒有。 */
  isVisible?: boolean
}

interface ScopeDto {
  id: number
  name: string
}

interface TechniqueDto {
  title: string
  version?: string | null
  /** scope id */
  type?: number
}

interface ImplementationDto {
  id: number
  title: string
  description: string | null
  git_repo_created_at: string | null
  maintain_status: boolean | null
  /** 只有登入時才有（見後端 ImplementationResource） */
  is_visible?: boolean
  techniques: TechniqueDto[]
}

// Scope id 不是固定值（依 seed 順序而定），照 backend SaveReposDataService 自己
// 的作法動態查表，不寫死魔數；同一個 session 內查過一次就快取起來。技術的分類（語言、框架…）
// 也是 scope，同一張表一起留著
let scopeNameById: Map<number, string> | null = null

async function getScopeNames(): Promise<Map<number, string>> {
  if (scopeNameById) return scopeNameById
  const { data } = await apiGet<{ data: ScopeDto[] }>('/scopes')
  scopeNameById = new Map(data.map((scope) => [scope.id, scope.name]))
  return scopeNameById
}

export async function getProjectScopeId(): Promise<number> {
  const names = await getScopeNames()
  for (const [id, name] of names) if (name === 'project') return id
  throw new Error("Scope 'project' 不存在，無法過濾 Implementation")
}

/**
 * 同一個專案可能同時連到「Vue」和「Vue 3」（升級前就有的邊會留著，見後端 last_seen_at）。
 * 知道版本的時候只顯示有版本的那個，版本留空的那筆是多餘的；同名同版本的也只留一個。
 */
export function toProjectTechniques(raw: TechniqueDto[], scopeNames: Map<number, string>): ProjectTechnique[] {
  const versioned = new Set(raw.filter((t) => t.version).map((t) => t.title.toLowerCase()))
  const seen = new Set<string>()
  const out: ProjectTechnique[] = []
  for (const t of raw) {
    if (!t.version && versioned.has(t.title.toLowerCase())) continue
    const key = `${t.title.toLowerCase()}|${t.version ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      name: t.title,
      version: t.version ?? null,
      category: (t.type != null && scopeNames.get(t.type)) || '',
    })
  }
  return out
}

const toStartedYm = (dateStr: string | null): string => (dateStr ? dateStr.slice(0, 7).replace('-', '.') : '')

// desc/status 目前有已知的後端資料缺口（description、maintain_status 的 GitHub
// archived 對應都還沒接上同步邏輯，一律是 null）——這裡用「沒有資料就不顯示」優雅
// 降級，而不是「沒有資料就當作預設值」：maintain_status 是「從沒被賦值過」，不是
// 「這筆資料本來就沒有這個概念」，如果 null 也顯示 Active，等於在後端補欄位之前
// 對已經封存的專案主動顯示錯誤資訊。等後端補齊欄位後這裡不用再改。
const toStatusType = (maintainStatus: boolean | null): 'active' | 'archived' | undefined => {
  if (maintainStatus === null) return undefined
  return maintainStatus ? 'active' : 'archived'
}

const toProject = (raw: ImplementationDto, scopeNames: Map<number, string>): Project => {
  const statusType = toStatusType(raw.maintain_status)
  const techniques = toProjectTechniques(raw.techniques, scopeNames)
  return {
    id: String(raw.id),
    title: raw.title,
    status: statusType === 'archived' ? 'Archived' : statusType === 'active' ? 'Active' : undefined,
    statusType,
    desc: raw.description ?? '',
    tags: techniques.map((t) => techniqueLabel(t.name, t.version)),
    techniques,
    started: toStartedYm(raw.git_repo_created_at),
    createdDate: raw.git_repo_created_at ? raw.git_repo_created_at.slice(0, 10) : '',
    repo: raw.title,
    isVisible: raw.is_visible,
  }
}

// 依建立時間由新到舊排序，專案頁的列表就照這個順序依年份分組
export async function fetchProjects(): Promise<Project[]> {
  const scopeId = await getProjectScopeId()
  const scopeNames = await getScopeNames()
  const { data } = await apiGet<{ data: ImplementationDto[] }>(`/implementations?type=${scopeId}`)

  const sorted = [...data].sort((a, b) => {
    const aDate = a.git_repo_created_at ?? ''
    const bDate = b.git_repo_created_at ?? ''
    return aDate < bDate ? 1 : aDate > bDate ? -1 : 0
  })

  return sorted.map((raw) => toProject(raw, scopeNames))
}

/**
 * 切換專案公開與否（後台專案一區的開關）。後端的 PUT 把 `type`、`title` 當必填
 * （UpdateImplementationRequest），只送 `is_visible` 會 422，所以連同現值一起帶：
 * `type` 是 project 分類的 id、`title` 是這筆目前的標題，兩個值都沒有被改，實際改的只有 `is_visible`。
 * 沒帶的欄位（描述、網址、關聯的文件與技術…）後端不會動。
 */
export async function setProjectVisibility(project: Pick<Project, 'id' | 'title'>, isVisible: boolean): Promise<void> {
  const type = await getProjectScopeId()
  await apiPut(`/implementations/${project.id}`, { type, title: project.title, is_visible: isVisible })
}

// 2026-10-04 從正式環境的 /scopes、/implementations 經 fetchProjects() 存下來的快照（16 個專案，
// 透過本檔案同一套轉換邏輯跑出來的結果，不是編的；原本是 2026-09-04 的 2 個專案版），
// 只給 StatusBoardPanel 在「單機展示、後端沒起來」
// 時當保底填充用——跟 graph.ts 的 graphDemoFixture.json 同一套作法，不是常態資料來源。
import projectsDemoFixture from '@/data/projectsDemoFixture.json'

export async function fetchProjectsOrDemo(): Promise<{ projects: Project[]; loadError: string | null }> {
  try {
    return { projects: await fetchProjects(), loadError: null }
  } catch (e) {
    console.warn('[projects] 載入失敗，改用示範資料快照', e)
    return { projects: projectsDemoFixture as Project[], loadError: describeLoadError(e) }
  }
}
