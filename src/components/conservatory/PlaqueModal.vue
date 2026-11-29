<script setup lang="ts">
import { computed } from 'vue'
import { useArchive } from '@/composables/useArchive'
import { archiveCopy } from '@/data/archive'

const archive = useArchive()
const kind = computed(() => archive.overlay.value)
</script>

<template>
  <div
    v-if="kind === 'about' || kind === 'contact' || kind === 'explore'"
    class="scrim"
    @click.self="archive.closeOverlay()"
  >
    <article class="plaque" role="dialog" aria-modal="true">
      <button type="button" @click="archive.closeOverlay()">闔上</button>
      <template v-if="kind === 'about'">
        <p class="kicker">About 關於</p>
        <h2>溫室圖書館扉頁</h2>
        <p>{{ archiveCopy.about }}</p>
        <p>第一刀先把書、紙與標本卡立起來；藤蔓生長留給下一輪。</p>
      </template>
      <template v-else-if="kind === 'contact'">
        <p class="kicker">Contact 聯絡</p>
        <h2>黃銅銘牌</h2>
        <p>
          <a :href="archiveCopy.contactGithub" target="_blank" rel="noopener">GitHub：montagnacii/Genart-studio</a>
        </p>
        <p>
          <a :href="`mailto:${archiveCopy.contactEmail}`">Email：{{ archiveCopy.contactEmail }}</a>
        </p>
      </template>
      <template v-else>
        <p class="kicker">Explore 探索</p>
        <h2>外部索引</h2>
        <p>{{ archiveCopy.explore }}</p>
      </template>
    </article>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 47;
  display: grid;
  place-items: center;
  padding: 5.5rem 1rem 1rem;
  background: rgba(15, 23, 19, 0.35);
}

.plaque {
  width: min(32rem, 100%);
  padding: 1.5rem 1.4rem;
  border: 1px solid var(--sunlight-gold);
  background: linear-gradient(180deg, #efe6d2, #d9cba8);
  color: var(--ink-dark);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 20px 50px rgba(0, 0, 0, 0.25);
}

h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  margin: 0.3rem 0 0.8rem;
}

.kicker {
  letter-spacing: 0.14em;
  text-transform: uppercase;
  font-size: 0.75rem;
}

button {
  float: right;
  border: 1px solid var(--ink-dark);
  background: transparent;
  cursor: pointer;
}
</style>
