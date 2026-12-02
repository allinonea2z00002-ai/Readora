// Parallel (dual-language) text — OFFLINE FALLBACK ONLY.
//
// The live source is the `parallel_texts` table in Supabase
// (see /tmp/batch4/parallel_texts.sql, merged by the coordinator).
// src/lib/parallel.ts reads the table when Supabase is configured and
// falls back to this file in demo / offline mode — the same pattern as
// src/data/books.ts vs src/lib/catalog.ts.
//
// Only নদীর ডাক (slug "nodir-dak") has parallel text, chapter 0 only
// ("প্রথম অধ্যায় — ভোরের ঘাট"). `chapter` is 0-based, matching
// TextReader's chapter index. The English lines are an original
// translation of the Bengali sample text in src/data/texts.ts, made
// segment by segment (roughly one sentence or clause per segment).

export type ParallelSegment = { bn: string; en: string }

export type ParallelChapter = {
  /** Book slug — the app's Book.id. */
  bookId: string
  /** 0-based chapter index, matching TextReader. */
  chapter: number
  segments: ParallelSegment[]
}

export const PARALLEL_TEXTS: ParallelChapter[] = [
  {
    bookId: "nodir-dak",
    chapter: 0,
    segments: [
      { bn: "ভোরের আলো তখনও নদীর বুকে পুরোপুরি নামেনি।", en: "The dawn light had not yet settled fully on the river." },
      { bn: "কুয়াশার একটা পাতলা চাদর জলের ওপর ভেসে আছে, আর সেই চাদরের ভেতর দিয়ে ধীরে ধীরে জেগে উঠছে ঘাটের পুরনো বটগাছটা।", en: "A thin sheet of mist drifted over the water, and through it the old banyan tree by the ghat was slowly waking." },
      { bn: "নাবিল নৌকার গলুইয়ে বসে ছিল চুপ করে।", en: "Nabil sat in silence at the prow of the boat." },
      { bn: "পনেরো বছর পর এই ঘাটে পা রাখতে যাচ্ছে সে।", en: "He was about to set foot on this ghat after fifteen years." },
      { bn: "পনেরো বছর — কথাটা মনে হতেই বুকের ভেতর কোথাও একটা চাপ অনুভব করল সে।", en: "Fifteen years — the thought alone pressed somewhere deep inside his chest." },
      { bn: "মাঝি রহিম চাচা বৈঠা থামিয়ে বললেন, 'চিনতে পারছ, বাবা? ওই যে দেখা যায় আমতলী ঘাট।'", en: "Boatman Rahim Chacha rested his oar and said, 'Do you recognise it, son? That is Amtoli Ghat, over there.'" },
      { bn: "নাবিল তাকিয়ে রইল।", en: "Nabil kept looking." },
      { bn: "ঘাট মানে দুটো বাঁশের খুঁটি আর একটা তক্তা — কিন্তু তার শৈশবের পুরো পৃথিবীটা ছিল ওই তক্তাটার ওপরে।", en: "A ghat is only two bamboo posts and a plank — but his whole childhood world had lived on that plank." },
      { bn: "ওখানে বসে পা ডুবিয়ে রাখত জলে, আর দাদি ডাকতেন, 'নাবিল রে, জল ঠান্ডা, উঠে আয়!'", en: "He used to sit there with his feet dipped in the water, while Grandma called out, 'Nabil, the water is cold, come up!'" },
      { bn: "নৌকা ঘাটে ভিড়তেই কোথা থেকে যেন ছুটে এল পুরনো দিনের গন্ধ — ভেজা মাটি, পাকা কাঁঠাল, আর কারো বাড়ির উঠোন থেকে ভেসে আসা ধোঁয়ার গন্ধ।", en: "As the boat pulled into the ghat, the smell of old days rushed at him from nowhere — wet earth, ripe jackfruit, and smoke drifting from someone's courtyard." },
      { bn: "নাবিল ব্যাগটা কাঁধে তুলে নামল।", en: "Nabil shouldered his bag and stepped ashore." },
      { bn: "পায়ের নিচে নরম কাদা।", en: "Soft mud under his feet." },
      { bn: "শহরের পিচঢালা রাস্তায় হাঁটতে হাঁটতে এই অনুভূতিটা সে ভুলেই গিয়েছিল।", en: "Walking the city's tarred roads, he had quite forgotten this feeling." },
      { bn: "'বাড়ি তো এখন তালাবদ্ধ,' রহিম চাচা বললেন বৈঠা গুছিয়ে।", en: "'The house is locked up now,' Rahim Chacha said, stowing his oar." },
      { bn: "'তোমার চাচা গত বছর শহরে গেছে। চাবি আছে সখিনা বেগমের কাছে। ওনার বাড়ি গেলেই পাবা।'", en: "'Your uncle moved to the city last year. Sakhina Begum has the key. You will find it at her house.'" },
      { bn: "সখিনা বেগম — নামটা শুনে নাবিলের গতি থেমে গেল এক মুহূর্ত।", en: "Sakhina Begum — at the name, Nabil's steps stopped for a moment." },
      { bn: "সখিনা বেগমের মেয়ে রূপা।", en: "Sakhina Begum's daughter is Rupa." },
      { bn: "পনেরো বছর আগে এই ঘাটে দাঁড়িয়ে রূপা বলেছিল, 'তুমি ফিরে আসবে তো?'", en: "Fifteen years ago, standing on this very ghat, Rupa had asked, 'Will you come back?'" },
      { bn: "নাবিল বলেছিল, 'আসব। নদী শুকিয়ে গেলেও আসব।'", en: "Nabil had said, 'I will. Even if the river dries up, I will come back.'" },
      { bn: "নদী শুকায়নি।", en: "The river had not dried up." },
      { bn: "বরং এই বর্ষায় নদী ভরা যৌবনে।", en: "Rather, this monsoon it ran full and young." },
      { bn: "কিন্তু পনেরোটা বছর কেটে গেছে, আর প্রতিটা বছরে নাবিলের ফিরে আসাটা পিছিয়ে গেছে একটু একটু করে — পড়াশোনা, চাকরি, শহরের জীবনের হাজারটা অজুহাতে।", en: "But fifteen years had passed, and with each year his return had slipped a little further away — studies, a job, a thousand excuses of city life." },
      { bn: "এখন বাবার শেষ ইচ্ছা পূরণ করতে এসেছে সে — বাড়িটা বিক্রি করে দিয়ে চিরতরে বন্ধ করে দিতে এই অধ্যায়।", en: "Now he had come to fulfil his father's last wish — to sell the house and close this chapter for good." },
      { bn: "ঘাট থেকে গ্রামের পথটা আগের মতোই আঁকাবাঁকা।", en: "The path from the ghat into the village wound just as it always had." },
      { bn: "দুপাশে ধানক্ষেত, মাঝে মাঝে কলাগাছের ঝোপ।", en: "Paddy fields on both sides, and here and there a clump of banana trees." },
      { bn: "হাঁটতে হাঁটতে নাবিলের মনে পড়ল, এই পথে রূপা আর সে ইস্কুলে যেত।", en: "As he walked, Nabil remembered how he and Rupa used to take this path to school." },
      { bn: "রূপার হাতে থাকত একটা লাল ফিতেয় বাঁধা বইয়ের গাঁট্টি।", en: "Rupa used to carry her books in a bundle tied with a red ribbon." },
      { bn: "একবার বর্ষায় পথ পিচ্ছিল হয়ে রূপা পড়ে গিয়েছিল কাদায়, আর নাবিল হাসতে হাসতে নিজেও ইচ্ছে করে পড়ে গিয়েছিল পাশে — যাতে রূপার লজ্জা না লাগে।", en: "Once, in the monsoon, the path turned slippery and Rupa fell in the mud — and Nabil, laughing, threw himself down beside her on purpose, so she would not feel ashamed." },
      { bn: "সখিনা বেগমের বাড়ির সামনে দাঁড়িয়ে নাবিলের হাত কাঁপল দরজায় টোকা দিতে গিয়ে।", en: "Standing before Sakhina Begum's house, Nabil's hand trembled as he went to knock." },
      { bn: "দরজা খুললেন একজন বৃদ্ধা।", en: "An old woman opened the door." },
      { bn: "চুল সাদা, কিন্তু চোখের দৃষ্টি তীক্ষ্ণ।", en: "Her hair was white, but her gaze was sharp." },
      { bn: "এক মুহূর্ত তাকিয়ে থেকে তিনি বললেন, 'নাবিল? তুই এতদিন পর?'", en: "She looked at him for a moment, then said, 'Nabil? After all these years?'" },
      { bn: "তার গলায় অভিমান, বিস্ময় আর একটুখানি আনন্দ মিশে ছিল — ঠিক নদীর জলের মতো, যেখানে সব স্রোত একসঙ্গে মিশে যায়।", en: "Her voice held hurt, wonder, and a little joy, all mixed together — just like the river's water, where every current flows into one." },
    ],
  },
]

/** Local parallel text for one book + chapter, if it exists. */
export function getLocalParallel(bookId: string, chapter: number): ParallelSegment[] | null {
  const found = PARALLEL_TEXTS.find((p) => p.bookId === bookId && p.chapter === chapter)
  return found ? found.segments : null
}

/** True when any local parallel text exists for the book (any chapter). */
export function hasLocalParallel(bookId: string): boolean {
  return PARALLEL_TEXTS.some((p) => p.bookId === bookId)
}
