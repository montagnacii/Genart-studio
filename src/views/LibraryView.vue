<script setup lang="ts">
import { computed, ref } from 'vue'
import { importCsv } from '@/api/imageApi'
import PromptRenamePanel from '@/components/library/PromptRenamePanel.vue'
import { useAuth } from '@/composables/useAuth'

const { isLoggedIn, isAdmin, token, openLogin } = useAuth()
const fileInput = ref<HTMLInputElement | null>(null)
const selectedFile = ref<File | null>(null)
const statusMessage = ref('')
const errorMessage = ref('')
const isImporting = ref(false)

const canImport = computed(() => Boolean(selectedFile.value) && !isImporting.value)

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  selectedFile.value = input.files?.item(0) ?? null
  errorMessage.value = ''
  statusMessage.value = ''
}

async function onImport() {
  if (!token.value || !selectedFile.value || isImporting.value) {
    return
  }
  isImporting.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    const result = await importCsv(token.value, selectedFile.value)
    const limitNote = result.truncated ? ' 已達 2000 筆上限，其餘未匯入。' : ''
    statusMessage.value = `匯入 ${result.imported} 筆，略過 ${result.skipped} 筆。${limitNote}`
    selectedFile.value = null
    if (fileInput.value) {
      fileInput.value.value = ''
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '匯入失敗'
  } finally {
    isImporting.value = false
  }
}
</script>

<template>
  <section class="page-width">
    <p class="section-kicker">Library</p>
    <h1 class="section-title">我的圖庫</h1>
    <p class="section-copy">
      登入後可匯入 Safebooru CSV。欄位位置與舊專案相同：原編號、原圖時間、分數、圖片網址、寬、高、提示詞。資料只會寫進目前這個帳號，閱覽請到
      <RouterLink to="/works">作品閱覽</RouterLink>。
    </p>

    <div v-if="!isLoggedIn" class="import-card">
      <p>請先登入，才能匯入與查看自己的圖片。</p>
      <button class="button" type="button" @click="openLogin">登入</button>
    </div>

    <form v-else class="import-card" @submit.prevent="onImport">
      <label class="file-field">
        <span>CSV 檔案</span>
        <input
          ref="fileInput"
          type="file"
          name="file"
          accept=".csv,text/csv"
          :disabled="isImporting"
          @change="onFileChange"
        >
      </label>
      <p v-if="selectedFile" class="file-name">{{ selectedFile.name }}</p>
      <button class="button" type="submit" :disabled="!canImport">
        {{ isImporting ? '匯入中…' : '匯入' }}
      </button>
    </form>

    <p v-if="statusMessage" class="status" role="status">
      {{ statusMessage }}
      <RouterLink to="/works">前往作品閱覽</RouterLink>
    </p>
    <p v-if="errorMessage" class="field-error" role="alert">{{ errorMessage }}</p>
    <PromptRenamePanel v-if="isAdmin" />
  </section>
</template>

<style scoped>
.import-card {
  display: grid;
  gap: 0.85rem;
  max-width: 32rem;
  margin-top: 1.5rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.file-field {
  display: grid;
  gap: 0.4rem;
  color: var(--color-heading);
}

.file-name,
.status {
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.field-error {
  color: #e8b4b4;
}
</style>
