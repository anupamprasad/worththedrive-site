// Shared behaviour for every page: header, mobile menu, reveal-on-scroll, icon sprite, YouTube dialog.
// Always serve the live site over HTTPS (the contact form only accepts https origins).
if (location.protocol === "http:" && /(^|\.)worththedrive\.in$/.test(location.hostname)) location.replace("https://www.worththedrive.in" + location.pathname + location.search + location.hash);

const WTD = (window.WTD = window.WTD || {});

WTD.icons = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  like: '<path d="M7 10v11H3V10h4zm2 11h8.4a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 18.8 10H14l.8-4a2 2 0 0 0-2-2.4L9 10v11z" fill="currentColor"/>',
  comment: '<path d="M4 4h16v12H8l-4 4V4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  popout: '<rect x="3" y="6" width="13" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 3h12v12" fill="none" stroke="currentColor" stroke-width="2"/>',
  yt: '<path d="M22 8.2a3 3 0 0 0-2.1-2.1C18 5.6 12 5.6 12 5.6s-6 0-7.9.5A3 3 0 0 0 2 8.2 31 31 0 0 0 1.6 12 31 31 0 0 0 2 15.8a3 3 0 0 0 2.1 2.1c1.9.5 7.9.5 7.9.5s6 0 7.9-.5a3 3 0 0 0 2.1-2.1c.3-1.2.4-2.5.4-3.8s-.1-2.6-.4-3.8zM10 15V9l5.2 3L10 15z" fill="currentColor"/>',
  ig: '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m3 7 9 6 9-6" fill="none" stroke="currentColor" stroke-width="2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  washroom: '<circle cx="7" cy="4.5" r="2" fill="currentColor"/><circle cx="17" cy="4.5" r="2" fill="currentColor"/><path d="M5 8h4l1 7H8v6H6v-6H4zM14.5 8h5l2 8h-3v5h-3v-5h-3z" fill="currentColor"/>',
  ev: '<path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/>',
  fuel: '<path d="M4 3h9v18H4zM6 5v5h5V5zM15 8l3 3v7a1.5 1.5 0 0 0 3 0V9l-3-3" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  road: '<path d="M8 2 3 22h7l1-5h2l1 5h7L16 2h-3l.5 4h-3L11 2zM10.5 9h3l.5 4h-4z" fill="currentColor"/>',
  locals: '<circle cx="8" cy="7" r="3" fill="currentColor"/><circle cx="17" cy="8" r="2.5" fill="currentColor"/><path d="M2 20c0-4 3-7 6-7s6 3 6 7zM14 20c0-2 .5-4 2-5.5 3 0 6 2 6 5.5z" fill="currentColor"/>',
  camera: '<path d="M4 7h3l2-3h6l2 3h3v13H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/>',
  scale: '<path d="M12 3v18M5 21h14M4 8h16M4 8l-3 7h6zM20 8l-3 7h6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  heart: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="currentColor"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="m16 9 6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
WTD.icon = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${WTD.icons[name] || ""}</svg>`;

WTD.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
WTD.compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(n));
WTD.date = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
WTD.json = async (url) => {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};

// ---- header + menu
(() => {
  const header = document.querySelector(".site-header");
  const onScroll = () => header?.classList.toggle("scrolled", scrollY > 30);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const toggle = document.querySelector(".menu-toggle");
  toggle?.addEventListener("click", () => {
    const open = document.body.classList.toggle("menu-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll(".nav-links a").forEach((a) =>
    a.addEventListener("click", () => { document.body.classList.remove("menu-open"); toggle?.setAttribute("aria-expanded", "false"); })
  );
  document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
  document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = WTD.icon(el.dataset.icon)));
})();

// ---- reveal on scroll (also used to start meters, stamps, counters)
WTD.reveal = (root = document) => {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); e.target.dispatchEvent(new CustomEvent("reveal")); io.unobserve(e.target); }
    }),
    { threshold: 0.18, rootMargin: "0px 0px -40px 0px" }
  );
  root.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
};
WTD.reveal();

// ---- YouTube player dialog (opens on the same page; user may pop it out or open in a new tab)
WTD.player = (() => {
  let dlg;
  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "player";
    dlg.setAttribute("aria-label", "Video player");
    dlg.innerHTML = `
      <button class="close-x" type="button" aria-label="Close video">&times;</button>
      <div class="player-frame"></div>
      <div class="player-bar">
        <h3></h3>
        <a class="btn small ghost" data-act="tab" target="_blank" rel="noopener">${WTD.icon("ext")} Open in new tab</a>
        <button class="btn small ghost" type="button" data-act="window">${WTD.icon("popout")} Pop-out window</button>
        <a class="btn small yt" href="https://www.youtube.com/@WorthTheDriveIN?sub_confirmation=1" target="_blank" rel="noopener">${WTD.icon("yt")} Subscribe</a>
      </div>`;
    document.body.append(dlg);
    const close = () => dlg.close();
    dlg.querySelector(".close-x").addEventListener("click", close);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener("close", () => { dlg.querySelector(".player-frame").innerHTML = ""; document.body.style.overflow = ""; });
    dlg.querySelector('[data-act="window"]').addEventListener("click", () => {
      const { id, start } = dlg.dataset;
      const w = Math.min(1280, screen.availWidth - 80), h = Math.round(w * 9 / 16) + 60;
      window.open(`https://www.youtube.com/watch?v=${id}&t=${start || 0}s`, "wtd-player",
        `popup=yes,width=${w},height=${h},left=${(screen.availWidth - w) / 2},top=${(screen.availHeight - h) / 2}`);
      close();
    });
    dlg.querySelector('[data-act="tab"]').addEventListener("click", () => setTimeout(close, 50));
  }
  return {
    open(id, title = "", start = 0) {
      if (!dlg) build();
      WTD.track?.("video_play", { video_id: id, video_title: title.slice(0, 100) });
      dlg.dataset.id = id;
      dlg.dataset.start = start;
      dlg.querySelector("h3").textContent = title;
      dlg.querySelector('[data-act="tab"]').href = `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}`;
      dlg.querySelector(".player-frame").innerHTML =
        `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1${start ? `&start=${start}` : ""}" title="${WTD.esc(title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`;
      document.body.style.overflow = "hidden";
      dlg.showModal();
    },
  };
})();

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-play]");
  if (!t) return;
  e.preventDefault();
  WTD.player.open(t.dataset.play, t.dataset.title || "", +t.dataset.start || 0);
});
