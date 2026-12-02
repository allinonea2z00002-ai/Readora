export const REVIEW_POOL: {
  bn: { n: string; s: number; t: string }[];
  en: { n: string; s: number; t: string }[];
} = {
  bn: [
    { n: "তানিয়া রহমান", s: 5, t: "এক বসায় শেষ করে ফেলেছি। ভাষা এত সুন্দর যে মাঝে মাঝে থেমে আবার পড়তে হয়েছে।" },
    { n: "সাকিব হোসেন", s: 5, t: "চরিত্রগুলো এত জীবন্ত, মনে হয়েছে নিজের পরিচিত মানুষ। শেষটা এখনো ভাবছি।" },
    { n: "মেহজাবিন চৌধুরী", s: 4, t: "শুরুটা ধীর হলেও মাঝখান থেকে ছাড়তে পারিনি। সবার পড়া উচিত।" },
    { n: "রাফিদ ইসলাম", s: 5, t: "অনেক দিন পর এমন বই পড়লাম। প্রতিটা অধ্যায় শেষে পরেরটা পড়ার তাগিদ থাকে।" },
  ],
  en: [
    { n: "Amelia R.", s: 5, t: "Finished it in one sitting. The prose is beautiful — I kept stopping to re-read lines." },
    { n: "Jonas K.", s: 5, t: "The characters feel completely alive. I am still thinking about the ending." },
    { n: "Priya S.", s: 4, t: "A slow start, but from the middle on I could not put it down. Highly recommended." },
    { n: "Marcus T.", s: 5, t: "Best thing I have read in a long time. Every chapter pulls you into the next." },
  ],
};

/** Deterministic hash of a string (FNV-1a), so the same book always shows the same reviews. */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function getReviews(
  bookId: string,
  lang: 'bn' | 'en',
): { n: string; s: number; t: string }[] {
  const pool = REVIEW_POOL[lang];
  const start = hashString(bookId) % pool.length;
  const out: { n: string; s: number; t: string }[] = [];
  for (let i = 0; i < 3; i++) {
    out.push(pool[(start + i) % pool.length]);
  }
  return out;
}
