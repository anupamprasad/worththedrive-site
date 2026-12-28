// Google Analytics 4, loaded only after the visitor agrees. Until then nothing is requested from
// Google Analytics and no analytics cookie is set. Never pass names, contact details or message text to track().
(() => {
  const ID = "G-DSGXRGG7NW";
  const KEY = "wtd-analytics"; // "yes" | "no"
  const WTD = (window.WTD = window.WTD || {});
  const live = /(^|\.)worththedrive\.in$/.test(location.hostname); // local previews never reach the real reports
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode: ask again next time */ } };
  let on = false, loaded = false;

  function gtag() { window.dataLayer.push(arguments); }

  function start() {
    on = true;
    window[`ga-disable-${ID}`] = false;
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
    gtag("js", new Date());
    gtag("config", ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
    if (!live) return;
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
    document.head.append(s);
  }

  function stop() {
    on = false;
    window[`ga-disable-${ID}`] = true;
    for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => /^_ga/.test(n)))
      for (const domain of ["", "; domain=.worththedrive.in", `; domain=${location.hostname}`])
        document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }

  WTD.track = (event, params = {}) => { if (on) gtag("event", event, params); };

  document.addEventListener("click", (e) => {
    const el = e.target.closest("a[href], [data-consent-open]");
    if (!el) return;
    if (el.matches("[data-consent-open]")) return ask(true);
    const href = el.href;
    if (/youtube\.com\/.*sub_confirmation/.test(href)) WTD.track("subscribe_click");
    else if (/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(href)) WTD.track("youtube_click");
    else if (/^https:\/\/(www\.)?instagram\.com\//.test(href)) WTD.track("instagram_click");
    else if (/^https:\/\/(www\.)?facebook\.com\//.test(href)) WTD.track("facebook_click");
    else if (/^https:\/\/(www\.)?threads\.(com|net)\//.test(href)) WTD.track("threads_click");
    else if (href.startsWith("mailto:")) WTD.track("email_click");
  }, true);

  let box;
  function ask(focus) {
    if (!box) {
      box = document.createElement("section");
      box.className = "consent-box";
      box.setAttribute("aria-label", "Analytics cookies");
      box.innerHTML = `
        <p>Can we count your visit? Google Analytics cookies show us which drives people like. No ads. <a href="/privacy.html">Privacy</a></p>
        <div><button class="btn small" type="button" data-choice="no">No thanks</button><button class="btn small" type="button" data-choice="yes">Yes, that's fine</button></div>`;
      box.addEventListener("click", (e) => {
        const choice = e.target.closest("[data-choice]")?.dataset.choice;
        if (!choice) return;
        save(choice);
        box.remove();
        choice === "yes" ? start() : stop();
      });
    }
    document.body.append(box);
    if (focus) box.querySelector("button").focus();
  }

  const choice = read();
  if (choice === "yes") start();
  else if (choice !== "no" && !navigator.globalPrivacyControl) ask(false); // a browser privacy signal counts as "no"
})();
