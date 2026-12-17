<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listJournal, saveJournal, type JournalEntry } from '@/api/journalApi'
import { useAuth } from '@/composables/useAuth'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

const { isLoggedIn, token, openLogin } = useAuth()

const today = startOfDay(new Date())
const cursor = ref(new Date(today.getFullYear(), today.getMonth(), 1))
const selected = ref(iso(today))
const entries = ref<Record<string, JournalEntry>>({})
const upcoming = ref<JournalEntry[]>([])
const draftDone = ref('')
const draftPlan = ref('')
const savedDone = ref('')
const savedPlan = ref('')
const loading = ref(false)
const saving = ref(false)
const notice = ref('')
const noticeOk = ref(false)

const dirty = computed(() => draftDone.value !== savedDone.value || draftPlan.value !== savedPlan.value)
const monthLabel = computed(() => `${cursor.value.getFullYear()}年${cursor.value.getMonth() + 1}月`)
const cells = computed(() => monthCells(cursor.value))
const selectedDate = computed(() => parseIso(selected.value))
const selectedLabel = computed(() => formatLong(selectedDate.value))

watch(token, (value) => {
  if (value) {
    void refresh()
  }
}, { immediate: true })

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function iso(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function parseIso(value: string) {
  const parts = value.split('-').map(Number)
  const year = parts[0] ?? 1970
  const month = parts[1] || 1
  const day = parts[2] || 1
  return new Date(year, month - 1, day)
}

function weekdayName(date: Date) {
  return WEEKDAYS[date.getDay()] ?? ''
}

function formatLong(date: Date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 星期${weekdayName(date)}`
}

function formatShort(date: Date) {
  return `${date.getMonth() + 1}月${date.getDate()}日 星期${weekdayName(date)}`
}

function monthCells(monthStart: Date) {
  const first = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1)
  const start = new Date(first)
  start.setDate(1 - first.getDay())
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return date
  })
}

function entryOf(date: string) {
  return entries.value[date]
}

function applyDraft(date: string) {
  const entry = entries.value[date]
  draftDone.value = entry?.done ?? ''
  draftPlan.value = entry?.plan ?? ''
  savedDone.value = draftDone.value
  savedPlan.value = draftPlan.value
}

async function refresh() {
  if (!token.value) {
    return
  }
  loading.value = true
  notice.value = ''
  try {
    const grid = cells.value
    const start = grid[0]
    const end = grid[grid.length - 1]
    if (!start || !end) {
      return
    }
    const from = iso(start)
    const to = iso(end)
    const tomorrow = new Date(today)
    tomorrow.setDate(today.getDate() + 1)
    const horizon = new Date(today)
    horizon.setDate(today.getDate() + 180)
    const [monthRows, planRows] = await Promise.all([
      listJournal(token.value, from, to),
      listJournal(token.value, iso(tomorrow), iso(horizon)),
    ])
    const next: Record<string, JournalEntry> = {}
    for (const row of monthRows) {
      next[row.date] = row
    }
    entries.value = next
    upcoming.value = planRows.filter((row) => row.plan.trim())
    applyDraft(selected.value)
  } catch (error) {
    noticeOk.value = false
    notice.value = error instanceof Error ? error.message : '讀不到記事'
  } finally {
    loading.value = false
  }
}

async function persist() {
  if (!token.value || saving.value) {
    return false
  }
  saving.value = true
  notice.value = ''
  try {
    const saved = await saveJournal(token.value, selected.value, {
      done: draftDone.value,
      plan: draftPlan.value,
    })
    const next = { ...entries.value }
    if (!saved.done && !saved.plan) {
      delete next[saved.date]
    } else {
      next[saved.date] = saved
    }
    entries.value = next
    savedDone.value = saved.done
    savedPlan.value = saved.plan
    draftDone.value = saved.done
    draftPlan.value = saved.plan
    const tomorrow = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))
    if (saved.date >= tomorrow) {
      upcoming.value = upcoming.value.filter((row) => row.date !== saved.date)
      if (saved.plan) {
        upcoming.value = [...upcoming.value, saved].sort((a, b) => a.date.localeCompare(b.date))
      }
    }
    noticeOk.value = true
    notice.value = saved.done || saved.plan ? '已記下。' : '這一天的紀錄已清掉。'
    return true
  } catch (error) {
    noticeOk.value = false
    notice.value = error instanceof Error ? error.message : '儲存失敗'
    return false
  } finally {
    saving.value = false
  }
}

async function choose(date: Date) {
  const key = iso(date)
  if (key === selected.value) {
    return
  }
  if (dirty.value) {
    const ok = await persist()
    if (!ok) {
      return
    }
  }
  selected.value = key
  if (date.getMonth() !== cursor.value.getMonth() || date.getFullYear() !== cursor.value.getFullYear()) {
    cursor.value = new Date(date.getFullYear(), date.getMonth(), 1)
    await refresh()
    return
  }
  applyDraft(key)
  notice.value = ''
}

async function shiftMonth(offset: number) {
  if (dirty.value) {
    const ok = await persist()
    if (!ok) {
      return
    }
  }
  cursor.value = new Date(cursor.value.getFullYear(), cursor.value.getMonth() + offset, 1)
  await refresh()
}

async function goToday() {
  await choose(today)
  if (cursor.value.getMonth() !== today.getMonth() || cursor.value.getFullYear() !== today.getFullYear()) {
    cursor.value = new Date(today.getFullYear(), today.getMonth(), 1)
    await refresh()
  }
}

function dayClass(date: Date) {
  const key = iso(date)
  return {
    outside: date.getMonth() !== cursor.value.getMonth(),
    today: key === iso(today),
    selected: key === selected.value,
  }
}
</script>

<template>
  <article class="page-width notebook">
    <p class="section-kicker">Notes</p>
    <h1 class="section-title">記事本</h1>
    <p class="section-copy">選一個日期，記下這天做了什麼，或寫下之後的計畫。紀錄只存在目前這個帳號。</p>

    <div v-if="!isLoggedIn" class="gate">
      <p>請先登入，才能記下每天的內容。</p>
      <button class="button" type="button" @click="openLogin">登入</button>
    </div>

    <template v-else>
      <div class="layout">
        <section class="calendar" aria-label="日曆">
          <div class="month-bar">
            <button type="button" aria-label="上個月" @click="shiftMonth(-1)">‹</button>
            <strong>{{ monthLabel }}</strong>
            <button type="button" aria-label="下個月" @click="shiftMonth(1)">›</button>
            <button class="today" type="button" @click="goToday">今天</button>
          </div>
          <div class="weekdays">
            <span v-for="name in WEEKDAYS" :key="name">{{ name }}</span>
          </div>
          <div class="days">
            <button
              v-for="date in cells"
              :key="iso(date)"
              type="button"
              class="day"
              :class="dayClass(date)"
              :aria-pressed="iso(date) === selected"
              :aria-label="formatLong(date)"
              @click="choose(date)"
            >
              <span>{{ date.getDate() }}</span>
              <span class="marks" aria-hidden="true">
                <i v-if="entryOf(iso(date))?.done" class="mark done" />
                <i v-if="entryOf(iso(date))?.plan" class="mark plan" />
              </span>
            </button>
          </div>
          <p class="legend"><i class="mark done" /> 做了什麼　<i class="mark plan" /> 計畫</p>
        </section>

        <section class="editor">
          <h2>{{ selectedLabel }}</h2>
          <label>
            這天做了什麼
            <textarea v-model="draftDone" maxlength="8000" placeholder="今天完成的事" />
          </label>
          <label>
            這天的計畫
            <textarea v-model="draftPlan" maxlength="8000" placeholder="打算在這天做的事" />
          </label>
          <div class="editor-actions">
            <button class="button" type="button" :disabled="!dirty || saving" @click="persist">
              {{ saving ? '儲存中…' : '儲存' }}
            </button>
            <p v-if="notice" class="notice" :class="{ ok: noticeOk }" role="status">{{ notice }}</p>
          </div>
        </section>
      </div>

      <section class="upcoming">
        <h2>之後的計畫</h2>
        <p v-if="loading" class="quiet">讀取中…</p>
        <p v-else-if="!upcoming.length" class="quiet">還沒有之後的計畫。在未來的日期寫下計畫，就會列在這裡。</p>
        <ul v-else>
          <li v-for="item in upcoming" :key="item.date">
            <button type="button" @click="choose(parseIso(item.date))">
              <strong>{{ formatShort(parseIso(item.date)) }}</strong>
              <span>{{ item.plan }}</span>
            </button>
          </li>
        </ul>
      </section>
    </template>
  </article>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: minmax(18rem, 24rem) minmax(0, 1fr);
  gap: 1.5rem;
  margin-top: 1.75rem;
  align-items: start;
}

.calendar,
.editor,
.upcoming,
.gate {
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.calendar,
.editor {
  padding: 1rem;
}

.month-bar {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.month-bar strong {
  flex: 1;
  color: var(--color-heading);
  font-size: 1.15rem;
  font-weight: 500;
  text-align: center;
}

.month-bar button,
.day {
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
}

.month-bar button {
  width: 2.2rem;
  height: 2.2rem;
}

.month-bar .today {
  width: auto;
  padding: 0 0.75rem;
  font-size: 0.85rem;
}

.weekdays,
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
}

.weekdays {
  margin-top: 0.85rem;
  color: var(--color-text-muted);
  font-size: 0.8rem;
  text-align: center;
}

.days {
  margin-top: 0.35rem;
  gap: 0.25rem;
}

.day {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 0.2rem;
  min-height: 3.1rem;
  padding: 0.25rem 0;
}

.day.outside {
  color: var(--color-text-muted);
}

.day.today {
  border-color: var(--color-accent);
}

.day.selected {
  background: rgba(196, 146, 74, 0.22);
}

.marks {
  display: flex;
  gap: 0.2rem;
  min-height: 0.45rem;
}

.mark {
  display: inline-block;
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
}

.mark.done {
  background: var(--color-accent);
}

.mark.plan {
  border: 1px solid var(--color-accent);
}

.legend {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.85rem 0 0;
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.editor h2,
.upcoming h2 {
  margin: 0 0 0.9rem;
  font-size: 1.25rem;
}

.editor label {
  display: grid;
  gap: 0.4rem;
  margin-top: 0.85rem;
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

textarea {
  width: 100%;
  min-height: 8rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  background: #1c1c1c;
  color: var(--color-heading);
  font: inherit;
  resize: vertical;
}

.editor-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.8rem;
  margin-top: 1rem;
}

.notice {
  margin: 0;
  color: #e7b3a8;
}

.notice.ok {
  color: #c8d7c4;
}

button:disabled {
  opacity: 0.45;
}

.upcoming {
  margin-top: 1.5rem;
  padding: 1rem 1.1rem 0.4rem;
}

.quiet {
  color: var(--color-text-muted);
}

.upcoming ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.upcoming li + li {
  border-top: 1px solid var(--color-border);
}

.upcoming button {
  display: grid;
  gap: 0.25rem;
  width: 100%;
  padding: 0.75rem 0;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  text-align: left;
}

.upcoming button span {
  color: var(--color-text);
  white-space: pre-wrap;
}

.gate {
  display: grid;
  gap: 0.85rem;
  max-width: 32rem;
  margin-top: 1.5rem;
  padding: 1rem;
}

@media (max-width: 800px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
