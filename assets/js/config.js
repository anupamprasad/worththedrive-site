// Public site settings. The Supabase anon key is meant to be public: the contacts table has
// row-level security with no public policies, and only the Edge Function (service role) can write to it.
window.WTD_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseAnonKey: "YOUR-SUPABASE-ANON-KEY",
  contactFunction: "contact",
  youtube: "https://www.youtube.com/@WorthTheDriveIN",
  instagram: "", // e.g. "https://www.instagram.com/worththedrivein/"; data/reels.json "profile" also sets it
  email: "worththedrivein@gmail.com",
};
