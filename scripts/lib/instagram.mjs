// Small client for the Instagram API with Instagram Login (graph.instagram.com).
// Needs a long-lived token with instagram_business_basic + instagram_business_content_publish.
export const SITE = "https://www.worththedrive.in";
const API = "https://graph.instagram.com/v21.0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const abs = (p) => (/^https?:/.test(p) ? p : `${SITE}/${String(p).replace(/^\//, "")}`);

export function client(token) {
  async function ig(method, endpoint, params = {}) {
    const body = new URLSearchParams({ ...params, access_token: token });
    const url = method === "GET" ? `${API}/${endpoint}?${body}` : `${API}/${endpoint}`;
    const r = await fetch(url, method === "GET" ? {} : { method, body });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || out.error) throw new Error(`Instagram ${endpoint}: ${out.error?.message || `HTTP ${r.status}`}`);
    return out;
  }
  // Instagram downloads and processes media; wait until a container is ready (up to ~6 minutes)
  async function ready(id) {
    for (let i = 0; i < 36; i++) {
      await sleep(10_000);
      const s = await ig("GET", id, { fields: "status_code,status" });
      if (s.status_code === "FINISHED") return;
      if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram could not process the media: ${s.status || s.status_code}`);
    }
    throw new Error("Instagram took too long to process the media; it will be retried on the next run");
  }
  async function finish(userId, containerId) {
    await ready(containerId);
    const { id } = await ig("POST", `${userId}/media_publish`, { creation_id: containerId });
    const { permalink } = await ig("GET", id, { fields: "permalink" });
    return { id, permalink };
  }
  return {
    ig,
    async me() {
      const m = await ig("GET", "me", { fields: "user_id,username" });
      return { id: m.user_id || m.id, username: m.username };
    },
    async recent(userId) {
      return (await ig("GET", `${userId}/media`, { fields: "id,caption,permalink", limit: "50" })).data || [];
    },
    async reel(userId, { video, cover, caption }) {
      const c = await ig("POST", `${userId}/media`, {
        media_type: "REELS", video_url: abs(video), ...(cover && { cover_url: abs(cover) }), caption, share_to_feed: "true",
      });
      return finish(userId, c.id);
    },
    async carousel(userId, { items, caption }) {
      const children = [];
      for (const it of items) {
        const isVideo = /\.mp4$/i.test(it);
        const c = await ig("POST", `${userId}/media`, isVideo
          ? { media_type: "VIDEO", video_url: abs(it), is_carousel_item: "true" }
          : { image_url: abs(it), is_carousel_item: "true" });
        if (isVideo) await ready(c.id);
        children.push(c.id);
      }
      const c = await ig("POST", `${userId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption });
      return finish(userId, c.id);
    },
  };
}
