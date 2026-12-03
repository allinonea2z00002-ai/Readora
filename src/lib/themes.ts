export type ThemeId = 'ivory' | 'editorial' | 'minimal' | 'library'

export interface ThemeMeta {
  id: ThemeId
  nameBn: string
  nameEn: string
  descBn: string
  descEn: string
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'ivory',
    nameBn: 'আইভরি পেপার',
    nameEn: 'Ivory Paper',
    descBn: 'উষ্ণ ক্রিম কাগজের অনুভূতি',
    descEn: 'Warm cream paper feel',
  },
  {
    id: 'editorial',
    nameBn: 'প্রিমিয়াম এডিটোরিয়াল',
    nameEn: 'Premium Editorial',
    descBn: 'গভীর সবুজ সেরিফ সম্পাদকীয় লুক',
    descEn: 'Deep green serif editorial look',
  },
  {
    id: 'minimal',
    nameBn: 'মিনিমাল মডার্ন',
    nameEn: 'Minimal Modern',
    descBn: 'পরিষ্কার সাদা, সবুজ অ্যাকসেন্ট',
    descEn: 'Clean white with green accents',
  },
  {
    id: 'library',
    nameBn: 'মিনিমাল লাইব্রেরি',
    nameEn: 'Minimal Library',
    descBn: 'লাইব্রেরি-ফার্স্ট হালকা সবুজ',
    descEn: 'Library-first light green',
  },
]

const STORAGE_KEY = 'readora_theme'

export function applyTheme(id: ThemeId): void {
  try {
    document.documentElement.dataset.theme = id
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    document.documentElement.dataset.theme = id
  }
}

export function getSavedTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'ivory' || saved === 'editorial' || saved === 'minimal' || saved === 'library') {
      return saved
    }
  } catch {
    // storage unavailable — fall through to default
  }
  return 'ivory'
}
