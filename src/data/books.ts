// OFFLINE FALLBACK ONLY — not the source of truth.
//
// The live catalog comes from Supabase (see src/lib/catalog.ts:
// fetchBooks / fetchCategories / fetchPlans). This file is used only when
// Supabase is not configured (demo / offline mode). Admin edits in the
// database are what the storefront shows when Supabase is configured;
// edits here do not reach the live site. Keep this list in sync with
// supabase/seed.sql.
//
// NOTE: Book has no file path on purpose — the client must never receive a
// raw `book-files` storage path. File URLs come only from the `book-file-url`
// Edge Function as short-lived signed URLs, after the server-side premium
// check (see src/lib/catalog.ts: requestBookFileUrl).
/** One genre of a book — from the book_categories join table
 *  (migration 020) or, before 020 runs, the book's primary category. */
export type BookGenre = {
  /** Category slug ('' for the pre-020 primary-category fallback, which
   *  only carries the names — filtering matches by name, not slug). */
  slug: string
  bn: string
  en: string
}

export type Book = {
  id: string;
  /** books.id (UUID) — needed only to join book_categories; the slug
   *  (`id` above) stays the route key everywhere. */
  uuid?: string;
  /** All genres of the book (020). Primary genre first; a book with no
   *  join rows yet carries just its primary category here. */
  genres?: BookGenre[];
  title: string;
  author: string;
  cat: string;
  catEn: string;
  lang: 'bn' | 'en';
  format: 'PDF' | 'EPUB';
  tier: 'free' | 'premium';
  pages: number;
  rating: number;
  rc: number;
  year: number;
  featured: boolean;
  trend: number;
  c1: string;
  c2: string;
  pat: number;
  orn: string;
  descBn: string;
  descEn: string;
  /** Per-book price in BDT (books.price_bdt, migration 006). 0 / absent
   *  means "no price set" — bookPriceBdt() in src/lib/purchases.ts falls
   *  back to the tier constants (৳49 standard / ৳99 premium) then. */
  priceBdt?: number;
  /** Uploaded cover image URL (books.cover_url, migration 006); when
   *  present the cover rendering should prefer it over the gradient. */
  coverUrl?: string;
  /** Audio file path in the `book-files` bucket (books.audio_url,
   *  migration 008). Null until a real audio file is uploaded — the
   *  player never uses a raw path; requestBookAudioUrl() in
   *  src/lib/catalog.ts signs it server-side first. */
  audioUrl?: string | null;
  /** Publisher id (books.publisher_id, migration 008). */
  publisherId?: string | null;
  /** Children's book (books.is_children, migration 008). */
  isChildren?: boolean;
  /** Series membership (books.series_id / books.volume_no, migration 011). */
  seriesId?: string | null;
  volumeNo?: number | null;
  /** Trash (soft delete) — books.deleted_at. Set (ISO timestamp) =
   *  trashed/hidden everywhere; NULL in the DB, or absent here in the
   *  offline fallback list, counts as live (`!deletedAt` = live). */
  deletedAt?: string | null;
};

export const BOOKS: Book[] = [
  { id:"nodir-dak", title:"নদীর ডাক", author:"রুবাইয়াত করিম", cat:"উপন্যাস", catEn:"Novel", lang:"bn", format:"PDF", tier:"free", priceBdt:49,
    pages:212, rating:4.8, rc:2314, year:2026, featured:true, trend:98, c1:"#0e5f4a", c2:"#123f6e", pat:2, orn:"ন",
    descBn:"বর্ষার ভরা নদী পাড়ি দিয়ে বহু বছর পর গ্রামে ফিরে আসে নাবিল। পুরনো ঘাট, ভাঙা নৌকা আর শৈশবের এক অসমাপ্ত প্রতিশ্রুতি — নদীর ডাক তাকে টেনে নিয়ে যায় অতীতের গভীরে। ভালোবাসা, হারানো আর ফিরে পাওয়ার এক মর্মস্পর্শী উপন্যাস।",
    descEn:"Nabil returns to his village across a monsoon-swollen river after many years. An old ghat, a broken boat and an unfinished childhood promise pull him deep into his past. A moving novel of love, loss and return." },
  { id:"clockwork-garden", title:"The Clockwork Garden", author:"Elena Marsh", cat:"Fantasy", catEn:"Fantasy", lang:"en", format:"EPUB", tier:"premium", priceBdt:99,
    pages:342, rating:4.7, rc:1876, year:2026, featured:true, trend:91, c1:"#5b3a8e", c2:"#1d2a6e", pat:0, orn:"✦",
    descBn:"ঘড়ির কলকব্জায় চলা এক রহস্যময় বাগান, যেখানে ফুল ফোটে সময়ের নিয়মে। তরুণী ঘড়িমিস্ত্রি ওয়েন খুঁজে পায় বাগানের গোপন হৃদয় — যেটা থেমে গেলে থেমে যাবে পুরো শহরের সময়।",
    descEn:"A mysterious garden run by clockwork, where flowers bloom on schedule with time itself. Young clockmaker Wren discovers the garden's secret heart — if it stops, the whole city's time stops with it." },
  { id:"megher-shohor", title:"মেঘের শহর", author:"তানভীর হাসান", cat:"ছোটগল্প", catEn:"Short Stories", lang:"bn", format:"EPUB", tier:"free", priceBdt:49,
    pages:148, rating:4.6, rc:1102, year:2025, featured:true, trend:84, c1:"#2b6cb0", c2:"#553c9a", pat:3, orn:"মে",
    descBn:"ঢাকার আকাশে ভাসা মেঘের মতোই বারোটি গল্প — রিকশাওয়ালার স্বপ্ন, ছাদবাগানের বৃদ্ধা, হারিয়ে যাওয়া চিঠি। প্রতিটি গল্পে শহরের অচেনা একটা মুখ।",
    descEn:"Twelve stories that drift like clouds over Dhaka — a rickshaw puller's dream, an old woman and her rooftop garden, a lost letter. Each story shows an unfamiliar face of the city." },
  { id:"ondhokare-alo", title:"অন্ধকারে আলো", author:"শারমিন আক্তার", cat:"রোমান্স", catEn:"Romance", lang:"bn", format:"PDF", tier:"premium", priceBdt:99,
    pages:264, rating:4.5, rc:987, year:2025, featured:false, trend:77, c1:"#9b2c5c", c2:"#4a154b", pat:0, orn:"আ",
    descBn:"লোডশেডিংয়ের অন্ধকারে এক পুরনো বাড়ির ছাদে দেখা হয় দুই অচেনা মানুষের। প্রতিদিনের সেই কয়েক মিনিটের আলো-আঁধারি ধীরে ধীরে বদলে দেয় দুজনের জীবন।",
    descEn:"Two strangers meet on the roof of an old house during load-shedding darkness. A few minutes of twilight each day slowly change both their lives." },
  { id:"silent-orbit", title:"Silent Orbit", author:"David Chen", cat:"Sci-Fi", catEn:"Sci-Fi", lang:"en", format:"EPUB", tier:"premium", priceBdt:99,
    pages:388, rating:4.9, rc:2950, year:2026, featured:true, trend:95, c1:"#0b3d5c", c2:"#10182e", pat:1, orn:"◎",
    descBn:"পৃথিবীর সঙ্গে যোগাযোগ বিচ্ছিন্ন এক মহাকাশ স্টেশনে জেগে ওঠে প্রকৌশলী মায়া। স্টেশনের এআই শুধু একটাই কথা বলে — 'ওরা শুনছে।' নীরব কক্ষপথে লুকিয়ে থাকা সত্য তাকে খুঁজতেই হবে।",
    descEn:"Engineer Maya wakes on a space station cut off from Earth. The station AI says only one thing — 'They are listening.' She must find the truth hidden in the silent orbit." },
  { id:"paharer-diary", title:"পাহাড়ের ডায়েরি", author:"আরিফ চৌধুরী", cat:"ভ্রমণ", catEn:"Travel", lang:"bn", format:"PDF", tier:"free", priceBdt:49,
    pages:176, rating:4.4, rc:764, year:2024, featured:false, trend:63, c1:"#276749", c2:"#744210", pat:2, orn:"পা",
    descBn:"বান্দরবান থেকে সাজেক — তিন বছরের পাহাড় ভ্রমণের ডায়েরি। পাহাড়ি মানুষ, ঝরনা, মেঘের সমুদ্র আর পথের গল্পে ভরা এক জীবন্ত ভ্রমণকাহিনি।",
    descEn:"From Bandarban to Sajek — a three-year diary of travelling the hills. Hill people, waterfalls, seas of cloud and tales from the trail in one vivid travelogue." },
  { id:"last-cartographer", title:"The Last Cartographer", author:"Miriam Solace", cat:"Adventure", catEn:"Adventure", lang:"en", format:"PDF", tier:"free", priceBdt:49,
    pages:296, rating:4.6, rc:1340, year:2025, featured:false, trend:81, c1:"#975a16", c2:"#7c2d12", pat:3, orn:"✧",
    descBn:"মানচিত্র থেকে মুছে যাওয়া এক দ্বীপের খোঁজে শেষ মানচিত্রকার এলিয়াসের যাত্রা। ঝড়, জলদস্যু আর এক পুরনো কম্পাস — প্রতিটি মাইল তাকে নিয়ে যায় মানচিত্রের বাইরে।",
    descEn:"The last cartographer Elias sails in search of an island erased from every map. Storms, pirates and an old compass carry him mile by mile beyond the edge of the chart." },
  { id:"kobitar-khata", title:"কবিতার খাতা", author:"নুসরাত জাহান", cat:"কবিতা", catEn:"Poetry", lang:"bn", format:"EPUB", tier:"free", priceBdt:49,
    pages:96, rating:4.3, rc:689, year:2024, featured:false, trend:58, c1:"#285e61", c2:"#2c5282", pat:0, orn:"ক",
    descBn:"বৃষ্টি, মা, হারানো শৈশব আর ছোট শহরের সন্ধ্যা নিয়ে বাষট্টিটি কবিতা। সহজ ভাষায় গভীর অনুভূতির এক শান্ত সংকলন।",
    descEn:"Sixty-two poems on rain, mothers, lost childhood and evenings in a small town. A quiet collection of deep feeling in simple language." },
  { id:"rohosser-chabi", title:"রহস্যের চাবি", author:"ফারহান ইকবাল", cat:"থ্রিলার", catEn:"Thriller", lang:"bn", format:"PDF", tier:"premium", priceBdt:99,
    pages:312, rating:4.7, rc:1654, year:2026, featured:true, trend:93, c1:"#742a2a", c2:"#1a202c", pat:1, orn:"র",
    descBn:"পুরান ঢাকার এক বন্ধ বাড়িতে পাওয়া যায় একশো বছরের পুরনো এক চাবি — যার তালা কোথাও নেই। সাংবাদিক রিয়াদের অনুসন্ধান যত এগোয়, ততই বাড়ে বিপদ। শ্বাসরুদ্ধকর থ্রিলার।",
    descEn:"A hundred-year-old key is found in a locked house in Old Dhaka — with no lock anywhere that fits it. The deeper journalist Riyad digs, the greater the danger. A breathless thriller." },
  { id:"paper-moons", title:"Beneath Paper Moons", author:"June Castellano", cat:"Romance", catEn:"Romance", lang:"en", format:"EPUB", tier:"premium", priceBdt:99,
    pages:258, rating:4.5, rc:923, year:2025, featured:false, trend:72, c1:"#b83280", c2:"#44337a", pat:2, orn:"☾",
    descBn:"কাগজের চাঁদ বানানো এক কারিগর আর তারা গণনা করা এক জ্যোতির্বিদের গল্প। ছোট্ট উপকূলীয় শহরে প্রতি পূর্ণিমায় তাদের দেখা — আর ধীরে ধীরে গড়ে ওঠা এক অসাধারণ প্রেম।",
    descEn:"A paper-moon maker and a star-counting astronomer in a small coastal town meet every full moon — and slowly, an extraordinary love grows between them." },
  { id:"itihaser-pata", title:"ইতিহাসের পাতা", author:"ড. কামাল উদ্দিন", cat:"ইতিহাস", catEn:"History", lang:"bn", format:"PDF", tier:"free", priceBdt:49,
    pages:224, rating:4.6, rc:845, year:2024, featured:false, trend:66, c1:"#744210", c2:"#3c3663", pat:1, orn:"ই",
    descBn:"সুলতানি আমল থেকে ভাষা আন্দোলন — বাংলার ইতিহাসের মোড় বদলে দেওয়া বিশটি ঘটনার গল্পভাষ্য। ইতিহাসকে গল্পের মতো পড়ার এক অনন্য বই।",
    descEn:"From the Sultanate era to the Language Movement — twenty turning points of Bengal's history told as stories. A unique book that reads history like a novel." },
  { id:"ember-archive", title:"The Ember Archive", author:"Tobias Reed", cat:"Mystery", catEn:"Mystery", lang:"en", format:"PDF", tier:"premium", priceBdt:99,
    pages:330, rating:4.8, rc:2011, year:2026, featured:false, trend:88, c1:"#7c2d12", c2:"#171923", pat:3, orn:"✺",
    descBn:"পুড়ে যাওয়া এক লাইব্রেরির ধ্বংসাবশেষে টিকে থাকে একটি মাত্র বই — যার প্রতিটি পাতায় ভবিষ্যতের আগুনের খবর। আর্কাইভিস্ট লেনা জানতে চায়, বইটা কে লিখল।",
    descEn:"One book survives the ruins of a burned library — every page carries news of future fires. Archivist Lena must find out who wrote it." },
  { id:"shishir-sokal", title:"শিশির ভেজা সকাল", author:"মাহমুদা বেগম", cat:"সামাজিক", catEn:"Social Novel", lang:"bn", format:"EPUB", tier:"free", priceBdt:49,
    pages:198, rating:4.2, rc:577, year:2023, featured:false, trend:52, c1:"#2f855a", c2:"#2b6cb0", pat:2, orn:"শি",
    descBn:"তিন প্রজন্মের এক পরিবারের গল্প — ঠাকুরমা, মা আর মেয়ে। গ্রাম থেকে শহর, বদলে যাওয়া সময়ে অটুট থাকা বন্ধনের উপন্যাস।",
    descEn:"A family across three generations — grandmother, mother and daughter. A novel of bonds that hold through changing times, from village to city." },
  { id:"stars-delta", title:"Stars Over the Delta", author:"Priya Nair", cat:"Literary", catEn:"Literary Fiction", lang:"en", format:"EPUB", tier:"free", priceBdt:49,
    pages:276, rating:4.7, rc:1288, year:2025, featured:false, trend:79, c1:"#1a365d", c2:"#285e61", pat:0, orn:"✶",
    descBn:"নদীর ব-দ্বীপের এক জেলে পরিবারের চার ভাইবোনের জীবন বদলে দেয় এক বন্যা। সাহিত্যের ভাষায় লেখা স্থিতি, ক্ষতি আর নতুন শুরুর গল্প।",
    descEn:"A flood changes the lives of four siblings in a fishing family on a river delta. A literary tale of endurance, loss and beginning again." },
  { id:"chotoder-golpo", title:"ছোটদের গল্পের ঝুলি", author:"মাহমুদা বেগম", cat:"শিশু", catEn:"Children", lang:"bn", format:"PDF", tier:"free", priceBdt:49,
    pages:64, rating:4.8, rc:312, year:2026, featured:true, trend:70, c1:"#f59e0b", c2:"#0e5f4a", pat:2, orn:"ছো",
    descBn:"বনের বন্ধুরা, এক দুষ্টু বেড়াল আর চাঁদের দেশে হারিয়ে যাওয়া এক ছোট্ট মেয়ে — ছোটদের জন্য আটটি মজার গল্প। বড় অক্ষরে, সহজ ভাষায়, ছবির মতো করে লেখা।",
    descEn:"Eight fun stories for children — forest friends, a naughty cat and a little girl lost in the land of the moon. Written in big letters and simple language.",
    isChildren:true },
];

export const PATTERNS: string[] = [
  "radial-gradient(circle at 85% 12%, rgba(255,255,255,.28) 0 26px, transparent 27px), radial-gradient(circle at 85% 12%, rgba(255,255,255,.14) 0 44px, transparent 45px)",
  "repeating-linear-gradient(135deg, rgba(255,255,255,.13) 0 2px, transparent 2px 14px)",
  "radial-gradient(ellipse 90% 34% at 50% 108%, rgba(255,255,255,.30), transparent 70%)",
  "repeating-radial-gradient(circle at 12% 88%, rgba(255,255,255,.16) 0 2px, transparent 2px 16px)",
];

export const CATEGORIES: { bn: string; en: string }[] = [
  { bn: "উপন্যাস", en: "Novel" },
  { bn: "Fantasy", en: "Fantasy" },
  { bn: "ছোটগল্প", en: "Short Stories" },
  { bn: "রোমান্স", en: "Romance" },
  { bn: "Sci-Fi", en: "Sci-Fi" },
  { bn: "ভ্রমণ", en: "Travel" },
  { bn: "Adventure", en: "Adventure" },
  { bn: "কবিতা", en: "Poetry" },
  { bn: "থ্রিলার", en: "Thriller" },
  { bn: "ইতিহাস", en: "History" },
  { bn: "Mystery", en: "Mystery" },
  { bn: "সামাজিক", en: "Social Novel" },
  { bn: "Literary", en: "Literary Fiction" },
];

export type Plan = {
  id:
    | 'monthly'
    | 'yearly'
    | 'lifetime'
    | 'family-monthly'
    | 'family-yearly'
    | 'family-lifetime';
  nameBn: string;
  nameEn: string;
  price: number;
  priceLabel: string;
  perBn: string;
  perEn: string;
  featsBn: string[];
  featsEn: string[];
  best: boolean;
};

export const PLANS: Plan[] = [
  {
    id: 'monthly',
    nameBn: 'মাসিক',
    nameEn: 'Monthly',
    price: 149,
    priceLabel: '৳149',
    perBn: '/মাস',
    perEn: '/month',
    featsBn: ["সব ফ্রি বই", "প্রিমিয়াম বইয়ের নমুনা", "বিজ্ঞাপনমুক্ত"],
    featsEn: ["All free books", "Premium previews", "Ad-free"],
    best: false,
  },
  {
    id: 'yearly',
    nameBn: 'বাৎসরিক',
    nameEn: 'Yearly',
    price: 1499,
    priceLabel: '৳1,499',
    perBn: '/বছর',
    perEn: '/year',
    featsBn: ["সব প্রিমিয়াম বই আনলক", "অফলাইন পড়া", "বিজ্ঞাপনমুক্ত", "আগে আগে নতুন বই"],
    featsEn: ["Unlock all premium books", "Offline reading", "Ad-free", "Early access to new books"],
    best: true,
  },
  {
    id: 'lifetime',
    nameBn: 'লাইফটাইম',
    nameEn: 'Lifetime',
    price: 4999,
    priceLabel: '৳4,999',
    perBn: 'একবারই',
    perEn: 'one-time',
    featsBn: ["সব প্রিমিয়াম সুবিধা", "একবার পেমেন্ট, চিরদিন", "ভবিষ্যতের সব বই ফ্রি"],
    featsEn: ["All premium benefits", "Pay once, yours forever", "All future books included"],
    best: false,
  },
  {
    id: 'family-monthly',
    nameBn: 'পরিবার (মাসিক)',
    nameEn: 'Family (Monthly)',
    price: 299,
    priceLabel: '৳299',
    perBn: '/মাস',
    perEn: '/month',
    featsBn: ["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম বই আনলক", "বিজ্ঞাপনমুক্ত", "অফলাইন পড়া"],
    featsEn: ["Up to 4 members (you + 3)", "Unlock all premium books", "Ad-free", "Offline reading"],
    best: false,
  },
  {
    id: 'family-yearly',
    nameBn: 'পরিবার (বাৎসরিক)',
    nameEn: 'Family (Yearly)',
    price: 2999,
    priceLabel: '৳2,999',
    perBn: '/বছর',
    perEn: '/year',
    featsBn: ["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম বই আনলক", "বিজ্ঞাপনমুক্ত", "অফলাইন পড়া", "আগে আগে নতুন বই"],
    featsEn: ["Up to 4 members (you + 3)", "Unlock all premium books", "Ad-free", "Offline reading", "Early access to new books"],
    best: true,
  },
  {
    id: 'family-lifetime',
    nameBn: 'পরিবার (লাইফটাইম)',
    nameEn: 'Family (Lifetime)',
    price: 9999,
    priceLabel: '৳9,999',
    perBn: 'একবারই',
    perEn: 'one-time',
    featsBn: ["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম সুবিধা", "একবার পেমেন্ট, চিরদিন", "ভবিষ্যতের সব বই ফ্রি"],
    featsEn: ["Up to 4 members (you + 3)", "All premium benefits", "Pay once, yours forever", "All future books included"],
    best: false,
  },
];

export function bookById(id: string): Book | undefined {
  return BOOKS.find((b) => b.id === id);
}

export function relatedBooks(book: Book, n = 4): Book[] {
  const others = BOOKS.filter((b) => b.id !== book.id);
  const sameCat = others
    .filter((b) => b.cat === book.cat)
    .sort((a, b) => b.trend - a.trend);
  const rest = others
    .filter((b) => b.cat !== book.cat)
    .sort((a, b) => b.trend - a.trend);
  return [...sameCat, ...rest].slice(0, n);
}
