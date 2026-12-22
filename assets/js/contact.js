// Contact form: live validation, Clear, and submission to the Supabase Edge Function
// (which re-validates, rate-limits, stores the message and sends the SMS alert).
(() => {
  const cfg = window.WTD_CONFIG || {};
  const { rules, cleanMobile, anyFilled, EMPTY_FORM } = window.WTDValidate;
  const form = document.getElementById("contactForm");
  const fields = ["name", "mobile", "email", "comments"];
  const status = document.getElementById("formStatus");
  const submitBtn = document.getElementById("submitBtn");
  const counter = document.getElementById("counter");
  const success = document.getElementById("success");
  const openedAt = Date.now();
  const touched = new Set();

  // Pre-select a topic from ?topic=collab|suggest|feedback
  const qTopic = new URLSearchParams(location.search).get("topic");
  if (qTopic) form.querySelector(`input[name="topic"][value="${CSS.escape(qTopic)}"]`)?.click();

  // Arriving from any "Contact us" link (…/contact.html#contact-form): land on the form itself.
  // Re-scroll once fonts and images have settled, so late layout shifts don't push the form down.
  let userMoved = false;
  ["wheel", "touchmove", "keydown"].forEach((ev) => addEventListener(ev, () => (userMoved = true), { once: true, passive: true }));
  const toForm = (e) => {
    if (location.hash !== "#contact-form" || (userMoved && e?.type !== "hashchange")) return;
    document.getElementById("contact-form").scrollIntoView({ block: "start" });
  };
  toForm();
  document.fonts?.ready.then(toForm);
  addEventListener("load", toForm, { once: true });
  addEventListener("hashchange", toForm);

  const check = (name, show = true) => {
    const el = form.elements[name];
    const msg = rules[name](el.value);
    const wrap = el.closest(".field");
    if (show) {
      wrap.classList.toggle("invalid", !!msg);
      wrap.classList.toggle("valid", !msg);
      document.getElementById(`${name}-err`).textContent = msg;
      el.setAttribute("aria-invalid", String(!!msg));
    }
    return msg;
  };

  fields.forEach((n) => {
    const el = form.elements[n];
    el.addEventListener("blur", () => { if (el.value.trim()) touched.add(n); if (touched.has(n)) check(n); });
    el.addEventListener("input", () => { if (touched.has(n)) check(n); });
  });
  // mobile: digits only as you type
  form.elements.mobile.addEventListener("input", (e) => {
    const v = e.target.value.replace(/[^\d+\s]/g, "");
    if (v !== e.target.value) e.target.value = v;
  });
  const updateCounter = () => {
    const n = form.elements.comments.value.length;
    counter.textContent = `${n} / 1000`;
    counter.style.color = n > 950 ? "var(--bad)" : "";
  };
  form.elements.comments.addEventListener("input", updateCounter);

  form.addEventListener("reset", () => {
    setTimeout(() => {
      touched.clear();
      form.querySelectorAll(".field").forEach((f) => f.classList.remove("invalid", "valid"));
      form.querySelectorAll(".err").forEach((e) => (e.textContent = ""));
      form.querySelectorAll("[aria-invalid]").forEach((e) => e.removeAttribute("aria-invalid"));
      status.className = "form-status";
      updateCounter();
      form.elements.name.focus();
    });
  });

  const showError = (msg) => {
    status.textContent = msg;
    status.className = "form-status error show";
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.className = "form-status";
    fields.forEach((n) => touched.add(n));
    const bad = fields.filter((n) => check(n));
    if (bad.length) { form.elements[bad[0]].focus(); return; }
    if (!anyFilled(Object.fromEntries(fields.map((n) => [n, form.elements[n].value])))) {
      showError(EMPTY_FORM);
      form.elements.name.focus();
      return;
    }

    const payload = {
      name: form.elements.name.value.trim().replace(/\s+/g, " "),
      mobile: cleanMobile(form.elements.mobile.value),
      email: form.elements.email.value.trim().toLowerCase(),
      comments: form.elements.comments.value.trim(),
      topic: form.elements.topic.value || "other",
      website: form.elements.website.value, // honeypot
      elapsed: Date.now() - openedAt,
      page: location.pathname,
    };
    if (payload.elapsed < 3000) { showError("That was quick! Please take a moment and try again."); return; }

    submitBtn.disabled = true;
    submitBtn.lastChild.textContent = "Sending…";
    try {
      const notConfigured = !cfg.supabaseUrl || cfg.supabaseUrl.includes("YOUR-PROJECT");
      if (notConfigured) {
        if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) throw new Error("The form isn't connected yet. Please email us at " + (cfg.email || "worththedrivein@gmail.com"));
        console.info("[dev] Supabase not configured; pretending to submit", payload);
        await new Promise((r) => setTimeout(r, 700));
      } else {
        const res = await fetch(`${cfg.supabaseUrl}/functions/v1/${cfg.contactFunction || "contact"}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${cfg.supabaseAnonKey}` },
          body: JSON.stringify(payload),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) {
          if (out.field && fields.includes(out.field)) {
            const el = form.elements[out.field];
            el.closest(".field").classList.add("invalid");
            document.getElementById(`${out.field}-err`).textContent = out.error;
            el.focus();
            return;
          }
          throw new Error(out.error || (res.status === 429 ? "Too many messages in a short time. Please try again in a few minutes." : "Something went wrong. Please try again."));
        }
      }
      window.WTD?.track?.("generate_lead", { topic: payload.topic || "other" }); // only the topic, never the details
      const first = payload.name.split(" ")[0];
      document.getElementById("successText").textContent =
        `Thanks${first ? `, ${first}` : ""}! ${payload.topic === "suggest" ? "Your route is on our list." : payload.topic === "collab" ? (payload.email || payload.mobile ? "We'll look at your idea and get back to you." : "We'll look at your idea.") : "We've got your note."}${payload.email || payload.mobile ? " We'll get back to you at the next pit stop." : ""}`;
      form.reset();
      form.hidden = true;
      success.classList.add("show");
      success.focus();
    } catch (err) {
      showError(err.message || "Network error. Please check your connection and try again.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.lastChild.textContent = "Submit";
    }
  });

  document.getElementById("againBtn").addEventListener("click", () => {
    success.classList.remove("show");
    form.hidden = false;
    form.elements.name.focus();
  });

  WTD.json("data/reels.json").then((r) => {
    const ig = r.profile || cfg.instagram;
    document.querySelectorAll("[data-instagram]").forEach((a) => (ig ? (a.href = ig) : a.remove()));
  }).catch(() => document.querySelectorAll("[data-instagram]").forEach((a) => a.remove()));
})();
