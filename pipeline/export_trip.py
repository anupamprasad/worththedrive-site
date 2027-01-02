#!/usr/bin/env python3
"""Export a finished travel-vlog trip into the website.

Reads the travel-vlog skill's work folder for one trip (storyboard + manifest + reel) and writes:
  assets/trips/<slug>/img/*.jpg      gallery photos (1600px, web-optimised) with captions
  assets/trips/<slug>/clips/*.mp4    short muted clips (720p) + poster frames
  assets/trips/<slug>/reel.mp4       the Instagram reel, re-encoded for the web
  data/trips.json                    trip card: title, stats, scorecard, good/bad, gallery, clips

Run it with the travel-vlog skill's Python (it already has Pillow + ffmpeg):

  ~/Documents/Projects/Youtube/.claude/skills/travel-vlog/.venv/bin/python pipeline/export_trip.py \
      --work ~/Documents/Projects/Youtube/vlog_work/chitkul --slug chitkul \
      --video-id gK-XB2vwiBE [--storyboard storyboard.json] [--photos 14] [--clips 4]

Re-running for the same slug replaces that trip's entry, so it is safe to repeat.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))  # for optimize_media; needed when run with -I


def ffmpeg() -> str:
    import shutil
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # type: ignore
    return imageio_ffmpeg.get_ffmpeg_exe()


def load_manifest(work: Path) -> dict:
    items = {}
    for m in sorted(work.glob("manifest*.json")):
        if "camera_only" in m.name:
            continue
        for it in json.loads(m.read_text())["items"]:
            items.setdefault(it["id"], it)
    return items


def resolve(path: str, work: Path) -> Path:
    p = Path(path).expanduser()
    if p.is_absolute():
        return p
    for base in (work.parent.parent, work, work.parent):
        if (base / p).exists():
            return base / p
    return work.parent.parent / p


def media_ref(x):
    if isinstance(x, dict):
        return x.get("media"), float(x.get("start", 0))
    return x, 0.0


def export_image(src: Path, dst: Path, long_side=1600):
    from PIL import Image, ImageOps
    try:
        import pillow_heif  # type: ignore
        pillow_heif.register_heif_opener()
    except Exception:
        pass
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    im.thumbnail((long_side, long_side), Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "JPEG", quality=78, optimize=True, progressive=True)
    small = im.copy()
    small.thumbnail((800, 800), Image.LANCZOS)  # phone-sized copy used via srcset
    small.save(dst.with_name(dst.stem + "-800.jpg"), "JPEG", quality=74, optimize=True, progressive=True)
    return im.size


def export_clip(src: Path, start: float, dst: Path, seconds=6.0):
    dst.parent.mkdir(parents=True, exist_ok=True)
    vf = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',fps=30"
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(src),
                    "-t", f"{seconds}", "-vf", vf, "-an", "-c:v", "libx264", "-preset", "slow",
                    "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(dst)], check=True)
    poster = dst.with_suffix(".jpg")
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-ss", "0.5", "-i", str(dst), "-frames:v", "1",
                    "-q:v", "4", str(poster)], check=True)


def export_reel(src: Path, dst: Path):
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-i", str(src),
                    "-vf", "scale=720:-2,fps=30", "-c:v", "libx264", "-preset", "slow", "-crf", "29",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart",
                    str(dst)], check=True)
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-ss", "1.5", "-i", str(dst), "-frames:v", "1",
                    "-q:v", "4", str(dst.with_suffix(".jpg"))], check=True)


def spread(seq, n):
    if len(seq) <= n:
        return list(seq)
    step = len(seq) / n
    return [seq[int(i * step)] for i in range(n)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--storyboard", default=None)
    ap.add_argument("--video-id", default=None, help="YouTube id of the full vlog")
    ap.add_argument("--scheduled", default=None, help="ISO date/time the YouTube video is scheduled to go public; the site shows only its thumbnail until then")
    ap.add_argument("--photos", type=int, default=14)
    ap.add_argument("--clips", type=int, default=4)
    ap.add_argument("--skip-media", action="store_true", help="only rewrite data/trips.json")
    a = ap.parse_args()

    work = a.work.expanduser().resolve()
    sb_path = work / a.storyboard if a.storyboard else None
    if not sb_path:
        cands = sorted(work.glob("storyboard_v*.json"), key=lambda p: p.stat().st_mtime) or [work / "storyboard.json"]
        sb_path = work / "storyboard.json" if (work / "storyboard.json").exists() else cands[-1]
    sb = json.loads(sb_path.read_text())
    man = load_manifest(work)
    segs = sb["segments"]
    meta = sb.get("meta", {})

    by_type = {}
    for s in segs:
        by_type.setdefault(s["type"], s)

    # ---- photos: hook montage + title first, then captioned image scenes spread over the story
    picks, seen = [], set()

    def add(mid, caption=None, chapter=None):
        if not mid or mid in seen:
            return
        it = man.get(mid)
        if not it or it.get("type") != "image":
            return
        seen.add(mid)
        picks.append({"id": mid, "caption": caption, "chapter": chapter})

    chapter, location = None, None
    captioned, located = [], []
    for s in segs:
        if s.get("chapter") and s.get("chapter") != chapter:
            location = None
        chapter = s.get("chapter", chapter)
        location = s.get("location", location)
        if s["type"] == "image" and s.get("caption"):
            captioned.append((s["media"], s["caption"], chapter))
        elif s["type"] == "image":
            located.append((s["media"], location or chapter, chapter))
    if len(captioned) < a.photos:  # storyboards without captions: fall back to location labels
        captioned = sorted(captioned + spread(located, a.photos * 2 - len(captioned)),
                           key=lambda c: [x.get("media") if isinstance(x, dict) else None for x in segs].index(c[0])
                           if c[0] in [x.get("media") for x in segs] else 0)
    title = by_type.get("title", {})
    add(title.get("media"), title.get("text"), "Intro")
    for x in by_type.get("montage", {}).get("items", []):
        mid, _ = media_ref(x)
        cap = next((c for m, c, _ in captioned + located if m == mid), None)
        add(mid, cap, "Intro")
    for mid, cap, ch in spread(captioned, max(0, a.photos - len(picks))):
        add(mid, cap, ch)
    picks = picks[: a.photos]

    # ---- clips: captioned video scenes first, then montage video items
    clip_srcs, loc = [], None
    for s in segs:
        loc = s.get("location", loc)
        if s["type"] == "video" and (s.get("caption") or s.get("location")) and s["media"] in man:
            clip_srcs.append((s["media"], float(s.get("start", 0)), s.get("caption") or s.get("location")))
    clip_srcs = spread(clip_srcs, a.clips)
    for x in by_type.get("montage", {}).get("items", []):
        mid, st = media_ref(x)
        if len(clip_srcs) >= a.clips:
            break
        if mid and (man.get(mid, {}).get("type") == "video") and all(c[0] != mid for c in clip_srcs):
            clip_srcs.append((mid, st, by_type["montage"].get("hook_text")))

    out = SITE / "assets" / "trips" / a.slug
    gallery, clips = [], []
    for i, p in enumerate(picks, 1):
        rel = f"assets/trips/{a.slug}/img/{a.slug}-{i:02d}.jpg"
        if not a.skip_media:
            w, h = export_image(resolve(man[p["id"]]["path"], work), SITE / rel)
        else:
            from PIL import Image
            w, h = Image.open(SITE / rel).size
        gallery.append({"src": rel, "w": w, "h": h, "caption": p["caption"], "chapter": p["chapter"]})
        print("photo", rel, p["caption"])
    for i, (mid, st, cap) in enumerate(clip_srcs, 1):
        rel = f"assets/trips/{a.slug}/clips/{a.slug}-clip-{i:02d}.mp4"
        src = resolve(man[mid]["path"], work) if mid in man else resolve(mid, work)
        if not a.skip_media:
            export_clip(src, st, SITE / rel)
        clips.append({"src": rel, "poster": rel[:-4] + ".jpg", "caption": cap})
        print("clip", rel, cap)

    reel = None
    reel_src = work / "reel" / "reel.mp4"
    if reel_src.exists():
        rel = f"assets/trips/{a.slug}/reel.mp4"
        if not a.skip_media:
            export_reel(reel_src, SITE / rel)
        cap_file = work / "reel" / "instagram_caption.txt"
        caption = cap_file.read_text().strip() if cap_file.exists() else ""
        reel = {"src": rel, "poster": rel[:-4] + ".jpg", "hook": caption.splitlines()[0] if caption else "",
                "tags": re.findall(r"#\w+", caption)[:6]}
        print("reel", rel)

    if not a.skip_media:
        from optimize_media import optimize
        optimize(out, force=True)  # light copies the website serves

    trip = {
        "slug": a.slug,
        "videoId": a.video_id,
        **({"scheduled": a.scheduled} if a.scheduled else {}),
        "destination": meta.get("destination"),
        "lat": meta.get("lat"), "lon": meta.get("lon"),
        "recorded": meta.get("recording_date"),
        "accent": meta.get("accent", "#F2B544"),
        "kicker": title.get("kicker"), "title": title.get("text"), "subtitle": title.get("subtitle"),
        "hook": by_type.get("montage", {}).get("hook_text"),
        "stats": by_type.get("stats", {}).get("stats", []),
        "scorecard": {k: by_type.get("scorecard", {}).get(k) for k in ("subtitle", "items", "verdict", "verdict_note")},
        "goodbad": {k: by_type.get("goodbad", {}).get(k) for k in ("title", "good", "bad")},
        "cover": gallery[0]["src"] if gallery else None,
        "gallery": gallery, "clips": clips, "reel": reel,
        "keywords": [a.slug.split("-")[0]],  # words that tie a YouTube Short to this trip; add more by hand
        "exported": date.today().isoformat(),
    }
    data_file = SITE / "data" / "trips.json"
    data = json.loads(data_file.read_text()) if data_file.exists() else {"trips": []}
    old = next((t for t in data["trips"] if t["slug"] == a.slug), {})
    if old.get("keywords"):
        trip["keywords"] = old["keywords"]
    for keep in ("instagram", "status", "videoId", "scheduled", "thumbnail", "searchName"):  # fields set by hand or by the YouTube sync win
        if old.get(keep) and not trip.get(keep):
            trip[keep] = old[keep]
    if old.get("instagram"):
        trip["instagram"] = old["instagram"]
    data["trips"] = [t for t in data["trips"] if t["slug"] != a.slug] + [trip]
    data["trips"].sort(key=lambda t: t.get("recorded") or "", reverse=True)
    data_file.parent.mkdir(parents=True, exist_ok=True)
    data_file.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(f"\nWrote {data_file.relative_to(SITE)} ({len(gallery)} photos, {len(clips)} clips, reel={'yes' if reel else 'no'})")


if __name__ == "__main__":
    sys.exit(main())
