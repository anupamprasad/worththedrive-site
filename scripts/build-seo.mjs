#!/usr/bin/env node
// Writes data/*.json into the static pages, so visitors and Google see it without waiting for JavaScript:
//   index.html          title/description, counters, drive cards, Shorts, scorecards, JSON-LD
//   drives/<slug>.html  one full trip report per public vlog (removed again if the video stops being public)
//   sitemap.xml         every page, with its videos and photos
// Runs in the GitHub workflow after every YouTube sync, and from pipeline/publish_trip.sh.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { SITE, cleanTitle, clock, compact, date, drivePath, driveCard, esc, icon, photo, placeName, scorecard, searchName, shortCard, shortPlace, shortsRow, tripForShort, verdictLabel, videoObject, vlogThumb } from "./lib/render.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME_SHORTS = 15; // newest first; the rest are one tap away on YouTube
const read = async (f) => JSON.parse(await readFile(path.join(ROOT, f), "utf8"));
const strip = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const num = (n) => Number(n || 0).toLocaleString("en-IN");
const jsonLd = (graph) => `  <script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}\n  </script>`;

const { channel = {}, videos: allVideos } = await read("data/videos.json");
const { trips: allTrips } = await read("data/trips.json");
const videos = allVideos.filter((v) => !v.isShort);
const shorts = allVideos.filter((v) => v.isShort);
// only trips whose video is public: private or scheduled ones must not leak into search
const trips = allTrips.filter((t) => t.videoId && videos.some((v) => v.id === t.videoId));
const videoById = new Map(videos.map((v) => [v.id, v]));
const tripByVideo = new Map(trips.map((t) => [t.videoId, t]));
const byNewest = [...trips].sort((a, b) => videoById.get(b.videoId).publishedAt.localeCompare(videoById.get(a.videoId).publishedAt));

function replaceBetween(html, name, content) {
  const re = new RegExp(`(<!-- SEO:${name} -->)[\\s\\S]*?(<!-- /SEO:${name} -->)`);
  if (!re.test(html)) throw new Error(`marker SEO:${name} missing`);
  return html.replace(re, (_, a, b) => `${a}\n${content}\n${b}`);
}

const cardFor = (v, top) => {
  const t = tripForShort(v, trips);
  return shortCard(v, t, t && videoById.get(t.videoId), top);
};
const mostWatched = [...shorts].sort((a, b) => b.views - a.views)[0];

// ---------------------------------------------------------------- index.html
let index = await readFile(path.join(ROOT, "index.html"), "utf8");
const places = byNewest.slice(0, 4).map((t) => searchName(t).split(" & ")[0]);
const placeList = places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places.at(-1)}` : places[0] || "";
index = replaceBetween(index, "META", `  <title>Honest Road Trip Reviews in India | Worth The Drive?</title>
  <meta name="description" content="Indian road trips by car, scored honestly for clean washrooms, EV charging, fuel and road conditions.${placeList ? ` See ${esc(placeList)}.` : ""}">`);
index = replaceBetween(index, "LATEST", videos[0]
  ? `          <button class="btn" type="button" data-play="${videos[0].id}" data-title="${esc(videos[0].title)}">${icon("play")} Watch the latest drive</button>`
  : `          <a class="btn" href="https://www.youtube.com/@WorthTheDriveIN" target="_blank" rel="noopener">${icon("play")} Watch on YouTube</a>`);
index = replaceBetween(index, "ODO", [
  ["views", channel.views, "Total views"], ["subscribers", channel.subscribers, "Fellow travellers (subscribers)"],
  ["likes", channel.likes, "Likes on our drives"], ["comments", channel.comments, "Comments &amp; questions"], ["trips", trips.length, "Road trips scored"],
].map(([k, v, label]) => `        <div class="odo"><div class="digits" data-odo="${k}">${num(v)}</div><p>${label}</p></div>`).join("\n"));
index = replaceBetween(index, "DRIVES", videos.map((v, k) => driveCard(v, tripByVideo.get(v.id), k === 0)).join("\n") || "        <p>New drives are on their way.</p>");

const homeShorts = shorts.slice(0, HOME_SHORTS);
const shortTrips = trips.filter((t) => homeShorts.some((v) => tripForShort(v, trips) === t));
index = replaceBetween(index, "SHORTS", homeShorts.length ? `${shortTrips.length > 1 ? `      <div class="filters" id="shortsFilters" role="group" aria-label="Filter Shorts by place">
        <button type="button" aria-pressed="true" data-f="all">All places</button>${shortTrips.map((t) => `<button type="button" aria-pressed="false" data-f="${t.slug}">${esc(shortPlace(t))}</button>`).join("")}
      </div>\n` : ""}${shortsRow(homeShorts.map((v) => cardFor(v, v === mostWatched && homeShorts.length > 3)), "YouTube Shorts")}` : "");

const scored = byNewest.filter((t) => t.scorecard?.items);
index = replaceBetween(index, "SCORES", scored.length ? `      <div class="tabs" role="tablist" aria-label="Choose a trip" id="scoreTabs">${scored.map((t, k) =>
  `<button role="tab" type="button" id="tab-${t.slug}" aria-controls="score-${t.slug}" aria-selected="${k === 0}"${k ? ' tabindex="-1"' : ""}>${esc(shortPlace(t))}</button>`).join("")}</div>
${scored.map((t, k) => `      <div role="tabpanel" id="score-${t.slug}" aria-labelledby="tab-${t.slug}"${k ? " hidden" : ""}>
        ${scorecard(t, k === 0)}
        <p class="score-more"><a class="btn small ghost" href="${drivePath(t)}">Full ${esc(shortPlace(t))} trip report ${icon("arrow")}</a></p>
      </div>`).join("\n")}` : "");

const faqOf = (html) => [...html.matchAll(/<details[^>]*><summary>(?:<span[^>]*>[^<]*<\/span>)?([\s\S]*?)<\/summary>\s*<div class="answer">([\s\S]*?)<\/div><\/details>/g)]
  .map(([, q, a]) => ({ "@type": "Question", name: strip(q), acceptedAnswer: { "@type": "Answer", text: strip(a.replace(/<cite>[\s\S]*?<\/cite>/, "")) } }));
const faq = faqOf(index.slice(index.indexOf('class="faq"')));

const org = {
  "@type": "Organization", "@id": `${SITE}/#org`, name: "Worth The Drive?", alternateName: "WorthTheDriveIN", url: `${SITE}/`,
  logo: { "@type": "ImageObject", url: `${SITE}/assets/brand/logo-512.png`, width: 512, height: 512 },
  email: "worththedrivein@gmail.com", sameAs: [channel?.url || "https://www.youtube.com/@WorthTheDriveIN", "https://www.instagram.com/worththedrivein/", "https://www.facebook.com/profile.php?id=61597771180289", "https://www.threads.com/@worththedrivein"],
  founder: [{ "@type": "Person", name: "Anupam Prasad", jobTitle: "Project Manager" }, { "@type": "Person", name: "Dr. Neha Shrivastava", jobTitle: "Dentist" }],
};
index = replaceBetween(index, "JSONLD", jsonLd([
  org,
  { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "Worth The Drive?", alternateName: "WorthTheDriveIN", inLanguage: "en-IN", publisher: { "@id": `${SITE}/#org` } },
  ...(byNewest.length ? [{ "@type": "ItemList", "@id": `${SITE}/#drives`, name: "Road trips we have driven and scored", itemListElement: byNewest.map((t, k) => ({ "@type": "ListItem", position: k + 1, name: videoById.get(t.videoId).title, url: `${SITE}/${drivePath(t)}` })) }] : []),
  ...homeShorts.map((v) => videoObject(v, null, `${SITE}/`)),
  ...(faq.length ? [{ "@type": "FAQPage", "@id": `${SITE}/#faq`, mainEntity: faq }] : []),
]));
await writeFile(path.join(ROOT, "index.html"), index);

// ---------------------------------------------------------------- drives/<slug>.html
// header and footer come from about.html, so menus only need editing in the hand-written pages
const about = await readFile(path.join(ROOT, "about.html"), "utf8");
const rooted = (html) => html.replace(/(href|src)="(?!https?:|mailto:|\/|#)(?:\.\/)?([^"]*)"/g, '$1="/$2"').replace(/ aria-current="page"/g, "");
const header = rooted(about.match(/<header class="site-header">[\s\S]*?<\/header>/)[0]);
const footer = rooted(about.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0]);
const inSentence = (s) => s.replace(/[.\s]+$/, "") + ".";
const clip = (s, n) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n - 1)).replace(/[,;:.\s]+$/, "") + "…");

function questions(t) {
  const name = searchName(t).split(" & ")[0], items = Object.fromEntries(t.scorecard.items.map((i) => [i.icon, i]));
  const rated = (i, what) => `We rated ${what} ${i.value} out of 5. ${inSentence(i.note)}`;
  const drive = t.stats.find((s) => /drive from Delhi/i.test(s.label)), days = t.stats.find((s) => /days?$/i.test(s.value)), km = t.stats.find((s) => /km$/.test(s.value) && /round trip|circuit/i.test(s.label));
  const long = drive ? `Plan ${drive.value} for the drive from Delhi NCR.` : days ? `Our own trip took ${days.value}${km ? `, covering ${km.value.replace("~", "about ")}` : ""}.` : "";
  return [
    t.scorecard.verdict && [`Is ${name} worth the drive?`, `Our verdict: ${verdictLabel[t.scorecard.verdict].toLowerCase()}. ${inSentence(t.scorecard.verdict_note || "")}`],
    long && [`How many days do I need for Delhi to ${name} by car?`, long],
    items.washroom?.value && [`Are there clean washrooms on the way to ${name}?`, rated(items.washroom, "clean washrooms")],
    items.ev?.value && [`Can I drive an EV from Delhi to ${name}?`, rated(items.ev, "EV charging")],
    items.fuel?.value && [`Where should I fill fuel for ${name}?`, rated(items.fuel, "fuel stops")],
    items.road?.value && [`How is the road from Delhi to ${name}?`, rated(items.road, "road condition")],
  ].filter(Boolean);
}

function drivePage(t) {
  const v = videoById.get(t.videoId), url = `${SITE}/${drivePath(t)}`, name = placeName(t), title = esc(v.title);
  const score = (i) => t.scorecard.items.find((x) => x.icon === i)?.value;
  const scores = [["washroom", "washrooms"], ["ev", "EV charging"], ["fuel", "fuel"], ["road", "roads"]].filter(([i]) => score(i)).map(([i, l]) => `${l} ${score(i)}/5`).join(", ");
  const desc = clip(`Delhi to ${searchName(t)} by car, scored honestly: ${scores}. Our verdict, photos, chapters and tips from the drive.`, 165);
  const pageTitle = `Delhi to ${searchName(t)} by Car: Honest Road Trip Review`;
  const mine = shorts.filter((s) => tripForShort(s, trips) === t).slice(0, 10);
  const others = byNewest.filter((x) => x !== t).slice(0, 3);
  const qa = questions(t);
  const chapters = v.chapters.map((c) => `<button type="button" data-play="${v.id}" data-start="${c.t}" data-title="${title}"><em>${clock(c.t)}</em>${esc(c.label)}</button>`).join("");
  const graph = [
    { "@type": "BreadcrumbList", itemListElement: [["Home", `${SITE}/`], ["Drives", `${SITE}/#drives`], [name, url]].map(([n, item], k) => ({ "@type": "ListItem", position: k + 1, name: n, item })) },
    { "@type": "Article", "@id": `${url}#article`, headline: `Delhi to ${searchName(t)} by car: is it worth the drive?`, description: desc, image: [v.thumbnail, ...t.gallery.slice(0, 2).map((g) => `${SITE}/${g.src}`)],
      datePublished: v.publishedAt, inLanguage: "en-IN", mainEntityOfPage: url, author: org.founder.map((p) => ({ ...p, url: `${SITE}/about.html` })), publisher: org, video: { "@id": `${url}#video-${v.id}` },
      about: { "@type": "Place", name: t.destination } },
    videoObject(v, t, url),
    { "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ];
  return `<!DOCTYPE html>
<!-- Built by scripts/build-seo.mjs from data/trips.json and data/videos.json. Edits here are overwritten. -->
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${url}">
  <meta name="theme-color" content="#071a21">
  <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Worth The Drive?">
  <meta property="og:locale" content="en_IN">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(pageTitle)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${esc(v.thumbnail)}">
  <meta property="og:image:width" content="1280">
  <meta property="og:image:height" content="720">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(pageTitle)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${esc(v.thumbnail)}">
  <link rel="icon" type="image/png" href="/assets/brand/favicon.png">
  <link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">
  <link rel="preload" as="font" type="font/woff2" href="/assets/fonts/archivo.woff2" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="/assets/fonts/manrope.woff2" crossorigin>
  <link rel="preconnect" href="https://i.ytimg.com">
  <link rel="stylesheet" href="/assets/css/site.css">
  <noscript><style>.reveal{opacity:1;transform:none}</style></noscript>
${jsonLd(graph)}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

${header}

<main id="main">
  <section class="page-hero drive-hero" aria-labelledby="drive-title">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/#drives">Drives</a></li><li aria-current="page">${esc(shortPlace(t))}</li></ol></nav>
      <h1 id="drive-title">Delhi to ${esc(searchName(t))} <span class="amber">by car</span></h1>
      <p class="lede">${esc(inSentence(t.subtitle))}${t.hook ? ` ${esc(inSentence(t.hook))}` : ""}</p>
      <div class="drive-watch">
        <button class="drive-thumb" type="button" data-play="${v.id}" data-main-video data-title="${title}" aria-label="Play ${title}">
          ${vlogThumb(v, "(max-width: 1240px) 94vw, 1200px", 'fetchpriority="high"')}
          <span class="play">${icon("play")}</span><span class="dur">${v.duration}</span>
        </button>
      </div>
      <div class="drive-meta">
        <p>${compact(v.views)} views · ${compact(v.likes)} likes · published ${date(v.publishedAt)}</p>
        <div class="drive-actions">
          <button class="btn small" type="button" data-play="${v.id}" data-title="${title}">${icon("play")} Watch the vlog</button>
          <a class="btn small ghost" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">${icon("ext")} On YouTube</a>
        </div>
      </div>
    </div>
    <div class="road-line" aria-hidden="true"></div>
  </section>

  <section class="drives" aria-labelledby="about-title">
    <div class="wrap drive-about">
      <div>
        <h2 id="about-title">The <span class="amber">trip</span></h2>
        <p class="lede">${esc(v.summary)}</p>
      </div>
      ${chapters ? `<div><h3>Jump to a chapter</h3><div class="chapters">${chapters}</div></div>` : ""}
    </div>
  </section>

  <section class="scorecards" id="scorecard" aria-labelledby="score-title">
    <div class="wrap">
      <div class="section-head">
        <h2 id="score-title">The <span style="color:var(--good)">good</span> &amp; the <span style="color:var(--bad)">bad</span></h2>
        <p>Rated out of 5 from what we actually saw. If we didn't check something, we say so instead of guessing.</p>
      </div>
      ${scorecard(t)}
    </div>
  </section>

  <section class="worries" id="answers" aria-labelledby="faq-title">
    <div class="wrap">
      <div class="section-head">
        <h2 id="faq-title">Quick <span class="amber">answers</span></h2>
        <p>What people ask before driving to ${esc(shortPlace(t))}, answered from our own trip.</p>
      </div>
      <div class="faq">
${qa.map(([q, a], k) => `        <details class="reveal"${k ? "" : " open"}><summary>${esc(q)}</summary><div class="answer"><p>${esc(a)}</p></div></details>`).join("\n")}
      </div>
    </div>
  </section>

  <section class="gallery" id="photos" aria-labelledby="photos-title">
    <div class="wrap">
      <div class="section-head">
        <h2 id="photos-title">Photos from <span class="amber">the road</span></h2>
        <p>Our own photos from this drive. Tap one to see it full size.</p>
      </div>
      <div class="masonry" data-photos>
${t.gallery.map((g) => `        <a class="shot" href="/${esc(g.src)}" data-caption="${esc(g.caption || "")}">${photo(g, "(max-width: 700px) 50vw, 300px")}<span class="shot-cap">${esc(g.caption || "")}</span></a>`).join("\n")}
      </div>
    </div>
  </section>
${mine.length ? `
  <section class="shorts" id="shorts" aria-labelledby="shorts-title">
    <div class="wrap">
      <div class="section-head">
        <h2 id="shorts-title">Shorts from <span class="amber">this drive</span></h2>
        <p>One view, one warning or one honest tip at a time.</p>
      </div>
${shortsRow(mine.map((s) => shortCard(s, t, v)), `Shorts from ${name}`)}
    </div>
  </section>
` : ""}
  <section class="more-drives" aria-labelledby="more-title">
    <div class="wrap">
      <div class="section-head">
        <h2 id="more-title">Where <span class="amber">next?</span></h2>
        <p>Compare it with our other drives, or tell us where to go next.</p>
      </div>
      <div class="more-grid">
${others.map((x) => `        <a class="more-card" href="/${drivePath(x)}">${photo({ ...x.gallery[0], caption: "" }, "(max-width: 700px) 92vw, 380px")}<span><b>${esc(placeName(x))}</b><small>${verdictLabel[x.scorecard?.verdict] || ""}</small></span></a>`).join("\n")}
        <a class="more-card suggest" href="/contact.html#contact-form"><span><b>Suggest a route</b><small>We'll drive it and score it honestly</small></span></a>
      </div>
    </div>
  </section>
</main>

${footer}

<script src="/assets/js/config.js" defer></script>
<script src="/assets/js/site.js" defer></script>
<script src="/assets/js/analytics.js" defer></script>
</body>
</html>
`;
}

const dir = path.join(ROOT, "drives");
await mkdir(dir, { recursive: true });
const pages = byNewest.filter((t) => t.scorecard?.items && t.gallery?.length);
for (const t of pages) await writeFile(path.join(ROOT, drivePath(t)), drivePage(t));
for (const f of await readdir(dir)) if (f.endsWith(".html") && !pages.some((t) => drivePath(t) === `drives/${f}`)) await rm(path.join(dir, f));

// ---------------------------------------------------------------- sitemap.xml
const day = (d) => (d || new Date().toISOString()).slice(0, 10);
const videoXml = (v, t) => `    <video:video>
      <video:thumbnail_loc>${esc(v.thumbnail)}</video:thumbnail_loc>
      <video:title>${esc(cleanTitle(v.title))}</video:title>
      <video:description>${esc(((t?.subtitle ? t.subtitle + ". " : "") + (v.summary.replace(/^@\S+$/, "") || cleanTitle(v.title))).slice(0, 2000))}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${v.id}</video:player_loc>
      <video:duration>${v.seconds}</video:duration>
      <video:view_count>${v.views}</video:view_count>
      <video:publication_date>${v.publishedAt}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:uploader info="${SITE}/about.html">Worth The Drive?</video:uploader>
    </video:video>`;
const imageXml = (src) => `    <image:image><image:loc>${SITE}/${esc(src)}</image:loc></image:image>`;
const page = (loc, lastmod, extra = []) => ["  <url>", `    <loc>${SITE}/${loc}</loc>`, ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []), ...extra, "  </url>"].join("\n");
await writeFile(path.join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[
  page("", day(allVideos[0]?.publishedAt), homeShorts.map((v) => videoXml(v))),
  ...pages.map((t) => page(drivePath(t), day(videoById.get(t.videoId).publishedAt), [videoXml(videoById.get(t.videoId), t), ...t.gallery.map((g) => imageXml(g.src))])),
  page("about.html", null, [imageXml("assets/brand/logo-512.png")]),
  page("contact.html"),
  page("privacy.html"),
].join("\n")}
</urlset>
`);
console.log(`SEO: ${pages.length} drive pages, ${videos.length} vlogs, ${homeShorts.length} of ${shorts.length} Shorts, ${faq.length} FAQ`);
