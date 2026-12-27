import { onUnmounted, ref } from 'vue'
import {
  blobToPng,
  createPixaiTask,
  fetchPixaiImage,
  getPixaiTask,
  saveBlob,
  type PixaiCreateBody,
} from '@/api/pixaiApi'
import { useAuth } from '@/composables/useAuth'

const POLL_MS = 2000
const MAX_POLLS = 90

export type PixaiGenerateInput = string | PixaiCreateBody

function statusLabel(status: string): string {
  if (status === 'waiting') {
    return '排隊中…'
  }
  if (status === 'running') {
    return '生成中…'
  }
  return '處理中…'
}

function toCreateBody(input: PixaiGenerateInput): PixaiCreateBody {
  if (typeof input === 'string') {
    return {
      prompt: input.trim(),
      aspectRatio: '3:5',
    }
  }
  return {
    ...input,
    prompt: input.prompt.trim(),
  }
}

export function usePixaiGenerate() {
  const { token } = useAuth()
  const generating = ref(false)
  const statusText = ref('')
  const error = ref('')
  const mediaUrls = ref<string[]>([])
  const lastSeed = ref<string | null>(null)
  const lastTaskId = ref<string | null>(null)
  const paidQuota = ref<number | null>(null)
  const downloadingIndex = ref<number | null>(null)
  let pollTimer = 0
  let polls = 0
  let stopped = true

  function clearPollTimer() {
    if (pollTimer) {
      window.clearTimeout(pollTimer)
      pollTimer = 0
    }
  }

  function stopPolling() {
    stopped = true
    clearPollTimer()
    generating.value = false
  }

  function fail(message: string) {
    error.value = message
    statusText.value = ''
    stopPolling()
  }

  async function poll(taskId: string) {
    if (stopped) {
      return
    }
    polls += 1
    if (polls > MAX_POLLS) {
      fail('生圖逾時，請稍後再試。')
      return
    }
    const currentToken = token.value
    if (!currentToken) {
      fail('未登入或 token 無效')
      return
    }
    try {
      const task = await getPixaiTask(currentToken, taskId)
      if (stopped) {
        return
      }
      if (task.paidQuota != null) {
        paidQuota.value = task.paidQuota
      }
      if (task.status === 'completed') {
        mediaUrls.value = task.mediaUrls
        lastSeed.value = task.seed
        lastTaskId.value = task.id
        statusText.value = task.mediaUrls.length ? '生成完成' : '生成完成，但沒有圖片網址'
        generating.value = false
        stopped = true
        clearPollTimer()
        if (!task.mediaUrls.length) {
          error.value = '生成完成，但沒有圖片網址'
        }
        return
      }
      if (task.status === 'failed' || task.status === 'cancelled') {
        fail(task.status === 'cancelled' ? '生圖已取消' : '生圖失敗，請再試一次。')
        return
      }
      statusText.value = statusLabel(task.status)
      pollTimer = window.setTimeout(() => {
        void poll(taskId)
      }, POLL_MS)
    } catch (caught) {
      if (stopped) {
        return
      }
      fail(caught instanceof Error ? caught.message : '無法查詢生圖狀態')
    }
  }

  async function generate(input: PixaiGenerateInput) {
    const body = toCreateBody(input)
    if (!body.prompt || generating.value) {
      return
    }
    const currentToken = token.value
    if (!currentToken) {
      error.value = '請先登入管理員帳號'
      return
    }
    stopPolling()
    stopped = false
    polls = 0
    generating.value = true
    error.value = ''
    mediaUrls.value = []
    lastSeed.value = null
    lastTaskId.value = null
    paidQuota.value = null
    statusText.value = '建立任務中…'
    try {
      const created = await createPixaiTask(currentToken, body)
      if (stopped) {
        return
      }
      lastTaskId.value = created.id
      if (created.paidQuota != null) {
        paidQuota.value = created.paidQuota
      }
      statusText.value = statusLabel(created.status)
      pollTimer = window.setTimeout(() => {
        void poll(created.id)
      }, POLL_MS)
    } catch (caught) {
      if (stopped) {
        return
      }
      fail(caught instanceof Error ? caught.message : '無法建立生圖任務')
    }
  }

  async function downloadPng(index: number, taskIdOverride?: string | null) {
    const currentToken = token.value
    const taskId = taskIdOverride || lastTaskId.value
    if (!currentToken || !taskId) {
      error.value = '還沒有可下載的圖片'
      return
    }
    downloadingIndex.value = index
    try {
      const source = await fetchPixaiImage(currentToken, taskId, index)
      const png = await blobToPng(source)
      saveBlob(png, `pixai-${taskId}-${index + 1}.png`)
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : '無法下載 PNG'
    } finally {
      downloadingIndex.value = null
    }
  }

  onUnmounted(() => {
    stopPolling()
  })

  return {
    generating,
    statusText,
    error,
    mediaUrls,
    lastSeed,
    lastTaskId,
    paidQuota,
    downloadingIndex,
    generate,
    downloadPng,
    stopPolling,
  }
}
