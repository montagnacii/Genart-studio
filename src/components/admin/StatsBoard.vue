<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { useAuth } from '@/composables/useAuth'

type Overview = {
  total_posts: number
  distinct_tags: number
  tags_for_20pct: number
  tags_for_50pct: number
  tags_for_80pct: number
  top_tag: string
  top_count: number
  computed_at: string
}

type TagRow = {
  tag: string
  post_count: number
  share: number
  cum_share: number
  rank: number
  dimension: string | null
  slot: string | null
}

type PairRow = {
  tag_a: string
  tag_b: string
  pair_count: number
  lift: number
  median_fav_count: number
}

type Point = { tag: string; post_count: number; median_fav_count: number }

const { token } = useAuth()
const notice = ref('')
const overview = ref<Overview | null>(null)
const dimensions = ref<{ source: string; dimension: string; tags: number }[]>([])
const dimension = ref('')
const query = ref('')
const tags = ref<TagRow[]>([])
const tagTotal = ref(0)
const pairs = ref<PairRow[]>([])
const selected = ref('')
const detail = ref('')
const curveEl = ref<HTMLElement | null>(null)
const histEl = ref<HTMLElement | null>(null)
const scatterEl = ref<HTMLElement | null>(null)
const graphEl = ref<HTMLElement | null>(null)
const charts: echarts.ECharts[] = []

const dimensionOptions = computed(() => {
  const names = new Set(dimensions.value.map((item) => item.dimension))
  return [...names]
})

onMounted(async () => {
  await loadOverview()
  if (!overview.value) {
    return
  }
  await Promise.all([loadDimensions(), loadTags(), loadPairs(), drawCurve(), drawHistogram(), drawScatter()])
})

onBeforeUnmount(() => {
  for (const chart of charts) {
    chart.dispose()
  }
})

watch(selected, () => {
  void drawGraph()
})

function headers(): HeadersInit {
  return token.value ? { Authorization: `Bearer ${token.value}` } : {}
}

async function readData<T>(path: string): Promise<T | null> {
  const response = await fetch(path, { headers: headers() })
  const payload = await response.json().catch(() => null) as { success?: boolean; message?: string; data?: T } | null
  if (!response.ok || !payload?.success || payload.data == null) {
    notice.value = payload?.message || `請求失敗（${response.status}）`
    return null
  }
  notice.value = ''
  return payload.data
}

async function loadOverview() {
  overview.value = await readData<Overview>('/api/admin/stats/overview')
}

async function loadDimensions() {
  dimensions.value = await readData('/api/admin/stats/dimensions') ?? []
}

async function loadTags() {
  const params = new URLSearchParams({ limit: '50', sort: 'post_count' })
  if (dimension.value) {
    params.set('dimension', dimension.value)
  }
  if (query.value.trim()) {
    params.set('q', query.value.trim())
  }
  const page = await readData<{ total: number; items: TagRow[] }>(`/api/admin/stats/tags?${params}`)
  tags.value = page?.items ?? []
  tagTotal.value = page?.total ?? 0
}

async function loadPairs() {
  const params = new URLSearchParams({ limit: '20', sort: 'lift', minLift: '1', minPairCount: '50' })
  if (dimension.value) {
    params.set('dimension', dimension.value)
  }
  const page = await readData<{ items: PairRow[] }>(`/api/admin/stats/pairs?${params}`)
  pairs.value = page?.items ?? []
}

async function choose(tag: string) {
  selected.value = tag
  const row = await readData<{
    post_count: number
    rank: number
    median_fav_count: number | null
    dimension: string | null
  }>(`/api/admin/stats/tags/${encodeURIComponent(tag)}`)
  if (!row) {
    detail.value = ''
    return
  }
  const fav = row.median_fav_count == null ? '—' : formatNumber(row.median_fav_count)
  detail.value = `${tag}　排名 ${formatNumber(row.rank)}　出現 ${formatNumber(row.post_count)} 次　收藏中位數 ${fav}　${row.dimension || '未分類'}`
}

async function drawCurve() {
  const rows = await readData<{ rank: number; cum_share: number }[]>('/api/admin/stats/curve')
  if (!rows?.length) {
    return
  }
  await nextTick()
  const chart = mount(curveEl.value)
  if (!chart) {
    return
  }
  chart.setOption({
    textStyle: { color: '#f4f1ea' },
    grid: { left: 56, right: 24, top: 28, bottom: 40 },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'log', name: '排名', min: 1 },
    yAxis: { type: 'value', name: '累積占比', max: 1 },
    series: [{
      type: 'line',
      showSymbol: false,
      data: rows.map((item) => [item.rank, item.cum_share]),
      markLine: {
        symbol: 'none',
        data: [{ yAxis: 0.2 }, { yAxis: 0.5 }, { yAxis: 0.8 }],
        label: { formatter: ({ value }: { value: number }) => `${Math.round(value * 100)}%` },
      },
    }],
  })
}

async function drawHistogram() {
  const rows = await readData<{ bucket: number; tags: number }[]>('/api/admin/stats/histogram')
  if (!rows?.length) {
    return
  }
  await nextTick()
  const chart = mount(histEl.value)
  if (!chart) {
    return
  }
  chart.setOption({
    textStyle: { color: '#f4f1ea' },
    grid: { left: 64, right: 16, top: 24, bottom: 40 },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'log', name: '出現次數' },
    yAxis: { type: 'value', name: 'tag 數' },
    series: [{
      type: 'bar',
      data: rows.map((item) => [item.bucket, item.tags]),
    }],
  })
}

async function drawScatter() {
  const body = await readData<{
    items: Point[]
    post_count_median: number
    fav_median: number
    min_post_count: number
  }>('/api/admin/stats/popularity?minPostCount=100')
  if (!body) {
    return
  }
  await nextTick()
  const chart = mount(scatterEl.value)
  if (!chart) {
    return
  }
  chart.setOption({
    textStyle: { color: '#f4f1ea' },
    grid: { left: 64, right: 24, top: 24, bottom: 48 },
    tooltip: { trigger: 'item', formatter: (item: { data: Point }) => `${item.data.tag}<br/>出現 ${formatNumber(item.data.post_count)}<br/>收藏中位數 ${formatNumber(item.data.median_fav_count)}` },
    xAxis: { type: 'log', name: '出現次數', min: 100 },
    yAxis: { type: 'value', name: '收藏中位數' },
    series: [{
      type: 'scatter',
      data: body.items.map((item) => ({ value: [item.post_count, item.median_fav_count], ...item })),
      markLine: {
        symbol: 'none',
        data: [
          { xAxis: body.post_count_median },
          { yAxis: body.fav_median },
        ],
      },
    }],
  })
  chart.on('click', (event) => {
    const tag = (event.data as Point | undefined)?.tag
    if (tag) {
      void choose(tag)
    }
  })
}

async function drawGraph() {
  if (!selected.value) {
    return
  }
  const body = await readData<{ items: { tag: string; lift: number; pair_count: number }[] }>(
    `/api/admin/stats/tags/${encodeURIComponent(selected.value)}/cooccurrence?limit=10&sort=lift`,
  )
  await nextTick()
  const chart = mount(graphEl.value)
  if (!chart || !body) {
    return
  }
  const center = selected.value
  chart.setOption({
    textStyle: { color: '#f4f1ea' },
    series: [{
      type: 'graph',
      layout: 'force',
      roam: true,
      label: { show: true, color: '#f4f1ea' },
      force: { repulsion: 180, edgeLength: 90 },
      data: [
        { name: center, symbolSize: 46 },
        ...body.items.map((item) => ({ name: item.tag, symbolSize: 28 })),
      ],
      links: body.items.map((item) => ({
        source: center,
        target: item.tag,
        lineStyle: { width: Math.min(8, Math.max(1, item.lift)) },
      })),
    }],
  })
}

function mount(el: HTMLElement | null) {
  if (!el) {
    return null
  }
  const existing = echarts.getInstanceByDom(el)
  if (existing) {
    return existing
  }
  const chart = echarts.init(el, undefined, { renderer: 'canvas' })
  charts.push(chart)
  return chart
}

async function applyFilter() {
  await Promise.all([loadTags(), loadPairs()])
}

function formatNumber(value: number) {
  return Math.round(value).toLocaleString('en-US')
}

function formatShare(value: number) {
  return `${(value * 100).toFixed(2)}%`
}

function formatWhen(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString('zh-Hant')
}
</script>

<template>
  <section class="stats">
    <h2>提示詞統計</h2>
    <p v-if="notice" class="notice">{{ notice }}</p>
    <p v-else-if="!overview" class="section-copy">統計還沒算完。</p>
    <template v-else>
      <p class="section-copy">資料計算時間 {{ formatWhen(overview.computed_at) }}。只統計 general tag，評級預設 g 與 s。</p>
      <div class="cards">
        <article>
          <span>有效貼文</span>
          <strong>{{ formatNumber(overview.total_posts) }}</strong>
        </article>
        <article>
          <span>相異 tag</span>
          <strong>{{ formatNumber(overview.distinct_tags) }}</strong>
        </article>
        <article>
          <span>累積 20%</span>
          <strong>{{ formatNumber(overview.tags_for_20pct) }}</strong>
        </article>
        <article>
          <span>累積 50%</span>
          <strong>{{ formatNumber(overview.tags_for_50pct) }}</strong>
        </article>
        <article>
          <span>累積 80%</span>
          <strong>{{ formatNumber(overview.tags_for_80pct) }}</strong>
        </article>
      </div>
      <p class="section-copy">最高頻是 {{ overview.top_tag }}，{{ formatNumber(overview.top_count) }} 次。一半的 tag 只出現 3 次以內，80% 不超過 20 次，所以下面只列前 50 筆，其餘用搜尋。</p>
      <div ref="curveEl" class="chart"></div>
      <div ref="histEl" class="chart"></div>
      <div class="fields">
        <label>
          大分類
          <select v-model="dimension" @change="applyFilter">
            <option value="">全部</option>
            <option v-for="name in dimensionOptions" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <label>
          搜尋 tag
          <input v-model="query" type="search" @change="loadTags" />
        </label>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>排名</th>
              <th>tag</th>
              <th>出現次數</th>
              <th>占比</th>
              <th>累積占比</th>
              <th>分類</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in tags" :key="row.tag" :class="{ on: selected === row.tag }" @click="choose(row.tag)">
              <td>{{ formatNumber(row.rank) }}</td>
              <td>{{ row.tag }}</td>
              <td>{{ formatNumber(row.post_count) }}</td>
              <td>{{ formatShare(row.share) }}</td>
              <td>{{ formatShare(row.cum_share) }}</td>
              <td>{{ row.dimension || '未分類' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="section-copy">共 {{ formatNumber(tagTotal) }} 筆符合。散佈圖只畫出現至少 100 次的 tag，線是這群樣本的中位數。</p>
      <div ref="scatterEl" class="chart"></div>
      <h3>搭配組合</h3>
      <p class="section-copy">依 lift 排序，且 lift 大於 1、同時出現至少 50 次。次數很高但 lift 接近 1 的組合不會排在前面。大分類篩選時，組合裡任一個 tag 屬於該分類即可。</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>tag A</th>
              <th>tag B</th>
              <th>同時出現</th>
              <th>lift</th>
              <th>收藏中位數</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in pairs" :key="`${row.tag_a}:${row.tag_b}`" @click="choose(row.tag_a)">
              <td>{{ row.tag_a }}</td>
              <td>{{ row.tag_b }}</td>
              <td>{{ formatNumber(row.pair_count) }}</td>
              <td>{{ row.lift.toFixed(2) }}</td>
              <td>{{ formatNumber(row.median_fav_count) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="detail" class="section-copy">{{ detail }}</p>
      <div v-show="selected" ref="graphEl" class="chart"></div>
    </template>
  </section>
</template>

<style scoped>
.stats {
  margin-top: 3rem;
}

.stats h2,
.stats h3 {
  margin: 0 0 0.6rem;
}

.stats h3 {
  margin-top: 2rem;
  font-size: 1.2rem;
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
  gap: 0.8rem;
  margin: 1rem 0;
}

.cards article {
  display: grid;
  gap: 0.25rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--color-border);
}

.cards span {
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.cards strong {
  color: var(--color-heading);
  font-size: 1.35rem;
}

.chart {
  height: 320px;
  margin: 1rem 0;
}

.fields {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem;
  margin-top: 1rem;
}

label {
  display: grid;
  gap: 0.35rem;
  min-width: min(100%, 16rem);
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

select,
input {
  min-height: 2.75rem;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--color-border);
  background: #1c1c1c;
  color: var(--color-heading);
  font: inherit;
}

.table-wrap {
  max-height: 28rem;
  margin-top: 1rem;
  overflow: auto;
  border: 1px solid var(--color-border);
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  font-size: 0.92rem;
}

th {
  color: var(--color-text-muted);
  font-weight: 600;
}

tbody tr {
  cursor: pointer;
}

tbody tr.on,
tbody tr:hover {
  background: rgba(229, 185, 107, 0.12);
}

.notice {
  color: #e7b3a8;
}
</style>
