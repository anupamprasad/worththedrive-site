#!/usr/bin/env node
// Posts a trip's reel to Instagram (@worththedrivein) once its YouTube video has gone Public.
// Runs in GitHub Actions after every deploy (so the reel file is already live on the website).
//
//   IG_ACCESS_TOKEN=... node scripts/instagram-autopost.mjs          # post for real
//   node scripts/instagram-autopost.mjs --dry                         # show what would be posted
//
// Rules
//   - only reels whose "youtube" video is in data/videos.json (i.e. Public and published)
//   - only videos published on/after reels.json "autopostSince", so older drives are never re-posted
//   - each reel posts once: the result (media id, permalink) is saved into data/reels.json, and
//     before posting we also look for an existing Instagram post that already links that video
// Uses the Instagram API with Instagram Login (graph.instagram.com): a Business or Creator account
// and a long-lived token with instagram_business_basic + instagram_business_content_publish.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.worththedrive.in";
const API = "https://graph.instagram.com/v21.0";
const TOKEN = process.env.IG_ACCESS_TOKEN;
const DRY = process.argv.includes("--dry");
const read = async (f) => JSON.parse(await readFile(path.join(ROOT, f), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ig(method, endpoint, params = {}) {
  const body = new URLSearchParams({ ...params, access_token: TOKEN });
  const url = method === "GET" ? `${API}/${endpoint}?${body}` : `${API}/${endpoint}`;
  const r = await fetch(url, method === "GET" ? {} : { method, body });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(`Instagram ${endpoint}: ${out.error?.message || `HTTP ${r.status}`}`);
  return out;
}

const verdictLine = { worth_it: "Verdict: worth the drive ✅", mixed: "Verdict: mixed, read the scorecard ⚖️", skip: "Verdict: skip it ❌" };

export function caption(reel, trip, video) {
  const base = ["#worththedrive", "#roadtripindia", "#indiaroadtrip", "#travelindia", "#honestreview"];
  const tags = [...new Set([...(reel.tags || []), ...base].map((t) => t.toLowerCase()))].slice(0, 25);
  const lines = [
    reel.hook,
    "",
    reel.blurb || trip?.subtitle || "",
    trip?.destination ? `📍 ${trip.destination}` : "",
    trip?.scorecard?.verdict ? verdictLine[trip.scorecard.verdict] : "",
    "",
    `🎬 Full vlog on YouTube: youtu.be/${video.id} (link in bio)`,
    "🗺️ Scorecard, photos & honest tips: worththedrive.in",
    "",
    "Would you take this drive? Tell us in the comments 👇",
    "",
    tags.join(" "),
  ];
  return lines.filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n").trim().slice(0, 2200);
}

async function publish(userId, reel, text) {
  const abs = (p) => (/^https?:/.test(p) ? p : `${SITE}/${p.replace(/^\//, "")}`);
  const container = await ig("POST", `${userId}/media`, {
    media_type: "REELS",
    video_url: abs(reel.video),
    ...(reel.poster && { cover_url: abs(reel.poster) }),
    caption: text,
    share_to_feed: "true",
  });
  // Instagram downloads and processes the video; wait until it is ready (up to ~6 minutes)
  for (let i = 0; i < 36; i++) {
    await sleep(10_000);
    const s = await ig("GET", container.id, { fields: "status_code,status" });
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram could not process the reel: ${s.status || s.status_code}`);
    if (i === 35) throw new Error("Instagram took too long to process the reel; it will be retried on the next run");
  }
  const { id } = await ig("POST", `${userId}/media_publish`, { creation_id: container.id });
  const { permalink } = await ig("GET", id, { fields: "permalink" });
  return { id, permalink };
}

const reelsData = await read("data/reels.json");
const { videos } = await read("data/videos.json");
const { trips } = await read("data/trips.json");
const publicVideo = new Map(videos.filter((v) => !v.isShort).map((v) => [v.id, v]));
const tripBySlug = new Map(trips.map((t) => [t.slug, t]));
const since = reelsData.autopostSince ? Date.parse(reelsData.autopostSince) : 0;

const due = reelsData.reels.filter((r) => {
  const v = r.youtube && publicVideo.get(r.youtube);
  return v && r.video && !r.permalink && !r.igMediaId && Date.parse(v.publishedAt) >= since && r.autopost !== false;
});
console.log(`Reels due for Instagram: ${due.length ? due.map((r) => r.trip).join(", ") : "none"}`);
if (!due.length) process.exit(0);

if (DRY) {
  for (const r of due) console.log(`\n--- ${r.trip} (${SITE}/${r.video})\n${caption(r, tripBySlug.get(r.trip), publicVideo.get(r.youtube))}`);
  process.exit(0);
}
if (!TOKEN) { console.log("::warning::IG_ACCESS_TOKEN not set; reels were not posted to Instagram"); process.exit(0); }

const me = await ig("GET", "me", { fields: "user_id,username" });
const userId = me.user_id || me.id;
// guard against double posts: an existing post whose caption already links the video counts as posted
const recent = (await ig("GET", `${userId}/media`, { fields: "id,caption,permalink", limit: "50" })).data || [];

let changed = false, failed = false;
for (const r of due) {
  const video = publicVideo.get(r.youtube);
  const existing = recent.find((m) => (m.caption || "").includes(`youtu.be/${video.id}`) || (m.caption || "").includes(`v=${video.id}`));
  try {
    const res = existing ? { id: existing.id, permalink: existing.permalink } : await publish(userId, r, caption(r, tripBySlug.get(r.trip), video));
    Object.assign(r, { permalink: res.permalink, igMediaId: res.id, postedAt: new Date().toISOString() });
    changed = true;
    console.log(`${existing ? "Already on Instagram" : "Posted"}: ${r.trip} -> ${res.permalink}`);
  } catch (e) {
    failed = true;
    console.log(`::error::Instagram post for ${r.trip} failed: ${e.message}`);
  }
}
if (changed) await writeFile(path.join(ROOT, "data/reels.json"), JSON.stringify(reelsData, null, 2) + "\n");
process.exit(failed ? 1 : 0);
