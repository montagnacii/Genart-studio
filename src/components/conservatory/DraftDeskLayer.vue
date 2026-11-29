<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useArchive } from '@/composables/useArchive'
import DraftPaper from './DraftPaper.vue'

const router = useRouter()
const archive = useArchive()
</script>

<template>
  <section id="draft-desk" class="desk" aria-label="Draft desk 草稿桌">
    <div class="wood"></div>
    <DraftPaper
      v-for="sheet in archive.draftSheets"
      :key="sheet.id"
      :sheet="sheet"
      :artwork="archive.getArtwork(sheet.artworkId)"
      @open="sheet.artworkId && archive.openArtwork(sheet.artworkId)"
      @lab="router.push('/lab/stroke-paint')"
    />
  </section>
</template>

<style scoped>
.desk {
  position: absolute;
  top: var(--desk-top);
  left: var(--desk-left);
  z-index: 6;
  width: var(--desk-width);
  height: var(--desk-height);
}

.wood {
  position: absolute;
  inset: 35% 0 0;
  background:
    repeating-linear-gradient(90deg, #5a3b27 0 12px, #6b4630 12px 18px),
    linear-gradient(#4a301f, #2d1c12);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
}
</style>
