"""給 Vue 前端用的逐筆繪製接口。

本機在 stroke-paint 目錄啟動:
  .venv\\Scripts\\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000

Render 啟動:
  uvicorn api:app --host 0.0.0.0 --port $PORT
跨域來源用環境變數 ALLOWED_ORIGINS，以逗號分隔。未設定時只允許本機 Vite。
"""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from build_strokes import analyze_image_to_strokes

MAX_BYTES = 8 * 1024 * 1024
MAX_VIDEO_BYTES = 80 * 1024 * 1024
ALLOWED_SUFFIX = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

LOCAL_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "")
    origins = [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    return origins or LOCAL_ORIGINS


app = FastAPI(title="Stroke Paint")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@app.post("/api/stroke-paint")
async def stroke_paint(
    file: UploadFile = File(...),
    seed: int = Form(42),
) -> dict:
    name = (file.filename or "").lower()
    suffix = name[name.rfind(".") :] if "." in name else ""
    content_type = (file.content_type or "").lower()
    if suffix not in ALLOWED_SUFFIX and not content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="請上傳 jpg、png 或 webp 圖片")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="沒有收到圖片")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="圖片請小於 8MB")

    try:
        return analyze_image_to_strokes(data, seed=seed)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"產生筆觸失敗: {exc}") from exc


@app.post("/api/transcode-mp4")
async def transcode_mp4(file: UploadFile = File(...)) -> FileResponse:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="沒有收到影片")
    if len(data) > MAX_VIDEO_BYTES:
        raise HTTPException(status_code=400, detail="影片太大，無法轉檔")

    from record_video import ffmpeg_exe

    handle, raw_path = tempfile.mkstemp(suffix=".webm")
    os.close(handle)
    src = Path(raw_path)
    dest = src.with_suffix(".mp4")
    src.write_bytes(data)
    try:
        ffmpeg = ffmpeg_exe()
        result = subprocess.run(
            [
                ffmpeg,
                "-y",
                "-i",
                str(src),
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                "-movflags",
                "+faststart",
                "-an",
                str(dest),
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if result.returncode != 0 or not dest.exists() or dest.stat().st_size < 1000:
            raise HTTPException(status_code=500, detail="轉成 MP4 失敗")
        return FileResponse(dest, media_type="video/mp4", filename="stroke-paint.mp4")
    finally:
        src.unlink(missing_ok=True)
