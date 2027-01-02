// Home page. Drives, Shorts, scorecards and counters are already in the HTML (scripts/build-seo.mjs);
// the rest below is rendered from data/*.json, which the sync pipeline keeps fresh.
(async () => {
  const { icon, esc, compact, date } = WTD;
  const cfg = window.WTD_CONFIG || {};
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection?.saveData;
  // light copies made by pipeline/optimize_media.py
  const webImg = (src, w) => src.replace(/\.jpg$/, `-${w}.webp`);
  const webVideo = (src) => (src.startsWith("assets/") ? src.replace(/\.mp4$/, "-web.mp4") : src);

  // a section with nothing public to show disappears, along with its menu link
  const hideSection = (el) => {
    const sec = el.closest("section");
    if (!sec) return;
    sec.hidden = true;
    document.querySelectorAll(`a[href="#${sec.id}"], a[href="index.html#${sec.id}"]`).forEach((a) => (a.closest("li") || a).remove());
  };

  // ---------------------------------------------------------------- manifesto: words light up as you scroll
  const man = document.getElementById("manifesto");
  man.innerHTML = [...man.childNodes].flatMap((n) => n.textContent.trim().split(/\s+/).filter(Boolean)
    .map((w) => `<span class="w${n.nodeName === "B" ? " hl" : ""}">${esc(w)}</span>`)).join(" ");
  const words = [...man.querySelectorAll(".w")];
  const worries = [...document.querySelectorAll("#worries li")];
  const onManifesto = () => {
    const r = man.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35)));
    const lit = Math.round(p * words.length);
    words.forEach((w, k) => w.classList.toggle("lit", k < lit));
    worries.forEach((li, k) => li.classList.toggle("answered", p > (k + 1) / (worries.length + 1)));
  };
  if (reduceMotion) { words.forEach((w) => w.classList.add("lit")); worries.forEach((l) => l.classList.add("answered")); }
  else { addEventListener("scroll", onManifesto, { passive: true }); onManifesto(); }

  // ---------------------------------------------------------------- pillars (road signs)
  const pillars = [
    { icon: "camera", c: "#f2b544", t: "Unique photos", s: "Spots most people miss", d: "Unusual angles and quiet corners, labelled so you can find them yourself. We lead every video with the view you won't see on the usual postcards.", ex: "Example: the green bridge over the Baspa, a short walk from Chitkul's main street." },
    { icon: "heart", c: "#e8664a", t: "Comfortable for 40+", s: "Effort, pace, altitude", d: "Drive hours per day, walking effort, stairs and slopes, cold and altitude, the nearest hospital and pharmacy, and where to sit and rest.", ex: "Example: break the Chitkul drive at Kufri or Shimla, and drive Kinnaur only in daylight." },
    { icon: "fuel", c: "#49c48a", t: "Amenities on the route", s: "Washrooms, EV, fuel, ATMs", d: "Clean washrooms, EV chargers, fuel, food, parking, network and ATMs. We tell you where (town, landmark) and how good, not just that they exist.", ex: "Example: fill fuel at Rudraprayag and carry cash: no ATMs above Ukhimath." },
    { icon: "locals", c: "#7cc6d6", t: "Local voices", s: "What residents tell us", d: "Tea-stall owners, guides, drivers and shopkeepers on crowds, scams, the best hour to visit and what to eat or skip.", ex: "Example: Chitkul locals asked visitors for cleaner roads and smaller crowds." },
    { icon: "scale", c: "#fff6e3", t: "The good & the bad", s: "A balanced verdict", d: "We never hide bad roads, dirty washrooms, tourist traps or overpricing. If a place isn't worth it, 'skip' is an honest answer.", ex: "Example: 'last 45 km narrow and tiring' sits right next to 'rhododendrons in full bloom'." },
  ];
  const signs = document.getElementById("signs");
  const detail = document.getElementById("signDetail");
  signs.innerHTML = pillars.map((p, i) => `
    <button class="sign reveal" type="button" style="--c:${p.c};transition-delay:${i * 80}ms" aria-pressed="${i === 0}" data-i="${i}">
      <span class="plate">${icon(p.icon)}</span>
      <h3>${p.t}</h3><p>${p.s}</p>
    </button>`).join("");
  const showSign = (i) => {
    const p = pillars[i];
    signs.querySelectorAll(".sign").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    detail.style.borderLeftColor = p.c;
    detail.innerHTML = `<span class="num" style="color:${p.c}">0${i + 1}</span><div><h3>${p.t}</h3><p>${p.d}</p><p class="example">${p.ex}</p></div>`;
  };
  signs.addEventListener("click", (e) => { const b = e.target.closest(".sign"); if (b) showSign(+b.dataset.i); });
  showSign(0);

  // ---------------------------------------------------------------- scorecards (tabs over the panels built by scripts/build-seo.mjs)
  const scoreTabs = document.getElementById("scoreTabs");
  if (!scoreTabs) hideSection(document.getElementById("scorecards"));
  else {
    const tabs = [...scoreTabs.children];
    const pick = (b, focus) => {
      tabs.forEach((x) => {
        const on = x === b, panel = document.getElementById(x.getAttribute("aria-controls"));
        x.setAttribute("aria-selected", String(on));
        x.tabIndex = on ? 0 : -1;
        panel.hidden = !on;
        const wrap = panel.querySelector(".score-wrap:not(.reveal)"); // later panels: fill the meters when picked
        if (wrap) { wrap.classList.remove("in"); if (on) requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add("in"))); }
      });
      if (focus) b.focus();
    };
    scoreTabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(b); });
    scoreTabs.addEventListener("keydown", (e) => {
      const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (dir) pick(tabs[(tabs.indexOf(e.target.closest("button")) + dir + tabs.length) % tabs.length], true);
    });
  }
  if (!document.querySelector("#shorts .short")) hideSection(document.getElementById("shorts"));
  if (innerWidth > 700) document.querySelectorAll(".drive-chapters").forEach((d) => (d.open = true));

  const [videosData, tripsData, reelsData, reviewsData] = await Promise.all([
    WTD.json("data/videos.json").catch(() => ({ channel: {}, videos: [] })),
    WTD.json("data/trips.json").catch(() => ({ trips: [] })),
    WTD.json("data/reels.json").catch(() => ({ reels: [] })),
    WTD.json("data/reviews.json").catch(() => ({ reviews: [] })),
  ]);
  const videos = videosData.videos.filter((v) => !v.isShort);
  // Visibility rule: a trip's content (card, reel, scorecard, gallery, journey stop) shows only once its
  // YouTube video is public. A video scheduled to go public (a premiere, or a trip with a future
  // "scheduled" date, or "soon" while the date is unknown) shows as a thumbnail only. Anything else (private, unlisted, not uploaded) stays hidden.
  const publicIds = new Set(videos.map((v) => v.id));
  const now = Date.now();
  // the 3-hourly sync notices a new public video a little late: keep its thumbnail up until then
  const notStale = (at) => Date.parse(at) > now - 4 * 36e5;
  const goesLive = (at) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) + " IST";
  const trips = tripsData.trips.filter((t) => t.videoId && publicIds.has(t.videoId));
  const upcoming = [
    ...(videosData.upcoming || []).map((u) => ({ id: u.id, title: u.title, thumb: u.thumbnail, at: u.scheduledAt })),
    ...tripsData.trips
      .filter((t) => t.videoId && !publicIds.has(t.videoId) && (t.scheduled === "soon" || notStale(t.scheduled)))
      .filter((t) => !(videosData.upcoming || []).some((u) => u.id === t.videoId))
      .map((t) => ({ id: t.videoId, title: t.title, thumb: t.thumbnail || t.cover, at: t.scheduled === "soon" ? null : t.scheduled })),
  ].filter((u) => !u.at || notStale(u.at)).sort((a, b) => (a.at || "").localeCompare(b.at || ""));
  const tripByVideo = new Map(trips.filter((t) => t.videoId).map((t) => [t.videoId, t]));
  const igProfile = reelsData.profile || cfg.instagram || "";

  // Instagram links in footer
  document.querySelectorAll("[data-instagram]").forEach((a) => (igProfile ? (a.href = igProfile) : a.remove()));

  // ---------------------------------------------------------------- hero clips
  const heroMedia = document.getElementById("heroMedia");
  const heroPin = document.getElementById("heroPin");
  const monthYear = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "");
  const heroClips = trips.flatMap((t) => t.clips.map((c) => ({ ...c, place: c.caption, when: monthYear(t.recorded) })));
  // put the most scenic first: peaks over the valley, then alternate trips
  heroClips.sort((a, b) => (/peaks|road|Chopta$/.test(b.caption) ? 1 : 0) - (/peaks|road|Chopta$/.test(a.caption) ? 1 : 0));
  const slow = saveData || /(^|-)[23]g$/.test(navigator.connection?.effectiveType || "");
  const startHero = () => {
    const els = heroClips.slice(0, 4).map((c) => {
      const v = document.createElement("video");
      Object.assign(v, { muted: true, playsInline: true, loop: true, preload: "none", src: webVideo(c.src) });
      v.setAttribute("muted", "");
      heroMedia.append(v);
      return v;
    });
    let i = -1, onScreen = true;
    // swap only once the next clip can play, and load nothing while the hero is out of view
    const next = () => {
      if (!onScreen || document.hidden) return;
      const n = (i + 1) % els.length, v = els[n];
      const swap = () => {
        if (i === n) return;
        i = n;
        heroMedia.querySelector("img")?.classList.remove("on");
        els.forEach((x, k) => x.classList.toggle("on", k === n));
        v.play().catch(() => {});
        heroPin.textContent = `${heroClips[n].place} · ${heroClips[n].when}`;
        setTimeout(() => els.forEach((x, k) => k !== i && x.pause()), 1500);
      };
      if (v.readyState >= 3) swap();
      else { v.addEventListener("canplay", swap, { once: true }); v.preload = "auto"; }
    };
    new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (i >= 0) onScreen ? els[i].play().catch(() => {}) : els[i].pause();
    }).observe(heroMedia);
    next();
    if (els.length > 1) setInterval(next, 6500);
  };
  if (heroClips.length && !reduceMotion && !slow) {
    if (document.readyState === "complete") startHero();
    else addEventListener("load", startHero, { once: true });
  }

  // ---------------------------------------------------------------- odometer
  const ch = videosData.channel || {};
  const odoValues = { views: ch.views, subscribers: ch.subscribers, likes: ch.likes, comments: ch.comments, trips: trips.length };
  const odoGrid = document.getElementById("odoGrid");
  function setOdo(el, value) {
    const s = Number(value || 0).toLocaleString("en-IN");
    const minLen = el.textContent.trim().length;
    const padded = s.padStart(Math.max(minLen, s.length), "0");
    el.innerHTML = [...padded].map((c) =>
      /\d/.test(c) ? `<span class="digit"><span>${"0123456789".split("").map((d) => `<b>${d}</b>`).join("")}</span></span>` : `<span class="sep">${c}</span>`
    ).join("");
    el.setAttribute("aria-label", s);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.querySelectorAll(".digit > span").forEach((col, k) => {
        const digit = +[...padded].filter((c) => /\d/.test(c))[k];
        col.style.transform = `translateY(-${digit * 1.1}em)`;
      });
    }));
  }
  const odoIO = new IntersectionObserver((es) => {
    if (!es[0].isIntersecting) return;
    odoGrid.querySelectorAll("[data-odo]").forEach((el) => setOdo(el, odoValues[el.dataset.odo]));
    odoIO.disconnect();
  }, { threshold: 0.4 });
  odoIO.observe(odoGrid);
  if (videosData.updated) document.getElementById("odoNote").textContent = `Live from YouTube · updated ${new Date(videosData.updated).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`;

  // ---------------------------------------------------------------- drives
  const driveList = document.getElementById("driveList");
  // scheduled to go public: thumbnail only
  const soon = upcoming.map((u) => `
    <figure class="soon-thumb reveal">
      <img src="${esc(u.thumb)}" alt="${esc(u.title)}: coming soon" loading="lazy" decoding="async">
      <figcaption><span class="badge">${u.at ? `Goes live ${esc(goesLive(u.at))}` : "Coming soon"}</span></figcaption>
    </figure>`).join("");
  if (soon) driveList.insertAdjacentHTML("beforeend", `<div class="soon-row"><p class="kicker">Coming up on the channel</p><div class="soon-grid">${soon}</div></div>`);
  if (videosData.updated) document.getElementById("drivesUpdated").textContent = `Numbers refresh automatically from YouTube. Last update: ${date(videosData.updated)}.`;

  // ---------------------------------------------------------------- journey road with a car that drives on scroll
  const roadWrap = document.getElementById("roadWrap");
  const stops = [...trips].sort((a, b) => (a.recorded || "").localeCompare(b.recorded || "")).map((t) => ({
    when: monthYear(t.recorded), title: t.title, text: t.subtitle, img: t.cover, link: `drives/${t.slug}.html`, linkText: "Read the trip report →",
  }));
  stops.push({ next: true, when: "Next stop", title: "You decide", text: "Tell us the place you've always wondered about. We'll drive it and score it honestly.", link: "contact.html#contact-form", linkText: "Suggest a route →" });
  const STEP = 420, W = 1000, H = STEP * stops.length + 120;
  const pts = stops.map((_, k) => [k % 2 ? 640 : 360, 180 + k * STEP]);
  let d = `M500,0 C500,90 ${pts[0][0]},90 ${pts[0][0]},${pts[0][1]}`;
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], m = (y1 - y0) / 2;
    d += ` C${x0},${y0 + m} ${x1},${y1 - m} ${x1},${y1}`;
  }
  d += ` C${pts.at(-1)[0]},${pts.at(-1)[1] + 120} ${pts.at(-1)[0]},${H - 80} ${pts.at(-1)[0]},${H - 20}`;
  roadWrap.innerHTML = `
    <svg class="road-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" style="height:${H * 0.62}px">
      <path class="edge" d="${d}"/><path class="asphalt" d="${d}"/><path class="paint" d="${d}"/><path class="done" d="${d}"/>
    </svg>
    <div class="car" aria-hidden="true"><svg viewBox="0 0 64 64"><rect x="18" y="6" width="28" height="52" rx="10" fill="#f2b544"/><rect x="22" y="16" width="20" height="11" rx="3" fill="#0b2a36"/><rect x="22" y="38" width="20" height="9" rx="3" fill="#0b2a36"/><rect x="20" y="54" width="7" height="3" rx="1" fill="#e8664a"/><rect x="37" y="54" width="7" height="3" rx="1" fill="#e8664a"/><rect x="20" y="7" width="7" height="3" rx="1" fill="#fff6e3"/><rect x="37" y="7" width="7" height="3" rx="1" fill="#fff6e3"/></svg></div>
    ${stops.map((s, k) => `
      <div class="stop${s.next ? " next" : ""}" style="left:${pts[k][0] > 500 ? 17 : 83}%;top:${(pts[k][1] / H) * 100}%">
        <div class="stop-card">
          ${s.img ? `<img src="${esc(s.img.replace(/\.jpg$/, "-800.webp"))}" width="800" height="450" alt="" loading="lazy" decoding="async">` : ""}
          <div><small>${esc(s.when)}</small><h4>${esc(s.title)}</h4><p>${esc(s.text || "")}</p><p style="margin-top:.5rem"><a href="${s.link}">${s.linkText}</a></p></div>
        </div>
      </div>`).join("")}`;
  const svg = roadWrap.querySelector("svg"), done = svg.querySelector(".done"), car = roadWrap.querySelector(".car");
  const stopEls = [...roadWrap.querySelectorAll(".stop")];
  const L = done.getTotalLength();
  done.style.strokeDasharray = L;
  const stopLens = pts.map(([, y]) => { // approximate path length at each stop by sampling
    let best = 0, bd = Infinity;
    for (let l = 0; l <= L; l += 8) { const p = done.getPointAtLength(l); const dd = Math.abs(p.y - y); if (dd < bd) { bd = dd; best = l; } }
    return best;
  });
  const onRoad = () => {
    const r = svg.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (innerHeight * 0.55 - r.top) / r.height));
    const len = p * L;
    done.style.strokeDashoffset = L - len;
    const a = done.getPointAtLength(len), b = done.getPointAtLength(Math.min(L, len + 2));
    const sx = r.width / W, sy = r.height / H;
    const ang = Math.atan2((b.y - a.y) * sy, (b.x - a.x) * sx) * 180 / Math.PI - 90;
    car.style.transform = `translate(${a.x * sx}px, ${a.y * sy}px) rotate(${ang}deg)`;
    stopEls.forEach((el, k) => el.classList.toggle("reached", len >= stopLens[k] - 30));
  };
  addEventListener("scroll", onRoad, { passive: true });
  addEventListener("resize", onRoad);
  onRoad();

  // ---------------------------------------------------------------- gallery
  const masonry = document.getElementById("masonry");
  const filters = document.getElementById("galleryFilters");
  const shortName = (t) => t.title.split(/[,&]/)[0].replace(/ by (Road|Car|Sedan)$/i, "").trim();
  const items = [];
  trips.forEach((t) => {
    const name = shortName(t);
    t.gallery.forEach((g, k) => {
      items.push({ type: "img", trip: t.slug, name, ...g });
      const c = t.clips[Math.floor(k / 4)];
      if (k % 4 === 3 && c) items.push({ type: "clip", trip: t.slug, name, ...c });
    });
  });
  // interleave trips so the wall mixes snow and forests
  const bySlug = trips.map((t) => items.filter((x) => x.trip === t.slug));
  const mixed = [];
  for (let k = 0; bySlug.some((l) => l[k]); k++) bySlug.forEach((l) => l[k] && mixed.push(l[k]));
  if (!mixed.length) hideSection(masonry);
  filters.hidden = trips.length < 2; // one trip: nothing to filter
  masonry.innerHTML = mixed.map((x, k) => `
    <button class="shot" type="button" data-k="${k}" data-trip="${x.trip}" aria-label="${esc(x.caption || x.name)}">
      ${x.type === "img"
        ? `<img src="${esc(webImg(x.src, 800))}" srcset="${esc(webImg(x.src, 480))} 480w, ${esc(webImg(x.src, 800))} 800w" sizes="(max-width: 700px) 46vw, 290px" width="${x.w}" height="${x.h}" alt="${esc(x.caption || x.name)}" loading="lazy" decoding="async">`
        : `<video muted loop playsinline preload="none" width="1280" height="720" data-poster="${esc(webImg(x.poster, 480))}" src="${esc(webVideo(x.src))}"></video><span class="clip-badge">CLIP</span>`}
      <figcaption>${esc(x.caption || "")}<br><small style="color:var(--amber)">${esc(x.name)}</small></figcaption>
    </button>`).join("");
  filters.innerHTML = [`<button type="button" aria-pressed="true" data-f="all">All drives</button>`]
    .concat(trips.map((t) => `<button type="button" aria-pressed="false" data-f="${t.slug}">${esc(shortName(t))}</button>`)).join("");
  filters.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    filters.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    masonry.querySelectorAll(".shot").forEach((s) => s.classList.toggle("hide", b.dataset.f !== "all" && s.dataset.trip !== b.dataset.f));
  });
  const clipIO = new IntersectionObserver((es) => es.forEach((e) => {
    const v = e.target;
    if (e.isIntersecting && !reduceMotion) v.play().catch(() => {}); else v.pause();
  }), { threshold: 0.4 });
  masonry.querySelectorAll("video").forEach((v) => clipIO.observe(v));

  masonry.addEventListener("click", (e) => {
    const s = e.target.closest(".shot"); if (!s) return;
    const shown = [...masonry.querySelectorAll(".shot:not(.hide)")];
    WTD.lightbox(shown.map((el) => {
      const x = mixed[+el.dataset.k];
      return { src: x.type === "img" ? x.src : webVideo(x.src), poster: x.poster, video: x.type !== "img", alt: x.caption || x.name, caption: [x.caption, x.name].filter(Boolean).join(" · ") };
    }), shown.indexOf(s));
  });

  // ---------------------------------------------------------------- subscriber reviews (real YouTube comments)
  const board = document.getElementById("reviewBoard");
  const videoById = new Map(videosData.videos.map((v) => [v.id, v])); // public videos only
  const reviews = (reviewsData.reviews || []).filter((r) => videoById.has(r.videoId)).slice(0, 4);
  if (!reviews.length) hideSection(board);
  else {
    const lang = (t) => (/[\u0900-\u097F]/.test(t) ? ' lang="hi"' : "");
    const initial = (r) => esc([...r.author.replace(/^@/, "")][0]?.toUpperCase() || "?");
    const many = reviews.length > 1;
    board.classList.toggle("single", !many);
    board.innerHTML = `
      <div class="review-stage">
        ${reviews.map((r, i) => {
          const v = videoById.get(r.videoId);
          return `
        <article class="review-card" id="review-${i}" ${many ? `role="tabpanel" aria-labelledby="review-tab-${i}"` : ""}>
          <blockquote${lang(r.text)} class="${r.text.length > 160 ? "long" : ""}">${esc(r.text)}</blockquote>
          <p class="review-by"><b>${esc(r.author)}</b>${r.likes ? `<span>${compact(r.likes)} ${r.likes === 1 ? "like" : "likes"}</span>` : ""}</p>
          <p class="review-on">On: ${esc(tripByVideo.get(r.videoId)?.title || v.title)}</p>
          <div class="drive-actions">
            <button class="btn small" type="button" data-play="${esc(v.id)}" data-title="${esc(v.title)}">${icon("play")} Watch the video</button>
            <a class="btn small ghost" href="https://www.youtube.com/watch?v=${esc(v.id)}&lc=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${icon("comment")} Reply on YouTube</a>
          </div>
        </article>`;
        }).join("")}
      </div>
      ${many ? `<div class="review-side">
        <div class="review-tabs" role="tablist" aria-label="Choose a review">
          ${reviews.map((r, i) => `<button type="button" role="tab" id="review-tab-${i}" aria-controls="review-${i}" aria-label="Review by ${esc(r.author)}">
            <span class="review-avatar" aria-hidden="true">${initial(r)}</span>
            <span class="review-peek" aria-hidden="true"><b>${esc(r.author)}</b><small${lang(r.text)}>${esc(r.text)}</small></span></button>`).join("")}
        </div>
        ${reduceMotion ? "" : `<button class="review-pause" type="button"></button>`}
      </div>` : ""}`;

    if (many) {
      const cards = [...board.querySelectorAll(".review-card")], tabs = [...board.querySelectorAll("[role=tab]")];
      const pauseBtn = board.querySelector(".review-pause");
      let at = 0, playing = !reduceMotion, visible = false, held = false;
      const show = (n, focus) => {
        at = (n + cards.length) % cards.length;
        cards.forEach((c, k) => { c.classList.toggle("on", k === at); c.inert = k !== at; });
        tabs.forEach((t, k) => { t.setAttribute("aria-selected", String(k === at)); t.tabIndex = k === at ? 0 : -1; });
        if (focus) tabs[at].focus({ preventScroll: true });
      };
      // the selected tab's progress bar is the timer: when it fills, the next review comes up
      const sync = () => board.classList.toggle("running", playing && visible && !held);
      const setPlaying = (p) => {
        playing = p;
        if (pauseBtn) pauseBtn.textContent = p ? "Pause" : "Play all";
        sync();
      };
      const pick = (n, focus) => { setPlaying(false); show(n, focus); }; // choosing one stops the rotation
      tabs.forEach((t, k) => {
        t.addEventListener("click", () => pick(k));
        t.addEventListener("animationend", (e) => {
          if (e.animationName === "review-timer" && k === at && board.classList.contains("running")) show(at + 1);
        });
      });
      board.querySelector("[role=tablist]").addEventListener("keydown", (e) => {
        const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: cards.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        pick(to, true);
      });
      pauseBtn?.addEventListener("click", () => setPlaying(!playing));
      // hold while someone is reading: pointer over the board, or keyboard focus inside it
      const stage = board.querySelector(".review-stage");
      const hold = (h) => { held = h; sync(); };
      stage.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && hold(true));
      stage.addEventListener("pointerleave", () => hold(false));
      stage.addEventListener("focusin", () => hold(true));
      stage.addEventListener("focusout", () => hold(false));
      // swipe on phones
      let x0 = null, y0 = 0;
      stage.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      stage.addEventListener("touchend", (e) => {
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) pick(at + (dx < 0 ? 1 : -1));
      }, { passive: true });
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.4 }).observe(board);
      show(0);
      setPlaying(playing);
    }
  }

  // ---------------------------------------------------------------- reels
  const reelGrid = document.getElementById("reelGrid");
  const tripBySlug = Object.fromEntries(trips.map((t) => [t.slug, t]));
  reelGrid.innerHTML = reelsData.reels.filter((r) => r.youtube ? publicIds.has(r.youtube) : tripBySlug[r.trip]).map((r) => {
    const t = tripBySlug[r.trip] || {};
    const ig = r.permalink || igProfile;
    const fullVlog = r.youtube && publicIds.has(r.youtube);
    return `
    <article class="reel reveal">
      <div class="phone">
        <video muted loop playsinline preload="none" data-poster="${esc(r.poster || r.thumbnail || "")}" ${r.video ? `src="${esc(webVideo(r.video))}"` : ""} aria-label="Reel: ${esc(r.hook)}"></video>
        ${r.video ? `<button class="sound" type="button" aria-label="Turn sound on">${icon("mute")}</button>` : ""}
      </div>
      <div class="reel-info">
        <p class="kicker">Reel${t.recorded ? ` · ${esc(new Date(t.recorded).toLocaleDateString("en-IN", { month: "long" }))}` : ""}</p>
        <h3>${esc(r.hook)}</h3>
        <p>${esc(r.blurb || "")}</p>
        <div class="tags">${(r.tags || []).map((x) => `<span>${esc(x)}</span>`).join("")}</div>
        <div class="drive-actions">
          ${ig ? `<a class="btn small ig-btn" href="${esc(ig)}" target="_blank" rel="noopener">${icon("ig")} ${r.permalink ? "Watch on Instagram" : "Follow on Instagram"}</a>` : ""}
          ${fullVlog ? `<button class="btn small ghost" type="button" data-play="${r.youtube}" data-title="${esc(t.title || "")}">${icon("play")} Full vlog</button>` : ""}
        </div>
      </div>
    </article>`;
  }).join("");
  if (!reelGrid.children.length) hideSection(reelGrid);
  reelGrid.querySelectorAll(".reel").forEach((el) => {
    const v = el.querySelector("video"), snd = el.querySelector(".sound");
    if (!v.src) return;
    const phone = el.querySelector(".phone");
    phone.addEventListener("mouseenter", () => v.play().catch(() => {}));
    phone.addEventListener("mouseleave", () => v.muted && v.pause());
    v.addEventListener("click", () => (v.paused ? v.play() : v.pause()));
    snd?.addEventListener("click", (e) => {
      e.stopPropagation();
      v.muted = !v.muted;
      if (!v.muted) { reelGrid.querySelectorAll("video").forEach((o) => { if (o !== v) { o.muted = true; o.pause(); } }); v.play(); }
      snd.innerHTML = icon(v.muted ? "mute" : "sound");
      snd.setAttribute("aria-label", v.muted ? "Turn sound on" : "Turn sound off");
    });
  });

  // cover frames load only when their video is near the screen
  const posterIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.poster = e.target.dataset.poster; posterIO.unobserve(e.target); }
  }), { rootMargin: "600px" });
  document.querySelectorAll("video[data-poster]").forEach((v) => posterIO.observe(v));

  WTD.reveal();
})();
