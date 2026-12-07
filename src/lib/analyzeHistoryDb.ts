export type AnalyzeResult = {
  file_name: string
  source: string
  positive: string
  negative: string
  parameters: Record<string, unknown>
}

export type AnalyzeHistoryRecord = {
  id: string
  fileName: string
  fileSize: number
  analyzedAt: number
  thumbnailDataUrl: string
  result: AnalyzeResult
}

const DB_NAME = 'GenartAnalyzeHistoryDB'
const STORE = 'records'
const MAX_RECORDS = 50
const THUMBNAIL_EDGE = 160

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' })
        store.createIndex('analyzedAt', 'analyzedAt')
        store.createIndex('identity', ['fileName', 'fileSize'])
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function encodedThumbnail(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', 0.72)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.72)
}

export async function thumbnailDataUrl(file: Blob): Promise<string> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close()
      throw new Error('無法建立縮圖')
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return encodedThumbnail(canvas)
  } catch {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    return encodedThumbnail(canvas)
  }
}

export async function listAnalyzeHistory(): Promise<AnalyzeHistoryRecord[]> {
  const db = await openDb()
  try {
    const records = await requestToPromise(
      db.transaction(STORE, 'readonly').objectStore(STORE).getAll(),
    ) as AnalyzeHistoryRecord[]
    return records.sort((left, right) => right.analyzedAt - left.analyzedAt)
  } finally {
    db.close()
  }
}

export async function saveAnalyzeHistory(input: {
  fileName: string
  fileSize: number
  thumbnailDataUrl: string
  result: AnalyzeResult
}): Promise<void> {
  const db = await openDb()
  try {
    const matches = await requestToPromise(
      db.transaction(STORE, 'readonly').objectStore(STORE).index('identity').getAll([input.fileName, input.fileSize]),
    ) as AnalyzeHistoryRecord[]
    const record: AnalyzeHistoryRecord = {
      id: matches[0]?.id ?? crypto.randomUUID(),
      fileName: input.fileName,
      fileSize: input.fileSize,
      analyzedAt: Date.now(),
      thumbnailDataUrl: input.thumbnailDataUrl,
      result: JSON.parse(JSON.stringify(input.result)) as AnalyzeResult,
    }
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).put(record))
    const duplicates = matches.slice(1)
    if (duplicates.length > 0) {
      const cleanup = db.transaction(STORE, 'readwrite').objectStore(STORE)
      await Promise.all(duplicates.map((item) => requestToPromise(cleanup.delete(item.id))))
    }
    const all = await requestToPromise(
      db.transaction(STORE, 'readonly').objectStore(STORE).getAll(),
    ) as AnalyzeHistoryRecord[]
    const stale = all.sort((left, right) => right.analyzedAt - left.analyzedAt).slice(MAX_RECORDS)
    if (stale.length > 0) {
      const cleanup = db.transaction(STORE, 'readwrite').objectStore(STORE)
      await Promise.all(stale.map((item) => requestToPromise(cleanup.delete(item.id))))
    }
  } finally {
    db.close()
  }
}

export async function deleteAnalyzeHistory(id: string): Promise<void> {
  const db = await openDb()
  try {
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id))
  } finally {
    db.close()
  }
}

export async function clearAnalyzeHistory(): Promise<void> {
  const db = await openDb()
  try {
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).clear())
  } finally {
    db.close()
  }
}
