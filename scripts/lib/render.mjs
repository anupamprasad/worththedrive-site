// HTML building blocks shared by the home page and the per-drive pages. Used by scripts/build-seo.mjs.
import { readFileSync } from "node:fs";

export const SITE = "https://www.worththedrive.in";
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const iso = (secs) => `PT${Math.floor(secs / 3600) ? Math.floor(secs / 3600) + "H" : ""}${Math.floor((secs % 3600) / 60)}M${secs % 60}S`;
export const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(n));
export const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
export const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
export const verdictLabel = { worth_it: "Worth the drive", mixed: "Mixed", skip: "Skip it" };

// one icon set for browser and build: read it out of assets/js/site.js
const siteJs = readFileSync(new URL("../../assets/js/site.js", import.meta.url), "utf8");
const icons = new Function(`return ${siteJs.match(/WTD\.icons = (\{[\s\S]*?\n\});/)[1]}`)();
export const icon = (name) => `<svg class="" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name] || ""}</svg>`;

// "Chitkul by Road" -> "Chitkul"
export const placeName = (t) => t.title.replace(/ by (Road|Car|Sedan)$/i, "").trim();
export const shortPlace = (t) => placeName(t).split(/[,&]/)[0].trim();
// what people search for: "Delhi to Kashmir". trips.json can set "searchName"; otherwise the trip's own name
export const searchName = (t) => t.searchName || placeName(t);
export const drivePath = (t) => `drives/${t.slug}.html`;

// video titles carry hashtags and emojis for YouTube; the site shows the words only
export const cleanTitle = (s) => s.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
const lang = (s) => (/[\u0900-\u097F]/.test(s) ? ' lang="hi"' : "");

// the drive a Short belongs to: the one whose keywords appear most in its title, tags and summary
export function tripForShort(v, trips) {
  const title = v.title.toLowerCase(), rest = `${v.tags.join(" ")} ${v.summary}`.toLowerCase();
  let best = null, top = 0;
  for (const t of trips) {
    const score = (t.keywords || [t.slug]).reduce((n, k) => n + (title.includes(k) ? 3 : 0) + (rest.includes(k) ? 1 : 0), 0);
    if (score > top) { top = score; best = t; }
  }
  return best;
}

const webp = (src, w) => src.replace(/\.jpg$/, `-${w}.webp`);
export const photo = (g, sizes, extra = "") =>
  `<img src="/${esc(webp(g.src, 800))}" srcset="/${esc(webp(g.src, 480))} 480w, /${esc(webp(g.src, 800))} 800w, /${esc(webp(g.src, 1600))} ${Math.min(1600, g.w)}w" sizes="${sizes}" width="${g.w}" height="${g.h}" alt="${esc(g.caption || "")}" ${extra || 'loading="lazy" decoding="async"'}>`;

// YouTube serves WebP copies too; a brand-new video may only have the JPEG for a while
export function vlogThumb(v, sizes, extra = 'loading="lazy" decoding="async"') {
  const base = `https://i.ytimg.com/vi_webp/${v.id}`;
  return `<img src="${base}/maxresdefault.webp" srcset="${base}/sddefault.webp 640w, ${base}/maxresdefault.webp 1280w" sizes="${sizes}" width="1280" height="720" alt="" data-fallback="${esc(v.thumbnail)}" ${extra}>`;
}

export function driveCard(v, t, first) {
  const rate = v.views ? (v.likes / v.views) * 100 : 0;
  const title = esc(v.title);
  const chapters = (v.chapters || []).slice(0, 14).map((c) =>
    `<button type="button" data-play="${v.id}" data-start="${c.t}" data-title="${title}"><em>${clock(c.t)}</em>${esc(c.label)}</button>`).join("");
  return `        <article class="drive-card reveal">
          <button class="drive-thumb" type="button" data-play="${v.id}" data-title="${title}" aria-label="Play ${title}">
            ${vlogThumb(v, "(max-width: 1024px) 94vw, 660px")}
            ${first ? '<span class="badge">Latest drive</span>' : ""}
            <span class="play">${icon("play")}</span>
            <span class="dur">${v.duration}</span>
          </button>
          <div class="drive-body">
            <p class="kicker" style="margin:0">Published ${date(v.publishedAt)}</p>
            <h3>${t ? `<a href="${drivePath(t)}">${title}</a>` : title}</h3>
            <p class="summary">${esc(t?.subtitle ? `${t.subtitle}. ${t.hook ? t.hook + "." : ""}` : v.summary)}</p>
            <div class="stat-row">
              <div class="stat">${icon("eye")}<b>${compact(v.views)}</b><small>Views</small></div>
              <div class="stat">${icon("like")}<b>${compact(v.likes)}</b><small>Likes</small></div>
              <div class="stat">${icon("comment")}<b>${compact(v.comments)}</b><small>Comments</small></div>
              <div class="stat">${icon("clock")}<b>${v.duration}</b><small>Length</small></div>
            </div>
            <div class="engage">Like rate ${rate.toFixed(1)}% of viewers${t?.scorecard?.verdict ? ` · Verdict: <b style="color:var(--good)">${verdictLabel[t.scorecard.verdict]}</b>` : ""}
              <div class="bar"><i style="--w:${Math.min(100, rate * 4).toFixed(1)}%"></i></div></div>
            <div class="drive-actions">
              <button class="btn small" type="button" data-play="${v.id}" data-title="${title}">${icon("play")} Play here</button>
              ${t ? `<a class="btn small ghost" href="${drivePath(t)}">${icon("road")} Trip report</a>` : ""}
              <a class="btn small ghost" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">${icon("ext")} On YouTube</a>
            </div>
          </div>
          ${chapters ? `<details class="drive-chapters"><summary>Jump to a chapter · ${v.chapters.length}</summary><div class="chapters">${chapters}</div></details>` : ""}
        </article>`;
}

// 9:16 card. The cover is the middle of YouTube's 1280x720 image, which holds the full vertical frame.
export function shortCard(v, t, vlog, top) {
  const title = cleanTitle(v.title);
  return `          <li class="short"${t ? ` data-trip="${t.slug}"` : ""}>
            <a href="https://www.youtube.com/shorts/${v.id}" target="_blank" rel="noopener" data-short="${v.id}" data-title="${esc(title)}"${vlog ? ` data-full="${vlog.id}" data-full-title="${esc(vlog.title)}"` : ""}>
              <span class="short-cover">
                <img src="https://i.ytimg.com/vi_webp/${v.id}/maxresdefault.webp" width="405" height="720" alt="" loading="lazy" decoding="async" data-fallback="${esc(v.thumbnail)}">
                ${top ? '<span class="badge">Most watched</span>' : ""}
                <span class="short-play">${icon("play")}</span>
                <span class="dur">${v.duration}</span>
              </span>
              <span class="short-title"${lang(title)}>${esc(title)}</span>
              <span class="short-views">${compact(v.views)} ${v.views === 1 ? "view" : "views"}</span>
            </a>
          </li>`;
}

export function shortsRow(cards, label, last = "") {
  return `      <div class="shorts-wrap" data-shorts>
        <ul class="shorts-row" aria-label="${esc(label)}">
${cards.join("\n")}${last}
        </ul>
        <button class="shorts-nav prev" type="button" aria-label="Previous Shorts" hidden>${icon("arrow")}</button>
        <button class="shorts-nav next" type="button" aria-label="More Shorts" hidden>${icon("arrow")}</button>
      </div>`;
}

export function scorecard(t, reveal = true) {
  const sc = t.scorecard;
  const rows = sc.items.map((it, k) => {
    const segs = [0, 1, 2, 3, 4].map((s) => `<i style="--fill:${Math.max(0, Math.min(1, it.value - s)) * 100}%;--d:${((k * 5 + s) * 0.06).toFixed(2)}s"></i>`).join("");
    const cls = it.value === 0 ? "" : it.value < 2.5 ? " low" : it.value >= 4 ? " high" : "";
    return `<div class="score-item${cls}">${icon(it.icon)}<b>${esc(it.label)}</b><span class="val">${it.value ? `${it.value}/5` : "Not checked"}</span>
              <span class="meter" aria-hidden="true">${segs}</span><span class="note">${esc(it.note)}</span></div>`;
  }).join("\n            ");
  const list = (items, wait) => items.map((g, k) => `<li style="transition-delay:${k * 90 + wait}ms">${esc(g)}</li>`).join("");
  return `<div class="score-wrap${reveal ? " reveal" : ""}">
          <div class="score-board">
            <h3>Worth The Drive? Scorecard</h3>
            <p class="route">${esc(sc.subtitle || "")}</p>
            ${rows}
            <div class="verdict">
              <span class="stamp ${sc.verdict}">${verdictLabel[sc.verdict] || ""}</span>
              <p>${esc(sc.verdict_note || "")}</p>
            </div>
          </div>
          <div class="goodbad">
            <div class="gb-col good"><h4>👍 The good</h4><ul>${list(t.goodbad.good, 0)}</ul></div>
            <div class="gb-col bad"><h4>👎 The bad</h4><ul>${list(t.goodbad.bad, 300)}</ul></div>
            <div class="trip-stats">${(t.stats || []).map((s) => `<div><b>${esc(s.value)}</b><small>${esc(s.label)}</small></div>`).join("")}</div>
          </div>
        </div>`;
}

export function videoObject(v, t, page) {
  const short = v.isShort;
  return {
    "@type": "VideoObject", "@id": `${page}#video-${v.id}`,
    name: short ? cleanTitle(v.title) : v.title,
    description: (!short && t?.subtitle ? `${t.subtitle}. ` : "") + (v.summary.replace(/^@\S+$/, "") || cleanTitle(v.title)),
    thumbnailUrl: [v.thumbnail],
    uploadDate: v.publishedAt,
    duration: iso(v.seconds),
    url: short ? `https://www.youtube.com/shorts/${v.id}` : page,
    embedUrl: `https://www.youtube.com/embed/${v.id}`,
    inLanguage: /[\u0900-\u097F]/.test(v.title) ? "hi" : "en",
    publisher: { "@id": `${SITE}/#org` },
    ...(!short && t?.destination && { contentLocation: { "@type": "Place", name: t.destination, ...(t.lat && { geo: { "@type": "GeoCoordinates", latitude: t.lat, longitude: t.lon } }) } }),
    interactionStatistic: [
      { "@type": "InteractionCounter", interactionType: { "@type": "WatchAction" }, userInteractionCount: v.views },
      { "@type": "InteractionCounter", interactionType: { "@type": "LikeAction" }, userInteractionCount: v.likes },
    ],
    // the drive page opens the player at ?t=
    ...(!short && v.chapters?.length && {
      hasPart: v.chapters.map((c, k) => ({
        "@type": "Clip", name: c.label, startOffset: c.t, endOffset: v.chapters[k + 1]?.t ?? v.seconds, url: `${page}?t=${c.t}`,
      })),
    }),
  };
}
