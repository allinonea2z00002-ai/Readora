// Dual-language parallel text — i18n keys (batch 4).
//
// Partial record in the same shape as src/lib/i18n.ts (Record<Lang,
// Record<string, string | string[]>>). DO NOT import this file anywhere
// yet: the coordinator merges these keys into the `bn` / `en`
// dictionaries in src/lib/i18n.ts (see the integration patch), after
// which src/components/ParallelReader.tsx and src/reader/TextReader.tsx
// resolve them through the normal t() function.

import type { Lang } from './i18n'

export const I18N_PARALLEL: Record<Lang, Record<string, string>> = {
  bn: {
    // Button in the reader that opens the dual-language view.
    parallelShow: 'দুই ভাষায় পড়ো',
    // Button at the top of the parallel view that goes back to the
    // normal (Bengali-only) reader.
    parallelHide: 'শুধু বাংলা',
    // Column labels in the parallel view.
    parallelBn: 'বাংলা',
    parallelEn: 'English',
    // Short caption under the toggle, explaining the view.
    parallelNote: 'বাংলা ও ইংরেজি পাশাপাশি',
  },
  en: {
    parallelShow: 'Read in two languages',
    parallelHide: 'Bengali only',
    parallelBn: 'Bengali',
    parallelEn: 'English',
    parallelNote: 'Bengali and English side by side',
  },
}
