<script setup lang="ts">
import { computed, ref } from 'vue'
import { saveHallLight } from '@/api/hallLightApi'
import { useAuth } from '@/composables/useAuth'
import { useHallLight } from '@/composables/useHallLight'
import {
  factoryDocument,
  formatClock,
  migrateDocument,
  parseClock,
  wrapUnit,
  type HallDocument,
  type HallKeyframe,
  type Rgb,
} from '@/lighting/hallLightModel'

const auth = useAuth()
const hall = useHallLight()
const open = ref(false)
const message = ref('')
const selected = ref(0)
const fileRef = ref<HTMLInputElement | null>(null)

const views = [
  ['最終', 0],
  ['原圖', 1],
  ['窗光', 2],
  ['燈光', 3],
  ['日照斑', 4],
  ['照度', 5],
  ['法線', 6],
  ['反照率', 7],
  ['植被', 8],
  ['細節', 9],
] as const

const frames = computed(() => hall.document.keyframes)
const frame = computed(() => frames.value[selected.value] ?? frames.value[0])

function note(text: string) {
  message.value = text
}

function touch() {
  hall.setDocument({ ...hall.document, keyframes: frames.value.slice() })
}

function choose(index: number) {
  selected.value = index
  const next = frames.value[index]
  if (next) {
    hall.setTime(next.t)
  }
}

function updateClock(value: string) {
  const current = frame.value
  if (!current) {
    return
  }
  const minutes = parseClock(value)
  if (minutes === null) {
    note('時刻要寫成 06:40')
    return
  }
  const t = minutes / 1440
  if (frames.value.some((item) => item !== current && Math.abs(item.t - t) < 0.0005)) {
    note('這個時刻已經有一幀')
    return
  }
  current.clock = formatClock(minutes)
  current.t = t
  frames.value.sort((a, b) => a.t - b.t)
  selected.value = Math.max(0, frames.value.indexOf(current))
  touch()
  hall.setTime(t)
}

function addFrame() {
  const source = frame.value
  if (!source) {
    return
  }
  const created: HallKeyframe = {
    ...source,
    name: '新的時刻',
    desc: source.desc,
    t: wrapUnit(hall.time + 0.02),
    amb: [...source.amb],
    sun: [...source.sun],
    win: [...source.win],
    haze: [...source.haze],
  }
  created.clock = formatClock(created.t * 1440)
  frames.value.push(created)
  frames.value.sort((a, b) => a.t - b.t)
  selected.value = Math.max(0, frames.value.indexOf(created))
  touch()
}

function removeFrame() {
  if (frames.value.length <= 2) {
    note('至少留下兩個關鍵幀')
    return
  }
  frames.value.splice(selected.value, 1)
  selected.value = Math.min(selected.value, frames.value.length - 1)
  touch()
}

async function persist() {
  const token = auth.token.value
  if (!token) {
    note('請先登入後台')
    return
  }
  try {
    const saved = migrateDocument(await saveHallLight(token, hall.document as HallDocument))
    hall.setDocument(saved)
    note('已寫入館廳光影')
  } catch (error) {
    note(error instanceof Error ? error.message : '儲存失敗')
  }
}

function exportJson() {
  const blob = new Blob([JSON.stringify(hall.document, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'hall-light.json'
  link.click()
  URL.revokeObjectURL(url)
  note('已匯出 JSON')
}

async function importJson(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !input.files?.[0]) {
    return
  }
  try {
    const parsed = JSON.parse(await input.files[0].text()) as unknown
    hall.setDocument(migrateDocument(parsed), false)
    selected.value = 0
    note('已匯入。按存檔才會寫進後台。')
  } catch (error) {
    note(error instanceof Error ? error.message : '這份 JSON 讀不了')
  } finally {
    input.value = ''
  }
}

async function resetFactory() {
  hall.setDocument(factoryDocument(), false)
  selected.value = frames.value.findIndex((item) => item.name === '白天')
  if (selected.value < 0) {
    selected.value = 0
  }
  await persist()
}

function setRgb(target: Rgb, index: number, raw: string) {
  const value = Number(raw)
  if (Number.isFinite(value)) {
    target[index] = value
  }
}
</script>

<template>
  <button class="latch" type="button" @click="open = !open">光影</button>
  <aside v-if="open" class="panel">
    <header>
      <strong>館廳光影</strong>
      <button type="button" @click="open = false">關閉</button>
    </header>
    <p v-if="message" class="note">{{ message }}</p>
    <label class="row"><input v-model="hall.document.followLocalTime" type="checkbox" /> 依訪客本地時間</label>
    <div class="views">
      <button
        v-for="[label, mode] in views"
        :key="label"
        type="button"
        :class="{ on: hall.document.global.view === mode }"
        @click="hall.document.global.view = mode"
      >{{ label }}</button>
    </div>
    <div class="tabs">
      <button
        v-for="(item, index) in frames"
        :key="`${item.clock}-${index}`"
        type="button"
        :class="{ on: index === selected }"
        @click="choose(index)"
      >{{ item.clock }} {{ item.name }}</button>
    </div>
    <div v-if="frame" class="block">
      <label>名稱 <input v-model="frame.name" type="text" /></label>
      <label>說明 <input v-model="frame.desc" type="text" /></label>
      <label>時刻 <input :value="frame.clock" type="text" @change="updateClock(($event.target as HTMLInputElement).value)" /></label>
      <label>太陽 <input v-model.number="frame.sunI" type="range" min="0" max="1.6" step="0.01" /></label>
      <label>方位 <input v-model.number="frame.az" type="range" min="-1.6" max="1.6" step="0.01" /></label>
      <label>仰角 <input v-model.number="frame.el" type="range" min="-0.2" max="1.4" step="0.01" /></label>
      <label>窗光 <input v-model.number="frame.winI" type="range" min="0" max="1.6" step="0.01" /></label>
      <label>燈光 <input v-model.number="frame.lamp" type="range" min="0" max="2.4" step="0.01" /></label>
      <label>曝光 <input v-model.number="frame.exp" type="range" min="0.6" max="1.4" step="0.01" /></label>
      <label>飽和 <input v-model.number="frame.sat" type="range" min="0.4" max="1.4" step="0.01" /></label>
      <label>光束 <input v-model.number="frame.shaft" type="range" min="0" max="1" step="0.01" /></label>
      <label>日照斑 <input v-model.number="frame.patch" type="range" min="0" max="1" step="0.01" /></label>
      <label>霧感 <input v-model.number="frame.hazeI" type="range" min="0" max="0.4" step="0.01" /></label>
      <p class="rgb">環境
        <input v-for="channel in 3" :key="`amb-${channel}`" :value="frame.amb[channel - 1]" type="number" min="0" max="1" step="0.01" @input="setRgb(frame.amb, channel - 1, ($event.target as HTMLInputElement).value)" />
      </p>
      <p class="rgb">太陽色
        <input v-for="channel in 3" :key="`sun-${channel}`" :value="frame.sun[channel - 1]" type="number" min="0" max="1.2" step="0.01" @input="setRgb(frame.sun, channel - 1, ($event.target as HTMLInputElement).value)" />
      </p>
      <p class="rgb">窗色
        <input v-for="channel in 3" :key="`win-${channel}`" :value="frame.win[channel - 1]" type="number" min="0" max="1.2" step="0.01" @input="setRgb(frame.win, channel - 1, ($event.target as HTMLInputElement).value)" />
      </p>
      <p class="rgb">霧色
        <input v-for="channel in 3" :key="`haze-${channel}`" :value="frame.haze[channel - 1]" type="number" min="0" max="1" step="0.01" @input="setRgb(frame.haze, channel - 1, ($event.target as HTMLInputElement).value)" />
      </p>
      <div class="actions">
        <button type="button" @click="addFrame">新增幀</button>
        <button type="button" @click="removeFrame">刪除幀</button>
      </div>
    </div>
    <div class="block">
      <p>全域</p>
      <label>去光 <input v-model.number="hall.document.global.delightGain" type="range" min="0.2" max="1.2" step="0.01" /></label>
      <label>柔光 <input v-model.number="hall.document.global.delightFloor" type="range" min="0.05" max="0.6" step="0.01" /></label>
      <label>法線 <input v-model.number="hall.document.global.normalK" type="range" min="0" max="2" step="0.01" /></label>
      <label>燈暈 <input v-model.number="hall.document.global.haloK" type="range" min="0" max="6" step="0.01" /></label>
      <label>發光 <input v-model.number="hall.document.global.lampEm" type="range" min="0" max="3" step="0.01" /></label>
      <label>地板高光 <input v-model.number="hall.document.global.specK" type="range" min="0" max="1" step="0.01" /></label>
      <label>暗角 <input v-model.number="hall.document.global.vig" type="range" min="0" max="0.6" step="0.01" /></label>
      <p class="rgb">燈色
        <input v-for="channel in 3" :key="`lamp-${channel}`" :value="hall.document.global.lampCol[channel - 1]" type="number" min="0" max="1.2" step="0.01" @input="setRgb(hall.document.global.lampCol, channel - 1, ($event.target as HTMLInputElement).value)" />
      </p>
    </div>
    <div class="block">
      <p>相機</p>
      <label>回窗 yaw <input v-model.number="hall.document.camera.home.yaw" type="range" min="-3.14" max="3.14" step="0.01" @input="hall.setDocument(hall.document)" /></label>
      <label>回窗 pitch <input v-model.number="hall.document.camera.home.pitch" type="range" min="-1" max="1" step="0.01" @input="hall.setDocument(hall.document)" /></label>
      <label>緩轉 <input v-model.number="hall.document.camera.spinSpeed" type="range" min="0" max="0.2" step="0.001" @input="hall.setDocument(hall.document)" /></label>
      <label>拖曳 <input v-model.number="hall.document.camera.dragK" type="range" min="0.4" max="3" step="0.01" @input="hall.setDocument(hall.document)" /></label>
      <label>慣性 <input v-model.number="hall.document.camera.damping" type="range" min="1" max="16" step="0.1" @input="hall.setDocument(hall.document)" /></label>
      <label>視野下限 <input v-model.number="hall.document.camera.fovMin" type="range" min="0.4" max="1.2" step="0.01" @input="hall.setDocument(hall.document)" /></label>
      <label>視野上限 <input v-model.number="hall.document.camera.fovMax" type="range" min="1.2" max="2.2" step="0.01" @input="hall.setDocument(hall.document)" /></label>
      <label>轉場秒 <input v-model.number="hall.document.camera.transDur" type="range" min="0.2" max="4" step="0.1" @input="hall.setDocument(hall.document)" /></label>
    </div>
    <div class="actions">
      <button type="button" @click="persist">存檔</button>
      <button type="button" @click="exportJson">匯出</button>
      <button type="button" @click="fileRef?.click()">匯入</button>
      <button type="button" @click="resetFactory">重置</button>
      <input ref="fileRef" class="file" type="file" accept="application/json" @change="importJson" />
    </div>
  </aside>
</template>

<style scoped>
.latch, .panel button, .panel input[type="text"], .panel input[type="number"] {
  font: 12px/1.4 "Noto Sans TC", sans-serif;
}
.latch {
  position: absolute;
  top: 4.6rem;
  right: 1rem;
  z-index: 40;
  border: 1px solid rgba(229, 185, 107, 0.5);
  border-radius: 999px;
  padding: 0.35rem 0.7rem;
  background: rgba(20, 16, 12, 0.78);
  color: #f3e7d3;
  cursor: pointer;
}
.panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 41;
  width: min(22rem, 100vw);
  overflow: auto;
  padding: 0.8rem 0.9rem 2rem;
  background: #14120f;
  color: #eadcc6;
  box-shadow: -16px 0 40px rgba(0, 0, 0, 0.35);
}
header, .actions, .tabs, .views { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
header { justify-content: space-between; }
.note { color: #e7c27a; }
.block { margin-top: 0.8rem; }
label, .rgb { display: grid; grid-template-columns: 4.2rem 1fr; gap: 0.4rem; align-items: center; margin: 0.28rem 0; }
.rgb { grid-template-columns: 4.2rem repeat(3, 1fr); }
input[type="range"] { width: 100%; }
button.on { background: #e7c27a; color: #2a1c0e; }
.file { display: none; }
</style>
