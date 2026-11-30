<script setup lang="ts">
import { hasEmbeddedPrompt, type CatalogWork } from '@/data/demoCatalog'
import '@/assets/folioPrint.css'

const props = withDefaults(
  defineProps<{
    works?: CatalogWork[]
  }>(),
  { works: () => [] },
)

function paramEntries(work: CatalogWork) {
  return Object.entries(work.parameters ?? {}).filter(([, value]) => value !== '' && value != null)
}
</script>

<template>
  <template v-if="props.works.length">
    <article class="folio-page folio-paper folio-intro">
      <div class="inner title-page">
        <p class="running">THE GREENHOUSE ALMANAC</p>
        <h2>溫室圖鑑</h2>
        <p class="subtitle">A plate book of stills kept in the overgrown library.</p>
        <div class="ornament" aria-hidden="true"></div>
        <p class="imprint">
          本冊先列導讀，再依檔名順序展開作品。左頁為原圖，右頁為嵌入參數；翻頁不重新解析檔案。
        </p>
        <p class="note">
          資料來源：PNG 內嵌提示詞（A1111 / ComfyUI / Midjourney 等）。若檔案未經寫入，右頁會標示「無嵌入參數」。
        </p>
        <p class="folio-num">i</p>
      </div>
    </article>

    <template v-for="(work, workIndex) in props.works" :key="work.file_name">
      <article class="folio-page folio-paper folio-plate">
        <div class="inner">
          <p class="running">PLATE · {{ String(workIndex + 1).padStart(2, '0') }}</p>
          <figure class="plate-live">
            <img class="work-plate" :src="work.imageUrl" :alt="work.file_name" />
          </figure>
          <p class="plate-caption">{{ work.file_name }}</p>
          <p class="folio-num">{{ workIndex * 2 + 1 }}</p>
        </div>
      </article>

      <article class="folio-page folio-paper folio-analysis">
        <div class="inner">
          <p class="running">PARAMETERS · {{ String(workIndex + 1).padStart(2, '0') }}</p>
          <p v-if="work.error" class="error-note">{{ work.error }}</p>
          <p v-if="!hasEmbeddedPrompt(work)" class="empty-note">無嵌入參數</p>
          <section v-if="work.source" class="field-block">
            <p class="field-label">source</p>
            <p class="field-value">{{ work.source }}</p>
          </section>
          <section v-if="work.positive" class="field-block">
            <p class="field-label">positive</p>
            <p class="field-value">{{ work.positive }}</p>
          </section>
          <section v-if="work.negative" class="field-block">
            <p class="field-label">negative</p>
            <p class="field-value">{{ work.negative }}</p>
          </section>
          <section v-if="paramEntries(work).length" class="field-block">
            <p class="field-label">parameters</p>
            <dl class="param-list">
              <div v-for="[key, value] in paramEntries(work)" :key="key" class="param-row">
                <dt>{{ key }}</dt>
                <dd>{{ value }}</dd>
              </div>
            </dl>
          </section>
          <p class="folio-num">{{ workIndex * 2 + 2 }}</p>
        </div>
      </article>
    </template>
  </template>

  <template v-else>
    <article class="folio-page folio-paper">
      <div class="inner">
        <div class="bookplate">
          <p class="latin">Ex libris</p>
          <p class="owner">溫室圖書館</p>
          <p class="owner-en">The Overgrown Library</p>
          <p class="shelfmark">Shelf · Seasonal · 典藏</p>
        </div>
        <p class="folio-num">i</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner title-page">
        <p class="running">THE GREENHOUSE ALMANAC</p>
        <h2>依節氣裝訂的短篇</h2>
        <p class="subtitle">A short volume stitched to the year of the glasshouse.</p>
        <div class="ornament" aria-hidden="true"></div>
        <p class="imprint">
          溫室印坊<br>
          Greenhouse Press
        </p>
        <p class="folio-num">iii</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">CONTENTS · 目錄</p>
        <ol class="contents">
          <li><span>前言 Preface</span><span>v</span></li>
          <li><span>春分 Equinox</span><span>1</span></li>
          <li><span>夏至 Solstice</span><span>3</span></li>
          <li><span>秋分 Harvest</span><span>5</span></li>
          <li><span>冬藏 Dormancy</span><span>7</span></li>
          <li><span>刊記 Colophon</span><span>9</span></li>
        </ol>
        <p class="note">銅版圖尚未鐫入。本冊先以線框留空。</p>
        <p class="folio-num">iv</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">PREFACE · 前言</p>
        <p class="drop">
          This pamphlet is not a catalogue. It gathers seasons as they fall on the oak tables: dust,
          pollen, and the hour when the rose window turns the aisles gold.
        </p>
        <p>
          館廳不以螢光翻頁。紙有厚度，字有油墨，圖版尚在雕刻師案上。以下各葉先以排版立定，待圖至而補。
        </p>
        <p class="folio-num">v</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">PLATE I · 春分</p>
        <figure class="plate">
          <div class="plate-frame">
            <span class="plate-mark">PLATE I</span>
            <span class="plate-caption">Equinox fern · 待鐫銅版</span>
          </div>
        </figure>
        <p class="folio-num">1</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">EQUINOX · 春分</p>
        <p>
          The first heat is not heat. It is a thinning of the glass, a smell of wet oak, and the ferns
          leaning toward a door that has not yet opened.
        </p>
        <p>春分那週，書架最上層仍是冬天留下的冷。管理員只在頁邊寫一句：光回來了，先別急著開窗。</p>
        <p class="folio-num">2</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">PLATE II · 夏至</p>
        <figure class="plate">
          <div class="plate-frame">
            <span class="plate-mark">PLATE II</span>
            <span class="plate-caption">Solstice dust · 待鐫銅版</span>
          </div>
        </figure>
        <p class="folio-num">3</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">SOLSTICE · 夏至</p>
        <p>
          At noon the roof becomes a second sun. Motes hang so still they might be printed. One reads
          slowly, because the paper itself is warm.
        </p>
        <p>夏至不延長工作。館規寫著：過熱則闔書。藤蔓在鐵梁上休息，像它們也懂油墨會化。</p>
        <p class="folio-num">4</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">PLATE III · 秋分</p>
        <figure class="plate">
          <div class="plate-frame">
            <span class="plate-mark">PLATE III</span>
            <span class="plate-caption">Harvest aisle · 待鐫銅版</span>
          </div>
        </figure>
        <p class="folio-num">5</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">HARVEST · 秋分</p>
        <p>
          Leaves come in on the coats of visitors. They are pressed between unused sheets and labelled
          with the hour, not the name of the tree.
        </p>
        <p>秋分的典藏最短：三頁正文、一頁空框。空框留給尚未畫完的走廊。</p>
        <p class="folio-num">6</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner">
        <p class="running">DORMANCY · 冬藏</p>
        <figure class="plate plate-small">
          <div class="plate-frame">
            <span class="plate-mark">PLATE IV</span>
            <span class="plate-caption">Night glass · 待鐫銅版</span>
          </div>
        </figure>
        <p>
          Winter is the season of hard covers. The hall keeps its brown, the paper keeps its cream, and
          nothing in the book is asked to glow.
        </p>
        <p class="folio-num">7</p>
      </div>
    </article>
    <article class="folio-page folio-paper">
      <div class="inner colophon">
        <p class="running">COLOPHON · 刊記</p>
        <p>本冊以襯線活字試排。封面作深棕皮革，內文作老化米色。插圖從缺，故留線框。</p>
        <p>
          Set in Cormorant Garamond and Noto Serif TC. No lantern, no rune, no progress bar. The volume
          closes as a book closes.
        </p>
        <p class="fin">FINIS</p>
        <p class="folio-num">9</p>
      </div>
    </article>
  </template>
</template>
