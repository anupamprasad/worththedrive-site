# worththedrive.in

Website for the YouTube travel channel **Worth The Drive? (@WorthTheDriveIN)**.
A static, responsive site (no build step) hosted free on GitHub Pages at **https://www.worththedrive.in**,
with a Supabase-backed contact form that sends an SMS alert, and a pipeline that keeps it in step with the channel.

| Page | What's on it |
|---|---|
| `index.html` | Hero with trip clips and a highway-sign **Contact Us** CTA, live odometer of channel stats, manifesto, the five pillars as road signs, published vlogs with views/likes/comments/chapters (play in a dialog, new tab, or pop-out window), YouTube Shorts row with a vertical player, interactive scorecards (good vs bad), scroll-driven journey road, photo + clip gallery with lightbox, Instagram reels in phone frames, "40+ worries" FAQ, footer |
| `drives/<slug>.html` | One trip report per public vlog: video, chapters, scorecard, quick answers, photos, Shorts. **Generated** by `scripts/build-seo.mjs`; do not edit by hand. A page appears when its vlog goes public and is removed if the vlog stops being public |
| `about.html` | Founders as road-trip "licences", how a drive gets scored, rules of the road, the kit, live numbers |
| `contact.html` | Name, mobile, email, comments, Submit + Clear, validation (format, abuse words in English/Hinglish, HTML/script/SQL injection, link spam, honeypot, timing), saves to Supabase, SMS to you |

Everything dynamic comes from three JSON files:

- `data/videos.json`: channel stats + every **public** video (written by `scripts/sync-youtube.mjs`)
- `data/trips.json`: per trip: photos, clips, reel, stats, scorecard, good/bad (written by `pipeline/export_trip.py`)
  - `keywords` (per trip): words that tie a YouTube Short to its trip, for the place filter and the trip page
  - the site serves light copies (`-480/-800/-1600.webp`, `-web.mp4`) made by `pipeline/optimize_media.py`; the exporter runs it for every new trip
- `scripts/build-seo.mjs` writes the parts of `index.html` between `<!-- SEO:… -->` markers (drives, Shorts, scorecards, counters, JSON-LD), the drive pages and `sitemap.xml`. Run it after editing data
- `data/reels.json`: Instagram reels (hand-edited, or synced if `IG_ACCESS_TOKEN` is set)

Preview locally: `python3 -m http.server 5173` then open http://localhost:5173 (the contact form fakes a successful submit on localhost until Supabase is set up).

---

## 1. Host on GitHub Pages with your GoDaddy domain

1. Create a GitHub repo (e.g. `worththedrive-site`) and push this folder to `main`.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Repo **Settings → Pages → Custom domain**: `www.worththedrive.in`, then tick **Enforce HTTPS** once the certificate is issued (can take up to an hour).
4. In **GoDaddy → My Products → worththedrive.in → DNS**:

   | Type | Name | Value |
   |---|---|---|
   | CNAME | `www` | `<your-github-username>.github.io` |
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |

   Delete GoDaddy's default `@` A record ("Parked") and any `www` record that points elsewhere. The apex `worththedrive.in` then redirects to `www`.
5. (Recommended) **GitHub → Settings → Pages → Verified domains**: add `worththedrive.in` so nobody else can claim it.

## 2. Auto-update pipeline

`.github/workflows/site.yml` runs every 3 hours, on demand (Actions → Sync & deploy → Run workflow), and on every push:

1. `scripts/sync-youtube.mjs` pulls all public videos and live views, likes, comments, chapters and thumbnails into `data/videos.json`. A newly published video shows up on the site by itself; if it matches a trip in `data/trips.json`, that trip's "Coming soon" card turns into a full card with stats.
2. If anything changed, it commits the JSON and redeploys the site.

Set these in **repo Settings → Secrets and variables → Actions**:

| Secret | How to get it |
|---|---|
| `YT_API_KEY` | Google Cloud console → the project you use for the travel-vlog skill → APIs & Services → Credentials → Create credentials → API key. Restrict it to "YouTube Data API v3". |
| `IG_ACCESS_TOKEN` (optional) | Only if the Instagram account is Business/Creator: Meta developer app with "Instagram API with Instagram login", long-lived token (valid 60 days; refresh it before it expires). Without it, edit `data/reels.json` by hand. |

### After each new vlog (photos, clips, reel, scorecard)

When the travel-vlog skill has rendered and uploaded a trip:

```bash
bash pipeline/publish_trip.sh <trip-folder> <youtube-video-id> [storyboard_v2.json]
```

This exports the best photos (with captions), short muted clips, the web-sized reel, the stats, scorecard and good/bad from the storyboard into the site, adds the reel to `data/reels.json`, commits and pushes. Then paste the reel's Instagram link into `permalink` in `data/reels.json`.

## 3. Contact form: Supabase + SMS

1. `supabase login` (once, opens your browser).
2. Put SMS settings in `.env.supabase` (git-ignored), for example:
   ```
   OWNER_MOBILE=+9198XXXXXXXX
   SMS_PROVIDER=twilio            # or fast2sms
   TWILIO_ACCOUNT_SID=AC...
   TWILIO_AUTH_TOKEN=...
   TWILIO_FROM=+1XXXXXXXXXX       # or TWILIO_MESSAGING_SERVICE_SID=MG...
   # FAST2SMS_API_KEY=...
   ```
3. `bash supabase/setup.sh`: creates the project in Mumbai (ap-south-1), the `contact_messages` table (row-level security on, no public access), deploys the `contact` Edge Function with your secrets, and writes the URL + public key into `assets/js/config.js`. Commit and push that file.

Read messages in Supabase → Table editor → `contact_messages` (the `sms_status` column shows whether the alert went out).

**SMS in India:** Twilio's trial only texts verified numbers; a paid account can send to Indian numbers but may need sender registration (DLT). Fast2SMS's Quick SMS route is the quickest domestic option. If SMS fails, the message is still saved.

**SMS limits:** alerts only ever go to `OWNER_MOBILE`, at most 5 an hour and 15 a day in total (optional secrets `SMS_PER_HOUR`, `SMS_PER_DAY`), and the form saves at most 40 messages an hour (`FORM_PER_HOUR`). Over the SMS limit, messages are still saved, with `sms_status` = `skipped`. Requests must come from an address in `ALLOWED_ORIGINS`, so localhost can't send unless you add it.

**What the form blocks:** wrong name/mobile/email formats, fake numbers, abusive words (English and Hinglish, including l33t spellings), HTML/script tags, SQL and template injection, more than two links, spam keywords, gibberish, bots (hidden honeypot field + under-3-second submits), more than 3 messages per 10 minutes from one IP (stored only as a salted hash), and duplicates. The server repeats every check; `node scripts/build-validator.mjs` copies the browser rules into the function after you edit `assets/js/validate.js`.

## 4. Settings to fill in

- `assets/js/config.js` → `instagram` (or `profile` in `data/reels.json`): your Instagram URL turns on the Instagram buttons and footer icon.
- `data/reels.json` → `permalink` for each reel.
- Founder photos: add `assets/team/anupam.jpg` and `assets/team/neha.jpg` (portrait, ~600×800) and they replace the initials on the About page automatically.
