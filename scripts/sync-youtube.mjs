#!/usr/bin/env node
// Pulls the channel's public videos + live stats (and, optionally, Instagram reels)
// into data/videos.json and data/reels.json. Runs in GitHub Actions on a schedule;
// when a JSON file changes, the workflow commits it and GitHub Pages redeploys the site.
//
//   YT_API_KEY=... node scripts/sync-youtube.mjs
//
// Env:
//   YT_API_KEY        YouTube Data API v3 key (required)
//   YT_HANDLE         channel handle, default @WorthTheDriveIN
//   IG_ACCESS_TOKEN   optional: Instagram (Business/Creator) long-lived token, to list reels
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pickReviews } from "./lib/reviews.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = process.env.YT_API_KEY;
const HANDLE = process.env.YT_HANDLE || "@WorthTheDriveIN";
const API = "https://www.googleapis.com/youtube/v3";

async function yt(endpoint, params) {
  const u = new URL(`${API}/${endpoint}`);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) u.searchParams.set(k, v);
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${endpoint}: HTTP ${r.status} ${await r.text()}`);
  return r.json();
}

function isoDurationToSeconds(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "") || [];
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}
const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
};

function summary(desc) {
  // first paragraph, trimmed to ~300 chars at a sentence end
  const p = (desc || "").split(/\n\s*\n/)[0].trim();
  if (p.length <= 300) return p;
  const cut = p.slice(0, 300), end = cut.lastIndexOf(". ");
  return end > 80 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s]+$/, "") + "…";
}

function chapters(desc) {
  const out = [];
  for (const line of (desc || "").split("\n")) {
    const m = /^\s*((?:\d+:)?\d{1,2}:\d{2})\s+(.+)$/.exec(line);
    if (m) {
      const [a, b, c] = m[1].split(":").map(Number);
      out.push({ t: c === undefined ? a * 60 + b : a * 3600 + b * 60 + c, label: m[2].trim() });
    }
  }
  return out;
}

// Shorts can run up to 3 minutes. Anything up to a minute counts; for longer ones ask YouTube for the
// vertical cover, which exists only for vertical videos.
async function isShort(id, secs) {
  if (secs <= 0 || secs > 180) return false;
  if (secs <= 60) return true;
  try { return (await fetch(`https://i.ytimg.com/vi/${id}/oardefault.jpg`, { method: "HEAD" })).ok; } catch { return false; }
}

async function writeIfChanged(file, data, stableKeys) {
  const full = path.join(ROOT, file);
  let old = null;
  try { old = JSON.parse(await readFile(full, "utf8")); } catch {}
  const strip = (o) => JSON.stringify(o, (k, v) => (stableKeys.includes(k) ? undefined : v));
  if (old && strip(old) === strip(data)) { console.log(`${file}: no change`); return false; }
  await writeFile(full, JSON.stringify(data, null, 2) + "\n");
  console.log(`${file}: updated`);
  return true;
}

async function syncYouTube() {
  const ch = (await yt("channels", { part: "snippet,statistics,contentDetails", forHandle: HANDLE })).items?.[0];
  if (!ch) throw new Error(`Channel ${HANDLE} not found`);
  const uploads = ch.contentDetails.relatedPlaylists.uploads;
  const ids = [];
  let pageToken = "";
  do {
    const r = await yt("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: 50, ...(pageToken && { pageToken }) });
    ids.push(...r.items.map((i) => i.contentDetails.videoId));
    pageToken = r.nextPageToken || "";
  } while (pageToken);

  const videos = [];
  const upcoming = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await yt("videos", { part: "snippet,statistics,contentDetails,status,liveStreamingDetails", id: ids.slice(i, i + 50).join(",") });
    for (const v of r.items) {
      // private/unlisted never reach the site; the API key cannot see private or scheduled-private videos anyway
      if (v.status.privacyStatus !== "public") continue;
      const t = v.snippet.thumbnails;
      const thumb = (t.maxres || t.standard || t.high || t.medium || t.default).url;
      if (v.snippet.liveBroadcastContent === "upcoming") {
        // a scheduled premiere: public, but not watchable yet -> thumbnail only on the site
        upcoming.push({ id: v.id, title: v.snippet.title, thumbnail: thumb, scheduledAt: v.liveStreamingDetails?.scheduledStartTime || null });
        continue;
      }
      if (v.snippet.liveBroadcastContent === "live") continue;
      const secs = isoDurationToSeconds(v.contentDetails.duration);
      videos.push({
        id: v.id,
        title: v.snippet.title,
        summary: summary(v.snippet.description),
        chapters: chapters(v.snippet.description),
        tags: (v.snippet.tags || []).slice(0, 8),
        publishedAt: v.snippet.publishedAt,
        seconds: secs,
        duration: fmt(secs),
        isShort: await isShort(v.id, secs),
        views: +v.statistics.viewCount || 0,
        likes: +v.statistics.likeCount || 0,
        comments: +v.statistics.commentCount || 0,
        thumbnail: thumb,
      });
    }
  }
  videos.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const totals = videos.reduce((a, v) => ({ views: a.views + v.views, likes: a.likes + v.likes, comments: a.comments + v.comments }), { views: 0, likes: 0, comments: 0 });

  const data = {
    updated: new Date().toISOString(),
    channel: {
      id: ch.id,
      title: ch.snippet.title,
      handle: ch.snippet.customUrl || HANDLE,
      url: `https://www.youtube.com/${HANDLE}`,
      subscribers: +ch.statistics.subscriberCount || 0,
      // YouTube refreshes the channel's total views only every day or two, so it can trail the live
      // per-video counts (e.g. channel 662 vs video 679). Show whichever is higher so the numbers agree.
      views: Math.max(+ch.statistics.viewCount || 0, totals.views),
      channelReportedViews: +ch.statistics.viewCount || 0,
      videos: videos.filter((v) => !v.isShort).length,
      likes: totals.likes,
      comments: totals.comments,
    },
    videos,
    upcoming: upcoming.sort((a, b) => (a.scheduledAt || "").localeCompare(b.scheduledAt || "")),
  };
  return writeIfChanged("data/videos.json", data, ["updated"]);
}

// Top viewer comments across every public video -> data/reviews.json ("Words from Our Subscribers").
// Rebuilt from YouTube on every run, so an edited or deleted comment follows on the site. To keep one
// off the site, add its id to "hidden" in that file.
async function syncReviews() {
  const { channel, videos } = JSON.parse(await readFile(path.join(ROOT, "data/videos.json"), "utf8"));
  const old = JSON.parse(await readFile(path.join(ROOT, "data/reviews.json"), "utf8").catch(() => "{}"));
  const comments = [];
  for (const v of videos.filter((x) => x.comments > 0)) {
    let pageToken = "";
    for (let page = 0; page < 5; page++) { // up to 500 threads a video
      let r;
      try {
        r = await yt("commentThreads", { part: "snippet", videoId: v.id, order: "relevance", textFormat: "plainText", maxResults: 100, ...(pageToken && { pageToken }) });
      } catch (e) {
        if (/commentsDisabled/.test(String(e))) break;
        throw e; // keep the previous file rather than publish a partial list
      }
      for (const t of r.items) {
        const c = t.snippet.topLevelComment;
        comments.push({
          id: c.id, videoId: v.id, author: c.snippet.authorDisplayName, authorId: c.snippet.authorChannelId?.value || c.snippet.authorDisplayName,
          text: c.snippet.textDisplay.trim(), likes: +c.snippet.likeCount || 0, publishedAt: c.snippet.publishedAt,
        });
      }
      pageToken = r.nextPageToken || "";
      if (!pageToken) break;
    }
  }
  const hidden = old.hidden || [];
  const reviews = pickReviews(comments, { ownerId: channel.id, hidden });
  console.log(`reviews: ${reviews.length} picked from ${comments.length} comments`);
  return writeIfChanged("data/reviews.json", { updated: new Date().toISOString(), hidden, reviews }, ["updated"]);
}

async function syncInstagram() {
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) { console.log("IG_ACCESS_TOKEN not set: keeping data/reels.json as edited by hand"); return false; }
  const file = path.join(ROOT, "data/reels.json");
  const current = JSON.parse(await readFile(file, "utf8"));
  const me = await (await fetch(`https://graph.instagram.com/me?fields=username&access_token=${token}`)).json();
  const u = `https://graph.instagram.com/me/media?fields=id,caption,media_product_type,permalink,thumbnail_url,timestamp,like_count,comments_count&limit=50&access_token=${token}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error(`Instagram: HTTP ${r.status} ${await r.text()}`);
  const items = (await r.json()).data.filter((m) => m.media_product_type === "REELS");
  const bySlugPermalink = new Map(current.reels.map((x) => [x.permalink, x]));
  const reels = items.map((m) => {
    const old = bySlugPermalink.get(m.permalink) || {};
    const caption = m.caption || "";
    return {
      ...old,
      permalink: m.permalink,
      hook: old.hook || caption.split("\n")[0],
      tags: old.tags || (caption.match(/#\w+/g) || []).slice(0, 6),
      thumbnail: m.thumbnail_url,
      publishedAt: m.timestamp,
      likes: m.like_count ?? old.likes ?? null,
      comments: m.comments_count ?? old.comments ?? null,
    };
  });
  // keep hand-added reels that the API did not return (e.g. collab posts)
  for (const r0 of current.reels) if (!reels.find((x) => x.permalink === r0.permalink)) reels.push(r0);
  return writeIfChanged("data/reels.json", { ...current, profile: `https://www.instagram.com/${me.username}/`, reels, updated: new Date().toISOString() }, ["updated"]);
}

if (!KEY) { console.error("YT_API_KEY is not set"); process.exit(1); }
const changed = (await syncYouTube()) | (await syncReviews().catch((e) => { console.warn(`::warning::reviews not refreshed: ${e.message}`); return false; })) | (await syncInstagram().catch((e) => { console.warn(String(e)); return false; }));
console.log(changed ? "CHANGED" : "UNCHANGED");
