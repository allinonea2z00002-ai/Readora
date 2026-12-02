// Batch 4 — Reading statistics (Dashboard). Partial i18n record in the
// same shape as src/lib/i18n.ts `I18N` (Record<Lang, Record<string, string>>).
// DO NOT edit i18n.ts from this file — merge this record into `I18N`
// there (see the integration note at the bottom of this file).
//
// All keys are prefixed `stats*` so they cannot collide with existing keys.

import type { Lang } from './i18n'

export const I18N_BATCH4_STATS: Record<Lang, Record<string, string>> = {
  bn: {
    statsTitle: 'পরিসংখ্যান',
    statsSub: 'তোমার পড়ার হিসাব এক নজরে।',
    statsPagesRead: 'পৃষ্ঠা পড়া',
    statsHoursRead: 'ঘণ্টা পড়া',
    statsBooksFinished: 'বই শেষ',
    statsStreak: 'টানা পড়া',
    statsDays: 'দিন',
    statsFocusWeek: 'ফোকাস (এই সপ্তাহে)',
    statsFocusTotal: 'মোট ফোকাস',
    statsMinutes: 'মিনিট',
    statsWeek: 'সপ্তাহ',
    statsMonth: 'মাস',
    statsDailyPages: 'প্রতিদিনের পৃষ্ঠা',
    statsWeeklyPages: 'সাপ্তাহিক পৃষ্ঠা',
    statsGenre: 'ধরন অনুযায়ী পড়া',
    statsNoGenre: 'এখনো কোনো ধরনের বই পড়া হয়নি।',
    statsThisWeek: 'এই সপ্তাহে',
    statsLastWeek: 'গত সপ্তাহে',
    statsPages: 'পৃষ্ঠা',
    statsVsLastWeek: 'গত সপ্তাহের চেয়ে',
    statsMore: 'বেশি',
    statsFewer: 'কম',
    statsSame: 'একই',
    statsBooksWord: 'টি বই',
    statsFinishedShort: 'শেষ',
    statsEstimateNote: 'সময়ের হিসাব আনুমানিক — প্রতি পৃষ্ঠায় ২ মিনিট ধরা হয়েছে।',
    statsNoData: 'এখনো পড়ার তথ্য নেই।',
    statsNoDataSub: 'একটা বই পড়া শুরু করলেই এখানে তোমার পরিসংখ্যান দেখা যাবে।',
  },
  en: {
    statsTitle: 'Statistics',
    statsSub: 'Your reading at a glance.',
    statsPagesRead: 'Pages read',
    statsHoursRead: 'Hours read',
    statsBooksFinished: 'Books finished',
    statsStreak: 'Day streak',
    statsDays: 'days',
    statsFocusWeek: 'Focus (this week)',
    statsFocusTotal: 'Total focus',
    statsMinutes: 'min',
    statsWeek: 'Week',
    statsMonth: 'Month',
    statsDailyPages: 'Pages per day',
    statsWeeklyPages: 'Pages per week',
    statsGenre: 'Reading by genre',
    statsNoGenre: 'No books read in any genre yet.',
    statsThisWeek: 'This week',
    statsLastWeek: 'Last week',
    statsPages: 'pages',
    statsVsLastWeek: 'vs last week',
    statsMore: 'more',
    statsFewer: 'fewer',
    statsSame: 'same',
    statsBooksWord: 'books',
    statsFinishedShort: 'finished',
    statsEstimateNote: 'Time is an estimate — 2 minutes per page.',
    statsNoData: 'No reading data yet.',
    statsNoDataSub: 'Start reading a book and your statistics will appear here.',
  },
}

// ---- Integration (for the coordinator; do not run from here) --------
// In src/lib/i18n.ts:
//   1. Add the import at the top:
//        import { I18N_BATCH4_STATS } from './i18n-batch4-stats'
//   2. Spread this record first inside each language object:
//        bn: { ...I18N_BATCH4_STATS.bn, heroTitle: ... }
//        en: { ...I18N_BATCH4_STATS.en, heroTitle: ... }
// Until the merge lands, ReadingStats falls back to its built-in
// Bengali/English strings, so the section still renders.
