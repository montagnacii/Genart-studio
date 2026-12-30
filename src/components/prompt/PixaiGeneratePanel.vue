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
      :class="{ generating }"
      type="button"
      :disabled="!canGenerate"
      @click="startGenerate"
    >
      <svg v-if="!generating" class="pixai-ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
        <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
      </svg>
      <span v-else class="pixai-spinner" aria-hidden="true"></span>
      <span>{{ generating ? (statusText || '生成中…') : '使用 PixAI 直接生成' }}</span>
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
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 8px 16px;
  border: 1px solid #b9852b;
  border-radius: 12px;
  background: linear-gradient(180deg, #f0d188 0%, #dfa847 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 252, 244, 0.55),
    0 2px 6px rgba(133, 92, 24, 0.18);
  color: #1e2420;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: transform 140ms ease, box-shadow 140ms ease, background 140ms ease, border-color 140ms ease;
}

.pixai-generate:hover:not(:disabled) {
  border-color: #a6741e;
  background: linear-gradient(180deg, #f4d896 0%, #e4b155 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 252, 244, 0.65),
    0 4px 12px rgba(133, 92, 24, 0.24);
  transform: translateY(-1px);
}

.pixai-generate:active:not(:disabled) {
  transform: translateY(0);
  box-shadow: inset 0 1px 2px rgba(74, 50, 10, 0.2);
}

.pixai-generate:disabled {
  border-color: rgba(138, 114, 78, 0.28);
  background: #f3ebdc;
  box-shadow: none;
  color: #8f826f;
  cursor: not-allowed;
}

.pixai-ico {
  width: 16px;
  height: 16px;
  flex: none;
  fill: currentColor;
}

.pixai-spinner {
  width: 14px;
  height: 14px;
  flex: none;
  border: 2px solid rgba(30, 36, 32, 0.22);
  border-top-color: #1e2420;
  border-radius: 999px;
  animation: pixai-spin 0.8s linear infinite;
}

@keyframes pixai-spin {
  to {
    transform: rotate(360deg);
  }
}

.pixai-status,
.pixai-error {
  margin: 0;
  font-size: 13px;
  color: #6b6154;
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
