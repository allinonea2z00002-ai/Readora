// Batch 4 — Book Summaries: i18n keys (NEW FILE, do not edit i18n.ts).
//
// The coordinator merges this record into src/lib/i18n.ts (I18N.bn /
// I18N.en). Shape mirrors I18N: Record<Lang, Record<string, string>>.
// Keys already in i18n.ts are reused by SummarySection and are NOT
// repeated here: cancel, loading, submitting, bnLang, enLang,
// somethingWrong.

import type { Lang } from './i18n'

export const I18N_BATCH4_SUMMARIES: Record<Lang, Record<string, string>> = {
  bn: {
    summaryTitle: 'সারাংশ',
    summarySub: 'স্পয়লার ছাড়া সংক্ষিপ্ত সারাংশ — পড়ার আগে বইটি সম্পর্কে ধারণা নিন।',
    summaryEdit: 'সারাংশ সম্পাদনা করো',
    summarySave: 'সংরক্ষণ করো',
    summarySaved: 'সারাংশ সংরক্ষণ হয়েছে',
    summarySaveFailed: 'সারাংশ সংরক্ষণ করা যায়নি',
    summaryEmpty: 'এখনো কোনো সারাংশ লেখা হয়নি।',
    summaryBnLabel: 'বাংলা সারাংশ',
    summaryEnLabel: 'ইংরেজি সারাংশ',
    summaryBnPh: 'বাংলায় সারাংশ লেখো…',
    summaryEnPh: 'ইংরেজিতে সারাংশ লেখো…',
  },
  en: {
    summaryTitle: 'Summary',
    summarySub: 'A short, spoiler-free summary — get a feel for the book before you read it.',
    summaryEdit: 'Edit summary',
    summarySave: 'Save summary',
    summarySaved: 'Summary saved',
    summarySaveFailed: 'Could not save the summary',
    summaryEmpty: 'No summary has been written yet.',
    summaryBnLabel: 'Summary in Bengali',
    summaryEnLabel: 'Summary in English',
    summaryBnPh: 'Write the summary in Bengali…',
    summaryEnPh: 'Write the summary in English…',
  },
}
