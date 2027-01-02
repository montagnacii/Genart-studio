<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ComfyUiModelCatalogItem } from '@/api/comfyuiApi'

const ALL_GROUP = '__ALL__'

const props = defineProps<{
  modelValue: string
  defaultModel?: string
  catalog: ComfyUiModelCatalogItem[]
  label: string
  placeholder: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  setDefault: [value: string]
}>()

const modalOpen = ref(false)
const activeGroup = ref<string>(ALL_GROUP)
const search = ref('')
const brokenImages = ref<Record<string, boolean>>({})

watch(
  () => props.catalog,
  () => {
    brokenImages.value = {}
  },
)

const currentItem = computed(
  () => props.catalog.find((item) => item.name === props.modelValue) ?? null,
)

const groups = computed(() => {
  const counts = new Map<string, number>()
  for (const item of props.catalog) {
    counts.set(item.group, (counts.get(item.group) ?? 0) + 1)
  }
  return Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
})

const filteredCatalog = computed(() => {
  const needle = search.value.trim().toLowerCase()
  return props.catalog.filter((item) => {
    if (activeGroup.value !== ALL_GROUP && item.group !== activeGroup.value) {
      return false
    }
    if (!needle) return true
    return `${item.title} ${item.name} ${item.group}`.toLowerCase().includes(needle)
  })
})

function pickModel(item: ComfyUiModelCatalogItem) {
  emit('update:modelValue', item.name)
  modalOpen.value = false
}

function markBroken(name: string) {
  brokenImages.value = { ...brokenImages.value, [name]: true }
}
</script>

<template>
  <div class="model-picker">
    <button
      class="model-trigger"
      type="button"
      :disabled="!catalog.length"
      @click="modalOpen = true"
    >
      <span class="cover-mini">
        <img
          v-if="currentItem?.previewUrl && !brokenImages[currentItem.name]"
          :src="currentItem.previewUrl"
          :alt="currentItem.title"
          loading="lazy"
          @error="markBroken(currentItem.name)"
        >
        <span v-else class="cover-fallback">AI</span>
      </span>

      <span class="trigger-main">
        <strong :title="currentItem?.name || placeholder">
          {{ currentItem ? currentItem.title : placeholder }}
        </strong>
        <span v-if="currentItem?.group" class="group-badge">{{ currentItem.group }}</span>
      </span>

      <span class="trigger-caret" aria-hidden="true">▾</span>
    </button>

    <Teleport to="body">
      <div v-if="modalOpen" class="model-modal-backdrop" @click.self="modalOpen = false">
        <div class="model-modal" role="dialog" :aria-label="label">
          <header class="model-modal-head">
            <div>
              <h2>選擇 {{ label }}</h2>
              <p class="modal-sub">共 {{ catalog.length }} 個模型 · 點擊卡片切換</p>
            </div>
            <button class="close-btn" type="button" aria-label="關閉" @click="modalOpen = false">✕</button>
          </header>

          <div class="model-toolbar">
            <input
              v-model="search"
              class="model-search"
              type="search"
              placeholder="搜尋模型名稱或群組…"
            >
          </div>

          <div v-if="groups.length > 1" class="group-pills" role="tablist">
            <button
              class="group-pill"
              :class="{ active: activeGroup === ALL_GROUP }"
              type="button"
              @click="activeGroup = ALL_GROUP"
            >
              全部 <small>{{ catalog.length }}</small>
            </button>
            <button
              v-for="g in groups"
              :key="g.name"
              class="group-pill"
              :class="{ active: activeGroup === g.name }"
              type="button"
              @click="activeGroup = g.name"
            >
              {{ g.name }} <small>{{ g.count }}</small>
            </button>
          </div>

          <div class="model-grid-wrap">
            <div v-if="!filteredCatalog.length" class="empty-state">
              沒有符合條件的模型
            </div>
            <div v-else class="model-grid">
              <button
                v-for="item in filteredCatalog"
                :key="item.name"
                class="model-tile"
                :class="{ active: item.name === modelValue }"
                type="button"
                @click="pickModel(item)"
              >
                <div class="tile-thumb">
                  <img
                    v-if="item.previewUrl && !brokenImages[item.name]"
                    :src="item.previewUrl"
                    :alt="item.title"
                    loading="lazy"
                    @error="markBroken(item.name)"
                  >
                  <div v-else class="tile-placeholder">
                    <span>{{ item.group }}</span>
                    <strong>{{ item.title }}</strong>
                  </div>
                  <span v-if="item.name === modelValue" class="picked-badge">✓ 使用中</span>
                  <span class="tile-group-badge">{{ item.group }}</span>
                </div>
                <div class="tile-meta">
                  <strong :title="item.name">{{ item.title }}</strong>
                  <button
                    class="default-star-btn"
                    :class="{ on: defaultModel === item.name }"
                    type="button"
                    :title="defaultModel === item.name ? '目前為預設模型（點擊還原內建預設）' : '設為預設模型'"
                    @click.stop="emit('setDefault', defaultModel === item.name ? '' : item.name)"
                  >
                    {{ defaultModel === item.name ? '★ 預設' : '☆ 設預設' }}
                  </button>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.model-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.34rem 0.6rem 0.34rem 0.4rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 130ms ease, box-shadow 130ms ease;
}

.model-trigger:hover:not(:disabled) {
  background: #24242b;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.45);
}

.model-trigger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cover-mini {
  width: 34px;
  height: 34px;
  border-radius: 6px;
  overflow: hidden;
  background: #0a0a0c;
  flex-shrink: 0;
  display: grid;
  place-items: center;
}

.cover-mini img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
}

.cover-fallback {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--color-text-muted);
}

.trigger-main {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.trigger-main strong {
  color: var(--color-heading);
  font-size: 0.82rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-badge {
  display: inline-block;
  width: fit-content;
  padding: 0.05rem 0.38rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.14);
  color: var(--color-accent);
  font-size: 0.65rem;
  font-weight: 600;
}

.trigger-caret {
  color: var(--color-text-muted);
  font-size: 0.82rem;
  flex-shrink: 0;
}

/* Modal (PixAI Dark Theme) */
.model-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: rgba(8, 8, 11, 0.78);
  backdrop-filter: blur(8px);
}

.model-modal {
  width: min(900px, 100%);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: #16161b;
  color: var(--color-text);
  overflow: hidden;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.model-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1.15rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.model-modal-head h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.98rem;
  font-weight: 600;
}

.modal-sub {
  margin: 0.15rem 0 0;
  font-size: 0.76rem;
  color: var(--color-text-muted);
}

.close-btn {
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.95rem;
  cursor: pointer;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-heading);
}

.model-toolbar {
  padding: 0.7rem 1.15rem 0.4rem;
}

.model-search {
  width: 100%;
  box-sizing: border-box;
  padding: 0.5rem 0.85rem;
  border: 0;
  border-radius: 9px;
  background: #202028;
  color: var(--color-text);
  font: inherit;
  font-size: 0.84rem;
}

.model-search:focus {
  outline: none;
  box-shadow: inset 0 0 0 1.5px rgba(212, 175, 55, 0.55);
}

.group-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.45rem 1.15rem 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.group-pill {
  padding: 0.28rem 0.68rem;
  border: 0;
  border-radius: 999px;
  background: #202028;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.group-pill:hover {
  background: #2a2a35;
  color: var(--color-heading);
}

.group-pill small {
  margin-left: 0.2rem;
  opacity: 0.7;
}

.group-pill.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.model-grid-wrap {
  flex: 1;
  min-height: 240px;
  overflow-y: auto;
  padding: 1rem 1.15rem;
  background: #0f0f12;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.model-grid-wrap::-webkit-scrollbar {
  display: none;
}

.empty-state {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--color-text-muted);
  font-size: 0.86rem;
}

.model-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 0.75rem;
}

.model-tile {
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 12px;
  background: #1c1c21;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  transition: transform 140ms ease, border-color 140ms ease, background-color 140ms ease;
}

.model-tile:hover {
  transform: translateY(-2px);
  background: #23232a;
}

.model-tile.active {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px rgba(212, 175, 55, 0.3);
}

.tile-thumb {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  background: #141418;
  overflow: hidden;
}

.tile-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  display: block;
}

.tile-placeholder {
  height: 100%;
  padding: 0.8rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.25rem;
  background: linear-gradient(160deg, #1f1f26, #14141a);
}

.tile-placeholder span {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.tile-placeholder strong {
  font-size: 0.82rem;
  color: var(--color-heading);
  word-break: break-word;
}

.picked-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: var(--color-accent);
  color: #141210;
  font-size: 0.7rem;
  font-weight: 700;
}

.tile-group-badge {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: rgba(10, 10, 14, 0.76);
  color: #f4f1ea;
  font-size: 0.68rem;
}

.tile-meta {
  padding: 0.5rem 0.6rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
}

.tile-meta strong {
  display: block;
  min-width: 0;
  font-size: 0.78rem;
  color: var(--color-heading);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.default-star-btn {
  flex-shrink: 0;
  padding: 0.14rem 0.45rem;
  border: 0;
  border-radius: 999px;
  background: #282832;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 600;
  cursor: pointer;
}

.default-star-btn:hover {
  color: var(--color-heading);
}

.default-star-btn.on {
  background: rgba(212, 175, 55, 0.22);
  color: var(--color-accent);
}
</style>
