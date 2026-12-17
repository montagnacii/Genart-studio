"""把參考圖拆成由粗到細的筆觸，並寫成單檔 HTML 播放器。

暗部與亮部各鋪一層。受光與暖光只補還原圖色差，而且整筆要讓誤差下降才留下。
銳利層沿法線兩側取純色，筆寬落成 1px 硬邊；比兩側都亮或都暗的極值保持原色。
高光放在最後，用 lighten 點回去。
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent

LAYER_COUNT = 5
SHARP_CAP = 80000
MID_WIDE_CAP = 8000
MID_FINE_CAP = 10000
BRIDGE_CAP = 40000
HIGHLIGHT_CAP = 2500
WEB_MAX_SIDE = 1024
WEB_CAPS = {
    "mid_wide": 2200,
    "mid_fine": 2800,
    "bridge": 5000,
    "sharp": 7000,
    "highlight": 500,
}
SHARP_MIN_DELTA = 4.0
SHARP_MIN_GAIN = 0.25
BRIDGE_MIN_GAIN = 0.25
SHARP_SOBEL = 0.15
GROUND_BGR = np.array([200.0, 195.0, 190.0], np.float32)
EDGE_THRESHOLD = 28.0
DETAIL_BRUSH_SIZE = 1.25
DETAIL_LOSS_WEIGHT = 2.6
SIDE_COLOR_DELTA = 25.0
ANGLE_BINS = 32
TILE_WINDOW = 49


def imread(path: Path) -> np.ndarray:
    data = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"讀不到圖片: {path}")
    return img


def imwrite(path: Path, img: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    ext = path.suffix if path.suffix else ".png"
    ok, buf = cv2.imencode(ext, img)
    if not ok:
        raise RuntimeError(f"寫出失敗: {path}")
    try:
        buf.tofile(path)
    except OSError:
        alt = path.with_name(path.stem + "-new" + path.suffix)
        buf.tofile(alt)
        print(f"檔案使用中，改寫到 {alt}")


def structure_orientation(gray: np.ndarray) -> np.ndarray:
    """結構張量的切向。平塗區改用較大的積分尺度，避免筆向亂跳。"""
    g = gray.astype(np.float32)
    ix = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    iy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)

    def along(sigma: float) -> tuple[np.ndarray, np.ndarray]:
        jxx = cv2.GaussianBlur(ix * ix, (0, 0), sigma)
        jyy = cv2.GaussianBlur(iy * iy, (0, 0), sigma)
        jxy = cv2.GaussianBlur(ix * iy, (0, 0), sigma)
        tangent = 0.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2
        tmp = np.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy)
        lam1 = 0.5 * (jxx + jyy + tmp)
        lam2 = 0.5 * (jxx + jyy - tmp)
        coherence = (lam1 - lam2) / (lam1 + lam2 + 1e-6)
        return tangent.astype(np.float32), coherence.astype(np.float32)

    fine, coherence = along(3.2)
    coarse, _ = along(12.0)
    return np.where(coherence >= 0.12, fine, coarse).astype(np.float32)


def find_face_roi(hsv: np.ndarray) -> tuple[int, int, int, int] | None:
    """逆光的臉是一塊被高飽和藍髮包住的粉膚色，不是亮部。"""
    hue, sat, val = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    height, width = hue.shape
    skin = (((hue <= 12) | (hue >= 158)) & (sat >= 15) & (sat <= 95) & (val >= 85) & (val <= 205)).astype(np.uint8)
    hair = (hue >= 95) & (hue <= 130) & (sat >= 70)
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(skin, connectivity=8)
    best = None
    best_score = 0.18
    for i in range(1, count):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if not (600 <= area <= 12000):
            continue
        if float(centroids[i][1]) > height * 0.62:
            continue
        comp = labels == i
        outer = cv2.dilate(comp.astype(np.uint8), np.ones((31, 31), np.uint8)) > 0
        inner = cv2.dilate(comp.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
        ring = outer & ~inner
        if int(ring.sum()) < 20:
            continue
        score = float(hair[ring].mean())
        if float(centroids[i][1]) < height * 0.45:
            score *= 1.12
        if score > best_score:
            best_score = score
            x, y, w, h = (int(stats[i, k]) for k in range(4))
            best = (x, y, w, h)
    if best is None:
        return None
    x, y, w, h = best
    x0 = max(0, x - 64)
    y0 = max(0, y - 36)
    x1 = min(width, x + w + 72)
    y1 = min(height, y + h + 16)
    return x0, y0, x1 - x0, y1 - y0


def accent_mask(hsv: np.ndarray, face_roi: tuple[int, int, int, int] | None) -> np.ndarray:
    """金線、胸前小徽章，以及臉部範圍裡極小的高飽和寶石。不把藍髮算進去。"""
    hue, sat, val = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    height, width = hue.shape
    gold = (hue >= 8) & (hue <= 42) & (sat >= 85) & (val >= 70) & (val <= 230)
    yy, xx = np.ogrid[:height, :width]
    gold &= ~((xx > int(width * 0.72)) & (yy < int(height * 0.40)))
    gold &= yy < int(height * 0.78)
    raw = gold.astype(np.uint8) * 255
    count, labels, stats, _centroids = cv2.connectedComponentsWithStats(raw, connectivity=8)
    keep = np.zeros(raw.shape, np.uint8)
    kernel = np.ones((13, 13), np.uint8)
    for i in range(1, count):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if not (12 <= area <= 1600):
            continue
        comp = labels == i
        halo = cv2.dilate(comp.astype(np.uint8), kernel, iterations=1).astype(bool) & ~comp
        if halo.any() and float(val[halo].mean()) < 70 and float(sat[halo].mean()) < 50:
            continue
        keep[comp] = 255

    if face_roi is not None:
        fx, fy, fw, fh = face_roi
        gem = (sat >= 160) & (val >= 140) & (val <= 240)
        gem_u8 = gem.astype(np.uint8) * 255
        gcount, glabels, gstats, gcent = cv2.connectedComponentsWithStats(gem_u8, connectivity=8)
        for i in range(1, gcount):
            area = int(gstats[i, cv2.CC_STAT_AREA])
            if not (5 <= area <= 80):
                continue
            cx, cy = float(gcent[i][0]), float(gcent[i][1])
            if not (fx <= cx < fx + fw and fy <= cy < fy + fh):
                continue
            keep[glabels == i] = 255

    if keep.any():
        keep = cv2.dilate(keep, np.ones((3, 3), np.uint8), iterations=1)
    return keep > 0


def sample_points(
    mask: np.ndarray, step: int, rng: np.random.Generator, limit: int | None
) -> list[tuple[int, int]]:
    h, w = mask.shape
    pts: list[tuple[int, int]] = []
    step = max(1, int(step))
    for y0 in range(0, h, step):
        y1 = min(h, y0 + step)
        for x0 in range(0, w, step):
            patch = mask[y0:y1, x0 : min(w, x0 + step)]
            if not patch.any():
                continue
            ys, xs = np.where(patch)
            k = int(rng.integers(0, len(xs)))
            pts.append((int(x0 + xs[k]), int(y0 + ys[k])))
    if limit is not None and len(pts) > limit:
        idx = np.linspace(0, len(pts) - 1, limit).astype(int)
        pts = [pts[i] for i in idx]
    return pts


def sample_error_points(score: np.ndarray, step: int, threshold: float, limit: int) -> list[tuple[int, int]]:
    """每個格子只留色差最大的那一點，低於門檻的格子不補筆。"""
    height, width = score.shape
    chosen: list[tuple[float, int, int]] = []
    step = max(1, int(step))
    for y0 in range(0, height, step):
        y1 = min(height, y0 + step)
        for x0 in range(0, width, step):
            patch = score[y0:y1, x0 : min(width, x0 + step)]
            if patch.size == 0:
                continue
            flat = int(np.argmax(patch))
            value = float(patch.flat[flat])
            if value < threshold:
                continue
            py, px = divmod(flat, patch.shape[1])
            chosen.append((value, x0 + px, y0 + py))
    if limit is not None and len(chosen) > limit:
        chosen.sort(key=lambda item: item[0], reverse=True)
        chosen = chosen[:limit]
    return [(x, y) for _value, x, y in chosen]


def mean_error(canvas: np.ndarray, src: np.ndarray) -> float:
    return float(np.abs(canvas - src).mean())


def luma(img: np.ndarray) -> np.ndarray:
    return 0.114 * img[:, :, 0] + 0.587 * img[:, :, 1] + 0.299 * img[:, :, 2]


def darkness_gain(gray: np.ndarray) -> np.ndarray:
    """原圖越暗，殘差排序越高，最暗乘上 3 倍。"""
    tone = gray.astype(np.float32) / 255.0
    return 1.0 + 2.0 * (1.0 - tone)


def q1(value: float) -> float:
    return math.floor(float(value) * 10.0 + 0.5) / 10.0


def mad_px(a: np.ndarray, b: np.ndarray) -> float:
    return (
        abs(float(a[0]) - float(b[0]))
        + abs(float(a[1]) - float(b[1]))
        + abs(float(a[2]) - float(b[2]))
    ) / 3.0


def bgr_to_hex(bgr: np.ndarray) -> str:
    b, g, r = [int(np.clip(round(float(c)), 0, 255)) for c in bgr]
    return f"#{r:02x}{g:02x}{b:02x}"


def snap_angle(angle: float) -> tuple[float, int]:
    wrapped = float(angle) % math.pi
    index = int(round(wrapped / math.pi * ANGLE_BINS)) % ANGLE_BINS
    return index * math.pi / ANGLE_BINS, index


def snap_length(length: float) -> float:
    return float(max(2, int(round(float(length) / 2.0) * 2)))


def gradients(gray: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    gray_f = gray.astype(np.float32)
    gx = cv2.Sobel(gray_f, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray_f, cv2.CV_32F, 0, 1, ksize=3)
    mag = cv2.magnitude(gx, gy)
    scale = float(np.percentile(mag, 99)) + 1e-6
    sobel_n = np.clip(mag / scale, 0, 1).astype(np.float32)
    return sobel_n, gx, gy


def build_paint_target(
    src: np.ndarray, sobel_n: np.ndarray, gx: np.ndarray, gy: np.ndarray
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """高梯度過渡帶吸向兩側純色。比兩側都亮、或都暗的極值保持原色。

    眼線、睫毛、衣褶暗縫是局部極小值，不能被吸成膚色或布料色。
    瞳孔反光與太陽核是局部極大值，同樣留著。
    """
    height, width = sobel_n.shape
    mag = np.sqrt(gx * gx + gy * gy) + 1e-6
    nx = (gx / mag).astype(np.float32)
    ny = (gy / mag).astype(np.float32)
    yy, xx = np.meshgrid(
        np.arange(height, dtype=np.float32),
        np.arange(width, dtype=np.float32),
        indexing="ij",
    )
    pos = cv2.remap(src, xx + nx * 1.25, yy + ny * 1.25, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    neg = cv2.remap(src, xx - nx * 1.25, yy - ny * 1.25, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    center = luma(src)
    lp = luma(pos)
    ln = luma(neg)
    bright = center > np.maximum(lp, ln) + 10.0
    dark = center + 10.0 < np.minimum(lp, ln)
    extremum = bright | dark
    dist_sides = np.abs(pos - neg).mean(axis=2)
    dist_sum = np.abs(src - pos).mean(axis=2) + np.abs(src - neg).mean(axis=2)
    on_ramp = (sobel_n > 0.22) & (dist_sides > 36.0) & (dist_sum <= dist_sides * 1.2 + 8.0)
    nearer_pos = np.abs(src - pos).mean(axis=2) <= np.abs(src - neg).mean(axis=2)
    snapped = np.where(nearer_pos[..., None], pos, neg)
    target = src.copy()
    target[on_ramp & ~extremum] = snapped[on_ramp & ~extremum]
    return target, extremum, nx, ny


def quota_envelope(score: np.ndarray, sobel_n: np.ndarray) -> np.ndarray:
    """用約 48px 的滑動窗分配密度。

    窗是滑過去的，不是互斥的 48px 格子各自取前幾名，
    所以落點不會在格線上突然變稀或變密。
    能量高的區域會被壓低，細邊上的殘差會被抬高。
    """
    energy = cv2.boxFilter(score.astype(np.float32), cv2.CV_32F, (TILE_WINDOW, TILE_WINDOW), normalize=False)
    edge = ((sobel_n > 0.40).astype(np.float32) * score.astype(np.float32))
    edge_energy = cv2.boxFilter(edge, cv2.CV_32F, (TILE_WINDOW, TILE_WINDOW), normalize=False)
    med = float(np.median(energy)) + 1e-6
    balance = 1.0 / (1.0 + energy / med)
    peak = float(np.percentile(edge_energy, 95)) + 1e-6
    lift = np.clip(edge_energy / peak, 0, 1.5)
    # 最忙的 49px 窗最多只降 25%，不再把複雜區壓到接近零。
    kept = 0.75 + 0.25 * balance
    return kept * (1.0 + lift)


def stratified_peaks(
    weight: np.ndarray, rng: np.random.Generator, limit: int, min_value: float
) -> list[tuple[int, int]]:
    """2px 隨機相位裡留局部最大。相位每張圖不同，不會排成固定格子。"""
    if limit <= 0:
        return []
    phase_y = int(rng.integers(0, 2))
    phase_x = int(rng.integers(0, 2))
    sub = weight[phase_y:, phase_x:]
    height = (sub.shape[0] // 2) * 2
    width = (sub.shape[1] // 2) * 2
    if height < 2 or width < 2:
        return []
    packed = (
        sub[:height, :width]
        .reshape(height // 2, 2, width // 2, 2)
        .transpose(0, 2, 1, 3)
        .reshape(height // 2, width // 2, 4)
    )
    idx = packed.argmax(axis=2)
    vals = packed.max(axis=2)
    oy = idx // 2
    ox = idx % 2
    rows = np.arange(height // 2, dtype=np.int32)[:, None]
    cols = np.arange(width // 2, dtype=np.int32)[None, :]
    gy = phase_y + rows * 2 + oy
    gx = phase_x + cols * 2 + ox
    mask = vals >= min_value
    if not np.any(mask):
        return []
    vv = vals[mask]
    yy = gy[mask]
    xx = gx[mask]
    if vv.shape[0] > limit:
        chosen = np.argpartition(vv, -limit)[-limit:]
        vv = vv[chosen]
        yy = yy[chosen]
        xx = xx[chosen]
    order = np.argsort(vv)[::-1]
    return list(zip(xx[order].astype(int).tolist(), yy[order].astype(int).tolist()))


class StampCache:
    """粗筆與中筆的二值戳記只建一次。角度、長度、寬度都量化過。"""

    def __init__(self) -> None:
        self._cache: dict[tuple[int, int, int], tuple[np.ndarray, np.ndarray]] = {}

    def get(self, width: int, length: int, angle_index: int) -> tuple[np.ndarray, np.ndarray]:
        key = (int(width), int(length), int(angle_index))
        hit = self._cache.get(key)
        if hit is None:
            hit = self._render(*key)
            self._cache[key] = hit
        return hit

    def _render(self, width: int, length: int, angle_index: int) -> tuple[np.ndarray, np.ndarray]:
        ang = angle_index * math.pi / ANGLE_BINS
        half = length / 2.0
        radius = int(math.ceil(math.hypot(half, width / 2.0))) + 2
        size = radius * 2 + 1
        img = np.zeros((size, size), np.uint8)
        x0 = int(round(radius - math.cos(ang) * half))
        y0 = int(round(radius - math.sin(ang) * half))
        x1 = int(round(radius + math.cos(ang) * half))
        y1 = int(round(radius + math.sin(ang) * half))
        cv2.line(img, (x0, y0), (x1, y1), 255, max(1, width), cv2.LINE_8)
        cap = max(0, width // 2)
        if cap > 0:
            cv2.circle(img, (x0, y0), cap, 255, -1, cv2.LINE_8)
            cv2.circle(img, (x1, y1), cap, 255, -1, cv2.LINE_8)
        ys, xs = np.nonzero(img)
        return (xs - radius).astype(np.int32), (ys - radius).astype(np.int32)


def bresenham(x0: float, y0: float, x1: float, y1: float) -> list[tuple[int, int]]:
    x0i = int(math.floor(x0 + 0.5))
    y0i = int(math.floor(y0 + 0.5))
    x1i = int(math.floor(x1 + 0.5))
    y1i = int(math.floor(y1 + 0.5))
    dx = abs(x1i - x0i)
    dy = -abs(y1i - y0i)
    sx = 1 if x0i < x1i else -1
    sy = 1 if y0i < y1i else -1
    err = dx + dy
    pts: list[tuple[int, int]] = []
    while True:
        pts.append((x0i, y0i))
        if x0i == x1i and y0i == y1i:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0i += sx
        if e2 <= dx:
            err += dx
            y0i += sy
    return pts


def clip_pixels(pts: list[tuple[int, int]], height: int, width: int) -> list[tuple[int, int]]:
    return [(x, y) for x, y in pts if 0 <= x < width and 0 <= y < height]


def commit_index(
    canvas: np.ndarray,
    target: np.ndarray,
    xs: np.ndarray,
    ys: np.ndarray,
    color: np.ndarray,
    mode: str,
    greedy: bool,
    covered: np.ndarray | None = None,
    min_gain: float = 0.5,
) -> bool:
    if xs.size == 0:
        return False
    current = canvas[ys, xs]
    goal = target[ys, xs]
    if mode == "lighten":
        blended = np.maximum(current, color)
        if greedy and float(np.abs(current - goal).sum()) - float(np.abs(blended - goal).sum()) <= min_gain:
            return False
        canvas[ys, xs] = blended
        if covered is not None:
            covered[ys, xs] = True
        return True
    if greedy and float(np.abs(current - goal).sum()) - float(np.abs(color - goal).sum()) <= min_gain:
        return False
    canvas[ys, xs] = color
    if covered is not None:
        covered[ys, xs] = True
    return True


def commit_pixels(
    canvas: np.ndarray,
    target: np.ndarray,
    pts: list[tuple[int, int]],
    color: np.ndarray,
    mode: str,
    greedy: bool,
    covered: np.ndarray | None = None,
    min_gain: float = 0.5,
) -> bool:
    if not pts:
        return False
    xs = np.fromiter((p[0] for p in pts), dtype=np.int32, count=len(pts))
    ys = np.fromiter((p[1] for p in pts), dtype=np.int32, count=len(pts))
    return commit_index(canvas, target, xs, ys, color, mode, greedy, covered, min_gain)


def commit_offsets(
    canvas: np.ndarray,
    target: np.ndarray,
    cx: int,
    cy: int,
    dx: np.ndarray,
    dy: np.ndarray,
    color: np.ndarray,
    mode: str,
    greedy: bool,
    covered: np.ndarray | None = None,
    min_gain: float = 0.5,
) -> bool:
    height, width = canvas.shape[:2]
    xs = cx + dx
    ys = cy + dy
    keep = (xs >= 0) & (ys >= 0) & (xs < width) & (ys < height)
    if not np.any(keep):
        return False
    return commit_index(canvas, target, xs[keep], ys[keep], color, mode, greedy, covered, min_gain)


def make_record(
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    color: np.ndarray,
    width: float,
    block: int,
    length: float,
    blend: str = "source-over",
    sharp: bool = False,
    nx: int = 0,
    ny: int = 0,
    cx: float | None = None,
    cy: float | None = None,
) -> dict:
    x0, y0, x1, y1 = q1(x0), q1(y0), q1(x1), q1(y1)
    if cx is None or cy is None:
        cx = q1((x0 + x1) * 0.5)
        cy = q1((y0 + y1) * 0.5)
    else:
        cx, cy = q1(cx), q1(cy)
    b, g, r = [int(np.clip(round(float(c)), 0, 255)) for c in color]
    rec = {
        "x0": x0,
        "y0": y0,
        "cx": cx,
        "cy": cy,
        "x1": x1,
        "y1": y1,
        "d": f"M {x0:.1f},{y0:.1f} Q {cx:.1f},{cy:.1f} {x1:.1f},{y1:.1f}",
        "stroke": f"#{r:02x}{g:02x}{b:02x}",
        "width": round(float(width), 1),
        "opacity": 1.0,
        "bgr": [b, g, r],
        "blend": blend,
        "sharp": bool(sharp),
        "_block": int(block),
        "_length": round(max(1.2, float(length)), 2),
    }
    if sharp and (nx or ny):
        rec["nx"] = int(nx)
        rec["ny"] = int(ny)
    return rec


def block_id(x: int, y: int, block_size: int) -> int:
    return (int(y) // block_size) * 1000 + (int(x) // block_size)


def order_like_painting(strokes: list[dict], rng: np.random.Generator) -> list[dict]:
    if not strokes:
        return []
    rng.shuffle(strokes)
    blocks = list({s["_block"] for s in strokes})
    rng.shuffle(blocks)
    rank = {b: i for i, b in enumerate(blocks)}
    strokes.sort(key=lambda s: rank[s["_block"]])
    return strokes


def order_by_tone(strokes: list[dict], region: np.ndarray) -> list[dict]:
    """先暗後亮。同一明度帶裡，同一個色塊連通域的筆排在一起。"""
    if len(strokes) < 2:
        return strokes
    bgr = np.array([s["bgr"] for s in strokes], np.float32)
    lum = 0.114 * bgr[:, 0] + 0.587 * bgr[:, 1] + 0.299 * bgr[:, 2]
    band = np.clip((lum // 12.0).astype(np.int32), 0, 21)
    height, width = region.shape
    ys = np.array([(s["y0"] + s["y1"]) * 0.5 for s in strokes], np.float32)
    xs = np.array([(s["x0"] + s["x1"]) * 0.5 for s in strokes], np.float32)
    iy = np.clip(np.rint(ys).astype(np.int32), 0, height - 1)
    ix = np.clip(np.rint(xs).astype(np.int32), 0, width - 1)
    rid = region[iy, ix].astype(np.int32)
    order = np.lexsort((rid, band))
    return [strokes[int(i)] for i in order]


def high_error_blocks(err: np.ndarray, size: int = 16, threshold: float = 25.0) -> tuple[np.ndarray, int]:
    """每個 size×size 區塊的平均色差超過門檻就整塊標出來。"""
    height, width = err.shape
    tiles_y = (height + size - 1) // size
    tiles_x = (width + size - 1) // size
    padded = np.zeros((tiles_y * size, tiles_x * size), np.float32)
    padded[:height, :width] = err
    tiles = padded.reshape(tiles_y, size, tiles_x, size).mean(axis=(1, 3))
    bad = tiles > threshold
    mask = np.repeat(np.repeat(bad, size, axis=0), size, axis=1)[:height, :width]
    return mask, int(bad.sum())


def background_mask(canvas: np.ndarray, bg: np.ndarray) -> np.ndarray:
    return np.all(np.abs(canvas - bg) < 2.0, axis=2)


def polyline_length(poly: list[tuple[float, float]]) -> float:
    if len(poly) < 2:
        return 0.0
    arr = np.asarray(poly, np.float32)
    return float(np.hypot(np.diff(arr[:, 0]), np.diff(arr[:, 1])).sum())


def grid_seeds(xs: np.ndarray, ys: np.ndarray, spacing: int) -> list[tuple[int, int]]:
    """每個 spacing 見方的格子留最靠近格心的一個像素。"""
    if len(xs) == 0:
        return []
    spacing = max(1, int(spacing))
    gx = xs // spacing
    gy = ys // spacing
    key = gy.astype(np.int64) * (1 << 20) + gx.astype(np.int64)
    cx = gx * spacing + spacing // 2
    cy = gy * spacing + spacing // 2
    dist = (xs.astype(np.int32) - cx) ** 2 + (ys.astype(np.int32) - cy) ** 2
    order = np.lexsort((dist, key))
    key_s = key[order]
    keep = np.empty(len(order), dtype=bool)
    keep[0] = True
    if len(order) > 1:
        keep[1:] = key_s[1:] != key_s[:-1]
    chosen = order[keep]
    return list(zip(xs[chosen].astype(int).tolist(), ys[chosen].astype(int).tolist()))


def paint_traced_curve(
    canvas: np.ndarray,
    covered: np.ndarray,
    src: np.ndarray,
    poly: list[tuple[float, float]],
    width: float,
    block_size: int,
    gate: np.ndarray | None = None,
    color: np.ndarray | None = None,
) -> list[dict]:
    if len(poly) < 2:
        return []
    samples_i = np.rint(np.asarray(poly, np.float32)).astype(np.int32)
    height, width_px = src.shape[:2]
    samples_i[:, 0] = np.clip(samples_i[:, 0], 0, width_px - 1)
    samples_i[:, 1] = np.clip(samples_i[:, 1], 0, height - 1)
    if color is None:
        color = src[samples_i[:, 1], samples_i[:, 0]].mean(axis=0).astype(np.float32)
    else:
        color = np.asarray(color, np.float32)
    sx, sy = int(samples_i[0, 0]), int(samples_i[0, 1])
    records: list[dict] = []
    for p0, ctrl, p2 in fit_bezier_segments(poly):
        p0q = (q1(p0[0]), q1(p0[1]))
        ctrlq = (q1(ctrl[0]), q1(ctrl[1]))
        p2q = (q1(p2[0]), q1(p2[1]))
        curve = bezier_points(p0q, ctrlq, p2q, 1.0)
        length = float(np.hypot(np.diff(curve[:, 0]), np.diff(curve[:, 1])).sum()) if len(curve) > 1 else 1.2
        paint_bezier(canvas, covered, p0q, ctrlq, p2q, width, color, gate)
        records.append(
            make_record(
                p0q[0], p0q[1], p2q[0], p2q[1], color, width,
                block_id(sx, sy, block_size), max(1.2, length),
                cx=ctrlq[0], cy=ctrlq[1],
            )
        )
    return records


def seal_background(
    canvas: np.ndarray,
    src: np.ndarray,
    angle: np.ndarray,
    covered: np.ndarray,
    block_size: int,
) -> tuple[list[dict], int]:
    """還沒蓋到的縫用 14–18px 流線補上，直到 covered 沒有缺口。"""
    strokes: list[dict] = []
    for _round in range(24):
        open_px = ~covered
        count = int(open_px.sum())
        print(f"  未覆蓋像素 {count}", flush=True)
        if count == 0:
            return strokes, 0
        width = 10.0 if count > 4000 else 8.0
        spacing = max(4, int(round(width * 0.65)))
        ys, xs = np.where(open_px)
        seeds = grid_seeds(xs, ys, spacing)
        before = count
        gate = open_px.copy()
        for x, y in seeds:
            if covered[y, x]:
                continue
            seed_color = np.asarray(src[y, x], np.float32)
            poly = trace_polyline(x, y, angle, gate, src, seed_color, 60.0, 28.0)
            if len(poly) < 2:
                ang = float(angle[y, x])
                poly = [
                    (float(x), float(y)),
                    (float(x) + math.cos(ang) * 2.0, float(y) + math.sin(ang) * 2.0),
                ]
            strokes.extend(paint_traced_curve(canvas, covered, src, poly, width, block_size, gate))
        if int((~covered).sum()) >= before:
            ys, xs = np.where(~covered)
            for y, x in zip(ys.tolist(), xs.tolist()):
                ang = float(angle[y, x])
                poly = [
                    (float(x), float(y)),
                    (float(x) + math.cos(ang) * 2.0, float(y) + math.sin(ang) * 2.0),
                ]
                made = paint_traced_curve(canvas, covered, src, poly, 8.0, block_size, None)
                if not made:
                    color = np.asarray(src[y, x], np.float32)
                    canvas[y, x] = color
                    covered[y, x] = True
                    made = [make_record(x, y, x + 2.0, y, color, 8.0, block_id(x, y, block_size), 2.0)]
                strokes.extend(made)
            break
    left = int((~covered).sum())
    print(f"  未覆蓋像素 {left}", flush=True)
    return strokes, left


def assign_time_split(
    early: list[dict],
    late: list[dict],
    duration: float,
    rng: np.random.Generator,
    early_fraction: float = 0.35,
    min_early: float = 0.07,
) -> tuple[float, float, float]:
    """前三層用前段時間，細筆用後段。長筆至少希望有 70ms 能被看出來。"""

    def lay(strokes: list[dict], span: float, clock: float, floor: float) -> tuple[float, float]:
        if not strokes or span <= 0:
            return clock, 0.0
        weights = np.array([max(0.55, s["_length"] / 18.0) for s in strokes], dtype=np.float64)
        weights *= rng.uniform(0.82, 1.18, size=len(strokes))
        weights *= span / weights.sum()
        if floor > 0 and len(strokes) * floor <= span + 1e-6:
            short = weights < floor
            if short.any() and not short.all():
                deficit = float((floor - weights[short]).sum())
                weights[short] = floor
                pool = float(weights[~short].sum())
                if pool > deficit:
                    weights[~short] *= (pool - deficit) / pool
                else:
                    weights[:] = span / len(strokes)
            elif short.all():
                weights[:] = span / len(strokes)
        elif floor > 0:
            weights[:] = span / len(strokes)
        start = clock
        for stroke, dur in zip(strokes, weights):
            dur = float(max(0.002, dur))
            stroke["dur"] = round(dur, 4)
            stroke["start"] = round(clock, 4)
            clock += dur
        return clock, clock - start

    clock, early_used = lay(early, duration * early_fraction, 0.0, min_early)
    clock, late_used = lay(late, duration * (1.0 - early_fraction), clock, 0.0)
    return clock, early_used, late_used


def assign_time(strokes: list[dict], duration: float, rng: np.random.Generator) -> float:
    weights = [max(0.55, s["_length"] / 18.0) for s in strokes]
    weights_a = np.asarray(weights, dtype=np.float64)
    weights_a *= rng.uniform(0.82, 1.18, size=len(strokes))
    weights_a *= duration / weights_a.sum()
    clock = 0.0
    for stroke, dur in zip(strokes, weights_a):
        dur = float(max(0.002, dur))
        stroke["dur"] = round(dur, 4)
        stroke["start"] = round(clock, 4)
        clock += dur
    return clock


def segment_from_center(x: float, y: float, angle: float, length: float) -> tuple[float, float, float, float]:
    dx = math.cos(angle) * length * 0.5
    dy = math.sin(angle) * length * 0.5
    return x - dx, y - dy, x + dx, y + dy


def place_stamp(
    canvas: np.ndarray,
    target: np.ndarray,
    stamps: StampCache,
    x: int,
    y: int,
    angle: float,
    length: float,
    width: float,
    color: np.ndarray,
    block_size: int,
    blend: str,
    greedy: bool,
    covered: np.ndarray | None = None,
    min_gain: float = 0.5,
) -> dict | None:
    snapped, index = snap_angle(angle)
    length_q = snap_length(length)
    width_q = max(1, int(round(width)))
    x0, y0, x1, y1 = segment_from_center(x, y, snapped, length_q)
    cx = int(round((x0 + x1) * 0.5))
    cy = int(round((y0 + y1) * 0.5))
    dx, dy = stamps.get(width_q, int(length_q), index)
    if not commit_offsets(canvas, target, cx, cy, dx, dy, color, blend, greedy, covered, min_gain):
        return None
    if covered is not None and 0 <= y < covered.shape[0] and 0 <= x < covered.shape[1]:
        covered[y, x] = True
    return make_record(
        x0, y0, x1, y1, color, width, block_id(x, y, block_size), length_q, blend=blend, sharp=False
    )


def paint_uniform(
    canvas: np.ndarray,
    target: np.ndarray,
    color_img: np.ndarray,
    angle: np.ndarray,
    mask: np.ndarray,
    rng: np.random.Generator,
    stamps: StampCache,
    step: int,
    limit: int | None,
    length_range: tuple[float, float],
    width: float,
    block_size: int,
    greedy: bool,
    covered: np.ndarray | None = None,
) -> tuple[list[dict], int, int]:
    strokes: list[dict] = []
    accepted = 0
    rejected = 0
    for x, y in sample_points(mask, step, rng, limit):
        color = np.asarray(color_img[y, x], np.float32)
        length = float(rng.uniform(*length_range))
        rec = place_stamp(
            canvas, target, stamps, x, y, float(angle[y, x]), length, width, color, block_size,
            "source-over", greedy, covered,
        )
        if rec is None:
            rejected += 1
            continue
        strokes.append(rec)
        accepted += 1
    return strokes, accepted, rejected


def paint_residual(
    canvas: np.ndarray,
    src: np.ndarray,
    angle: np.ndarray,
    mask: np.ndarray,
    rng: np.random.Generator,
    stamps: StampCache,
    step: int,
    limit: int,
    threshold: float,
    length_range: tuple[float, float],
    width: float,
    block_size: int,
    max_delta: float = 22.0,
    gray: np.ndarray | None = None,
    oversample: int = 1,
    min_gain: float = 0.5,
) -> tuple[list[dict], int, int]:
    strokes: list[dict] = []
    accepted = 0
    rejected = 0
    score = np.abs(canvas - src).mean(axis=2)
    if gray is not None:
        score = score * darkness_gain(gray)
    score = np.where(mask, score, 0.0)
    pool_limit = None if limit is None else max(int(limit) * max(1, int(oversample)), int(limit))
    pool = sample_error_points(score, step, threshold, pool_limit)
    for x, y in pool:
        if accepted >= limit:
            break
        ang, _ = snap_angle(float(angle[y, x]))
        length = snap_length(float(rng.uniform(*length_range)))
        x0, y0, x1, y1 = segment_from_center(x, y, ang, length)
        h, w = src.shape[:2]
        ax = int(np.clip(round(x0), 0, w - 1))
        ay = int(np.clip(round(y0), 0, h - 1))
        bx = int(np.clip(round(x1), 0, w - 1))
        by = int(np.clip(round(y1), 0, h - 1))
        if mad_px(src[ay, ax], src[by, bx]) > max_delta:
            rejected += 1
            continue
        color = np.asarray(src[y, x], np.float32)
        rec = place_stamp(
            canvas, src, stamps, x, y, ang, length, width, color, block_size, "source-over", True, None, min_gain,
        )
        if rec is None:
            rejected += 1
            continue
        strokes.append(rec)
        accepted += 1
    return strokes, accepted, rejected


def shift_pixel(x: int, y: int, nx: float, ny: float, dist: float, width: int, height: int) -> tuple[int, int]:
    ox = int(np.clip(round(x + nx * dist), 0, width - 1))
    oy = int(np.clip(round(y + ny * dist), 0, height - 1))
    return ox, oy


def integer_normal(nx: float, ny: float) -> tuple[int, int]:
    ix = 0 if abs(nx) < 0.4 else (1 if nx > 0 else -1)
    iy = 0 if abs(ny) < 0.4 else (1 if ny > 0 else -1)
    if ix == 0 and iy == 0:
        if abs(nx) >= abs(ny):
            ix = 1 if nx >= 0 else -1
        else:
            iy = 1 if ny >= 0 else -1
    return ix, iy


def same_side(
    target: np.ndarray,
    extremum: np.ndarray,
    pts: list[tuple[int, int]],
    ix: int,
    iy: int,
    color: np.ndarray,
) -> list[tuple[int, int]] | None:
    height, width = extremum.shape
    extra: list[tuple[int, int]] = []
    for x, y in pts:
        nx = x + ix
        ny = y + iy
        if not (0 <= nx < width and 0 <= ny < height):
            return None
        if bool(extremum[ny, nx]):
            return None
        if mad_px(target[ny, nx], color) > 18.0:
            return None
        extra.append((nx, ny))
    return extra


def paint_sharp(
    canvas: np.ndarray,
    src: np.ndarray,
    target: np.ndarray,
    angle: np.ndarray,
    sobel_n: np.ndarray,
    extremum: np.ndarray,
    nx: np.ndarray,
    ny: np.ndarray,
    rng: np.random.Generator,
    accept_cap: int,
    block_size: int,
) -> tuple[list[dict], int, int]:
    strokes: list[dict] = []
    accepted = 0
    rejected = 0
    if accept_cap <= 0:
        return strokes, accepted, rejected
    err = np.abs(canvas - target).mean(axis=2)
    score = err * (1.0 + (DETAIL_LOSS_WEIGHT - 1.0) * sobel_n)
    score = np.where(sobel_n >= SHARP_SOBEL, score, 0.0)
    weight = score * quota_envelope(score, sobel_n)
    points = stratified_peaks(weight, rng, min(accept_cap * 3, 250000), SHARP_MIN_DELTA)
    height, width = canvas.shape[:2]
    cos_a = np.cos(angle)
    sin_a = np.sin(angle)

    def try_stroke(
        x0: float,
        y0: float,
        x1: float,
        y1: float,
        color: np.ndarray,
        ix: int,
        iy: int,
        origin_x: int,
        origin_y: int,
    ) -> dict | None:
        x0, y0, x1, y1 = q1(x0), q1(y0), q1(x1), q1(y1)
        center = clip_pixels(bresenham(x0, y0, x1, y1), height, width)
        if not center:
            return None
        parallel: list[tuple[int, int]] | None = None
        if DETAIL_BRUSH_SIZE >= 1.2 and (ix or iy) and len(center) >= 2:
            shifted = clip_pixels(bresenham(x0 + ix, y0 + iy, x1 + ix, y1 + iy), height, width)
            if shifted and same_side(target, extremum, shifted, 0, 0, color) is not None:
                # same_side with a zero step checks the pixels themselves.
                parallel = shifted
        if parallel:
            merged = []
            seen: set[tuple[int, int]] = set()
            for pt in center + parallel:
                if pt not in seen:
                    seen.add(pt)
                    merged.append(pt)
            if commit_pixels(canvas, target, merged, color, "source-over", True, None, SHARP_MIN_GAIN):
                return make_record(
                    x0, y0, x1, y1, color, 2.0, block_id(origin_x, origin_y, block_size),
                    math.hypot(x1 - x0, y1 - y0), sharp=True, nx=ix, ny=iy,
                )
        if commit_pixels(canvas, target, center, color, "source-over", True, None, SHARP_MIN_GAIN):
            span = 1.2 if len(center) <= 1 else math.hypot(x1 - x0, y1 - y0)
            return make_record(
                x0, y0, x1, y1, color, 1.0, block_id(origin_x, origin_y, block_size), span, sharp=True,
            )
        return None

    for index, (x, y) in enumerate(points):
        if accepted >= accept_cap:
            break
        if index and index % 8000 == 0:
            print(f"  銳利收尾進度 {index}/{len(points)} 通過 {accepted}", flush=True)
        if bool(extremum[y, x]):
            if mad_px(canvas[y, x], target[y, x]) < SHARP_MIN_DELTA:
                continue
            color = np.asarray(target[y, x], np.float32)
            rec = try_stroke(x, y, x, y, color, 0, 0, x, y)
            if rec is None:
                rejected += 1
            else:
                strokes.append(rec)
                accepted += 1
            continue

        if float(sobel_n[y, x]) >= SHARP_SOBEL:
            nxx = float(nx[y, x])
            nyy = float(ny[y, x])
            ix, iy = integer_normal(nxx, nyy)
            sides = []
            for sign in (1.0, -1.0):
                ox, oy = shift_pixel(x, y, nxx, nyy, sign * 1.25, width, height)
                sides.append((ox, oy, sign))
            if sides[0][:2] == sides[1][:2]:
                sides = [(x, y, 0.0)]
            elif mad_px(target[sides[0][1], sides[0][0]], target[sides[1][1], sides[1][0]]) < SIDE_COLOR_DELTA:
                sides = [(x, y, 0.0)]
            for ox, oy, sign in sides:
                if accepted >= accept_cap:
                    break
                if bool(extremum[oy, ox]):
                    continue
                if mad_px(canvas[oy, ox], target[oy, ox]) < SHARP_MIN_DELTA:
                    continue
                color = np.asarray(target[oy, ox], np.float32)
                half = 1.15
                tx = float(cos_a[y, x]) * half
                ty = float(sin_a[y, x]) * half
                out_ix = ix if sign >= 0 else -ix
                out_iy = iy if sign >= 0 else -iy
                if sign == 0.0:
                    out_ix, out_iy = 0, 0
                rec = try_stroke(ox - tx, oy - ty, ox + tx, oy + ty, color, out_ix, out_iy, x, y)
                if rec is None:
                    rejected += 1
                else:
                    strokes.append(rec)
                    accepted += 1
            continue
    return strokes, accepted, rejected


def highlight_mask(src: np.ndarray, canvas: np.ndarray, gray: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """亮度達到全圖 95 百分位即可。光暈再向外擴 3px，讓逆光邊緣不要只剩一個點。"""
    deficit = luma(src) - luma(canvas)
    level = float(np.percentile(gray, 95))
    halo_level = float(np.percentile(gray, 90))
    core = gray >= level
    halo = cv2.dilate(core.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    raw = core | (halo & (gray >= halo_level))
    raw &= deficit > 6.0
    rim = cv2.morphologyEx(raw.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    return raw, rim


def paint_highlights(
    canvas: np.ndarray,
    src: np.ndarray,
    gray: np.ndarray,
    stamps: StampCache,
    angle: np.ndarray,
    block_size: int,
    limit: int,
) -> tuple[list[dict], int, int]:
    strokes: list[dict] = []
    accepted = 0
    rejected = 0
    raw, rim = highlight_mask(src, canvas, gray)
    deficit = luma(src) - luma(canvas)
    height, width = gray.shape
    ys, xs = np.where(raw)
    if len(xs) == 0 or limit <= 0:
        return strokes, accepted, rejected
    order = np.argsort(deficit[ys, xs])[::-1]
    taken = np.zeros(raw.shape, bool)
    for i in order:
        if accepted >= limit:
            break
        y = int(ys[i])
        x = int(xs[i])
        if taken[y, x]:
            continue
        narrow = bool(rim[y, x]) or int(raw[max(0, y - 2) : y + 3, max(0, x - 2) : x + 3].sum()) <= 8
        if narrow:
            brush = 1.5
            reach = 2
            length = 3.0
        elif (x + y) % 3 == 0:
            brush = 2.5
            reach = 3
            length = 5.0
        else:
            brush = 3.5
            reach = 4
            length = 6.0
        taken[max(0, y - reach) : min(height, y + reach + 1), max(0, x - reach) : min(width, x + reach + 1)] = True
        color = np.asarray(src[y, x], np.float32)
        rec = place_stamp(
            canvas, src, stamps, x, y, float(angle[y, x]), length, brush, color, block_size, "lighten", True,
        )
        if rec is None:
            if commit_pixels(canvas, src, [(x, y)], color, "lighten", True):
                strokes.append(
                    make_record(x, y, x, y, color, brush, block_id(x, y, block_size), 1.2, blend="lighten", sharp=True)
                )
                accepted += 1
            else:
                rejected += 1
            continue
        strokes.append(rec)
        accepted += 1
    return strokes, accepted, rejected


STAGE_DARK = "1. 暗部鋪底"
STAGE_LIGHT = "2. 亮部鋪色"
STAGE_GAP = "3. 縫隙補塊"
STAGE_MID8 = "4. 中筆結構 (8px)"
STAGE_MID4 = "5. 中筆細化 (4px)"
STAGE_BRIDGE = "6. 過渡銜接 (3.5px)"
STAGE_SHARP = "7. 銳利輪廓精修"
STAGE_HIGHLIGHT = "8. 高光點綴"


def tag_stage(strokes: list[dict], stage: str) -> list[dict]:
    for stroke in strokes:
        stroke["stage"] = stage
    return strokes


def public_strokes(strokes: list[dict]) -> list[dict]:
    rows = []
    for s in strokes:
        row = {
            "d": s["d"],
            "stroke": s["stroke"],
            "width": s["width"],
            "opacity": s["opacity"],
            "start": s["start"],
            "dur": s["dur"],
            "blend": s.get("blend", "source-over"),
            "sharp": bool(s.get("sharp", False)),
            "stage": s.get("stage", ""),
        }
        if "nx" in s:
            row["nx"] = s["nx"]
            row["ny"] = s["ny"]
        rows.append(row)
    return rows


def write_player(path: Path, image_bgr: np.ndarray, strokes: list[dict], ground_hex: str, duration: float) -> None:
    ok, buf = cv2.imencode(".jpg", image_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 86])
    if not ok:
        raise RuntimeError("原圖編碼失敗")
    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
    h, w = image_bgr.shape[:2]
    payload = json.dumps(public_strokes(strokes), ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c")
    html = HTML_TEMPLATE
    html = html.replace("__W__", str(w))
    html = html.replace("__H__", str(h))
    html = html.replace("__GROUND__", ground_hex)
    html = html.replace("@@DURATION@@", f"{duration:.4f}")
    html = html.replace("__IMAGE__", b64)
    html = html.replace("__PATHS__", payload)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(html, encoding="utf-8")


BEZIER_ERR = 1.5
TURN_LIMIT = math.radians(35.0)


def build_color_regions(
    src: np.ndarray, gray: np.ndarray, k: int = 24, min_area: int = 40
) -> tuple[np.ndarray, dict[int, np.ndarray], dict[int, float]]:
    """Lab 色階加連通域。太小的碎片併進相鄰、色差最小的色塊。"""
    bgr = np.clip(src, 0, 255).astype(np.uint8)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    height, width = gray.shape
    flat = lab.reshape(-1, 3).astype(np.float32)
    take = min(60000, flat.shape[0])
    choice = np.random.default_rng(0).choice(flat.shape[0], take, replace=False)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 24, 0.8)
    _compact, _labels, centers = cv2.kmeans(
        np.ascontiguousarray(flat[choice]), k, None, criteria, 3, cv2.KMEANS_PP_CENTERS
    )
    centers = centers.astype(np.float32)
    labels = np.empty(flat.shape[0], np.int32)
    for start in range(0, flat.shape[0], 200000):
        part = flat[start : start + 200000]
        dist = ((part[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        labels[start : start + part.shape[0]] = dist.argmin(axis=1)
    labels = labels.reshape(height, width)

    region = np.zeros((height, width), np.int32)
    colors: dict[int, np.ndarray] = {}
    lumas: dict[int, float] = {}
    next_id = 1
    small: list[tuple[np.ndarray, np.ndarray]] = []
    for cluster in range(k):
        raw = (labels == cluster).astype(np.uint8)
        count, cc, stats, _centroids = cv2.connectedComponentsWithStats(raw, 8)
        for index in range(1, count):
            ys, xs = np.nonzero(cc == index)
            area = int(stats[index, cv2.CC_STAT_AREA])
            if area < min_area:
                small.append((ys, xs))
                continue
            region[ys, xs] = next_id
            colors[next_id] = bgr[ys, xs].astype(np.float32).mean(axis=0)
            lumas[next_id] = float(gray[ys, xs].mean())
            next_id += 1

    if small and colors:
        kernel = np.ones((3, 3), np.uint8)
        scratch = np.zeros((height, width), np.uint8)
        for ys, xs in small:
            scratch.fill(0)
            scratch[ys, xs] = 1
            ring = (cv2.dilate(scratch, kernel) > 0) & (scratch == 0)
            neigh = region[ring]
            neigh = neigh[neigh > 0]
            mean_col = bgr[ys, xs].astype(np.float32).mean(axis=0)
            if neigh.size == 0:
                best = min(colors, key=lambda i: float(np.abs(colors[i] - mean_col).mean()))
            else:
                best = None
                best_dist = 1e9
                for rid in np.unique(neigh):
                    dist = float(np.abs(colors[int(rid)] - mean_col).mean())
                    if dist < best_dist:
                        best_dist = dist
                        best = int(rid)
            region[ys, xs] = int(best)
    return region, colors, lumas


def bezier_points(p0: tuple[float, float], ctrl: tuple[float, float], p2: tuple[float, float], spacing: float = 1.0) -> np.ndarray:
    length = math.hypot(ctrl[0] - p0[0], ctrl[1] - p0[1]) + math.hypot(p2[0] - ctrl[0], p2[1] - ctrl[1])
    count = max(2, int(math.ceil(length / spacing)) + 1)
    t = np.linspace(0.0, 1.0, count, dtype=np.float32)[:, None]
    a = np.asarray(p0, np.float32)
    c = np.asarray(ctrl, np.float32)
    b = np.asarray(p2, np.float32)
    u = 1.0 - t
    return u * u * a + 2.0 * u * t * c + t * t * b


def polyline_error(poly: np.ndarray, curve: np.ndarray) -> float:
    if len(poly) < 2 or len(curve) == 0:
        return 0.0
    start = poly[:-1]
    end = poly[1:]
    edge = end - start
    edge_len = (edge * edge).sum(axis=1) + 1e-8
    rel = curve[:, None, :] - start[None, :, :]
    t = np.clip((rel * edge[None, :, :]).sum(axis=2) / edge_len[None, :], 0.0, 1.0)
    proj = start[None, :, :] + t[:, :, None] * edge[None, :, :]
    dist = np.hypot(curve[:, None, 0] - proj[:, :, 0], curve[:, None, 1] - proj[:, :, 1])
    curve_to_poly = float(dist.min(axis=1).max())
    sample_dist = np.hypot(poly[:, None, 0] - curve[None, :, 0], poly[:, None, 1] - curve[None, :, 1])
    poly_to_curve = float(sample_dist.min(axis=1).max())
    return max(curve_to_poly, poly_to_curve)


def fit_quadratic(pts: list[tuple[float, float]]) -> tuple[tuple[float, float], tuple[float, float], tuple[float, float]]:
    p0 = pts[0]
    p2 = pts[-1]
    mid = pts[len(pts) // 2]
    ctrl = (2.0 * mid[0] - 0.5 * (p0[0] + p2[0]), 2.0 * mid[1] - 0.5 * (p0[1] + p2[1]))
    return p0, ctrl, p2


def split_inflections(pts: list[tuple[float, float]]) -> list[list[tuple[float, float]]]:
    """S 型折線在曲率變號處切開。二次貝茲沒有反曲點，硬壓成一段會甩出色塊。"""
    if len(pts) < 5:
        return [pts]
    poly = np.asarray(pts, np.float32)
    delta = np.diff(poly, axis=0)
    cross = delta[:-1, 0] * delta[1:, 1] - delta[:-1, 1] * delta[1:, 0]
    sign = np.zeros(len(cross), np.int8)
    sign[cross > 1.5] = 1
    sign[cross < -1.5] = -1
    cuts: list[int] = []
    previous = 0
    for index, value in enumerate(sign):
        if value == 0:
            continue
        if previous != 0 and value != previous:
            cuts.append(index + 1)
        previous = int(value)
    if not cuts:
        return [pts]
    parts: list[list[tuple[float, float]]] = []
    start = 0
    for cut in cuts:
        if cut - start >= 1:
            parts.append(pts[start : cut + 1])
            start = cut
    if len(pts) - start >= 1:
        parts.append(pts[start:])
    return [part for part in parts if len(part) >= 2] or [pts]


def fit_bezier_segments(pts: list[tuple[float, float]]) -> list[tuple[tuple[float, float], tuple[float, float], tuple[float, float]]]:
    fitted: list[tuple[tuple[float, float], tuple[float, float], tuple[float, float]]] = []

    def rec(chunk: list[tuple[float, float]]) -> None:
        if len(chunk) < 2:
            return
        if len(chunk) == 2:
            mid = ((chunk[0][0] + chunk[1][0]) * 0.5, (chunk[0][1] + chunk[1][1]) * 0.5)
            fitted.append((chunk[0], mid, chunk[1]))
            return
        p0, ctrl, p2 = fit_quadratic(chunk)
        curve = bezier_points(p0, ctrl, p2, 0.5)
        error = polyline_error(np.asarray(chunk, np.float32), curve)
        if error <= BEZIER_ERR:
            fitted.append((p0, ctrl, p2))
            return
        pivot = max(1, min(len(chunk) - 2, len(chunk) // 2))
        rec(chunk[: pivot + 1])
        rec(chunk[pivot:])

    for part in split_inflections(pts):
        rec(part)
    return fitted


def paint_bezier(
    canvas: np.ndarray,
    covered: np.ndarray,
    p0: tuple[float, float],
    ctrl: tuple[float, float],
    p2: tuple[float, float],
    width: float,
    color: np.ndarray,
    gate: np.ndarray | None = None,
) -> None:
    samples = bezier_points(p0, ctrl, p2, 1.0)
    height, width_px = canvas.shape[:2]
    thickness = max(1, int(round(width)))
    pad = thickness // 2 + 2
    xs = samples[:, 0]
    ys = samples[:, 1]
    x0 = max(0, int(math.floor(float(xs.min()))) - pad)
    y0 = max(0, int(math.floor(float(ys.min()))) - pad)
    x1 = min(width_px, int(math.ceil(float(xs.max()))) + pad + 1)
    y1 = min(height, int(math.ceil(float(ys.max()))) + pad + 1)
    if x1 <= x0 or y1 <= y0:
        return
    layer = np.zeros((y1 - y0, x1 - x0), np.uint8)
    poly = np.round(samples).astype(np.int32)
    poly[:, 0] -= x0
    poly[:, 1] -= y0
    poly[:, 0] = np.clip(poly[:, 0], 0, layer.shape[1] - 1)
    poly[:, 1] = np.clip(poly[:, 1], 0, layer.shape[0] - 1)
    cv2.polylines(layer, [poly.reshape(-1, 1, 2)], False, 255, thickness, cv2.LINE_8)
    radius = max(0, thickness // 2)
    if radius > 0:
        cv2.circle(layer, (int(poly[0, 0]), int(poly[0, 1])), radius, 255, -1, cv2.LINE_8)
        cv2.circle(layer, (int(poly[-1, 0]), int(poly[-1, 1])), radius, 255, -1, cv2.LINE_8)
    yy, xx = np.nonzero(layer)
    if len(xx) == 0:
        return
    canvas[yy + y0, xx + x0] = color
    covered[yy + y0, xx + x0] = True
    if gate is not None:
        gate[yy + y0, xx + x0] = False


def trace_polyline(
    x: int,
    y: int,
    angle: np.ndarray,
    allowed: np.ndarray,
    src: np.ndarray,
    color: np.ndarray,
    max_len: float,
    color_delta: float,
    turn_limit: float = TURN_LIMIT,
) -> list[tuple[float, float]]:
    height, width = allowed.shape

    def walk(sign: float) -> list[tuple[float, float]]:
        px, py = float(x), float(y)
        ang = float(angle[y, x])
        dx, dy = math.cos(ang) * sign, math.sin(ang) * sign
        heading = math.atan2(dy, dx)
        pts = [(px, py)]
        travelled = 0.0
        while travelled < max_len:
            nx = px + dx * 2.0
            ny = py + dy * 2.0
            ix = int(round(nx))
            iy = int(round(ny))
            if not (0 <= ix < width and 0 <= iy < height) or not bool(allowed[iy, ix]):
                break
            if mad_px(src[iy, ix], color) > color_delta:
                break
            tx, ty = math.cos(float(angle[iy, ix])), math.sin(float(angle[iy, ix]))
            if tx * dx + ty * dy < 0:
                tx, ty = -tx, -ty
            if tx * math.cos(heading) + ty * math.sin(heading) < math.cos(turn_limit):
                break
            px, py = nx, ny
            dx, dy = tx, ty
            pts.append((px, py))
            travelled += 2.0
        return pts

    backward = walk(-1.0)
    forward = walk(1.0)
    return list(reversed(backward[:-1])) + forward


def paint_flow_layer(
    canvas: np.ndarray,
    covered: np.ndarray,
    src: np.ndarray,
    angle: np.ndarray,
    region: np.ndarray,
    colors: dict[int, np.ndarray],
    region_ids: list[int],
    mask: np.ndarray | None,
    width: float,
    max_len: float,
    color_delta: float,
    block_size: int,
    overwrite: bool = False,
    turn_limit: float = TURN_LIMIT,
) -> list[dict]:
    strokes: list[dict] = []
    spacing = max(3, int(round(width * 0.5)))
    min_len = 4.0
    radius = min(3, max(0, int(round(width * 0.5))))
    gate = np.ones(covered.shape, dtype=bool) if overwrite else None
    kernel = None
    if radius >= 1:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius * 2 + 1, radius * 2 + 1))
    for rid in region_ids:
        area = region == rid
        if mask is not None:
            area = area & mask
        if int(area.sum()) < 12:
            continue
        core = area
        if kernel is not None:
            eroded = cv2.erode(area.astype(np.uint8), kernel) > 0
            if eroded.any():
                core = eroded
        color = np.asarray(colors[rid], np.float32)
        for _pass in range(12):
            open_px = core & (gate if gate is not None else ~covered)
            ys, xs = np.where(open_px)
            if len(xs) == 0:
                break
            seeds = grid_seeds(xs, ys, spacing)
            open_before = int(open_px.sum())
            for x, y in seeds:
                if gate is None:
                    if covered[y, x]:
                        continue
                elif not gate[y, x]:
                    continue
                poly = trace_polyline(x, y, angle, core, src, color, max_len, color_delta, turn_limit)
                if polyline_length(poly) < min_len:
                    continue
                recs = paint_traced_curve(canvas, covered, src, poly, width, block_size, gate, color)
                if not recs:
                    continue
                strokes.extend(recs)
            open_after = int((core & (gate if gate is not None else ~covered)).sum())
            if open_after == open_before:
                break
    return strokes


def report(name: str, accepted: int, rejected: int, seconds: float, mae: float) -> None:
    print(
        f"{name}: 通過 {accepted}  丟棄 {rejected}  耗時 {seconds:.2f}s  MAE {mae:.2f}",
        flush=True,
    )


def limit_long_side(img: np.ndarray, max_side: int) -> np.ndarray:
    long_side = max(img.shape[0], img.shape[1])
    if long_side <= max_side:
        return img
    scale = max_side / long_side
    width = max(1, int(round(img.shape[1] * scale)))
    height = max(1, int(round(img.shape[0] * scale)))
    return cv2.resize(img, (width, height), interpolation=cv2.INTER_AREA)


def auto_play_duration(stroke_count: int) -> float:
    """網頁播放時長依筆數增減，不必使用者手調。"""
    return float(np.clip(stroke_count / 480.0, 16.0, 90.0))


def paint_image(
    img: np.ndarray,
    duration: float | None,
    seed: int,
    caps: dict[str, int] | None = None,
) -> dict:
    cv2.setRNGSeed(seed)
    rng = np.random.default_rng(seed)
    long_side = max(img.shape[0], img.shape[1])

    height, width = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    angle = structure_orientation(gray)
    sobel_n, gx, gy = gradients(gray)
    face = find_face_roi(hsv)
    if face is None:
        face = (int(width * 0.48), int(height * 0.12), int(width * 0.28), int(height * 0.32))
        print("找不到被頭髮包住的膚色，改用畫面中上的預設範圍")
    badges = accent_mask(hsv, face)
    fx, fy, fw, fh = face
    dark_cut = float(np.percentile(gray, 35))
    dark = gray <= dark_cut
    lit = ~dark
    print(
        f"明暗比例 暗部 {100.0 * dark.mean():.1f}%  亮部 {100.0 * lit.mean():.1f}%  "
        f"分界亮度 {dark_cut:.0f}",
        flush=True,
    )
    src = img.astype(np.float32)
    paint_target, extremum, nx, ny = build_paint_target(src, sobel_n, gx, gy)
    ground = GROUND_BGR.copy()
    canvas = np.empty((height, width, 3), np.float32)
    canvas[:] = ground
    initial_bg = ground.copy()
    unit = long_side / 1024.0
    block = max(90, int(round(120 * unit)))
    stamps = StampCache()
    covered = np.zeros((height, width), bool)
    ordered: list[dict] = []
    layer_report = []
    mae_hist = [mean_error(canvas, src)]
    print(f"初始 MAE {mae_hist[0]:.2f}", flush=True)

    dark_w = 85.0 * unit
    light_w = 32.0 * unit
    base_turn = math.radians(60.0)
    region, region_colors, region_luma = build_color_regions(src, gray, k=24)
    coarse_region, coarse_colors, coarse_luma = build_color_regions(src, gray, k=8, min_area=300)
    coarse_ids = sorted(coarse_luma, key=lambda rid: coarse_luma[rid])
    dark_ids = [rid for rid in coarse_ids if coarse_luma[rid] <= dark_cut]
    light_ids = [rid for rid in coarse_ids if coarse_luma[rid] > dark_cut]
    print(
        f"細色塊 {len(region_luma)}  粗色塊 {len(coarse_ids)}  暗部 {len(dark_ids)}  亮部 {len(light_ids)}  "
        f"筆寬 {dark_w:.0f}/{light_w:.0f}",
        flush=True,
    )

    t0 = time.perf_counter()
    dark_strokes = paint_flow_layer(
        canvas, covered, src, angle, coarse_region, coarse_colors, dark_ids, None,
        dark_w, 120.0 * unit, 45.0, block, turn_limit=base_turn,
    )
    ordered.extend(tag_stage(dark_strokes, STAGE_DARK))
    mae_hist.append(mean_error(canvas, src))
    dark_sec = time.perf_counter() - t0
    report("暗部", len(dark_strokes), 0, dark_sec, mae_hist[-1])
    layer_report.append({"pass": "暗部", "accepted": len(dark_strokes), "rejected": 0, "seconds": round(dark_sec, 2), "mae": round(mae_hist[-1], 2), "width": round(dark_w, 1)})

    t0 = time.perf_counter()
    light_strokes = paint_flow_layer(
        canvas, covered, src, angle, coarse_region, coarse_colors, light_ids, None,
        light_w, 90.0 * unit, 45.0, block, turn_limit=base_turn,
    )
    ordered.extend(tag_stage(light_strokes, STAGE_LIGHT))
    mae_hist.append(mean_error(canvas, src))
    light_sec = time.perf_counter() - t0
    report("亮部", len(light_strokes), 0, light_sec, mae_hist[-1])
    layer_report.append({
        "pass": "亮部",
        "accepted": len(light_strokes),
        "rejected": 0,
        "seconds": round(light_sec, 2),
        "mae": round(mae_hist[-1], 2),
        "width": round(light_w, 1),
    })

    t0 = time.perf_counter()
    gap_strokes, uncovered_left = seal_background(canvas, src, angle, covered, block)
    gap_ok = len(gap_strokes)
    if uncovered_left:
        raise RuntimeError(f"鋪墊後仍有 {uncovered_left} 個像素沒被蓋到")
    gap_strokes = order_by_tone(gap_strokes, region)
    ordered.extend(tag_stage(gap_strokes, STAGE_GAP))
    mae_hist.append(mean_error(canvas, src))
    gap_sec = time.perf_counter() - t0
    report("鋪墊補塊", gap_ok, 0, gap_sec, mae_hist[-1])
    layer_report.append({
        "pass": "鋪墊補塊",
        "accepted": gap_ok,
        "rejected": 0,
        "seconds": round(gap_sec, 2),
        "mae": round(mae_hist[-1], 2),
        "width": 16.0,
        "blocks_left": uncovered_left,
    })
    print(
        f"前段筆數 暗部 {len(dark_strokes)}  亮部 {len(light_strokes)}  補塊 {gap_ok}  "
        f"未覆蓋剩餘 {uncovered_left}",
        flush=True,
    )

    cap_mid_wide = int((caps or {}).get("mid_wide", MID_WIDE_CAP))
    cap_mid_fine = int((caps or {}).get("mid_fine", MID_FINE_CAP))
    cap_bridge = int((caps or {}).get("bridge", BRIDGE_CAP))
    cap_sharp = int((caps or {}).get("sharp", SHARP_CAP))
    cap_highlight = int((caps or {}).get("highlight", HIGHLIGHT_CAP))

    full = np.ones(gray.shape, dtype=bool)
    t0 = time.perf_counter()
    wide_w = 8.0 * unit
    wide_strokes, wide_ok, wide_drop = paint_residual(
        canvas, src, angle, full, rng, stamps, 4, cap_mid_wide, 1.8,
        (8.0 * unit, 18.0 * unit), wide_w, block, max_delta=28.0, gray=gray, oversample=5,
    )
    wide_strokes = order_by_tone(wide_strokes, region)
    ordered.extend(tag_stage(wide_strokes, STAGE_MID8))
    mae_hist.append(mean_error(canvas, src))
    wide_sec = time.perf_counter() - t0
    report("中筆 8px", wide_ok, wide_drop, wide_sec, mae_hist[-1])
    layer_report.append({
        "pass": "中筆 8px",
        "accepted": wide_ok,
        "rejected": wide_drop,
        "seconds": round(wide_sec, 2),
        "mae": round(mae_hist[-1], 2),
        "width": round(wide_w, 1),
    })

    t0 = time.perf_counter()
    fine_w = 4.0 * unit
    fine_strokes, fine_ok, fine_drop = paint_residual(
        canvas, src, angle, full, rng, stamps, 3, cap_mid_fine, 1.8,
        (4.0 * unit, 10.0 * unit), fine_w, block, max_delta=22.0, gray=gray, oversample=5,
    )
    fine_strokes = order_by_tone(fine_strokes, region)
    ordered.extend(tag_stage(fine_strokes, STAGE_MID4))
    mae_hist.append(mean_error(canvas, src))
    fine_sec = time.perf_counter() - t0
    report("中筆 4px", fine_ok, fine_drop, fine_sec, mae_hist[-1])
    layer_report.append({
        "pass": "中筆 4px",
        "accepted": fine_ok,
        "rejected": fine_drop,
        "seconds": round(fine_sec, 2),
        "mae": round(mae_hist[-1], 2),
        "width": round(fine_w, 1),
    })
    print(
        f"中筆結構 8px {wide_ok}/{cap_mid_wide}  4px {fine_ok}/{cap_mid_fine}",
        flush=True,
    )

    t0 = time.perf_counter()
    seam = np.abs(canvas - src).mean(axis=2) > 2.0
    bridge_w = 3.5 * unit
    bridge_strokes, bridge_ok, bridge_drop = paint_residual(
        canvas, src, angle, seam, rng, stamps, max(3, int(round(bridge_w))), cap_bridge, 2.0,
        (4.0 * unit, 8.0 * unit), bridge_w, block, max_delta=36.0, gray=gray, oversample=5,
        min_gain=BRIDGE_MIN_GAIN,
    )
    bridge_strokes = order_by_tone(bridge_strokes, region)
    ordered.extend(tag_stage(bridge_strokes, STAGE_BRIDGE))
    mae_hist.append(mean_error(canvas, src))
    bridge_sec = time.perf_counter() - t0
    report("中細筆", bridge_ok, bridge_drop, bridge_sec, mae_hist[-1])
    layer_report.append({
        "pass": "中細筆",
        "accepted": bridge_ok,
        "rejected": bridge_drop,
        "seconds": round(bridge_sec, 2),
        "mae": round(mae_hist[-1], 2),
        "width": round(bridge_w, 1),
    })

    t0 = time.perf_counter()
    sharp_strokes, sharp_ok, sharp_drop = paint_sharp(
        canvas, src, paint_target, angle, sobel_n, extremum, nx, ny, rng, cap_sharp, block,
    )
    sharp_strokes = order_by_tone(sharp_strokes, region)
    ordered.extend(tag_stage(sharp_strokes, STAGE_SHARP))
    mae_hist.append(mean_error(canvas, src))
    sharp_sec = time.perf_counter() - t0
    report("銳利收尾", sharp_ok, sharp_drop, sharp_sec, mae_hist[-1])
    layer_report.append({
        "pass": "銳利收尾",
        "accepted": sharp_ok,
        "rejected": sharp_drop,
        "seconds": round(sharp_sec, 2),
        "mae": round(mae_hist[-1], 2),
    })

    t0 = time.perf_counter()
    hi_strokes, hi_ok, hi_drop = paint_highlights(
        canvas, src, gray, stamps, angle, block, cap_highlight,
    )
    hi_strokes = order_like_painting(hi_strokes, rng)
    ordered.extend(tag_stage(hi_strokes, STAGE_HIGHLIGHT))
    mae_hist.append(mean_error(canvas, src))
    hi_sec = time.perf_counter() - t0
    report("高光點綴", hi_ok, hi_drop, hi_sec, mae_hist[-1])
    layer_report.append({
        "pass": "高光點綴",
        "accepted": hi_ok,
        "rejected": hi_drop,
        "seconds": round(hi_sec, 2),
        "mae": round(mae_hist[-1], 2),
    })

    if not ordered:
        raise RuntimeError("沒有產生任何筆觸")

    if duration is None:
        duration = auto_play_duration(len(ordered))
        print(f"依筆數自動時長 {duration:.1f}s（{len(ordered)} 筆）", flush=True)

    early_n = len(dark_strokes) + len(light_strokes) + gap_ok
    total, early_used, late_used = assign_time_split(
        ordered[:early_n], ordered[early_n:], duration, rng, early_fraction=0.35,
    )
    early_durs = [s["dur"] for s in ordered[:early_n]]
    early_min = min(early_durs) if early_durs else 0.0
    ground_hex = bgr_to_hex(ground)
    total_sec = dark_sec + light_sec + gap_sec + wide_sec + fine_sec + bridge_sec + sharp_sec + hi_sec
    share = 100.0 * early_used / max(total, 1e-6)
    print(
        f"時間軸 前三層 {early_used:.2f}s ({share:.1f}%)  後段 {late_used:.2f}s ({100.0 - share:.1f}%)  "
        f"前三層單筆最短 {early_min:.4f}s",
        flush=True,
    )
    final_unpainted = int(background_mask(canvas, initial_bg).sum())
    print(f"總筆數 {len(ordered)}", flush=True)
    print(f"unpainted_mask 剩餘 {final_unpainted}", flush=True)
    print("MAE 下降: " + " → ".join(f"{v:.2f}" for v in mae_hist), flush=True)
    print(f"算圖耗時 {total_sec:.2f}s", flush=True)

    return {
        "img": img,
        "canvas": canvas,
        "ordered": ordered,
        "width": width,
        "height": height,
        "duration": total,
        "ground": ground_hex,
        "layer_report": layer_report,
        "mae_hist": mae_hist,
        "total_sec": total_sec,
        "face": (fx, fy, fw, fh),
        "badges": badges,
        "sobel_n": sobel_n,
        "extremum": extremum,
    }


def analyze_image_to_strokes(image_bytes: bytes, seed: int = 42) -> dict:
    """網頁互動：長邊上限 1024（與離線版相同密度），播放時長依筆數自動決定。"""
    data = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("讀不到圖片")
    img = limit_long_side(img, WEB_MAX_SIDE)
    painted = paint_image(img, None, seed, caps=WEB_CAPS)
    ok, buf = cv2.imencode(".jpg", painted["img"], [int(cv2.IMWRITE_JPEG_QUALITY), 86])
    if not ok:
        raise ValueError("原圖編碼失敗")
    return {
        "width": painted["width"],
        "height": painted["height"],
        "ground": painted["ground"],
        "duration": round(float(painted["duration"]), 4),
        "strokeCount": len(painted["ordered"]),
        "image": base64.b64encode(buf.tobytes()).decode("ascii"),
        "strokes": public_strokes(painted["ordered"]),
    }


def build(input_path: Path, out_dir: Path, duration: float, seed: int, layers: int) -> dict:
    img = limit_long_side(imread(input_path), 4096)
    painted = paint_image(img, duration, seed)
    img = painted["img"]
    canvas = painted["canvas"]
    ordered = painted["ordered"]
    height, width = img.shape[:2]
    ground_hex = painted["ground"]
    total = float(painted["duration"])
    fx, fy, fw, fh = painted["face"]
    badges = painted["badges"]
    sobel_n = painted["sobel_n"]
    extremum = painted["extremum"]

    out_dir.mkdir(parents=True, exist_ok=True)
    debug = out_dir / "debug"
    preview = np.clip(canvas, 0, 255).astype(np.uint8)
    imwrite(out_dir / "preview.png", preview)
    gap = np.full((height, 8, 3), 24, np.uint8)
    imwrite(out_dir / "compare.png", np.concatenate([img, gap, preview], axis=1))
    imwrite(debug / "face-ref.png", img[fy : fy + fh, fx : fx + fw])
    imwrite(debug / "face-preview.png", preview[fy : fy + fh, fx : fx + fw])
    guide = np.zeros_like(img)
    guide[:, :, 1] = np.clip(sobel_n * 255, 0, 255)
    guide[extremum] = (255, 255, 255)
    imwrite(debug / "edges.png", guide)
    roi_vis = img.copy()
    cv2.rectangle(roi_vis, (fx, fy), (fx + fw, fy + fh), (0, 220, 0), 2)
    if badges.any():
        tint = roi_vis.astype(np.float32)
        tint[badges] = tint[badges] * 0.45 + np.array([0, 210, 255], np.float32) * 0.55
        roi_vis = np.clip(tint, 0, 255).astype(np.uint8)
    imwrite(debug / "roi.png", roi_vis)

    player = out_dir / "player.html"
    write_player(player, img, ordered, ground_hex, total)
    meta = {
        "width": width,
        "height": height,
        "strokes": len(ordered),
        "duration": round(total, 4),
        "ground": ground_hex,
        "player": str(player),
        "input": str(input_path),
        "layers": painted["layer_report"],
        "requestedLayers": layers,
        "edge_threshold": EDGE_THRESHOLD,
        "detail_brush_size": DETAIL_BRUSH_SIZE,
        "detail_loss_weight": DETAIL_LOSS_WEIGHT,
        "face": [fx, fy, fw, fh],
        "badgePixels": int(badges.sum()),
        "mae": [round(v, 2) for v in painted["mae_hist"]],
        "seconds": round(painted["total_sec"], 2),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"共 {len(ordered)} 筆，時長 {total:.2f} 秒", flush=True)
    print(f"播放器 {player}", flush=True)
    return meta


HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<title>一筆一筆畫出來</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; width: 100%; height: 100%; overflow: hidden;
    background: #141311; color: #efeae2;
    font-family: "Segoe UI", "PingFang TC", "Microsoft JhengHei", sans-serif;
  }
  .stage { display: flex; width: 100%; height: 100%; }
  .pane {
    flex: 1; min-width: 0; position: relative;
    display: flex; align-items: center; justify-content: center;
  }
  .pane + .pane { box-shadow: inset 1px 0 0 #2c2926; }
  .caption {
    position: absolute; top: 18px; left: 22px;
    font-size: 13px; letter-spacing: 0.16em; color: #b7b0a6;
  }
  #ref {
    max-width: calc(100% - 64px);
    max-height: calc(100% - 110px);
    background: __GROUND__;
    box-shadow: 0 18px 50px rgba(0,0,0,.35);
  }
  .board {
    position: relative;
    display: inline-block;
    max-width: calc(100% - 64px);
    max-height: calc(100% - 110px);
    line-height: 0;
  }
  #canvas {
    display: block;
    max-width: 100%;
    max-height: calc(100vh - 110px);
    width: auto;
    height: auto;
    background: __GROUND__;
    box-shadow: 0 18px 50px rgba(0,0,0,.35);
  }
  #brush {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  #status {
    position: absolute; left: 22px; bottom: 16px;
    font-size: 13px; color: #d9d2c8; font-variant-numeric: tabular-nums;
  }
  #bar {
    position: absolute; left: 22px; right: 22px; bottom: 42px;
    height: 2px; background: #2a2724;
  }
  #bar > div { height: 100%; width: 0; background: #e6d3a3; }
</style>
</head>
<body>
<div class="stage">
  <section class="pane">
    <div class="caption">原圖參考</div>
    <img id="ref" alt="原圖參考">
  </section>
  <section class="pane">
    <div class="caption" id="live">逐筆繪製</div>
    <div class="board">
      <canvas id="canvas" width="__W__" height="__H__"></canvas>
      <canvas id="brush" width="__W__" height="__H__"></canvas>
    </div>
    <div id="bar"><div id="fill"></div></div>
    <div id="status">準備中</div>
  </section>
</div>
<script>
const IMAGE = "__IMAGE__";
const PATHS = __PATHS__;
const DURATION = @@DURATION@@;
const GROUND = "__GROUND__";
const FRAME_CAP = 4000;

const ref = document.getElementById("ref");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { alpha: false });
const brush = document.getElementById("brush");
const bctx = brush.getContext("2d", { alpha: true });
const statusEl = document.getElementById("status");
const fillEl = document.getElementById("fill");
const liveEl = document.getElementById("live");

ref.src = "data:image/jpeg;base64," + IMAGE;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.imageSmoothingEnabled = false;

function parsePath(d) {
  const nums = d.split(/[MQ ,]+/).filter(Boolean).map(Number);
  return { x0: nums[0], y0: nums[1], cx: nums[2], cy: nums[3], x1: nums[4], y1: nums[5] };
}
for (const p of PATHS) Object.assign(p, parsePath(p.d));

function qpoint(p, t) {
  const u = 1 - t;
  return [
    u * u * p.x0 + 2 * u * t * p.cx + t * t * p.x1,
    u * u * p.y0 + 2 * u * t * p.cy + t * t * p.y1
  ];
}

function styleKey(p) {
  return p.stroke + "|" + p.width + "|" + p.opacity + "|" + (p.blend || "source-over") + "|" + (p.sharp ? "1" : "0");
}

function setMode(p) {
  ctx.globalCompositeOperation = p.blend === "lighten" ? "lighten" : "source-over";
  ctx.globalAlpha = p.opacity;
  ctx.fillStyle = p.stroke;
  ctx.strokeStyle = p.stroke;
  ctx.lineWidth = p.width;
}

function bresenham(x0, y0, x1, y1) {
  x0 = Math.round(x0); y0 = Math.round(y0);
  x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  const pts = [];
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return pts;
}

function plotSharp(p, t0, t1) {
  const lines = p.width >= 1.5 ? 2 : 1;
  const nx = p.nx || 0;
  const ny = p.ny || 0;
  ctx.beginPath();
  for (let k = 0; k < lines; k++) {
    const pts = bresenham(p.x0 + nx * k, p.y0 + ny * k, p.x1 + nx * k, p.y1 + ny * k);
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 1 : i / (n - 1);
      if (t + 1e-6 >= t0 && t <= t1 + 1e-6) ctx.rect(pts[i][0], pts[i][1], 1, 1);
    }
  }
  ctx.fill();
}

function plotCurve(p, t0, t1) {
  ctx.beginPath();
  if (t0 <= 0 && t1 >= 1) {
    ctx.moveTo(p.x0, p.y0);
    ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1);
  } else {
    const steps = Math.max(2, Math.ceil((t1 - t0) * 8));
    let [x, y] = qpoint(p, t0);
    ctx.moveTo(x, y);
    for (let i = 1; i <= steps; i++) {
      const t = t0 + (t1 - t0) * (i / steps);
      [x, y] = qpoint(p, t);
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

function brushPoint(p, t) {
  if (p.sharp) {
    return [p.x0 + (p.x1 - p.x0) * t, p.y0 + (p.y1 - p.y0) * t];
  }
  return qpoint(p, t);
}

const trail = [];
function rememberBrush(x, y) {
  const last = trail[trail.length - 1];
  if (last && Math.abs(last[0] - x) < 0.4 && Math.abs(last[1] - y) < 0.4) return;
  trail.push([x, y]);
  if (trail.length > 5) trail.shift();
}

function drawBrush() {
  bctx.clearRect(0, 0, brush.width, brush.height);
  const n = trail.length;
  for (let i = 0; i < n; i++) {
    const x = trail[i][0];
    const y = trail[i][1];
    const age = (i + 1) / n;
    const radius = 2.5 + 4.5 * age;
    const glow = bctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, "rgba(255, 255, 255, " + (0.95 * age).toFixed(3) + ")");
    glow.addColorStop(0.38, "rgba(220, 240, 255, " + (0.45 * age).toFixed(3) + ")");
    glow.addColorStop(1, "rgba(220, 240, 255, 0)");
    bctx.save();
    bctx.globalCompositeOperation = "lighter";
    bctx.shadowColor = "rgba(255, 255, 255, " + (0.85 * age).toFixed(3) + ")";
    bctx.shadowBlur = 3 + 6 * age;
    bctx.fillStyle = glow;
    bctx.beginPath();
    bctx.arc(x, y, radius, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }
}

function noteStroke(p, t) {
  const xy = brushPoint(p, t);
  rememberBrush(xy[0], xy[1]);
}

function paintPartial(p, t0, t1) {
  setMode(p);
  if (p.sharp) plotSharp(p, t0, t1);
  else plotCurve(p, t0, t1);
}

function paintBatch(batch) {
  setMode(batch[0]);
  if (batch[0].sharp) {
    ctx.beginPath();
    for (const p of batch) {
      const lines = p.width >= 1.5 ? 2 : 1;
      const nx = p.nx || 0;
      const ny = p.ny || 0;
      for (let k = 0; k < lines; k++) {
        for (const [x, y] of bresenham(p.x0 + nx * k, p.y0 + ny * k, p.x1 + nx * k, p.y1 + ny * k)) {
          ctx.rect(x, y, 1, 1);
        }
      }
    }
    ctx.fill();
    return;
  }
  ctx.beginPath();
  for (const p of batch) {
    ctx.moveTo(p.x0, p.y0);
    ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1);
  }
  ctx.stroke();
}

let cursor = 0;
let partial = 0;
let startTime = 0;
let started = false;
window.__PAINT_DONE__ = false;
window.__CURSOR__ = 0;
window.__STROKE_COUNT__ = PATHS.length;
window.__DURATION__ = DURATION;

function ground() {
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function frame(now) {
  const elapsed = (now - startTime) / 1000;
  let drawn = 0;
  while (cursor < PATHS.length && drawn < FRAME_CAP) {
    const p = PATHS[cursor];
    if (elapsed < p.start) break;
    const end = p.start + p.dur;
    const target = elapsed >= end ? 1 : Math.max(0, (elapsed - p.start) / p.dur);
    if (partial > 0 || target < 1 || p.opacity !== 1) {
      if (target > partial) {
        paintPartial(p, partial, target);
        noteStroke(p, target);
        partial = target;
        drawn++;
      }
      if (partial >= 0.999 || elapsed >= end) {
        cursor++;
        partial = 0;
        continue;
      }
      break;
    }
    const key = styleKey(p);
    const batch = [p];
    let j = cursor + 1;
    while (j < PATHS.length && drawn + batch.length < FRAME_CAP) {
      const q = PATHS[j];
      if (elapsed < q.start + q.dur || q.opacity !== 1 || styleKey(q) !== key) break;
      batch.push(q);
      j++;
    }
    paintBatch(batch);
    const from = Math.max(0, batch.length - 5);
    for (let i = from; i < batch.length; i++) noteStroke(batch[i], 1);
    cursor = j;
    partial = 0;
    drawn += batch.length;
  }
  window.__CURSOR__ = cursor;
  const shown = Math.min(PATHS.length, cursor + (partial > 0 ? 1 : 0));
  const ratio = PATHS.length ? shown / PATHS.length : 1;
  fillEl.style.width = (ratio * 100).toFixed(2) + "%";
  if (cursor >= PATHS.length) {
    statusEl.textContent = "繪製完成";
    liveEl.textContent = "繪製完成";
    window.__PAINT_DONE__ = true;
    trail.length = 0;
    bctx.clearRect(0, 0, brush.width, brush.height);
    return;
  }
  drawBrush();
  const stage = PATHS[cursor] && PATHS[cursor].stage ? PATHS[cursor].stage : "";
  statusEl.textContent = "階段：" + stage + " ｜ 即時繪製 " + shown + " / " + PATHS.length;
  requestAnimationFrame(frame);
}

function begin() {
  if (started) return;
  started = true;
  startTime = performance.now();
  requestAnimationFrame(frame);
}

function restart() {
  started = false;
  cursor = 0;
  partial = 0;
  trail.length = 0;
  bctx.clearRect(0, 0, brush.width, brush.height);
  window.__PAINT_DONE__ = false;
  window.__CURSOR__ = 0;
  liveEl.textContent = "逐筆繪製";
  ground();
  begin();
}

window.__begin = begin;
window.__restart = restart;
ground();
window.__READY__ = true;
if (!navigator.webdriver) begin();
addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "r") restart();
});
</script>
</body>
</html>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="分析參考圖並產生逐筆播放器")
    parser.add_argument("--input", type=Path, default=ROOT / "input" / "reference.png")
    parser.add_argument("--out", type=Path, default=ROOT / "output")
    parser.add_argument("--duration", type=float, default=204.0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--layers", type=int, default=LAYER_COUNT)
    args = parser.parse_args()
    build(args.input, args.out, args.duration, args.seed, args.layers)


if __name__ == "__main__":
    main()
