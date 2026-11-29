"""用無頭 Chrome 把播放器錄成 1920×1080，再轉成 H.264 MP4。

先試獨立顯卡（ANGLE + D3D11，強制高效能 GPU）。
若畫布落在核顯就改走核顯；兩邊都拿不到硬體時才用 SwiftShader。
"""

from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent

BASE_ARGS = [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--autoplay-policy=no-user-gesture-required",
    "--hide-scrollbars",
]

DISCRETE_ARGS = BASE_ARGS + [
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=d3d11",
    "--enable-gpu-rasterization",
    "--disable-software-rasterizer",
    "--disable-gpu-sandbox",
    "--force-high-performance-gpu",
]

INTEGRATED_ARGS = BASE_ARGS + [
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=d3d11",
    "--enable-gpu-rasterization",
    "--disable-software-rasterizer",
    "--disable-gpu-sandbox",
    "--force-low-power-gpu",
]

SOFTWARE_ARGS = BASE_ARGS + [
    "--use-gl=swiftshader",
    "--enable-webgl",
]

PROBE_JS = """() => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  if (!gl) return { renderer: "", vendor: "" };
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  if (!ext) {
    return { renderer: gl.getParameter(gl.RENDERER) || "", vendor: gl.getParameter(gl.VENDOR) || "" };
  }
  return {
    renderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "",
    vendor: gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || ""
  };
}"""


def list_adapter_names() -> list[str]:
    script = "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"
    try:
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command", script],
            text=True,
            timeout=30,
            encoding="utf-8",
            errors="replace",
        )
    except (subprocess.SubprocessError, OSError):
        return []
    return [line.strip() for line in out.splitlines() if line.strip()]


def adapter_kind(name: str) -> str:
    n = name.lower()
    if any(k in n for k in ["nvidia", "geforce", "quadro", "rtx", "gtx"]):
        return "discrete"
    if any(k in n for k in ["radeon rx", "radeon pro", "radeon rx"]):
        return "discrete"
    if "intel" in n or "uhd" in n or "iris" in n:
        return "integrated"
    if "radeon" in n and "graphics" in n:
        return "integrated"
    return "other"


def renderer_kind(renderer: str) -> str:
    r = (renderer or "").lower()
    if not r or any(k in r for k in ["swiftshader", "llvmpipe", "softpipe", "basic render"]):
        return "software"
    if any(k in r for k in ["nvidia", "geforce", "quadro", "rtx", "gtx"]):
        return "discrete"
    if "radeon rx" in r or "radeon pro" in r:
        return "discrete"
    if any(k in r for k in ["intel", "uhd graphics", "iris"]):
        return "integrated"
    if "radeon" in r and "graphics" in r:
        return "integrated"
    return "unknown"


def probe(playwright, args: list[str], channel: str | None) -> dict:
    launch = dict(
        headless=True,
        args=args,
        ignore_default_args=["--disable-gpu"],
    )
    if channel:
        launch["channel"] = channel
    browser = playwright.chromium.launch(**launch)
    try:
        page = browser.new_page()
        page.set_content("<!DOCTYPE html><meta charset='utf-8'><title>gpu</title>")
        info = page.evaluate(PROBE_JS)
        info["browser"] = browser.version
        return info
    finally:
        browser.close()


def choose_gpu(playwright) -> tuple[str, list[str], dict, str | None]:
    adapters = list_adapter_names()
    kinds = {adapter_kind(name) for name in adapters}
    print("顯示卡:", "、".join(adapters) if adapters else "（沒有列舉到）")
    channel = "chrome"
    profiles: list[tuple[str, list[str]]] = [("discrete", DISCRETE_ARGS)]
    if "integrated" in kinds:
        profiles.append(("integrated", INTEGRATED_ARGS))
    else:
        print("這台機器沒有列舉到核顯，獨顯不可用時會改走軟體渲染。")
    profiles.append(("software", SOFTWARE_ARGS))

    last_error = None
    for name, args in profiles:
        for use_channel in (channel, None):
            label = use_channel or "playwright-chromium"
            try:
                info = probe(playwright, args, use_channel)
            except Exception as exc:  # 啟動失敗就換下一個設定
                last_error = exc
                print(f"探測 {name} / {label} 失敗: {exc}")
                continue
            kind = renderer_kind(info.get("renderer", ""))
            print(f"探測 {name} / {label}: {info.get('renderer') or '（無 renderer）'} → {kind}")
            if name == "software" or kind != "software":
                info["profile"] = name
                info["channel"] = use_channel
                info["adapterKind"] = kind
                return name, args, info, use_channel
            break
    raise RuntimeError(f"瀏覽器無法啟動: {last_error}")


def ffmpeg_exe() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def transcode(webm: Path, mp4: Path) -> str:
    ffmpeg = ffmpeg_exe()
    listed = subprocess.run(
        [ffmpeg, "-hide_banner", "-encoders"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    ).stdout
    attempts: list[tuple[str, list[str]]] = []
    if "h264_nvenc" in listed:
        attempts.append(
            (
                "h264_nvenc",
                ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "18", "-b:v", "8M", "-maxrate", "12M", "-bufsize", "16M"],
            )
        )
    if "h264_qsv" in listed:
        attempts.append(("h264_qsv", ["-c:v", "h264_qsv", "-global_quality", "20"]))
    if "h264_amf" in listed:
        attempts.append(
            ("h264_amf", ["-c:v", "h264_amf", "-rc", "cqp", "-qp_i", "18", "-qp_p", "18"])
        )
    attempts.append(("libx264", ["-c:v", "libx264", "-preset", "medium", "-crf", "18"]))

    vf = (
        "scale=1920:1080:force_original_aspect_ratio=decrease,"
        "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x141311,"
        "format=yuv420p"
    )
    errors = []
    for name, enc in attempts:
        cmd = [
            ffmpeg, "-y", "-i", str(webm),
            "-vf", vf,
            *enc,
            "-movflags", "+faststart",
            "-an",
            str(mp4),
        ]
        print("轉檔:", " ".join(enc))
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if result.returncode == 0 and mp4.exists() and mp4.stat().st_size > 10000:
            return name
        tail = (result.stderr or "")[-500:]
        errors.append(f"{name}: {tail}")
        print(f"{name} 失敗，改下一個編碼器")
    raise RuntimeError("MP4 轉檔失敗\n" + "\n".join(errors))


def record(meta: dict) -> Path:
    from playwright.sync_api import sync_playwright

    player = Path(meta["player"])
    out_dir = player.parent
    recordings = out_dir / "recordings"
    recordings.mkdir(parents=True, exist_ok=True)
    mp4 = out_dir / "painting.mp4"

    with sync_playwright() as playwright:
        profile, args, info, channel = choose_gpu(playwright)
        print(f"錄製使用 {profile}，renderer = {info.get('renderer')}")
        launch = dict(headless=True, args=args, ignore_default_args=["--disable-gpu"])
        if channel:
            launch["channel"] = channel
        browser = playwright.chromium.launch(**launch)
        try:
            context = browser.new_context(
                viewport={"width": 1920, "height": 1080},
                device_scale_factor=1,
                record_video_dir=str(recordings),
                record_video_size={"width": 1920, "height": 1080},
            )
            page = context.new_page()
            page.on("pageerror", lambda err: print("頁面錯誤:", err))
            video = page.video
            page.goto(player.resolve().as_uri())
            page.wait_for_function("() => window.__READY__ === true", timeout=30000)
            page.evaluate("() => window.__begin()")
            timeout_s = float(meta["duration"]) + 25
            deadline = time.time() + timeout_s
            last = -1
            done = False
            while time.time() < deadline:
                state = page.evaluate(
                    "() => ({done: !!window.__PAINT_DONE__, cursor: window.__CURSOR__ || 0, total: window.__STROKE_COUNT__ || 0})"
                )
                if state["cursor"] != last:
                    print(f"  筆畫 {state['cursor']} / {state['total']}", flush=True)
                    last = state["cursor"]
                if state["done"]:
                    done = True
                    break
                page.wait_for_timeout(1500)
            if not done:
                print("繪製逾時，仍會把已經錄到的畫面輸出。")
            page.wait_for_timeout(2000)
            webm = Path(video.path()) if video is not None else None
            context.close()
        finally:
            browser.close()

    if webm is None or not webm.exists():
        raise RuntimeError("沒有找到錄製的 webm")
    encoder = transcode(webm, mp4)
    meta = dict(meta)
    meta["video"] = str(mp4)
    meta["encoder"] = encoder
    meta["gpuProfile"] = profile
    meta["gpuRenderer"] = info.get("renderer", "")
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"MP4: {mp4}")
    print(f"編碼器: {encoder}")
    return mp4


def main() -> None:
    meta_path = ROOT / "output" / "meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    record(meta)


if __name__ == "__main__":
    main()
