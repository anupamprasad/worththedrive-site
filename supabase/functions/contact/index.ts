// Worth The Drive? — contact form endpoint (Supabase Edge Function, Deno).
//
// POST /functions/v1/contact  {name, mobile, email, comments, topic, website, elapsed, page}
//  1. Origin: only the site's own pages (a missing Origin, as sent by scripts, is refused)
//  2. Bot checks: honeypot field, minimum time on page, body size
//  3. Same validation as the browser (validate.ts is generated from assets/js/validate.js)
//  4. Rate limit: per hashed IP, per email, and for the whole form
//  5. Insert into public.contact_messages with the service role (table is closed to the public)
//  6. SMS alert to OWNER_MOBILE via Twilio or Fast2SMS; result saved on the row.
//     The number is fixed here, never taken from the request, and the total is capped (SMS_PER_HOUR,
//     SMS_PER_DAY): Origin, IP and timing can all be faked, so the cap is what protects the SMS balance.
//     Over the cap the message is still saved, with sms_status 'skipped'.
//
// Secrets (supabase secrets set ...):
//   ALLOWED_ORIGINS   comma list, default https://www.worththedrive.in,https://worththedrive.in
//   IP_HASH_SALT      any random string
//   OWNER_MOBILE      number that receives the alert, e.g. +9198XXXXXXXX
//   SMS_PROVIDER      twilio | fast2sms | none   (default twilio)
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM (a Twilio number) or TWILIO_MESSAGING_SERVICE_SID
//   FAST2SMS_API_KEY  (for fast2sms; route "q" = quick SMS)
//   SMS_PER_HOUR, SMS_PER_DAY, FORM_PER_HOUR   optional, default 5, 15 and 40
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "npm:@supabase/supabase-js@2";
import { rules, cleanMobile, anyFilled, EMPTY_FORM } from "./validate.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const ORIGINS = env("ALLOWED_ORIGINS", "https://www.worththedrive.in,https://worththedrive.in").split(",").map((s) => s.trim());
const limit = (k: string, d: number) => { const n = Number(env(k) || d); return Number.isFinite(n) && n >= 0 ? n : d; };
const SMS_PER_HOUR = limit("SMS_PER_HOUR", 5), SMS_PER_DAY = limit("SMS_PER_DAY", 15), FORM_PER_HOUR = limit("FORM_PER_HOUR", 40);
const TOPICS = new Set(["feedback", "suggest", "collab", "other"]);
const TOPIC_LABEL: Record<string, string> = { feedback: "Feedback", suggest: "Place suggestion", collab: "Collab request", other: "Message" };
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

function cors(origin: string | null) {
  const ok = origin && ORIGINS.includes(origin); // to test from localhost, add it to ALLOWED_ORIGINS
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendSms(text: string): Promise<{ ok: boolean; info: string }> {
  const provider = env("SMS_PROVIDER", "twilio").toLowerCase();
  const to = env("OWNER_MOBILE");
  if (provider === "none" || !to) return { ok: false, info: "sms disabled" };
  try {
    if (provider === "fast2sms") {
      const r = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: { authorization: env("FAST2SMS_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ route: "q", message: text, flash: 0, numbers: to.replace(/^\+?91/, "") }),
      });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok && j.return === true, info: JSON.stringify(j).slice(0, 300) };
    }
    const sid = env("TWILIO_ACCOUNT_SID");
    const form = new URLSearchParams({ To: to, Body: text });
    if (env("TWILIO_MESSAGING_SERVICE_SID")) form.set("MessagingServiceSid", env("TWILIO_MESSAGING_SERVICE_SID"));
    else form.set("From", env("TWILIO_FROM"));
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${sid}:${env("TWILIO_AUTH_TOKEN")}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, info: r.ok ? `sid ${j.sid}` : `${j.code ?? r.status}: ${j.message ?? ""}`.slice(0, 300) };
  } catch (e) {
    return { ok: false, info: String(e).slice(0, 300) };
  }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("origin")), "Content-Type": "application/json" };
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { ok: false, error: "Method not allowed" });

  const origin = req.headers.get("origin");
  if (!origin || !ORIGINS.includes(origin)) return reply(403, { ok: false, error: "Forbidden" });

  const raw = await req.text();
  if (raw.length > 8_000) return reply(413, { ok: false, error: "Message too large" });
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw); } catch { return reply(400, { ok: false, error: "Invalid request" }); }

  // bots: hidden field filled, or submitted faster than a human could type
  if (typeof b.website === "string" && b.website.trim() !== "") return reply(200, { ok: true });
  if (typeof b.elapsed !== "number" || b.elapsed < 3000) return reply(400, { ok: false, error: "Please take a moment and try again." });

  const data = {
    name: String(b.name ?? "").trim().replace(/\s+/g, " "),
    mobile: cleanMobile(String(b.mobile ?? "")),
    email: String(b.email ?? "").trim().toLowerCase(),
    comments: String(b.comments ?? "").trim(),
    topic: TOPICS.has(String(b.topic)) ? String(b.topic) : "other",
  };
  for (const f of ["name", "mobile", "email", "comments"] as const) {
    const msg = rules[f](data[f]);
    if (msg) return reply(422, { ok: false, field: f, error: msg });
  }
  // every field is optional, but a blank form is not a message
  if (!anyFilled(data)) return reply(422, { ok: false, error: EMPTY_FORM });
  const orNull = (v: string) => (v === "" ? null : v);

  // cf-connecting-ip is set by the network edge; the first x-forwarded-for entry can be typed in by the sender
  const ip = req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ip_hash = await sha256(`${env("IP_HASH_SALT", "wtd")}:${ip}`);
  const since = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

  const none = Promise.resolve({ count: 0, error: null });
  const checks = await Promise.all([
    db.from("contact_messages").select("id", { count: "exact", head: true }).eq("ip_hash", ip_hash).gte("created_at", since(10)),
    data.email ? db.from("contact_messages").select("id", { count: "exact", head: true }).eq("email", data.email).gte("created_at", since(60)) : none,
    // same message again from the same person (by email, else by network) counts as a duplicate
    data.comments
      ? db.from("contact_messages").select("id", { count: "exact", head: true }).eq(data.email ? "email" : "ip_hash", data.email || ip_hash).eq("comments", data.comments)
      : none,
    db.from("contact_messages").select("id", { count: "exact", head: true }).gte("created_at", since(60)),
  ]);
  // if the limits can't be checked, don't accept the message unchecked
  if (checks.some((c) => c.error)) {
    console.error("limit check failed", checks.map((c) => c.error).filter(Boolean));
    return reply(503, { ok: false, error: "We couldn't save your message. Please email worththedrivein@gmail.com." });
  }
  const [perIp, perEmail, dup, perForm] = checks.map((c) => c.count);
  if ((perForm ?? 0) >= FORM_PER_HOUR) return reply(429, { ok: false, error: "The form is very busy right now. Please try again later." });
  if ((perIp ?? 0) >= 3 || (perEmail ?? 0) >= 5) return reply(429, { ok: false, error: "Too many messages in a short time. Please try again later." });
  if ((dup ?? 0) > 0) return reply(200, { ok: true, duplicate: true });

  const { data: row, error } = await db.from("contact_messages").insert({
    name: orNull(data.name), mobile: orNull(data.mobile), email: orNull(data.email), comments: orNull(data.comments),
    topic: data.topic,
    page: String(b.page ?? "").slice(0, 100),
    ip_hash,
    sms_status: "pending",
    user_agent: (req.headers.get("user-agent") ?? "").slice(0, 400),
  }).select("id").single();
  if (error) {
    console.error("insert failed", error);
    return reply(500, { ok: false, error: "We couldn't save your message. Please email worththedrivein@gmail.com." });
  }

  // This row is already saved as 'pending', so messages arriving together count each other and can't
  // slip past the cap. If the count fails, no SMS is sent.
  const used = (min: number) => db.from("contact_messages").select("id", { count: "exact", head: true })
    .in("sms_status", ["pending", "sent", "failed"]).gte("created_at", since(min));
  const [hour, day] = await Promise.all([used(60), used(24 * 60)]);
  if (hour.error || day.error || (hour.count ?? Infinity) > SMS_PER_HOUR || (day.count ?? Infinity) > SMS_PER_DAY) {
    await db.from("contact_messages").update({ sms_status: "skipped", sms_error: "sms limit reached" }).eq("id", row.id);
    console.warn("sms skipped: limit reached");
    return reply(200, { ok: true });
  }

  const noLinks = (t: string) => t.replace(/(https?:\/\/|www\.)\S+/gi, "[link]");
  const sms = await sendSms(
    `WTD ${TOPIC_LABEL[data.topic]} from ${data.name || "someone"}` +
      (data.mobile || data.email ? ` (${[data.mobile && `+91 ${data.mobile}`, data.email].filter(Boolean).join(", ")})` : " (no contact left)") +
      (data.comments ? `: ${noLinks(data.comments).slice(0, 90)}${data.comments.length > 90 ? "…" : ""}` : ""),
  );
  await db.from("contact_messages").update({ sms_status: sms.ok ? "sent" : "failed", sms_error: sms.ok ? null : sms.info }).eq("id", row.id);
  if (!sms.ok) console.warn("sms failed", sms.info);

  return reply(200, { ok: true });
});
