<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  createMobileTodo,
  deleteMobileTodo,
  listMobileTodos,
  updateMobileTodo,
  type MobileTodoCategory,
  type MobileTodoItem,
} from '@/api/mobileApi'
import { useAuth } from '@/composables/useAuth'

type FilterTab = 'ALL' | 'TODO' | 'IDEA'

const { token, isAdmin } = useAuth()

const todos = ref<MobileTodoItem[]>([])
const activeFilter = ref<FilterTab>('ALL')
const showCompleted = ref(true)
const draftContent = ref('')
const draftCategory = ref<MobileTodoCategory>('TODO')
const loading = ref(false)
const submitting = ref(false)
const busyId = ref<number | null>(null)
const errorMessage = ref('')

const filteredTodos = computed(() =>
  todos.value.filter((item) => {
    if (activeFilter.value !== 'ALL' && item.category !== activeFilter.value) {
      return false
    }
    if (!showCompleted.value && item.completed) {
      return false
    }
    return true
  }),
)

const openTodoCount = computed(
  () => todos.value.filter((item) => item.category === 'TODO' && !item.completed).length,
)
const ideaCount = computed(
  () => todos.value.filter((item) => item.category === 'IDEA' && !item.completed).length,
)

function todayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

async function loadTodos() {
  if (!token.value || !isAdmin.value) {
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    todos.value = await listMobileTodos(token.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '載入待辦失敗'
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  const content = draftContent.value.trim()
  if (!content || !token.value || submitting.value) {
    return
  }
  submitting.value = true
  errorMessage.value = ''
  try {
    const created = await createMobileTodo(token.value, {
      content,
      category: draftCategory.value,
      targetDate: draftCategory.value === 'TODO' ? todayIso() : null,
    })
    todos.value = [created, ...todos.value]
    draftContent.value = ''
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '新增失敗'
  } finally {
    submitting.value = false
  }
}

async function toggleCompleted(item: MobileTodoItem) {
  if (!token.value || busyId.value === item.id) {
    return
  }
  busyId.value = item.id
  errorMessage.value = ''
  try {
    const updated = await updateMobileTodo(token.value, item.id, {
      completed: !item.completed,
    })
    todos.value = todos.value
      .map((row) => (row.id === item.id ? updated : row))
      .sort((a, b) => Number(a.completed) - Number(b.completed))
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '更新狀態失敗'
  } finally {
    busyId.value = null
  }
}

async function switchCategory(item: MobileTodoItem) {
  if (!token.value || busyId.value === item.id) {
    return
  }
  busyId.value = item.id
  errorMessage.value = ''
  const nextCategory: MobileTodoCategory = item.category === 'TODO' ? 'IDEA' : 'TODO'
  try {
    const updated = await updateMobileTodo(token.value, item.id, {
      category: nextCategory,
      targetDate: nextCategory === 'TODO' ? item.targetDate || todayIso() : item.targetDate,
    })
    todos.value = todos.value.map((row) => (row.id === item.id ? updated : row))
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '切換分類失敗'
  } finally {
    busyId.value = null
  }
}

async function removeItem(item: MobileTodoItem) {
  if (!token.value || busyId.value === item.id) {
    return
  }
  busyId.value = item.id
  errorMessage.value = ''
  try {
    await deleteMobileTodo(token.value, item.id)
    todos.value = todos.value.filter((row) => row.id !== item.id)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '刪除失敗'
  } finally {
    busyId.value = null
  }
}

onMounted(() => {
  void loadTodos()
})
</script>

<template>
  <section class="mobile-todos-page">
    <header class="todos-header">
      <div>
        <p class="eyebrow">ADMIN MOBILE</p>
        <h1 class="page-title font-display">待辦與靈感速記</h1>
      </div>
      <button type="button" class="refresh-btn" :disabled="loading" @click="loadTodos">
        {{ loading ? '同步中…' : '同步' }}
      </button>
    </header>

    <form class="composer-card" @submit.prevent="handleCreate">
      <div class="composer-modes">
        <button
          type="button"
          class="mode-chip"
          :class="{ active: draftCategory === 'TODO' }"
          @click="draftCategory = 'TODO'"
        >
          每日待辦
        </button>
        <button
          type="button"
          class="mode-chip"
          :class="{ active: draftCategory === 'IDEA' }"
          @click="draftCategory = 'IDEA'"
        >
          靈感速記
        </button>
      </div>
      <div class="composer-row">
        <input
          v-model="draftContent"
          type="text"
          class="composer-input"
          :placeholder="draftCategory === 'TODO' ? '記下今天要做的事…' : '隨手記一個畫風、提示詞或功能靈感…'"
          maxlength="1000"
        />
        <button
          type="submit"
          class="add-btn"
          :disabled="submitting || !draftContent.trim()"
        >
          新增
        </button>
      </div>
    </form>

    <div class="toolbar">
      <div class="filter-pills" role="tablist" aria-label="清單篩選">
        <button
          type="button"
          class="filter-pill"
          :class="{ active: activeFilter === 'ALL' }"
          @click="activeFilter = 'ALL'"
        >
          全部
        </button>
        <button
          type="button"
          class="filter-pill"
          :class="{ active: activeFilter === 'TODO' }"
          @click="activeFilter = 'TODO'"
        >
          待辦 {{ openTodoCount }}
        </button>
        <button
          type="button"
          class="filter-pill"
          :class="{ active: activeFilter === 'IDEA' }"
          @click="activeFilter = 'IDEA'"
        >
          靈感 {{ ideaCount }}
        </button>
      </div>
      <label class="toggle-completed">
        <input v-model="showCompleted" type="checkbox" />
        顯示已完成
      </label>
    </div>

    <p v-if="errorMessage" class="error-banner" role="alert">{{ errorMessage }}</p>

    <div v-if="loading && !todos.length" class="empty-card">
      <p>載入中…</p>
    </div>

    <div v-else-if="!filteredTodos.length" class="empty-card">
      <p class="empty-title">目前沒有項目</p>
      <p class="empty-sub">在上方輸入框快速記一筆待辦或靈感吧。</p>
    </div>

    <ul v-else class="todo-list">
      <li
        v-for="item in filteredTodos"
        :key="item.id"
        class="todo-item"
        :class="{ completed: item.completed }"
      >
        <button
          type="button"
          class="check-btn"
          :aria-pressed="item.completed"
          :aria-label="item.completed ? '標記為未完成' : '標記為已完成'"
          :disabled="busyId === item.id"
          @click="toggleCompleted(item)"
        >
          <span class="check-box" :class="{ checked: item.completed }">
            {{ item.completed ? '✓' : '' }}
          </span>
        </button>

        <div class="todo-body" @click="toggleCompleted(item)">
          <p class="todo-text">{{ item.content }}</p>
          <div class="todo-meta">
            <span class="cat-badge" :class="item.category.toLowerCase()">
              {{ item.category === 'IDEA' ? '靈感' : '待辦' }}
            </span>
            <span v-if="item.targetDate" class="date-label">{{ item.targetDate }}</span>
          </div>
        </div>

        <div class="item-actions">
          <button
            type="button"
            class="mini-btn"
            :disabled="busyId === item.id"
            :title="item.category === 'TODO' ? '轉成靈感' : '轉成待辦'"
            @click="switchCategory(item)"
          >
            {{ item.category === 'TODO' ? '轉靈感' : '轉待辦' }}
          </button>
          <button
            type="button"
            class="mini-btn danger"
            :disabled="busyId === item.id"
            aria-label="刪除"
            @click="removeItem(item)"
          >
            刪除
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.mobile-todos-page {
  max-width: 560px;
  margin: 0 auto;
  padding: 1rem 1rem calc(5.5rem + env(safe-area-inset-bottom, 0px));
  color: var(--ink-dark, #1e2420);
}

.todos-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.eyebrow {
  margin: 0;
  font-size: 0.7rem;
  letter-spacing: 0.14em;
  color: var(--ink-muted, #5c665e);
}

.page-title {
  margin: 0.15rem 0 0;
  font-size: 1.65rem;
  line-height: 1.15;
}

.refresh-btn {
  min-height: 40px;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  background: rgba(255, 255, 255, 0.75);
  color: var(--ink-dark, #1e2420);
  font-size: 0.85rem;
  cursor: pointer;
}

.composer-card {
  padding: 0.85rem;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.84);
  border: 1px solid rgba(30, 36, 32, 0.1);
  box-shadow: 0 8px 22px rgba(30, 36, 32, 0.06);
  margin-bottom: 0.9rem;
}

.composer-modes {
  display: flex;
  gap: 0.45rem;
  margin-bottom: 0.65rem;
}

.mode-chip {
  min-height: 34px;
  padding: 0 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  background: var(--paper-cream, #f3efe6);
  color: var(--ink-dark, #1e2420);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.mode-chip.active {
  background: var(--botanical-emerald, #2d5a43);
  color: #f3efe6;
  border-color: var(--botanical-emerald, #2d5a43);
}

.composer-row {
  display: flex;
  gap: 0.5rem;
}

.composer-input {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  background: #fff;
  color: var(--ink-dark, #1e2420);
  font-size: 0.94rem;
}

.add-btn {
  min-height: 44px;
  padding: 0 1.05rem;
  border-radius: 12px;
  border: none;
  background: var(--sunlight-gold, #e5b96b);
  color: #1e2420;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
}

.add-btn:disabled {
  opacity: 0.45;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}

.filter-pills {
  display: flex;
  gap: 0.4rem;
}

.filter-pill {
  min-height: 36px;
  padding: 0 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  background: var(--paper-aged, #e6dfd1);
  color: var(--ink-dark, #1e2420);
  font-size: 0.83rem;
  font-weight: 500;
  cursor: pointer;
}

.filter-pill.active {
  background: var(--ink-dark, #1e2420);
  color: #f3efe6;
  border-color: var(--ink-dark, #1e2420);
}

.toggle-completed {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.82rem;
  color: var(--ink-muted, #5c665e);
  cursor: pointer;
}

.error-banner {
  margin: 0 0 0.85rem;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  background: rgba(180, 48, 48, 0.1);
  color: #8c2323;
  font-size: 0.88rem;
}

.empty-card {
  padding: 2.2rem 1rem;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(30, 36, 32, 0.08);
  text-align: center;
}

.empty-title {
  margin: 0;
  font-weight: 600;
}

.empty-sub {
  margin: 0.4rem 0 0;
  font-size: 0.85rem;
  color: var(--ink-muted, #5c665e);
}

.todo-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.todo-item {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.75rem 0.8rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.84);
  border: 1px solid rgba(30, 36, 32, 0.09);
}

.todo-item.completed {
  opacity: 0.64;
}

.check-btn {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border: none;
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
}

.check-box {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 2px solid rgba(30, 36, 32, 0.3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.85rem;
  font-weight: 700;
  background: #fff;
}

.check-box.checked {
  background: var(--botanical-emerald, #2d5a43);
  border-color: var(--botanical-emerald, #2d5a43);
  color: #f3efe6;
}

.todo-body {
  flex: 1;
  min-width: 0;
  cursor: pointer;
  padding-top: 0.25rem;
}

.todo-text {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.45;
  word-break: break-word;
}

.todo-item.completed .todo-text {
  text-decoration: line-through;
}

.todo-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.4rem;
}

.cat-badge {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
}

.cat-badge.todo {
  background: rgba(45, 90, 67, 0.14);
  color: var(--botanical-emerald, #2d5a43);
}

.cat-badge.idea {
  background: rgba(229, 185, 107, 0.32);
  color: #6b4e13;
}

.date-label {
  font-size: 0.74rem;
  color: var(--ink-muted, #5c665e);
}

.item-actions {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  flex-shrink: 0;
}

.mini-btn {
  min-height: 30px;
  padding: 0 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  background: var(--paper-cream, #f3efe6);
  color: var(--ink-dark, #1e2420);
  font-size: 0.74rem;
  cursor: pointer;
}

.mini-btn.danger {
  color: #8f2a24;
  background: #f9ecea;
  border-color: rgba(143, 42, 36, 0.18);
}
</style>
