"""Build seamless equirect relight maps from the conservatory panorama.

map-a.webp  R window, G lamp, B sun patch, A illumination
map-b.webp  R normal X, G normal Y, B vegetation, A detail
"""

from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import (
    binary_closing,
    binary_dilation,
    binary_fill_holes,
    binary_opening,
    gaussian_filter,
    label,
    sobel,
    zoom,
)

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "public" / "conservatory" / "library-360.jpg"
OUT = ROOT / "public" / "conservatory" / "relight"
WIDTH = 2048
HEIGHT = 1024


def blur(image: np.ndarray, sigma_y: float, sigma_x: float) -> np.ndarray:
    return gaussian_filter(image, sigma=(sigma_y, sigma_x), mode=("nearest", "wrap"))


def smoothstep(edge0: float, edge1: float, value: np.ndarray) -> np.ndarray:
    t = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def pole_flatten(image: np.ndarray, rows: int) -> np.ndarray:
    out = image.copy()
    for y in range(rows):
        weight = 1.0 - y / rows
        anchor = out[rows]
        out[y] = anchor * weight + out[y] * (1.0 - weight)
        out[HEIGHT - 1 - y] = out[HEIGHT - 1 - rows] * weight + out[HEIGHT - 1 - y] * (1.0 - weight)
    return out


def main() -> None:
    source = Image.open(SRC).convert("RGB").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    rgb = np.asarray(source, dtype=np.float32) / 255.0
    red = rgb[:, :, 0]
    green = rgb[:, :, 1]
    blue = rgb[:, :, 2]
    luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue
    warmth = red - blue
    vegetation = np.clip((green - np.maximum(red, blue)) * 2.4, 0.0, 1.0)
    y_norm = np.linspace(0.0, 1.0, HEIGHT, dtype=np.float32)[:, None]

    illum = blur(luma, 18.0, 28.0)
    illum = illum / max(float(np.percentile(illum, 98)), 1e-4)
    illum = np.clip(illum, 0.0, 1.0)

    window_band = smoothstep(0.08, 0.16, y_norm) * (1.0 - smoothstep(0.58, 0.7, y_norm))
    window_luma = luma[window_band[:, 0] > 0.5]
    window_lo = float(np.percentile(window_luma, 82))
    window_hi = float(np.percentile(window_luma, 96))
    window = smoothstep(window_lo, max(window_hi, window_lo + 0.04), luma)
    window *= (1.0 - vegetation) * window_band
    window = np.clip(blur(window, 1.6, 2.2), 0.0, 1.0)

    # Lamps are compact warm peaks (pendants and sconces). The search runs at
    # half resolution so a fixture stays one blob, then the mask is scaled back.
    half_h, half_w = HEIGHT // 2, WIDTH // 2
    half = np.asarray(
        source.resize((half_w, half_h), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    half_luma = 0.2126 * half[:, :, 0] + 0.7152 * half[:, :, 1] + 0.0722 * half[:, :, 2]
    half_warm = half[:, :, 0] - half[:, :, 2]
    half_veg = np.clip((half[:, :, 1] - np.maximum(half[:, :, 0], half[:, :, 2])) * 2.4, 0.0, 1.0)
    half_y = np.linspace(0.0, 1.0, half_h, dtype=np.float32)[:, None]
    half_band = smoothstep(0.08, 0.18, half_y) * (1.0 - smoothstep(0.52, 0.66, half_y))
    band_luma = half_luma[half_band[:, 0] > 0.5]
    win_lo = float(np.percentile(band_luma, 92))
    win_hi = float(np.percentile(band_luma, 99))
    half_window = smoothstep(win_lo, max(win_hi, win_lo + 0.04), half_luma)
    half_window *= (1.0 - half_veg) * half_band
    half_window = np.clip(blur(half_window, 1.2, 1.6), 0.0, 1.0)
    window_near = blur(half_window, 14.0, 18.0)
    half_peak = half_luma - blur(half_luma, 10.0, 14.0)
    seed = binary_closing(
        (half_peak > 0.06)
        & (half_warm > 0.04)
        & (half_luma > 0.3)
        & (half_veg < 0.35)
        & (half_window < 0.15)
        & (half_y < 0.58),
        iterations=1,
    )
    labels, count = label(seed)
    half_lamp = np.zeros((half_h, half_w), dtype=np.float32)
    kept = 0
    for index in range(1, count + 1):
        ys, xs = np.where(labels == index)
        area = int(ys.size)
        if area < 8 or area > 1200:
            continue
        height = int(ys.max() - ys.min() + 1)
        width = int(xs.max() - xs.min() + 1)
        if width > 110 or height > 90 or area / (height * width) < 0.25:
            continue
        # Cabinet globes sit well below the shades. A warm sphere there is not a lamp.
        if float(ys.mean()) / half_h > 0.48:
            continue
        green_ratio = float(half[ys, xs, 1].mean()) / max(float(half[ys, xs, 0].mean()), 1e-4)
        orange = green_ratio <= 0.68
        aspect = width / max(height, 1)
        # A woven shade is one warm blob with a hot core. Leaf spots stay small and yellow.
        hot_shade = (
            float(half_luma[ys, xs].max()) > 0.7
            and orange
            and area >= 40
            and 0.55 <= aspect <= 1.8
        )
        if hot_shade:
            if float(window_near[ys, xs].mean()) > 0.08:
                continue
        else:
            if area > 500:
                continue
            woven = (
                float(half_luma[ys, xs].mean()) >= 0.38
                and float(half_luma[ys, xs].max()) >= 0.6
                and green_ratio <= 0.62
                and area >= 80
                and 0.6 <= aspect <= 1.6
            )
            if not woven and (float(half_luma[ys, xs].mean()) < 0.42 or float(half_warm[ys, xs].mean()) < 0.07):
                continue
            if float(window_near[ys, xs].mean()) > 0.04:
                continue
            if not orange:
                continue
        half_lamp[ys, xs] = 1.0
        kept += 1
    # The dark weave of a basket is redder than the leaves around it. Grow from
    # the lit rim, then keep a disk so the shade lights up without taking the beam.
    weave = (
        (half[:, :, 0] > half[:, :, 1] * 1.25)
        & (half[:, :, 0] > half[:, :, 2] + 0.03)
        & (half_luma > 0.06)
        & (half_luma < 0.55)
        & (half_y < 0.25)
    )
    hot_core = (half_luma > 0.6) & (half[:, :, 0] > half[:, :, 2] + 0.05) & (half_y < 0.3)
    lamp_labels, lamp_count = label(half_lamp > 0)
    for index in range(1, lamp_count + 1):
        ys, xs = np.where(lamp_labels == index)
        if float(ys.mean()) / half_h > 0.25:
            continue
        grown = np.zeros((half_h, half_w), dtype=bool)
        grown[ys, xs] = True
        for _ in range(14):
            grown = binary_dilation(grown) & (grown | weave)
        for _ in range(6):
            grown = binary_dilation(grown) & (grown | hot_core)
        grown = binary_fill_holes(grown)
        fys, fxs = np.where(grown)
        center_y = float(np.median(fys))
        center_x = float(np.median(fxs))
        y0 = max(0, int(center_y) - 24)
        y1 = min(half_h, int(center_y) + 25)
        x0 = max(0, int(center_x) - 24)
        x1 = min(half_w, int(center_x) + 25)
        yy, xx = np.mgrid[y0:y1, x0:x1]
        dist = np.sqrt((yy - center_y) ** 2 + (xx - center_x) ** 2)
        shade = (dist <= 20.0) & weave[y0:y1, x0:x1]
        half_lamp[y0:y1, x0:x1] = np.maximum(half_lamp[y0:y1, x0:x1], shade.astype(np.float32))
        radius = np.sqrt((fys - center_y) ** 2 + (fxs - center_x) ** 2)
        disk = radius <= 20.0
        half_lamp[fys[disk], fxs[disk]] = 1.0
    # A bright cluster sitting inside foliage is a sunlit plant, not a lamp.
    detail = np.abs(half_luma - blur(half_luma, 1.2, 1.6))
    foliage = (
        (half[:, :, 1] > half[:, :, 2] + 0.04)
        & (detail > 0.02)
        & (half_luma < 0.42)
        & (half[:, :, 1] > half[:, :, 0] * 0.65)
    )
    planted, plant_count = label(half_lamp > 0.2)
    for index in range(1, plant_count + 1):
        ys, xs = np.where(planted == index)
        if ys.size < 15:
            continue
        comp = np.zeros((half_h, half_w), dtype=bool)
        comp[ys, xs] = True
        ring = binary_dilation(comp, iterations=7) & ~binary_dilation(comp, iterations=1)
        if float(foliage[ring].mean()) <= 0.2:
            continue
        if float(detail[ys, xs].mean()) > 0.07 and ys.size < 500:
            half_lamp[ys, xs] = 0.0
            kept -= 1
            continue
        if ys.size > 400:
            hottest = int(np.argmax(half_luma[ys, xs]))
            hot_y = float(ys[hottest])
            hot_x = float(xs[hottest])
            dist = np.sqrt((ys - hot_y) ** 2 + (xs - hot_x) ** 2)
            half_lamp[ys, xs] = 0.0
            half_lamp[ys[dist <= 10.0], xs[dist <= 10.0]] = 1.0
    # A second shade can hang just under a lamp, inside the window glare,
    # where it never rises above the blurred peak. Keep the warm body
    # directly beneath the lamp and drop thin rails that run off it.
    under_shade = (
        (half_luma > 0.32)
        & (half_luma < 0.55)
        & (half_warm > 0.24)
        & (half[:, :, 1] < half[:, :, 0] * 0.78)
        & (half_window < 0.08)
    )
    anchors, anchor_count = label(half_lamp > 0.35)
    hung = np.zeros((half_h, half_w), dtype=bool)
    for index in range(1, anchor_count + 1):
        ys, xs = np.where(anchors == index)
        if ys.size < 20:
            continue
        center_x = float(xs.mean())
        y0 = int(ys.max()) + 2
        y1 = min(half_h, int(ys.max()) + 28)
        x0 = max(0, int(center_x) - 10)
        x1 = min(half_w, int(center_x) + 11)
        if y1 - y0 < 12:
            continue
        sub = under_shade[y0:y1, x0:x1] & (half_lamp[y0:y1, x0:x1] < 0.15)
        pieces, piece_count = label(sub)
        for piece in range(1, piece_count + 1):
            ays, axs = np.where(pieces == piece)
            if ays.size < 80 or ays.size > 320:
                continue
            height = int(ays.max() - ays.min() + 1)
            width = int(axs.max() - axs.min() + 1)
            if height < 12 or width < 10 or width > 22:
                continue
            if abs((x0 + float(axs.mean())) - center_x) > 8:
                continue
            if float(window_near[y0 + ays, x0 + axs].mean()) > 0.10:
                continue
            top = int(ays.min())
            keep = ays <= top + 16
            hung[y0 + ays[keep], x0 + axs[keep]] = True
            kept += 1
    if hung.any():
        hung = binary_fill_holes(binary_opening(hung, iterations=1))
        half_lamp[hung] = 1.0
    # Sun on a diagonal beam makes a thin streak. A shade is round.
    streaks, streak_count = label(half_lamp > 0.5)
    for index in range(1, streak_count + 1):
        ys, xs = np.where(streaks == index)
        if ys.size < 12:
            continue
        centered = np.vstack([ys - ys.mean(), xs - xs.mean()])
        minor, major = np.sqrt(np.maximum(np.linalg.eigvalsh(np.cov(centered)), 1e-6))
        if minor < 0.4 or major / minor < 2.6:
            continue
        correlation = float(np.corrcoef(ys.astype(np.float64), xs.astype(np.float64))[0, 1])
        if abs(correlation) > 0.7:
            half_lamp[ys, xs] = 0.0
            kept -= 1
    # The radius disk climbs onto the ceiling and lights the planks above a
    # shade. Keep the bright fixture; drop the dark slab above and beside it.
    # A dark woven basket is the opposite case (its bright rim is a thin slice
    # of a wide shade) and is left whole.
    bodies, body_count = label(half_lamp > 0.5)
    for index in range(1, body_count + 1):
        ys, xs = np.where(bodies == index)
        if ys.size < 40:
            continue
        bright = half_luma[ys, xs] > 0.36
        if int(bright.sum()) < 24:
            continue
        by, bx = ys[bright], xs[bright]
        bright_width = float(np.percentile(bx, 92) - np.percentile(bx, 8))
        mask_width = float(xs.max() - xs.min())
        if bright_width < mask_width * 0.45 and float(np.median(by)) < float(np.median(ys)) + 4:
            continue
        top = int(np.percentile(by, 12)) - 1
        left = int(np.percentile(bx, 8)) - 5
        right = int(np.percentile(bx, 92)) + 5
        dark = half_luma[ys, xs] < 0.24
        drop = (ys < top) & dark
        drop |= ((xs < left) | (xs > right)) & dark & (ys < int(np.median(by)) + 4)
        if int(drop.sum()) > 40 and float(half_luma[ys[drop], xs[drop]].mean()) < 0.22:
            half_lamp[ys[drop], xs[drop]] = 0.0
    half_lamp = np.clip(blur(half_lamp, 1.6, 2.0), 0.0, 1.0)
    lamp = np.clip(zoom(half_lamp, 2.0, order=1), 0.0, 1.0)
    print(f"lamps {kept}")

    floor = smoothstep(0.56, 0.68, y_norm)
    floor_luma = luma[y_norm[:, 0] > 0.62]
    patch_lo = float(np.percentile(floor_luma, 68))
    patch_hi = float(np.percentile(floor_luma, 90))
    patch = smoothstep(patch_lo, max(patch_hi, patch_lo + 0.03), luma)
    patch *= floor * smoothstep(-0.02, 0.08, warmth) * (1.0 - window)
    patch = np.clip(blur(patch, 1.4, 2.0), 0.0, 1.0)

    dx = sobel(np.pad(luma, ((0, 0), (2, 2)), mode="wrap")[:, 2:-2], axis=1)
    dy = sobel(luma, axis=0)
    scale = 2.8
    normal_x = np.clip(0.5 - dx * scale, 0.0, 1.0)
    normal_y = np.clip(0.5 - dy * scale, 0.0, 1.0)
    pole = np.clip(np.minimum(y_norm, 1.0 - y_norm) / 0.045, 0.0, 1.0)
    normal_x = normal_x * pole + 0.5 * (1.0 - pole)
    normal_y = normal_y * pole + 0.5 * (1.0 - pole)

    detail = np.clip(np.abs(luma - blur(luma, 1.2, 1.6)) * 6.0, 0.0, 1.0)

    window = pole_flatten(window, 10)
    lamp = pole_flatten(lamp, 10)
    patch = pole_flatten(patch, 10)
    illum = pole_flatten(illum, 10)
    vegetation = pole_flatten(vegetation, 10)
    detail = pole_flatten(detail, 10)

    def channel(image: np.ndarray) -> np.ndarray:
        return np.clip(np.round(image * 255.0), 0, 255).astype(np.uint8)

    map_a = np.dstack((channel(window), channel(lamp), channel(patch), channel(illum)))
    map_b = np.dstack((channel(normal_x), channel(normal_y), channel(vegetation), channel(detail)))
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(map_a, "RGBA").save(OUT / "map-a.webp", "WEBP", quality=82, method=6)
    Image.fromarray(map_b, "RGBA").save(OUT / "map-b.webp", "WEBP", quality=82, method=6)
    print(f"window {window.mean():.3f} lamp {lamp.mean():.3f} patch {patch.mean():.3f}")


if __name__ == "__main__":
    main()
