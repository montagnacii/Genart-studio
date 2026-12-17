const BUTTON_CLASS = 'text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer'
const COPY_CLASS = 'text-xs font-medium px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all flex items-center gap-1.5 cursor-pointer'
const OUTPUT_CLASS = 'w-full bg-slate-950/90 text-slate-100 placeholder-slate-500 border border-slate-700/80 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl p-3.5 text-sm sm:text-base font-mono leading-relaxed transition-all outline-none resize-y'

export function isNovelAiConverterDocument(root: ParentNode = document): boolean {
  return Boolean(
    root.querySelector('#naiInput')
    && root.querySelector('#sdPositiveOutput')
    && root.querySelector('input[name="convertMode"]'),
  )
}

function adjustWeight(rawWeight: number, shouldScale: boolean): string {
  if (!shouldScale) {
    return Number(rawWeight.toFixed(2)).toString()
  }
  if (rawWeight > 1.2) {
    const scaled = 1.2 + (rawWeight - 1.2) * 0.5
    return Math.min(scaled, 1.45).toFixed(2).replace(/\.?0+$/, '')
  }
  if (rawWeight < 0.8 && rawWeight > 0) {
    const scaled = 0.8 - (0.8 - rawWeight) * 0.5
    return Math.max(scaled, 0.5).toFixed(2).replace(/\.?0+$/, '')
  }
  return Number(rawWeight.toFixed(2)).toString()
}

function convertLegacyBrackets(text: string, shouldScale: boolean): string {
  const curly = /(\{+)(.*?)(\}+)/g
  const squared = /(\[+)(.*?)(\]+)/g
  const withCurly = text.replace(curly, (match, open: string, content: string, close: string) => {
    if (open.length !== close.length || !content.trim()) {
      return match
    }
    const weight = adjustWeight(Math.pow(1.05, open.length), shouldScale)
    return `(${content.trim()}:${weight})`
  })
  return withCurly.replace(squared, (match, open: string, content: string, close: string) => {
    if (open.length !== close.length || !content.trim()) {
      return match
    }
    const weight = adjustWeight(Math.pow(1 / 1.05, open.length), shouldScale)
    return `(${content.trim()}:${weight})`
  })
}

function cleanPunctuation(value: string): string {
  return value
    .replace(/\s+,/g, ',')
    .replace(/,(\s*,)+/g, ',')
    .replace(/,\s*/g, ', ')
    .replace(/^\s*,\s*/, '')
    .replace(/\s*,\s*$/, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function convertPrompt(text: string): string {
  const rawText = text.trim()
  if (!rawText) {
    return ''
  }
  const shouldScale = true
  const negativeList: string[] = []
  const naiWeight = /(-?\d+(?:\.\d+)?)::(.*?)::/gs
  let positiveText = rawText.replace(naiWeight, (_match, weightStr: string, content: string) => {
    const rawWeight = Number(weightStr)
    const cleanContent = content.trim()
    if (!cleanContent) {
      return ''
    }
    if (rawWeight < 0) {
      negativeList.push(`(${cleanContent}:${adjustWeight(Math.abs(rawWeight), shouldScale)})`)
      return ''
    }
    return `(${cleanContent}:${adjustWeight(rawWeight, shouldScale)})`
  })
  positiveText = convertLegacyBrackets(positiveText, shouldScale)
  const positive = cleanPunctuation(positiveText)
  const negative = cleanPunctuation(negativeList.join(', '))
  return negative ? `${positive}\n\n負向\n${negative}` : positive
}

function promptSource(): HTMLTextAreaElement | HTMLInputElement | null {
  const node = document.getElementById('naiInput')
  if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) {
    return node
  }
  return null
}

function mountConverter() {
  const source = promptSource()
  const clearButton = document.getElementById('btnClear')
  const sampleButton = document.getElementById('btnSample')
  const actionRow = clearButton?.parentElement ?? sampleButton?.parentElement
  if (!source || !actionRow || document.getElementById('btnConvertPrompt')) {
    return
  }

  const convertButton = document.createElement('button')
  convertButton.type = 'button'
  convertButton.id = 'btnConvertPrompt'
  convertButton.className = BUTTON_CLASS
  convertButton.textContent = '轉換提示詞句'
  actionRow.appendChild(convertButton)

  const panel = document.createElement('div')
  panel.id = 'genartPromptConvert'
  panel.className = 'mt-3 space-y-2'

  const bar = document.createElement('div')
  bar.className = 'flex items-center justify-between gap-2'

  const label = document.createElement('span')
  label.className = 'text-xs font-semibold text-slate-300'
  label.textContent = '轉換結果'

  const copyButton = document.createElement('button')
  copyButton.type = 'button'
  copyButton.id = 'btnCopyConverted'
  copyButton.className = COPY_CLASS
  copyButton.textContent = '一鍵複製'

  const output = document.createElement('textarea')
  output.id = 'convertedPromptOutput'
  output.rows = 4
  output.placeholder = '轉換後的提示詞會出現在這裡，可以直接修改。'
  output.className = OUTPUT_CLASS

  bar.append(label, copyButton)
  panel.append(bar, output)
  source.insertAdjacentElement('afterend', panel)

  convertButton.addEventListener('click', () => {
    const current = promptSource()
    output.value = current ? convertPrompt(current.value) : ''
  })

  copyButton.addEventListener('click', async () => {
    if (!output.value.trim()) {
      return
    }
    try {
      await navigator.clipboard.writeText(output.value)
      copyButton.textContent = '已複製！'
      window.setTimeout(() => {
        copyButton.textContent = '一鍵複製'
      }, 1600)
    } catch {
      output.select()
    }
  })
}

export function installNovelAiPromptConverter() {
  const sync = () => {
    if (!isNovelAiConverterDocument()) {
      return
    }
    mountConverter()
  }

  sync()
  const observer = new MutationObserver(sync)
  observer.observe(document.documentElement, { childList: true, subtree: true })
}
