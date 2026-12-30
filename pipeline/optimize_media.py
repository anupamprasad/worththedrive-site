#!/usr/bin/env python3
"""Make the light, web-only copies of a trip's media. Safe to repeat: skips files that already exist.

  img/<name>.jpg   -> <name>-480.webp, <name>-800.webp, <name>-1600.webp   (srcset on the site)
  clips/<name>.jpg -> the same three sizes (poster frames, hero background)
  clips/<name>.mp4 -> <name>-web.mp4   540p, about 1 Mbit/s, silent
  reel.mp4         -> reel-web.mp4     540x960, about 1.2 Mbit/s, with sound

The originals stay: Instagram fetches reel.mp4, and the photo viewer opens the full JPEG.
export_trip.py calls this for every new trip. By hand:  <venv python> pipeline/optimize_media.py [slug ...]
"""
from __future__ import annotations

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TRIPS = Path(__file__).resolve().parent.parent / "assets" / "trips"
SIZES = {480: 72, 800: 74, 1600: 76}


def ffmpeg() -> str:
    import shutil
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore
    return imageio_ffmpeg.get_ffmpeg_exe()


def webp(src: Path, force=False):
    from PIL import Image
    for size, quality in SIZES.items():
        dst = src.with_name(f"{src.stem}-{size}.webp")
        if dst.exists() and not force:
            continue
        im = Image.open(src).convert("RGB")
        im.thumbnail((size, size * 4), Image.LANCZOS)  # size is a width: that is what srcset compares
        im.save(dst, "WEBP", quality=quality, method=6)


def video(src: Path, kbit: int, sound: bool, force=False):
    dst = src.with_name(src.stem + "-web.mp4")
    if dst.exists() and not force:
        return
    vf = "scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)',fps=30"
    audio = ["-c:a", "aac", "-b:a", "96k"] if sound else ["-an"]
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-i", str(src), "-vf", vf, "-c:v", "libx264", "-preset", "slow",
                    "-crf", "27", "-maxrate", f"{kbit}k", "-bufsize", f"{kbit * 2}k", "-pix_fmt", "yuv420p", *audio,
                    "-movflags", "+faststart", "-threads", "2", str(dst)], check=True)


def optimize(trip: Path, force=False):
    jobs = [lambda p=p: webp(p, force) for p in [*trip.glob("img/*.jpg"), *trip.glob("clips/*.jpg")] if not p.stem.endswith("-800")]
    jobs += [lambda p=p: video(p, 1100, False, force) for p in trip.glob("clips/*.mp4") if not p.stem.endswith("-web")]
    if (trip / "reel.mp4").exists():
        jobs.append(lambda: video(trip / "reel.mp4", 1200, True, force))
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda job: job(), jobs))
    print("optimised", trip.name)


if __name__ == "__main__":
    for t in ([TRIPS / s for s in sys.argv[1:]] or sorted(p for p in TRIPS.iterdir() if p.is_dir())):
        optimize(t)
