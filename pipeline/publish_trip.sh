#!/usr/bin/env bash
# After a new vlog is rendered and uploaded with the travel-vlog skill, run:
#   bash pipeline/publish_trip.sh <trip-folder-name> <youtube-video-id> [storyboard.json]
# If the video is scheduled to go public later, pass the time so the site shows only its thumbnail until then:
#   WTD_SCHEDULED=2027-01-05T18:30:00+05:30 bash pipeline/publish_trip.sh spiti AbCdEfGhIjk
# (WTD_SCHEDULED=soon shows "Coming soon" when the time is not known yet.)
# A private video with no schedule stays hidden (with its reel, photos and scorecard) until it is public.
# e.g. bash pipeline/publish_trip.sh spiti AbCdEfGhIjk storyboard_v2.json
# It exports photos, clips, the reel and the scorecard into the site, then pushes to GitHub,
# which redeploys www.worththedrive.in. Views/likes/comments are refreshed by the scheduled sync.
set -euo pipefail
cd "$(dirname "$0")/.."
TRIP=${1:?trip folder name under vlog_work}
VID=${2:?YouTube video id}
SB=${3:-}
YT=${WTD_YOUTUBE_PROJECT:-$HOME/Documents/Projects/Youtube}
PY="$YT/.claude/skills/travel-vlog/.venv/bin/python"
"$PY" -I pipeline/export_trip.py --work "$YT/vlog_work/$TRIP" --slug "$TRIP" --video-id "$VID" ${SB:+--storyboard "$SB"} ${WTD_SCHEDULED:+--scheduled "$WTD_SCHEDULED"}
python3 - "$TRIP" <<'PY'
import json, sys
slug = sys.argv[1]
t = next(x for x in json.load(open("data/trips.json"))["trips"] if x["slug"] == slug)
r = json.load(open("data/reels.json"))
if t.get("reel") and not any(x.get("trip") == slug for x in r["reels"]):
    r["reels"].insert(0, {"trip": slug, "permalink": None, "video": t["reel"]["src"], "poster": t["reel"]["poster"],
                          "hook": t["reel"]["hook"], "tags": t["reel"]["tags"], "blurb": t.get("subtitle"), "youtube": t["videoId"]})
    json.dump(r, open("data/reels.json", "w"), indent=2, ensure_ascii=False)
    print("added reel to data/reels.json (add its Instagram link in 'permalink')")
PY
node scripts/build-seo.mjs
git add assets/trips/"$TRIP" data index.html drives sitemap.xml
git commit -m "feat(trip): add $TRIP"
git push
echo "Pushed. The site redeploys in ~1 minute."
