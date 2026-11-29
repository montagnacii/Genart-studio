<script setup lang="ts">
import type { BookCollection } from '@/types/artwork'

defineProps<{
  book: BookCollection
}>()

const emit = defineEmits<{
  open: [id: string]
}>()
</script>

<template>
  <button
    class="book"
    type="button"
    :style="{ '--spine': book.spineColor, '--foil': book.accentColor }"
    :aria-label="`${book.title} ${book.subtitle}`"
    @click="emit('open', book.id)"
  >
    <span class="board left"></span>
    <span class="spine">
      <span class="en">{{ book.title }}</span>
      <span class="zh">{{ book.subtitle }}</span>
    </span>
    <span class="board right"></span>
  </button>
</template>

<style scoped>
.book {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  transform-style: preserve-3d;
  cursor: pointer;
  transition: transform 0.45s var(--ease-organic);
}

.book:hover {
  transform: translateZ(18px) translateY(-6px) rotateZ(-2deg);
  filter: drop-shadow(0 16px 18px rgba(15, 23, 19, 0.35));
}

.spine {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.8rem 0.35rem 1.1rem;
  background:
    linear-gradient(90deg, rgba(255, 255, 255, 0.08), transparent 18%, transparent 82%, rgba(0, 0, 0, 0.25)),
    repeating-linear-gradient(180deg, transparent, transparent 7px, rgba(0, 0, 0, 0.08) 8px),
    var(--spine);
  box-shadow: inset 0 0 0 1px rgba(229, 185, 107, 0.35);
  color: var(--paper-cream);
}

.en,
.zh {
  writing-mode: vertical-rl;
  text-orientation: mixed;
}

.en {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: clamp(0.85rem, 1.6vw, 1.15rem);
  font-weight: 700;
  letter-spacing: 0.12em;
}

.zh {
  color: var(--foil);
  font-size: 0.78rem;
}

.board {
  width: 0.45rem;
  background: color-mix(in srgb, var(--spine) 80%, black);
}

.left {
  box-shadow: inset -2px 0 0 rgba(229, 185, 107, 0.4);
}

.right {
  box-shadow: inset 2px 0 0 rgba(0, 0, 0, 0.3);
}
</style>
