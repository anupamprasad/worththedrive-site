// Picks the viewer comments shown under "Words from Our Subscribers".
// YouTube comments have no star rating, so each gets an internal 1-5 positivity score from its wording.
// The score only decides which comments qualify (> 3) and their order. It is never shown on the site:
// presenting it as stars would put a rating in a viewer's mouth.
globalThis.window ??= globalThis;
await import("../../assets/js/validate.js");
const { hasAbuse, hasAttack } = globalThis.WTDValidate;

const STRONG = /\b(amazing|awesome|excellent|fantastic|incredible|brilliant|outstanding|superb|stunning|breathtaking|paradise|best|love|loved|loving|wonderful|beautiful|beautifully|mesmeri[sz]ing|zabardast|shandar|shaandar|lajawab|kamaal)\b|बेहतरीन|शानदार|ज़बरदस्त|जबरदस्त|लाजवाब|अद्भुत|बहुत (?:अच्छ|सुंदर|सुन्दर|बढ़िया)/giu;
const GOOD = /\b(good|great|nice|nicely|helpful|useful|informative|enjoyed|enjoying|thanks|thank|perfect|lovely|cool|honest|recommend|inspiring|worth|well done|keep it up|keep going|accha|achha|badhiya|badiya|mast|sundar)\b|बढ़िया|बढ़िया|अच्छा|अच्छी|सुंदर|सुन्दर|धन्यवाद|मस्त/giu;
const BAD = /\b(bad|boring|worst|waste|poor|terrible|awful|useless|fake|misleading|disappoint\w*|hate|clickbait|bakwas|bekar|bekaar|ganda|unsubscrib\w*|dislike\w*)\b|बेकार|बकवास|घटिया|खराब|ख़राब/giu;
const NEGATED = /\b(?:not|never|isn'?t|wasn'?t|aren'?t|don'?t|didn'?t|no)\s+(?:\w+\s+){0,2}?(?:good|great|nice|helpful|useful|worth|recommend|like|love|enjoy\w*|amazing|best)\b|(?:अच्छा|अच्छी|बढ़िया) नहीं/giu;
const count = (t, re) => (t.match(re) || []).length;

export function score(text) {
  const words = text.match(/[\p{L}\p{M}\p{N}'’]+/gu) || [];
  const negative = count(text, BAD) + count(text, NEGATED);
  const strong = count(text, STRONG);
  const good = Math.max(0, count(text, GOOD) - count(text, NEGATED));
  let s = 3;
  if (strong) s += 1.5;
  else if (good) s += 1;
  if (strong + good && words.length >= 5) s += 0.5;
  s -= negative * 1.5;
  return Math.max(1, Math.min(5, s));
}

export const usable = (text) =>
  (text.match(/[\p{L}\p{M}]+/gu) || []).length > 0 &&         // emoji-only comments say nothing on a page
  text.length <= 600 &&
  !/https?:|www\.|\b[\w-]+\.(?:com|in|net|org|me|ly)\b/i.test(text) &&  // links: usually promotion
  !/\d[\d\s-]{7,}\d/.test(text) && !/\S+@\S+\.\S+/.test(text) &&        // phone numbers and emails
  !hasAbuse(text) && !hasAttack(text) && !/sub\s*(?:4|for)\s*sub|check (?:out )?my channel/i.test(text);

export function pickReviews(comments, { ownerId, hidden = [], limit = 4 } = {}) {
  const words = (t) => (t.match(/[\p{L}\p{M}\p{N}'’]+/gu) || []).length;
  const seen = new Set();
  return comments
    .filter((c) => c.authorId !== ownerId && !hidden.includes(c.id) && usable(c.text))
    .map((c) => ({ ...c, _s: score(c.text) }))
    .filter((c) => c._s > 3)
    // most positive first, then the ones that say more, then likes, then newest
    .sort((a, b) => b._s - a._s || Math.min(words(b.text), 40) - Math.min(words(a.text), 40) || b.likes - a.likes || b.publishedAt.localeCompare(a.publishedAt))
    .filter((c) => !seen.has(c.authorId) && seen.add(c.authorId)) // one per person
    .slice(0, limit)
    .map(({ _s, authorId, ...c }) => c);
}
