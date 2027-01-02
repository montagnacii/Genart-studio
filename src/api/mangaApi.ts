export type MangaStyle = 'color' | 'mono'

export type MangaProject = {
  id: number
  name: string
  canvasW: number
  canvasH: number
  style: MangaStyle
  createdAt: string
  updatedAt: string
}

export type MangaCharacterVariant = {
  id: number
  characterId: number
  variantId: string
  name: string
  look: string
}

export type MangaCharacter = {
  id: number
  projectId: number
  charId: string
  name: string
  look: string
  note: string | null
  variants: MangaCharacterVariant[]
}

export type MangaVariantInput = {
  variantId: string
  name: string
  look: string
}

export type MangaLayoutCast = {
  ref: string
  variant?: string
}

export type MangaLayoutItemType = 'panel' | 'character' | 'bubble'

export type MangaLayoutItem = {
  type: MangaLayoutItemType
  id: string
  bbox: [number, number, number, number]
  desc?: string
  ref?: string
  variant?: string
  kind?: string
  text?: string
}

export type MangaLayoutData = {
  size: [number, number]
  style: MangaStyle
  vertical: boolean
  scene: string
  cast: MangaLayoutCast[]
  items: MangaLayoutItem[]
}

export type MangaPage = {
  id: number
  projectId: number
  pageIndex: number
  title: string
  layoutJson: string
  latestImageUrl: string | null
  latestJobId: number | null
  latestJobStatus: string | null
  createdAt: string
  updatedAt: string
}

export type MangaPageVersion = {
  id: number
  pageId: number
  seed: number
  promptText: string
  imageUrl: string
  layoutSnapshotJson: string | null
  createdAt: string
}

export type MangaJobStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'

export type MangaJob = {
  id: number
  pageId: number
  status: MangaJobStatus
  seed: number
  promptText: string
  workerId: string | null
  heartbeatAt: string | null
  retryCount: number
  errorMessage: string | null
  createdAt: string
  finishedAt: string | null
  latestVersion: MangaPageVersion | null
}

export type CompilePreviewResult = {
  promptText: string
  width: number
  height: number
}

export type WorkerStatus = {
  online: boolean
  lastHeartbeatAt: string | null
  lastWorkerId: string | null
  queuedCount: number
  runningCount: number
}

export type ExcelImportResponse = {
  projectId: number
  createdPages: number
  createdJobs: number
  items: Array<{
    rowNumber: number
    code: string
    category: string
    pageId: number
    jobId: number
  }>
}

export type ValidationIssue = {
  itemId: string
  field: string
  reason: string
}

type ApiEnvelope<T> = {
  success: boolean
  message: string
  data: T | null
}

export class MangaApiError extends Error {
  status: number
  issues: ValidationIssue[]

  constructor(message: string, status: number, issues: ValidationIssue[] = []) {
    super(message)
    this.name = 'MangaApiError'
    this.status = status
    this.issues = issues
  }
}

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

async function sendManga<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    })
  } catch {
    throw new MangaApiError('連不到後端服務，請確認 Java API 已啟動。', 0)
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null
  if (!response.ok || !payload?.success) {
    const issues = Array.isArray(payload?.data) ? (payload?.data as unknown as ValidationIssue[]) : []
    throw new MangaApiError(
      payload?.message || `請求失敗（HTTP ${response.status}）`,
      response.status,
      issues,
    )
  }
  return payload.data as T
}

// ---- Projects ----

export function listProjects(token: string): Promise<MangaProject[]> {
  return sendManga(token, '/api/manga/projects')
}

export function createProject(
  token: string,
  body: { name: string; canvasW: number; canvasH: number; style: MangaStyle },
): Promise<MangaProject> {
  return sendManga(token, '/api/manga/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deleteProject(token: string, projectId: number): Promise<null> {
  return sendManga(token, `/api/manga/projects/${projectId}`, { method: 'DELETE' })
}

// ---- Characters ----

export function listCharacters(token: string, projectId: number): Promise<MangaCharacter[]> {
  return sendManga(token, `/api/manga/projects/${projectId}/characters`)
}

export function createCharacter(
  token: string,
  projectId: number,
  body: { charId: string; name: string; look: string; note?: string; variants?: MangaVariantInput[] },
): Promise<MangaCharacter> {
  return sendManga(token, `/api/manga/projects/${projectId}/characters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function updateCharacter(
  token: string,
  projectId: number,
  characterId: number,
  body: { charId?: string; name?: string; look?: string; note?: string },
): Promise<MangaCharacter> {
  return sendManga(token, `/api/manga/projects/${projectId}/characters/${characterId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deleteCharacter(token: string, projectId: number, characterId: number): Promise<null> {
  return sendManga(token, `/api/manga/projects/${projectId}/characters/${characterId}`, {
    method: 'DELETE',
  })
}

export function addCharacterVariant(
  token: string,
  projectId: number,
  characterId: number,
  body: MangaVariantInput,
): Promise<MangaCharacterVariant> {
  return sendManga(token, `/api/manga/projects/${projectId}/characters/${characterId}/variants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deleteCharacterVariant(
  token: string,
  projectId: number,
  characterId: number,
  variantId: number,
): Promise<null> {
  return sendManga(
    token,
    `/api/manga/projects/${projectId}/characters/${characterId}/variants/${variantId}`,
    { method: 'DELETE' },
  )
}

// ---- Pages & Versions ----

export function listPages(token: string, projectId: number): Promise<MangaPage[]> {
  return sendManga(token, `/api/manga/projects/${projectId}/pages`)
}

export function createPage(
  token: string,
  projectId: number,
  body: { title?: string; pageIndex?: number; layoutJson?: string } = {},
): Promise<MangaPage> {
  return sendManga(token, `/api/manga/projects/${projectId}/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function updatePage(
  token: string,
  pageId: number,
  body: { title?: string; pageIndex?: number; layoutJson?: string },
): Promise<MangaPage> {
  return sendManga(token, `/api/manga/pages/${pageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deletePage(token: string, pageId: number): Promise<null> {
  return sendManga(token, `/api/manga/pages/${pageId}`, { method: 'DELETE' })
}

export function listPageVersions(token: string, pageId: number): Promise<MangaPageVersion[]> {
  return sendManga(token, `/api/manga/pages/${pageId}/versions`)
}

// ---- Compile, Generate & Jobs ----

export function compilePagePreview(token: string, pageId: number): Promise<CompilePreviewResult> {
  return sendManga(token, `/api/manga/pages/${pageId}/compile`, { method: 'POST' })
}

export function generatePage(
  token: string,
  pageId: number,
  body: { seed?: number } = {},
): Promise<MangaJob> {
  return sendManga(token, `/api/manga/pages/${pageId}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function getJob(token: string, jobId: number): Promise<MangaJob> {
  return sendManga(token, `/api/manga/jobs/${jobId}`)
}

export function listPageJobs(token: string, pageId: number): Promise<MangaJob[]> {
  return sendManga(token, `/api/manga/pages/${pageId}/jobs`)
}

// ---- Excel & Worker Status ----

export function importExcel(
  token: string,
  projectId: number,
  file: File,
): Promise<ExcelImportResponse> {
  const form = new FormData()
  form.append('projectId', String(projectId))
  form.append('file', file)
  return sendManga(token, '/api/manga/import-excel', {
    method: 'POST',
    body: form,
  })
}

export function getWorkerStatus(token: string): Promise<WorkerStatus> {
  return sendManga(token, '/api/manga/status')
}
