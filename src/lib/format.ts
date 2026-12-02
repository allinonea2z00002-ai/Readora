import type { Lang } from './i18n'

export function cn(...c: (string | false | undefined | null)[]): string {
  return c.filter(Boolean).join(' ')
}

export function stars(rating: number): string {
  const full = Math.max(0, Math.min(5, Math.round(rating)))
  return '★'.repeat(full) + '☆'.repeat(5 - full)
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

export function bnDigits(n: number | string): string {
  return String(n).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)])
}

export function minutesLeft(pagesLeft: number, lang: Lang): string {
  const n = Math.max(1, Math.round(pagesLeft))
  return lang === 'bn' ? `আরও ${bnDigits(n)} মিনিট বাকি` : `${n} min left`
}

export function formatMinutes(n: number, lang: Lang): string {
  const v = Math.max(0, Math.round(n))
  return lang === 'bn' ? `${bnDigits(v)} মিনিট` : `${v} min`
}
