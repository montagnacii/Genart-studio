<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

export type MissingPromptEntry = {
  id: number
  title: string
  thumbnailUrl: string | null
}

export type ManualPromptUpdate = {
  id: number
  positivePrompt: string
  negativePrompt: string
}

type DraftRow = MissingPromptEntry & {
  positivePrompt: string
  negativePrompt: string
  showNegative: boolean
}

const props = defineProps<{
  open: boolean
  items: MissingPromptEntry[]
  saving?: boolean
}>()

const emit = defineEmits<{
  skip: []
  save: [updates: ManualPromptUpdate[]]
}>()

const drafts = ref<DraftRow[]>([])

const filledCount = computed(
  () =>
    drafts.value.filter(
      (row) => row.positivePrompt.trim().length > 0 || row.negativePrompt.trim().length > 0,
    ).length,
)

function syncDrafts() {
  drafts.value = props.items.map((item) => ({
    ...item,
    positivePrompt: '',
    negativePrompt: '',
    showNegative: false,
  }))
}

function onSubmit() {
  if (props.saving || filledCount.value === 0) {
    return
  }
  const updates: ManualPromptUpdate[] = drafts.value
    .filter((row) => row.positivePrompt.trim().length > 0 || row.negativePrompt.trim().length > 0)
    .map((row) => ({
      id: row.id,
      positivePrompt: row.positivePrompt.trim(),
      negativePrompt: row.negativePrompt.trim(),
    }))
  emit('save', updates)
}

function onSkip() {
  if (props.saving) {
    return
  }
  emit('skip')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.saving) {
    emit('skip')
  }
}

watch(
  () => [props.open, props.items] as const,
  ([open]) => {
    if (open) {
      syncDrafts()
      document.addEventListener('keydown', onKeydown)
      return
    }
    document.removeEventListener('keydown', onKeydown)
  },
  { immediate: true },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="open" class="manual-overlay" @click.self="onSkip">
        <form
          class="manual-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-prompt-title"
          @submit.prevent="onSubmit"
        >
          <div class="dialog-head">
            <div>
              <p class="dialog-kicker">Prompt Missing</p>
              <h2 id="manual-prompt-title" class="font-display">未解析到提示詞</h2>
            </div>
            <button
              class="close-btn"
              type="button"
              aria-label="略過並關閉"
              :disabled="saving"
              @click="onSkip"
            >
              ✕
            </button>
          </div>

          <p class="dialog-desc">
            以下 <strong>{{ drafts.length }}</strong> 件作品未包含可自動讀取的 Prompt 資訊。您可以選擇現在自行補填，或直接略過（保留空白）。
          </p>

          <ul class="draft-list">
            <li v-for="row in drafts" :key="row.id" class="draft-card">
              <div class="draft-header">
                <img
                  v-if="row.thumbnailUrl"
                  class="draft-thumb"
                  :src="resolveThumbnailUrl(row.thumbnailUrl)"
                  :alt="row.title"
                >
                <div class="draft-info">
                  <strong class="draft-title">{{ row.title }}</strong>
                  <span class="draft-status">
                    {{
                      row.positivePrompt.trim() || row.negativePrompt.trim()
                        ? '已填寫，儲存後將寫入作品'
                        : '尚未填寫（可留空略過）'
                    }}
                  </span>
                </div>
              </div>

              <label class="field-label">
                <span>正向提示詞（Positive Prompt）</span>
                <textarea
                  v-model="row.positivePrompt"
                  class="prompt-textarea"
                  rows="3"
                  maxlength="20000"
                  placeholder="輸入或貼上這張作品的 Prompt，例如：masterpiece, best quality, 1girl..."
                  :disabled="saving"
                />
              </label>

              <div class="neg-section">
                <button
                  class="neg-toggle"
                  type="button"
                  :disabled="saving"
                  @click="row.showNegative = !row.showNegative"
                >
                  {{ row.showNegative ? '▾ 收合負向提示詞' : '▸ 補充負向提示詞（選填）' }}
                </button>
                <textarea
                  v-if="row.showNegative"
                  v-model="row.negativePrompt"
                  class="prompt-textarea neg-textarea"
                  rows="2"
                  maxlength="20000"
                  placeholder="輸入負向提示詞（Negative Prompt）..."
                  :disabled="saving"
                />
              </div>
            </li>
          </ul>

          <div class="dialog-foot">
            <span class="foot-count">
              {{ filledCount > 0 ? `已填寫 ${filledCount} / ${drafts.length} 件` : '可選擇直接略過不填寫' }}
            </span>
            <div class="foot-actions">
              <button class="outline-btn" type="button" :disabled="saving" @click="onSkip">
                略過，不填寫
              </button>
              <button class="ink-btn" type="submit" :disabled="saving || filledCount === 0">
                {{ saving ? '儲存中...' : '儲存提示詞' }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.manual-overlay {
  position: fixed;
  inset: 0;
  z-index: 98;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: rgba(15, 20, 17, 0.54);
  backdrop-filter: blur(5px);
}

.manual-dialog {
  display: grid;
  gap: 1rem;
  width: min(38rem, 100%);
  max-height: 88vh;
  overflow: auto;
  padding: 1.55rem 1.7rem;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 20px;
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 20px 50px rgba(15, 20, 17, 0.22);
}

.dialog-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.dialog-kicker {
  margin: 0 0 0.15rem;
  color: #9c722d;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.dialog-head h2 {
  margin: 0;
  font-size: 1.48rem;
  font-weight: 700;
  color: #1e2420;
}

.close-btn {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #6b746e;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.close-btn:hover:not(:disabled) {
  background: rgba(30, 36, 32, 0.07);
  color: #1e2420;
}

.dialog-desc {
  margin: 0;
  color: #5c665e;
  font-size: 0.88rem;
  line-height: 1.55;
}

.draft-list {
  display: grid;
  gap: 0.85rem;
  max-height: 46vh;
  overflow: auto;
  margin: 0;
  padding: 0.1rem;
  list-style: none;
}

.draft-card {
  display: grid;
  gap: 0.65rem;
  padding: 0.85rem 0.95rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 14px;
  background: #f6f2ea;
}

.draft-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.draft-thumb {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 10px;
  object-fit: cover;
  background: #e6dfd1;
}

.draft-info {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}

.draft-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.92rem;
  color: #1e2420;
}

.draft-status {
  color: #778079;
  font-size: 0.76rem;
}

.field-label {
  display: grid;
  gap: 0.32rem;
  color: #3d4740;
  font-size: 0.8rem;
  font-weight: 600;
}

.prompt-textarea {
  width: 100%;
  resize: vertical;
  padding: 0.55rem 0.7rem;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 10px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 400;
  line-height: 1.5;
}

.prompt-textarea:focus {
  outline: none;
  border-color: #9c722d;
  box-shadow: 0 0 0 2px rgba(156, 114, 45, 0.14);
}

.neg-section {
  display: grid;
  gap: 0.4rem;
}

.neg-toggle {
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: #6b746e;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.neg-toggle:hover:not(:disabled) {
  color: #1e2420;
}

.dialog-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.foot-count {
  color: #6b746e;
  font-size: 0.82rem;
}

.foot-actions {
  display: flex;
  gap: 0.55rem;
}

.ink-btn,
.outline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0.45rem 1.05rem;
  border-radius: 10px;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, opacity 150ms ease;
}

.ink-btn {
  border: 1px solid #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.ink-btn:hover:not(:disabled) {
  background: #313b35;
}

.ink-btn:disabled,
.outline-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.outline-btn {
  border: 1px solid rgba(30, 36, 32, 0.2);
  background: #fffdf8;
  color: #1e2420;
}

.outline-btn:hover:not(:disabled) {
  border-color: #1e2420;
  background: rgba(30, 36, 32, 0.05);
}

.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 160ms ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
</style>
