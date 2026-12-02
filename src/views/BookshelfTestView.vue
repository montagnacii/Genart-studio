<script setup lang="ts">
import ShelfLibraryStage from '@/components/book3d/ShelfLibraryStage.vue'

const shelfImage = '/conservatory/shelf-background/Panoramic view of the bookcase.png'
</script>

<template>
  <section class="scene" aria-label="書櫃測試區域">
    <img class="plate" :src="shelfImage" alt="全景書櫃" />
    <ShelfLibraryStage class="books" />
    <RouterLink class="leave" to="/">返回首頁</RouterLink>
    <p class="hint">懸停或點擊書本，抽出並轉出封面。</p>
  </section>
</template>

<style scoped>
.scene {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #1a120c;
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
}

.plate {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}

.books {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.leave {
  position: absolute;
  top: 18px;
  left: 18px;
  z-index: 3;
  border: 1px solid #111;
  border-radius: 999px;
  background: #fff;
  padding: 8px 14px;
  color: #111;
  font-size: 15px;
  line-height: 1.2;
  text-decoration: none;
}

.leave:hover {
  background: #111;
  color: #fff;
}

.hint {
  position: absolute;
  right: 18px;
  bottom: 16px;
  z-index: 3;
  margin: 0;
  border: 1px solid rgba(255, 255, 255, 0.72);
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.72);
  padding: 6px 12px;
  color: #fff;
  font-size: 14px;
  line-height: 1.2;
}
</style>
