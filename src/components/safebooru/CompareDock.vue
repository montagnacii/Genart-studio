<script setup lang="ts">
import { galleryKey, type GalleryItem } from '@/api/galleryApi'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

defineProps<{
  records: GalleryItem[]
}>()

const emit = defineEmits<{
  remove: [key: string]
  clear: []
  compare: []
}>()
</script>

<template>
  <aside class="dock" aria-label="比較工具列">
    <ul>
      <li v-for="record in records" :key="record.id">
        <img :src="resolveThumbnailUrl(record.thumbnailUrl)" alt="">
        <button type="button" :aria-label="`移除 #${record.externalId || record.id}`" @click="emit('remove', galleryKey(record))">
          ×
        </button>
      </li>
    </ul>
    <div class="actions">
      <button class="button button-secondary" type="button" @click="emit('clear')">清空</button>
      <button class="button" type="button" :disabled="records.length < 2" @click="emit('compare')">
        開始比較（Compare {{ records.length }} images）
      </button>
    </div>
  </aside>
</template>

<style scoped>
.dock {
  position: fixed;
  z-index: 70;
  right: 1rem;
  bottom: 1rem;
  left: 1rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--color-border);
  background: rgba(18, 20, 18, 0.94);
}

.dock ul {
  display: flex;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dock li {
  position: relative;
}

.dock img {
  width: 3.2rem;
  height: 3.2rem;
  object-fit: cover;
}

.dock li button {
  position: absolute;
  top: -0.35rem;
  right: -0.35rem;
  width: 1.1rem;
  height: 1.1rem;
  border: 0;
  border-radius: 999px;
  background: #111;
  color: #fff;
  cursor: pointer;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
