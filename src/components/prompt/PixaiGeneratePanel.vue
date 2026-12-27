<script setup lang="ts">
import { computed } from 'vue'
import { useAuth } from '@/composables/useAuth'
import { usePixaiGenerate } from '@/composables/usePixaiGenerate'

const props = defineProps<{
  prompt: string
  disabled?: boolean
}>()

const { isAdmin } = useAuth()
const { generating, statusText, error, mediaUrls, paidQuota, downloadingIndex, generate, downloadPng } = usePixaiGenerate()

const canGenerate = computed(() => Boolean(props.prompt.trim()) && !props.disabled && !generating.value)

function startGenerate() {
  void generate(props.prompt)
}

defineExpose({ startGenerate, generating })
</script>

<template>
  <section v-if="isAdmin" class="pixai-panel">
    <button
      class="pixai-generate"
      type="button"
      :disabled="!canGenerate"
      @click="startGenerate"
    >
      {{ generating ? (statusText || '生成中…') : '使用 PixAI 直接生成' }}
    </button>
    <p v-if="statusText && generating" class="pixai-status">{{ statusText }}</p>
    <p v-if="paidQuota != null" class="pixai-status">這次花用 {{ paidQuota }} 點</p>
    <p v-if="error" class="pixai-error" role="alert">{{ error }}</p>
    <div v-if="mediaUrls.length" class="pixai-preview">
      <figure v-for="(url, index) in mediaUrls" :key="url">
        <img :src="url" alt="PixAI 生成結果" />
        <div class="pixai-actions">
          <a :href="url" target="_blank" rel="noopener noreferrer">開啟原圖</a>
          <button type="button" :disabled="downloadingIndex === index" @click="downloadPng(index)">
            {{ downloadingIndex === index ? '下載中…' : '下載 PNG' }}
          </button>
        </div>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.pixai-panel {
  display: grid;
  gap: 8px;
  width: 100%;
}

.pixai-generate {
  border: 1px solid #c4921f;
  border-radius: 999px;
  background: #e8b84a;
  padding: 8px 14px;
  color: #111827;
  font: inherit;
  cursor: pointer;
}

.pixai-generate:disabled {
  border-color: #d1d5db;
  background: #e5e7eb;
  color: #6b7280;
  cursor: not-allowed;
}

.pixai-status,
.pixai-error {
  margin: 0;
  font-size: 13px;
}

.pixai-error {
  color: #92400e;
}

.pixai-preview {
  display: grid;
  gap: 10px;
}

.pixai-preview figure {
  display: grid;
  gap: 6px;
  margin: 0;
}

.pixai-preview img {
  display: block;
  width: 100%;
  max-height: 360px;
  object-fit: contain;
  border-radius: 8px;
  background: #111827;
}

.pixai-preview a,
.pixai-actions button {
  justify-self: start;
  color: inherit;
  font-size: 13px;
}

.pixai-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.pixai-actions button {
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  text-decoration: underline;
}

.pixai-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
</style>
