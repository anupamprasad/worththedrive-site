// Contact form validation. The same rules run again on the server
// (supabase/functions/contact/validate.ts) because browser checks can be bypassed.
(function (root) {
  // Common English + Hindi/Hinglish abuse, checked after normalising leetspeak and repeated letters.
  const BLOCKED = [
    "fuck", "fuk", "fck", "shit", "bitch", "bastard", "asshole", "dick", "pussy", "cunt", "slut", "whore", "motherfucker", "retard", "nigger", "nigga", "porn", "xxx", "sex",
    "chutiya", "chutia", "chootiya", "madarchod", "madharchod", "behenchod", "bhenchod", "benchod", "bhosdi", "bhosda", "bhosdike", "gandu", "gaandu", "lund", "lauda", "lawda", "loda",
    "randi", "harami", "haramkhor", "kamina", "kamine", "chodu", "jhatu", "bsdk",
  ];
  const SPAM = [/\b(viagra|cialis|casino|betting|crypto\s*(airdrop|giveaway)|bitcoin\s*double|loan\s*approved|work\s*from\s*home\s*earn|seo\s*services?|backlinks?)\b/i];
  const ATTACK = [
    /<\s*\/?\s*[a-z!][^>]*>/i, // HTML / script tags
    /javascript\s*:/i, /data\s*:\s*text\/html/i, /\bon[a-z]+\s*=/i, // inline handlers / URI schemes
    /\b(union\s+(all\s+)?select|select\s+\*\s+from|insert\s+into|delete\s+from|drop\s+(table|database)|update\s+\w+\s+set|truncate\s+table)\b/i, // SQL
    /('|")\s*(or|and)\s*('|")?\d+('|")?\s*=\s*('|")?\d+/i, /;\s*--|\/\*|\*\//, // SQL tautologies / comments
    /\$\{|\{\{|<%|%>/, // template injection
    /\.\.\/|%2e%2e|%00|\\x[0-9a-f]{2}/i, // traversal / encoded bytes
  ];

  const normalise = (s) => s.toLowerCase()
    .replace(/[0@4]/g, (c) => ({ 0: "o", "@": "a", 4: "a" }[c])).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
    .replace(/(.)\1{2,}/g, "$1$1");

  function hasAbuse(text) {
    const words = normalise(text).split(/[^a-zऀ-ॿ]+/).filter(Boolean);
    const joined = words.join("");
    return words.some((w) => BLOCKED.includes(w) || BLOCKED.includes(w.replace(/(.)\1+/g, "$1")))
      || BLOCKED.filter((b) => b.length >= 6).some((b) => joined.includes(b));
  }
  const hasAttack = (t) => ATTACK.some((r) => r.test(t));

  function cleanMobile(v) {
    let d = String(v || "").replace(/[\s()-]/g, "");
    if (d.startsWith("+91")) d = d.slice(3);
    else if (d.startsWith("0091")) d = d.slice(4);
    else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    return d;
  }

  const rules = {
    name(v) {
      v = String(v || "").trim().replace(/\s+/g, " ");
      if (!v) return ""; // optional: blank is fine, anything typed is checked
      if (v.length < 2 || v.length > 60) return "Name should be 2 to 60 characters.";
      if (!/^[A-Za-zऀ-ॿ][A-Za-zऀ-ॿ .'-]*$/.test(v)) return "Use letters only (spaces, dots, hyphens and apostrophes are fine).";
      if (hasAttack(v) || hasAbuse(v)) return "Please use your real name.";
      return "";
    },
    mobile(v) {
      const d = cleanMobile(v);
      if (!d) return ""; // optional: blank is fine, anything typed is checked
      if (!/^\d+$/.test(d)) return "Digits only, please.";
      if (!/^[6-9]\d{9}$/.test(d)) return "Enter a valid 10-digit Indian mobile number.";
      if (/^(\d)\1{9}$/.test(d) || d === "9876543210" || d === "1234567890") return "That doesn't look like a real number.";
      return "";
    },
    email(v) {
      v = String(v || "").trim();
      if (!v) return ""; // optional: blank is fine, anything typed is checked
      if (v.length > 254) return "That email is too long.";
      if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v) || /\.\./.test(v)) return "Enter a valid email, like name@example.com.";
      return "";
    },
    comments(v) {
      v = String(v || "").trim();
      if (!v) return ""; // optional: blank is fine, anything typed is checked
      if (v.length < 10) return "A few more words, please (at least 10 characters).";
      if (v.length > 1000) return "Please keep it under 1,000 characters.";
      if (hasAttack(v)) return "Please remove code, HTML or special commands from your message.";
      if (hasAbuse(v)) return "Let's keep it friendly: please remove offensive words.";
      if ((v.match(/https?:\/\/|www\./gi) || []).length > 2) return "Please share at most two links.";
      if (SPAM.some((r) => r.test(v))) return "This looks like spam. If it isn't, please rephrase.";
      if (/(.)\1{7,}/.test(v) || /^[^a-zA-Zऀ-ॿ]*$/.test(v)) return "Please write a real message.";
      return "";
    },
  };

  // every field is optional, but an entirely blank form is not a message
  const EMPTY_FORM = "Please fill in at least one field before sending.";
  function anyFilled(d) {
    return ["name", "mobile", "email", "comments"].some((k) => String(d[k] || "").trim() !== "");
  }

  root.WTDValidate = { rules, cleanMobile, hasAbuse, hasAttack, anyFilled, EMPTY_FORM, LIMITS: { comments: 1000 } };
})(typeof window !== "undefined" ? window : globalThis);
