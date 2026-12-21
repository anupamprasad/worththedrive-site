#!/usr/bin/env node
// Publishes planned Instagram posts from data/social/*.json (photo carousels and reels).
// A post goes out when: "approved": true, its "notBefore" time has passed, and it has no "permalink"
// yet. After posting, the Instagram link is written back so it never posts twice. Runs in the
// workflow's promote job after the deploy, so the media files are already live on the website.
//
//   IG_ACCESS_TOKEN=... node scripts/instagram-posts.mjs     # post what is due
//   node scripts/instagram-posts.mjs --dry                    # list what would post, with captions
import { readFile, writeFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { client } from "./lib/instagram.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data/social");
const DRY = process.argv.includes("--dry");
const TOKEN = process.env.IG_ACCESS_TOKEN;
const now = Date.now();

const files = (await readdir(DIR).catch(() => [])).filter((f) => f.endsWith(".json"));
const plans = await Promise.all(files.map(async (f) => ({ file: path.join(DIR, f), data: JSON.parse(await readFile(path.join(DIR, f), "utf8")) })));
const due = plans.flatMap((p) => p.data.posts.filter((x) => !x.permalink && (DRY || (x.approved && (!x.notBefore || Date.parse(x.notBefore) <= now)))).map((x) => ({ plan: p, post: x })));

console.log(`Planned Instagram posts due: ${due.length ? due.map((d) => d.post.id).join(", ") : "none"}`);
if (!due.length) process.exit(0);
if (DRY) {
  for (const { post } of due) console.log(`\n--- ${post.id} [${post.type}] approved=${!!post.approved} notBefore=${post.notBefore || "-"}\n${(post.items || [post.video]).join("\n")}\n\n${post.caption}`);
  process.exit(0);
}
if (!TOKEN) { console.log("::warning::IG_ACCESS_TOKEN not set; planned Instagram posts are waiting"); process.exit(0); }

const api = client(TOKEN);
const me = await api.me();
const recent = await api.recent(me.id);
let failed = false;
for (const { plan, post } of due.slice(0, 1)) { // one post per run, so a set goes out spread over time
  const marker = post.caption.split("\n")[0].trim();
  const existing = recent.find((m) => (m.caption || "").split("\n")[0].trim() === marker);
  try {
    const res = existing ? { id: existing.id, permalink: existing.permalink }
      : post.type === "carousel" ? await api.carousel(me.id, post) : await api.reel(me.id, post);
    Object.assign(post, { igMediaId: res.id, permalink: res.permalink, postedAt: new Date().toISOString() });
    await writeFile(plan.file, JSON.stringify(plan.data, null, 2) + "\n");
    console.log(`${existing ? "Already on Instagram" : "Posted"}: ${post.id} -> ${res.permalink}`);
  } catch (e) {
    failed = true;
    console.log(`::error::Instagram post ${post.id} failed: ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
