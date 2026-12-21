// Public site settings. The Supabase anon key is meant to be public: the contacts table has
// row-level security with no public policies, and only the Edge Function (service role) can write to it.
window.WTD_CONFIG = {
  supabaseUrl: "https://lcagrjsapfjlaidwdtmt.supabase.co",
  supabaseAnonKey: "sb_publishable_cNiYs3XHkCE08NzE2jqjeg_v2Jc5tNJ",
  contactFunction: "contact",
  youtube: "https://www.youtube.com/@WorthTheDriveIN",
  instagram: "", // e.g. "https://www.instagram.com/worththedrivein/"; data/reels.json "profile" also sets it
  email: "worththedrivein@gmail.com",
};
