<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '@/composables/useAuth'

type FolderRow = { name: string; lists: string[] }
type RenameMove = { from: string; to: string }
type RenamePlan = { folder: string; list: string; moves: RenameMove[]; applied: boolean }

const { token } = useAuth()
const folders = ref<FolderRow[]>([])
const folder = ref('')
const listName = ref('')
const plan = ref<RenamePlan | null>(null)
const busy = ref(false)
const notice = ref('')
const noticeOk = ref(false)

const lists = computed(() => folders.value.find((item) => item.name === folder.value)?.lists ?? [])
const canApply = computed(() => !!plan.value && !plan.value.applied && plan.value.moves.length > 0 && !busy.value)

onMounted(loadFolders)

function headers(json = false): HeadersInit {
  const result: Record<string, string> = {}
  if (token.value) {
    result.Authorization = `Bearer ${token.value}`
  }
  if (json) {
    result['Content-Type'] = 'application/json'
  }
  return result
}

async function readPayload<T>(response: Response): Promise<{ ok: boolean; message: string; data: T | null }> {
  const payload = await response.json().catch(() => null) as { success?: boolean; message?: string; data?: T } | null
  return {
    ok: response.ok && !!payload?.success,
    message: payload?.message || `請求失敗（${response.status}）`,
    data: payload?.data ?? null,
  }
}

async function loadFolders() {
  notice.value = ''
  try {
    const response = await fetch('/api/admin/prompt-renames/folders', { headers: headers() })
    const payload = await readPayload<FolderRow[]>(response)
    if (!payload.ok || !payload.data) {
      noticeOk.value = false
      notice.value = payload.message
      return
    }
    folders.value = payload.data
    if (!folder.value && payload.data.length) {
      folder.value = payload.data[0].name
      listName.value = payload.data[0].lists[0] ?? ''
    }
  } catch {
    noticeOk.value = false
    notice.value = '連不到管理服務'
  }
}

function onFolderChange() {
  plan.value = null
  notice.value = ''
  listName.value = lists.value[0] ?? ''
}

async function preview() {
  if (!folder.value || !listName.value) {
    noticeOk.value = false
    notice.value = '請選擇資料夾和提示詞清單'
    return
  }
  busy.value = true
  notice.value = ''
  plan.value = null
  try {
    const params = new URLSearchParams({ folder: folder.value, list: listName.value })
    const response = await fetch(`/api/admin/prompt-renames?${params}`, { headers: headers() })
    const payload = await readPayload<RenamePlan>(response)
    noticeOk.value = payload.ok
    if (!payload.ok || !payload.data) {
      notice.value = payload.message
      return
    }
    plan.value = payload.data
    notice.value = payload.data.moves.length
      ? `將改名 ${payload.data.moves.length} 個檔案。確認後才會寫入。`
      : '這些編號圖已經是提示詞檔名。'
  } catch {
    noticeOk.value = false
    notice.value = '連不到管理服務'
  } finally {
    busy.value = false
  }
}

async function applyRename() {
  if (!canApply.value || !plan.value) {
    return
  }
  busy.value = true
  notice.value = ''
  try {
    const response = await fetch('/api/admin/prompt-renames', {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ folder: plan.value.folder, list: plan.value.list }),
    })
    const payload = await readPayload<RenamePlan>(response)
    noticeOk.value = payload.ok
    if (!payload.ok || !payload.data) {
      notice.value = payload.message
      return
    }
    plan.value = payload.data
    notice.value = `已改名 ${payload.data.moves.length} 個檔案。`
  } catch {
    noticeOk.value = false
    notice.value = '連不到管理服務'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="rename">
    <h2>圖片依提示詞改名</h2>
    <p class="section-copy">
      清單第一行對應 <code>名稱_00001_</code>，第二行對應 <code>00002</code>，依此類推。只處理 ToTRANSFER 裡的資料夾。
    </p>
    <div class="fields">
      <label>
        資料夾
        <select v-model="folder" @change="onFolderChange">
          <option v-if="!folders.length" value="">沒有資料夾</option>
          <option v-for="item in folders" :key="item.name" :value="item.name">{{ item.name }}</option>
        </select>
      </label>
      <label>
        提示詞清單
        <select v-model="listName" @change="plan = null">
          <option v-if="!lists.length" value="">沒有 .txt</option>
          <option v-for="name in lists" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <button class="button" type="button" :disabled="busy || !folder || !listName" @click="preview">預覽</button>
      <button class="button button-secondary" type="button" :disabled="!canApply" @click="applyRename">確認改名</button>
    </div>
    <p v-if="notice" class="notice" :class="{ ok: noticeOk }">{{ notice }}</p>
    <div v-if="plan?.moves.length" class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>現在的檔名</th>
            <th>改成</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="move in plan.moves" :key="move.from">
            <td>{{ move.from }}</td>
            <td>{{ move.to }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.rename {
  margin-top: 2.5rem;
}

.rename h2 {
  margin: 0 0 0.6rem;
  font-size: 1.35rem;
}

.fields {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0.8rem;
  margin-top: 1.2rem;
}

label {
  display: grid;
  gap: 0.35rem;
  min-width: min(100%, 16rem);
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

select {
  min-height: 2.75rem;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--color-border);
  background: #1c1c1c;
  color: var(--color-heading);
  font: inherit;
}

code {
  color: var(--color-heading);
}

.notice {
  margin-top: 1rem;
  color: #e7b3a8;
}

.notice.ok {
  color: #c8d7c4;
}

.table-wrap {
  max-height: 28rem;
  margin-top: 1rem;
  overflow: auto;
  border: 1px solid var(--color-border);
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  font-size: 0.92rem;
}

th {
  color: var(--color-text-muted);
  font-weight: 600;
}

button:disabled {
  opacity: 0.45;
}
</style>
