"""一筆一筆把參考圖畫出來：分析、產生播放器、錄成 MP4。

用法（在 stroke-paint 目錄）:
  .venv\\Scripts\\python run.py
  .venv\\Scripts\\python run.py --skip-record
  .venv\\Scripts\\python run.py --input input\\reference.jpg --duration 204
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

    parser = argparse.ArgumentParser(description="產生逐筆繪畫播放器並錄成 1920x1080 H.264")
    parser.add_argument("--input", type=Path, default=ROOT / "input" / "reference.jpg")
    parser.add_argument("--out", type=Path, default=ROOT / "output")
    parser.add_argument("--duration", type=float, default=204.0, help="整段繪製秒數，預設 3 分 24 秒")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--layers", type=int, default=5)
    parser.add_argument("--skip-record", action="store_true", help="只產生 HTML，不錄影")
    args = parser.parse_args()

    from build_strokes import build

    meta = build(args.input, args.out, args.duration, args.seed, args.layers)
    if args.skip_record:
        return
    from record_video import record

    record(meta)


if __name__ == "__main__":
    main()
