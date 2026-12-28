#!/usr/bin/env node
// Writes search-engine data from data/*.json into the static pages, so Google sees it without running JS:
//   index.html   JSON-LD (Organization, WebSite, VideoObject per vlog, FAQPage) + a plain-HTML list of the vlogs
//   sitemap.xml  pages with <video:video> and <image:image> entries
// Runs in the GitHub workflow after every YouTube sync, and from pipeline/publish_trip.sh.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.worththedrive.in";
const read = async (f) => JSON.parse(await readFile(path.join(ROOT, f), "utf8"));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const iso = (secs) => `PT${Math.floor(secs / 3600) ? Math.floor(secs / 3600) + "H" : ""}${Math.floor((secs % 3600) / 60)}M${secs % 60}S`;
const strip = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const { channel, videos: allVideos } = await read("data/videos.json");
const { trips: allTrips } = await read("data/trips.json");
const videos = allVideos.filter((v) => !v.isShort);
// only trips whose video is public: private or scheduled ones must not leak into search
const trips = allTrips.filter((t) => t.videoId && videos.some((v) => v.id === t.videoId));
const tripByVideo = new Map(trips.filter((t) => t.videoId).map((t) => [t.videoId, t]));

function replaceBetween(html, name, content) {
  const re = new RegExp(`(<!-- SEO:${name} -->)[\\s\\S]*?(<!-- /SEO:${name} -->)`);
  if (!re.test(html)) throw new Error(`marker SEO:${name} missing`);
  return html.replace(re, `$1\n${content}\n$2`);
}

// ---------------------------------------------------------------- index.html
let index = await readFile(path.join(ROOT, "index.html"), "utf8");

const faq = [...index.matchAll(/<details[^>]*><summary>(?:<span[^>]*>[^<]*<\/span>)?([\s\S]*?)<\/summary>\s*<div class="answer">([\s\S]*?)<\/div><\/details>/g)]
  .map(([, q, a]) => ({ "@type": "Question", name: strip(q), acceptedAnswer: { "@type": "Answer", text: strip(a.replace(/<cite>[\s\S]*?<\/cite>/, "")) } }));

const org = {
  "@type": "Organization", "@id": `${SITE}/#org`, name: "Worth The Drive?", alternateName: "WorthTheDriveIN", url: `${SITE}/`,
  logo: { "@type": "ImageObject", url: `${SITE}/assets/brand/logo-512.png`, width: 512, height: 512 },
  email: "worththedrivein@gmail.com", sameAs: [channel?.url || "https://www.youtube.com/@WorthTheDriveIN", "https://www.instagram.com/worththedrivein/", "https://www.facebook.com/profile.php?id=61597771180289", "https://www.threads.com/@worththedrivein"],
  founder: [{ "@type": "Person", name: "Anupam Prasad", jobTitle: "Project Manager" }, { "@type": "Person", name: "Dr. Neha Shrivastava", jobTitle: "Dentist" }],
};
const graph = [
  org,
  { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "Worth The Drive?", inLanguage: "en-IN", publisher: { "@id": `${SITE}/#org` } },
  ...videos.map((v) => {
    const t = tripByVideo.get(v.id);
    return {
      "@type": "VideoObject", "@id": `${SITE}/#video-${v.id}`,
      name: v.title,
      description: (t?.subtitle ? `${t.subtitle}. ` : "") + v.summary,
      thumbnailUrl: [v.thumbnail],
      uploadDate: v.publishedAt,
      duration: iso(v.seconds),
      contentUrl: `https://www.youtube.com/watch?v=${v.id}`,
      embedUrl: `https://www.youtube.com/embed/${v.id}`,
      inLanguage: "en",
      publisher: { "@id": `${SITE}/#org` },
      ...(t?.destination && { contentLocation: { "@type": "Place", name: t.destination, ...(t.lat && { geo: { "@type": "GeoCoordinates", latitude: t.lat, longitude: t.lon } }) } }),
      interactionStatistic: [
        { "@type": "InteractionCounter", interactionType: { "@type": "WatchAction" }, userInteractionCount: v.views },
        { "@type": "InteractionCounter", interactionType: { "@type": "LikeAction" }, userInteractionCount: v.likes },
        { "@type": "InteractionCounter", interactionType: { "@type": "CommentAction" }, userInteractionCount: v.comments },
      ],
      ...(v.chapters?.length && {
        hasPart: v.chapters.map((c, k) => ({
          "@type": "Clip", name: c.label, startOffset: c.t, endOffset: v.chapters[k + 1]?.t ?? v.seconds,
          url: `https://www.youtube.com/watch?v=${v.id}&t=${c.t}`,
        })),
      }),
    };
  }),
  ...(faq.length ? [{ "@type": "FAQPage", "@id": `${SITE}/#faq`, mainEntity: faq }] : []),
];
index = replaceBetween(index, "JSONLD", `  <script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}\n  </script>`);

// plain HTML list of vlogs: what crawlers (and no-JS visitors) see; home.js replaces it with the rich cards
const list = videos.map((v) => {
  const t = tripByVideo.get(v.id);
  return `        <article class="drive-static">
          <h3><a href="https://www.youtube.com/watch?v=${v.id}">${esc(v.title)}</a></h3>
          <p>${esc(t?.subtitle ? `${t.subtitle}. ${t.hook ?? ""}` : v.summary)}</p>
          <p>${v.duration} · ${v.views.toLocaleString("en-IN")} views · ${v.likes.toLocaleString("en-IN")} likes · ${v.comments.toLocaleString("en-IN")} comments · published ${v.publishedAt.slice(0, 10)}</p>
        </article>`;
}).join("\n");
index = replaceBetween(index, "DRIVES", list || "        <p>New drives are on their way.</p>");
await writeFile(path.join(ROOT, "index.html"), index);

// ---------------------------------------------------------------- sitemap.xml
const today = new Date().toISOString().slice(0, 10);
const lastVideo = videos[0]?.publishedAt?.slice(0, 10) || today;
const videoXml = videos.map((v) => {
  const t = tripByVideo.get(v.id);
  return `    <video:video>
      <video:thumbnail_loc>${esc(v.thumbnail)}</video:thumbnail_loc>
      <video:title>${esc(v.title)}</video:title>
      <video:description>${esc(((t?.subtitle ? t.subtitle + ". " : "") + v.summary).slice(0, 2000))}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${v.id}</video:player_loc>
      <video:duration>${v.seconds}</video:duration>
      <video:view_count>${v.views}</video:view_count>
      <video:publication_date>${v.publishedAt}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:uploader info="${SITE}/about.html">Worth The Drive?</video:uploader>
    </video:video>`;
}).join("\n");
const imageXml = trips.flatMap((t) => t.gallery.slice(0, 10)).map((g) => `    <image:image><image:loc>${SITE}/${esc(g.src)}</image:loc></image:image>`).join("\n");
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${SITE}/</loc>
    <lastmod>${lastVideo}</lastmod>
${videoXml}
${imageXml}
  </url>
  <url>
    <loc>${SITE}/about.html</loc>
    <image:image><image:loc>${SITE}/assets/brand/logo-512.png</image:loc></image:image>
  </url>
  <url>
    <loc>${SITE}/contact.html</loc>
  </url>
  <url>
    <loc>${SITE}/privacy.html</loc>
  </url>
</urlset>
`;
await writeFile(path.join(ROOT, "sitemap.xml"), sitemap);
console.log(`SEO: ${videos.length} VideoObject, ${faq.length} FAQ, sitemap with ${videos.length} videos and ${trips.flatMap((t) => t.gallery.slice(0, 10)).length} images`);
