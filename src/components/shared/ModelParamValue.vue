<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  buildFallbackUrl,
  parseModelEntries,
  resolveCivitaiModel,
  type ParsedModelEntry,
  type ResolvedCivitaiModel,
} from '@/lib/civitaiResolver'

const props = withDefaults(defineProps<{
  paramKey: string
  rawValue: string
  allParams?: Record<string, string>
  copied?: boolean
  theme?: 'light' | 'dark'
  align?: 'left' | 'right'
}>(), {
  allParams: () => ({}),
  copied: false,
  theme: 'light',
  align: 'right',
})

const emit = defineEmits<{
  copy: [text: string, label: string]
}>()

const entries = computed<ParsedModelEntry[]>(() =>
  parseModelEntries(props.paramKey, props.rawValue, props.allParams),
)

const resolvedMap = reactive<Record<string, ResolvedCivitaiModel>>({})
const loadingMap = reactive<Record<string, boolean>>({})
const copiedId = ref('')
const openInfoId = ref<string | null>(null)
let copyTimer = 0
let resolveBatchSerial = 0

function resolvedFor(entry: ParsedModelEntry): ResolvedCivitaiModel | null {
  return resolvedMap[entry.id] ?? entry.pixaiInfo ?? null
}

function sourceLabel(entry: ParsedModelEntry): string {
  return entry.source === 'pixai' ? 'PixAI' : 'Civitai'
}

function linkHref(entry: ParsedModelEntry): string {
  return resolvedFor(entry)?.url ?? buildFallbackUrl(entry.cleanName)
}

function tooltipFor(entry: ParsedModelEntry): string {
  const info = resolvedFor(entry)
  const provider = sourceLabel(entry)
  const lines = [entry.rawPath]
  if (info?.matched && info.modelName) {
    lines.push(`${provider}：${info.modelName}${info.versionName ? ` (${info.versionName})` : ''}`)
  }
  if (info?.trainedWords?.length) {
    lines.push(`觸發詞：${info.trainedWords.join(', ')}`)
  }
  return lines.join('\n')
}

function hasExtraInfo(entry: ParsedModelEntry): boolean {
  const info = resolvedFor(entry)
  return Boolean(info?.matched && (info.trainedWords.length > 0 || info.previewUrl))
}

function onCopyEntry(entry: ParsedModelEntry) {
  copiedId.value = entry.id
  emit('copy', entry.rawPath, `已複製 ${entry.cleanName}`)
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedId.value = ''
  }, 1600)
}

function onCopyTrigger(word: string) {
  emit('copy', word, '已複製觸發詞')
}

function toggleInfo(id: string) {
  openInfoId.value = openInfoId.value === id ? null : id
}

watch(
  entries,
  (list) => {
    const serial = ++resolveBatchSerial
    openInfoId.value = null
    list.forEach((entry) => {
      if (entry.source === 'pixai') {
        loadingMap[entry.id] = false
        if (entry.pixaiInfo) {
          resolvedMap[entry.id] = entry.pixaiInfo
        }
        return
      }
      loadingMap[entry.id] = true
      void resolveCivitaiModel({
        rawName: entry.rawPath,
        hash: entry.hash,
        modelType: entry.modelType,
      }).then((result) => {
        if (serial !== resolveBatchSerial) {
          return
        }
        resolvedMap[entry.id] = result
        loadingMap[entry.id] = false
      })
    })
  },
  { immediate: true },
)
</script>

<template>
  <div class="model-param-list" :class="[theme, `align-${align}`]">
    <div v-for="entry in entries" :key="entry.id" class="model-entry">
      <div class="model-line">
        <button
          class="model-copy-btn"
          :class="{ copied: copied || copiedId === entry.id }"
          type="button"
          :title="tooltipFor(entry)"
          @click="onCopyEntry(entry)"
        >
          <span class="model-name">{{ entry.cleanName }}</span>
          <span v-if="entry.weight" class="model-weight">({{ entry.weight }})</span>
        </button>

        <button
          v-if="hasExtraInfo(entry)"
          class="info-toggle"
          type="button"
          :title="openInfoId === entry.id ? '收合模型資訊' : `檢視 ${sourceLabel(entry)} 觸發詞與預覽`"
          :aria-expanded="openInfoId === entry.id"
          @click.stop="toggleInfo(entry.id)"
        >
          ⓘ
        </button>

        <a
          class="civitai-link"
          :class="{ matched: resolvedFor(entry)?.matched, loading: loadingMap[entry.id] }"
          :href="linkHref(entry)"
          target="_blank"
          rel="noopener noreferrer"
          :title="resolvedFor(entry)?.matched ? `在 ${sourceLabel(entry)} 開啟 ${resolvedFor(entry)?.modelName || entry.cleanName}` : `在 ${sourceLabel(entry)} 搜尋 ${entry.cleanName}`"
          @click.stop
        >
          ↗
        </a>
      </div>

      <div v-if="openInfoId === entry.id && resolvedFor(entry)?.matched" class="info-card">
        <img
          v-if="resolvedFor(entry)?.previewUrl"
          class="info-preview"
          :src="resolvedFor(entry)?.previewUrl || ''"
          :alt="resolvedFor(entry)?.modelName || entry.cleanName"
          loading="lazy"
        >
        <div class="info-body">
          <p class="info-title">
            {{ resolvedFor(entry)?.modelName }}
            <span v-if="resolvedFor(entry)?.versionName" class="info-ver">
              · {{ resolvedFor(entry)?.versionName }}
            </span>
          </p>
          <div v-if="resolvedFor(entry)?.trainedWords?.length" class="trigger-list">
            <button
              v-for="word in resolvedFor(entry)?.trainedWords"
              :key="word"
              class="trigger-chip"
              type="button"
              title="點擊複製觸發詞"
              @click.stop="onCopyTrigger(word)"
            >
              {{ word }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.model-param-list {
  display: grid;
  gap: 0.35rem;
  justify-items: end;
  min-width: 0;
}

.model-entry {
  display: grid;
  gap: 0.35rem;
  justify-items: end;
  max-width: 100%;
}

.model-line {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.32rem;
  max-width: 100%;
  flex-wrap: wrap;
}

.model-param-list.align-left,
.model-param-list.align-left .model-entry {
  justify-items: start;
}

.model-param-list.align-left .model-line {
  justify-content: flex-start;
}

.model-param-list.align-left .model-copy-btn {
  text-align: left;
}

.model-copy-btn {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: color 180ms ease;
}

.light .model-copy-btn {
  color: #1e2420;
}

.light .model-copy-btn:hover {
  color: #9c722d;
}

.light .model-copy-btn.copied {
  color: #2d5a43;
}

.dark .model-copy-btn {
  color: #f4f1ea;
}

.dark .model-copy-btn:hover {
  color: #e5b96b;
}

.dark .model-copy-btn.copied {
  color: #8fd1a8;
}

.model-weight {
  font-size: 0.78em;
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}

.info-toggle,
.civitai-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex: none;
  border-radius: 6px;
  font-size: 0.78rem;
  line-height: 1;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
}

.light .info-toggle,
.light .civitai-link {
  border: 1px solid rgba(30, 36, 32, 0.14);
  background: #f6f2ea;
  color: #5c665e;
}

.light .civitai-link.matched {
  border-color: rgba(156, 114, 45, 0.48);
  background: rgba(229, 185, 107, 0.24);
  color: #7a5417;
}

.light .info-toggle:hover,
.light .civitai-link:hover {
  border-color: #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.dark .info-toggle,
.dark .civitai-link {
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(244, 241, 234, 0.78);
}

.dark .civitai-link.matched {
  border-color: rgba(229, 185, 107, 0.55);
  background: rgba(229, 185, 107, 0.18);
  color: #e5b96b;
}

.dark .info-toggle:hover,
.dark .civitai-link:hover {
  border-color: #e5b96b;
  background: #e5b96b;
  color: #161616;
}

.civitai-link.loading {
  opacity: 0.65;
}

.info-card {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  width: min(100%, 280px);
  padding: 0.55rem;
  border-radius: 10px;
  text-align: left;
}

.light .info-card {
  border: 1px solid rgba(30, 36, 32, 0.12);
  background: #f6f2ea;
  color: #1e2420;
}

.dark .info-card {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #1a1d22;
  color: #f4f1ea;
}

.info-preview {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 7px;
  object-fit: cover;
}

.info-body {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
  flex: 1;
}

.info-title {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.info-ver {
  font-weight: 500;
  opacity: 0.72;
}

.trigger-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.trigger-chip {
  padding: 0.14rem 0.42rem;
  border-radius: 6px;
  font: inherit;
  font-size: 0.7rem;
  cursor: pointer;
}

.light .trigger-chip {
  border: 1px solid rgba(30, 36, 32, 0.14);
  background: #fffdf8;
  color: #2f3833;
}

.light .trigger-chip:hover {
  border-color: #9c722d;
  color: #7a5417;
}

.dark .trigger-chip {
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #f4f1ea;
}

.dark .trigger-chip:hover {
  border-color: #e5b96b;
  color: #e5b96b;
}
</style>
