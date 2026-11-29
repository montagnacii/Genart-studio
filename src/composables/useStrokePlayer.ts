import { onUnmounted, ref, type Ref } from 'vue'
import type { ParsedStroke, StrokePaintResponse } from '@/types/strokePaint'

const FRAME_CAP = 4000

function parsePath(d: string) {
  const nums = d.split(/[MQ ,]+/).filter(Boolean).map(Number)
  return { x0: nums[0] ?? 0, y0: nums[1] ?? 0, cx: nums[2] ?? 0, cy: nums[3] ?? 0, x1: nums[4] ?? 0, y1: nums[5] ?? 0 }
}

function qpoint(p: ParsedStroke, t: number): [number, number] {
  const u = 1 - t
  return [
    u * u * p.x0 + 2 * u * t * p.cx + t * t * p.x1,
    u * u * p.y0 + 2 * u * t * p.cy + t * t * p.y1,
  ]
}

function styleKey(p: ParsedStroke) {
  return `${p.stroke}|${p.width}|${p.opacity}|${p.blend || 'source-over'}|${p.sharp ? '1' : '0'}`
}

function bresenham(x0: number, y0: number, x1: number, y1: number) {
  let cx = Math.round(x0)
  let cy = Math.round(y0)
  const tx = Math.round(x1)
  const ty = Math.round(y1)
  const dx = Math.abs(tx - cx)
  const dy = -Math.abs(ty - cy)
  const sx = cx < tx ? 1 : -1
  const sy = cy < ty ? 1 : -1
  let err = dx + dy
  const pts: Array<[number, number]> = []
  for (;;) {
    pts.push([cx, cy])
    if (cx === tx && cy === ty) {
      break
    }
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      cx += sx
    }
    if (e2 <= dx) {
      err += dx
      cy += sy
    }
  }
  return pts
}

export function useStrokePlayer(
  canvasRef: Ref<HTMLCanvasElement | null>,
  brushRef: Ref<HTMLCanvasElement | null>,
) {
  const status = ref('準備中')
  const stage = ref('')
  const progress = ref(0)
  const playing = ref(false)
  const done = ref(false)
  const speed = ref(1)
  const shown = ref(0)
  const total = ref(0)

  let ctx: CanvasRenderingContext2D | null = null
  let bctx: CanvasRenderingContext2D | null = null
  let paths: ParsedStroke[] = []
  let groundColor = '#141311'
  let cursor = 0
  let partial = 0
  let startTime = 0
  let pausedElapsed = 0
  let frameId = 0
  const trail: Array<[number, number]> = []
  let recordCtx: CanvasRenderingContext2D | null = null
  let finishRecording: (() => void) | null = null

  function getCtx() {
    const canvas = canvasRef.value
    const brush = brushRef.value
    if (!canvas || !brush) {
      return false
    }
    ctx = canvas.getContext('2d', { alpha: false })
    bctx = brush.getContext('2d', { alpha: true })
    if (!ctx || !bctx) {
      return false
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.imageSmoothingEnabled = false
    return true
  }

  function setMode(p: ParsedStroke) {
    if (!ctx) {
      return
    }
    ctx.globalCompositeOperation = p.blend === 'lighten' ? 'lighten' : 'source-over'
    ctx.globalAlpha = p.opacity
    ctx.fillStyle = p.stroke
    ctx.strokeStyle = p.stroke
    ctx.lineWidth = p.width
  }

  function plotSharp(p: ParsedStroke, t0: number, t1: number) {
    if (!ctx) {
      return
    }
    const lines = p.width >= 1.5 ? 2 : 1
    const nx = p.nx || 0
    const ny = p.ny || 0
    ctx.beginPath()
    for (let k = 0; k < lines; k++) {
      const pts = bresenham(p.x0 + nx * k, p.y0 + ny * k, p.x1 + nx * k, p.y1 + ny * k)
      const n = pts.length
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 1 : i / (n - 1)
        const pt = pts[i]
        if (pt && t + 1e-6 >= t0 && t <= t1 + 1e-6) {
          ctx.rect(pt[0], pt[1], 1, 1)
        }
      }
    }
    ctx.fill()
  }

  function plotCurve(p: ParsedStroke, t0: number, t1: number) {
    if (!ctx) {
      return
    }
    ctx.beginPath()
    if (t0 <= 0 && t1 >= 1) {
      ctx.moveTo(p.x0, p.y0)
      ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1)
    } else {
      const steps = Math.max(2, Math.ceil((t1 - t0) * 8))
      let [x, y] = qpoint(p, t0)
      ctx.moveTo(x, y)
      for (let i = 1; i <= steps; i++) {
        const t = t0 + (t1 - t0) * (i / steps)
        ;[x, y] = qpoint(p, t)
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
  }

  function brushPoint(p: ParsedStroke, t: number): [number, number] {
    if (p.sharp) {
      return [p.x0 + (p.x1 - p.x0) * t, p.y0 + (p.y1 - p.y0) * t]
    }
    return qpoint(p, t)
  }

  function rememberBrush(x: number, y: number) {
    const last = trail[trail.length - 1]
    if (last && Math.abs(last[0] - x) < 0.4 && Math.abs(last[1] - y) < 0.4) {
      return
    }
    trail.push([x, y])
    if (trail.length > 5) {
      trail.shift()
    }
  }

  function drawBrush() {
    if (!bctx || !brushRef.value) {
      return
    }
    bctx.clearRect(0, 0, brushRef.value.width, brushRef.value.height)
    const n = trail.length
    for (let i = 0; i < n; i++) {
      const point = trail[i]
      if (!point) {
        continue
      }
      const [x, y] = point
      const age = (i + 1) / n
      const radius = 2.5 + 4.5 * age
      const glow = bctx.createRadialGradient(x, y, 0, x, y, radius)
      glow.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * age).toFixed(3)})`)
      glow.addColorStop(0.38, `rgba(220, 240, 255, ${(0.45 * age).toFixed(3)})`)
      glow.addColorStop(1, 'rgba(220, 240, 255, 0)')
      bctx.save()
      bctx.globalCompositeOperation = 'lighter'
      bctx.shadowColor = `rgba(255, 255, 255, ${(0.85 * age).toFixed(3)})`
      bctx.shadowBlur = 3 + 6 * age
      bctx.fillStyle = glow
      bctx.beginPath()
      bctx.arc(x, y, radius, 0, Math.PI * 2)
      bctx.fill()
      bctx.restore()
    }
  }

  function paintPartial(p: ParsedStroke, t0: number, t1: number) {
    setMode(p)
    if (p.sharp) {
      plotSharp(p, t0, t1)
    } else {
      plotCurve(p, t0, t1)
    }
  }

  function paintBatch(batch: ParsedStroke[]) {
    const first = batch[0]
    if (!ctx || !first) {
      return
    }
    setMode(first)
    if (first.sharp) {
      ctx.beginPath()
      for (const p of batch) {
        const lines = p.width >= 1.5 ? 2 : 1
        const nx = p.nx || 0
        const ny = p.ny || 0
        for (let k = 0; k < lines; k++) {
          for (const [x, y] of bresenham(p.x0 + nx * k, p.y0 + ny * k, p.x1 + nx * k, p.y1 + ny * k)) {
            ctx.rect(x, y, 1, 1)
          }
        }
      }
      ctx.fill()
      return
    }
    ctx.beginPath()
    for (const p of batch) {
      ctx.moveTo(p.x0, p.y0)
      ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1)
    }
    ctx.stroke()
  }

  function blitRecord() {
    const paint = canvasRef.value
    if (!recordCtx || !paint) {
      return
    }
    recordCtx.drawImage(paint, 0, 0)
    const brush = brushRef.value
    if (brush) {
      recordCtx.drawImage(brush, 0, 0)
    }
  }

  function pickRecorderMime() {
    const types = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ]
    return types.find((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) ?? ''
  }

  function fillGround() {
    if (!ctx || !canvasRef.value) {
      return
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = groundColor
    ctx.fillRect(0, 0, canvasRef.value.width, canvasRef.value.height)
  }

  function elapsedAt(now: number) {
    return ((now - startTime) / 1000) * speed.value
  }

  function frame(now: number) {
    if (!playing.value) {
      return
    }
    const elapsed = elapsedAt(now)
    let drawn = 0
    while (cursor < paths.length && drawn < FRAME_CAP) {
      const p = paths[cursor]
      if (!p || elapsed < p.start) {
        break
      }
      const end = p.start + p.dur
      const target = elapsed >= end ? 1 : Math.max(0, (elapsed - p.start) / p.dur)
      if (partial > 0 || target < 1 || p.opacity !== 1) {
        if (target > partial) {
          paintPartial(p, partial, target)
          const xy = brushPoint(p, target)
          rememberBrush(xy[0], xy[1])
          partial = target
          drawn++
        }
        if (partial >= 0.999 || elapsed >= end) {
          cursor++
          partial = 0
          continue
        }
        break
      }
      const key = styleKey(p)
      const batch = [p]
      let j = cursor + 1
      while (j < paths.length && drawn + batch.length < FRAME_CAP) {
        const q = paths[j]
        if (!q || elapsed < q.start + q.dur || q.opacity !== 1 || styleKey(q) !== key) {
          break
        }
        batch.push(q)
        j++
      }
      paintBatch(batch)
      const from = Math.max(0, batch.length - 5)
      for (let i = from; i < batch.length; i++) {
        const item = batch[i]
        if (!item) {
          continue
        }
        const xy = brushPoint(item, 1)
        rememberBrush(xy[0], xy[1])
      }
      cursor = j
      partial = 0
      drawn += batch.length
    }

    shown.value = Math.min(paths.length, cursor + (partial > 0 ? 1 : 0))
    progress.value = paths.length ? shown.value / paths.length : 1
    if (cursor >= paths.length) {
      drawBrush()
      blitRecord()
      status.value = finishRecording ? '正在輸出 MP4…' : '繪製完成'
      stage.value = '繪製完成'
      done.value = true
      playing.value = false
      trail.length = 0
      if (bctx && brushRef.value) {
        bctx.clearRect(0, 0, brushRef.value.width, brushRef.value.height)
      }
      blitRecord()
      if (finishRecording) {
        window.setTimeout(() => finishRecording?.(), 180)
      }
      return
    }
    drawBrush()
    blitRecord()
    stage.value = paths[cursor]?.stage || '逐筆繪製'
    status.value = finishRecording
      ? `輸出影片 ${shown.value} / ${paths.length}`
      : `階段：${stage.value} ｜ 即時繪製 ${shown.value} / ${paths.length}`
    frameId = requestAnimationFrame(frame)
  }

  function begin() {
    if (!getCtx() || paths.length === 0) {
      return
    }
    playing.value = true
    done.value = false
    startTime = performance.now() - (pausedElapsed / speed.value) * 1000
    frameId = requestAnimationFrame(frame)
  }

  function pause() {
    if (finishRecording || !playing.value) {
      return
    }
    playing.value = false
    pausedElapsed = elapsedAt(performance.now())
    cancelAnimationFrame(frameId)
  }

  function resume() {
    if (playing.value || done.value || paths.length === 0) {
      return
    }
    begin()
  }

  function restart() {
    cancelAnimationFrame(frameId)
    cursor = 0
    partial = 0
    pausedElapsed = 0
    trail.length = 0
    done.value = false
    shown.value = 0
    progress.value = 0
    stage.value = '逐筆繪製'
    status.value = '即時繪製'
    if (getCtx()) {
      fillGround()
      if (bctx && brushRef.value) {
        bctx.clearRect(0, 0, brushRef.value.width, brushRef.value.height)
      }
    }
    begin()
  }

  function setSpeed(next: number) {
    const now = performance.now()
    const elapsed = playing.value ? elapsedAt(now) : pausedElapsed
    speed.value = next
    if (playing.value) {
      startTime = now - (elapsed / speed.value) * 1000
    } else {
      pausedElapsed = elapsed
    }
  }

  function load(payload: StrokePaintResponse) {
    cancelAnimationFrame(frameId)
    paths = payload.strokes.map((stroke) => ({ ...stroke, ...parsePath(stroke.d) }))
    groundColor = payload.ground
    total.value = paths.length
    const canvas = canvasRef.value
    const brush = brushRef.value
    if (canvas && brush) {
      canvas.width = payload.width
      canvas.height = payload.height
      brush.width = payload.width
      brush.height = payload.height
    }
    restart()
  }

  function downloadPng() {
    const canvas = canvasRef.value
    if (!canvas) {
      return
    }
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = 'stroke-paint.png'
    link.click()
  }

  function recordPlayback(): Promise<{ blob: Blob; mime: string }> {
    const paint = canvasRef.value
    if (!paint || paths.length === 0) {
      return Promise.reject(new Error('還沒有可錄製的筆觸'))
    }
    if (finishRecording) {
      return Promise.reject(new Error('正在輸出影片'))
    }
    const mime = pickRecorderMime()
    if (!mime) {
      return Promise.reject(new Error('這個瀏覽器無法錄製影片'))
    }

    const rec = document.createElement('canvas')
    rec.width = paint.width
    rec.height = paint.height
    const recCtx = rec.getContext('2d', { alpha: false })
    if (!recCtx) {
      return Promise.reject(new Error('無法建立錄製畫布'))
    }
    recordCtx = recCtx
    blitRecord()

    const stream = rec.captureStream(30)
    const chunks: BlobPart[] = []
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data)
      }
    }

    return new Promise((resolve, reject) => {
      recorder.onerror = () => {
        finishRecording = null
        recordCtx = null
        stream.getTracks().forEach((track) => track.stop())
        reject(new Error('錄製失敗'))
      }
      recorder.onstop = () => {
        finishRecording = null
        recordCtx = null
        stream.getTracks().forEach((track) => track.stop())
        resolve({ blob: new Blob(chunks, { type: mime }), mime })
      }
      finishRecording = () => {
        blitRecord()
        if (recorder.state === 'recording') {
          recorder.stop()
        }
      }
      recorder.start(200)
      restart()
    })
  }

  onUnmounted(() => {
    cancelAnimationFrame(frameId)
    finishRecording?.()
  })

  return {
    status,
    stage,
    progress,
    playing,
    done,
    speed,
    shown,
    total,
    load,
    pause,
    resume,
    restart,
    setSpeed,
    downloadPng,
    recordPlayback,
  }
}
