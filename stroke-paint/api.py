"""給 Vue 前端用的逐筆繪製接口。

本機在 stroke-paint 目錄啟動:
  .venv\\Scripts\\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000

Render 啟動:
  uvicorn api:app --host 0.0.0.0 --port $PORT
跨域來源用環境變數 ALLOWED_ORIGINS，以逗號分隔。
資料庫用環境變數 DATABASE_URL，不把連線字串寫進程式。
"""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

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
VERCEL_ORIGIN = "https://genart-studio.vercel.app"
_engine: Engine | None = None


def allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "")
    extra = [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    origins: list[str] = []
    for origin in [*LOCAL_ORIGINS, VERCEL_ORIGIN, *extra]:
        if origin not in origins:
            origins.append(origin)
    return origins


def _database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def database_status() -> str:
    url = _database_url()
    if not url:
        return "unconfigured"
    global _engine
    try:
        if _engine is None:
            _engine = create_engine(
                url,
                pool_pre_ping=True,
                pool_size=1,
                max_overflow=0,
                pool_recycle=300,
                connect_args={"connect_timeout": 20},
            )
        with _engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        return "error"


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
def health() -> dict[str, object]:
    return {"ok": True, "database": database_status()}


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
