// Book summary section (batch 4 — Book Summaries).
//
// Shows the spoiler-free summary for a book in the current language,
// with a বাংলা / English toggle. The summary comes from Supabase when
// configured (src/lib/summaries.ts); the local seed copy in
// src/data/summaries.ts is only the offline fallback.
//
// Editing: the edit form is shown only to signed-in admins and authors
// (profile.role from AuthContext). RLS on the `summaries` table is the
// real enforcement — an author may only save summaries for their own
// books (books.author_id = auth.uid()); a rejected save shows the
// failure toast. The coordinator wires the i18n keys from
// src/lib/i18n-batch4-summaries.ts into src/lib/i18n.ts — this file
// must not be edited by this batch (see .integration/batch4-patch.md).

import { useEffect, useState } from 'react'
import type { Lang } from '../lib/i18n'
import { fetchSummary, saveSummary } from '../lib/summaries'
import type { BookSummary } from '../lib/summaries'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import SectionHeader from './SectionHeader'

interface Props {
  /** Book slug — the same id as Book.id in src/data/books.ts. */
  bookId: string
}

export default function SummarySection({ bookId }: Props) {
  const { t, lang, toast } = useApp()
  const { profile } = useAuth()
  const [summary, setSummary] = useState<BookSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [viewLang, setViewLang] = useState<Lang>(lang)
  const [editing, setEditing] = useState(false)
  const [draftBn, setDraftBn] = useState('')
  const [draftEn, setDraftEn] = useState('')
  const [saving, setSaving] = useState(false)

  const canEdit = profile?.role === 'admin' || profile?.role === 'author'

  useEffect(() => {
    setViewLang(lang)
  }, [lang])

  useEffect(() => {
    if (!bookId) return
    let alive = true
    setLoading(true)
    void fetchSummary(bookId).then((s) => {
      if (!alive) return
      setSummary(s)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  const startEdit = () => {
    setDraftBn(summary?.bn ?? '')
    setDraftEn(summary?.en ?? '')
    setEditing(true)
  }

  const onSave = async () => {
    if (saving) return
    setSaving(true)
    const { summary: saved, error } = await saveSummary(bookId, draftBn, draftEn)
    setSaving(false)
    if (error || !saved) {
      toast(t('summarySaveFailed'))
      return
    }
    setSummary(saved)
    setEditing(false)
    toast(t('summarySaved'))
  }

  // Nothing to show and nothing the viewer may add — hide the section.
  if (!loading && !summary && !canEdit) return null

  const shown = viewLang === 'bn' ? summary?.bn : summary?.en

  return (
    <section aria-label={t('summaryTitle')}>
      <SectionHeader
        title={t('summaryTitle')}
        action={
          canEdit && !editing ? (
            <button type="button" onClick={startEdit} className="text-sm font-semibold text-acc underline">
              {t('summaryEdit')}
            </button>
          ) : undefined
        }
      />
      <p className="-mt-1 mb-3 text-sm text-mut">{t('summarySub')}</p>

      {loading ? (
        <p className="text-sm text-mut">{t('loading')}</p>
      ) : editing ? (
        <div className="card p-4">
          <label htmlFor="summary-bn" className="text-sm font-semibold text-ink">
            {t('summaryBnLabel')}
          </label>
          <textarea
            id="summary-bn"
            value={draftBn}
            onChange={(e) => setDraftBn(e.target.value)}
            rows={5}
            maxLength={4000}
            placeholder={t('summaryBnPh')}
            className="input mt-2 resize-y"
          />
          <label htmlFor="summary-en" className="mt-4 block text-sm font-semibold text-ink">
            {t('summaryEnLabel')}
          </label>
          <textarea
            id="summary-en"
            value={draftEn}
            onChange={(e) => setDraftEn(e.target.value)}
            rows={5}
            maxLength={4000}
            placeholder={t('summaryEnPh')}
            className="input mt-2 resize-y"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={saving || !draftBn.trim() || !draftEn.trim()}
              className="btn-primary"
            >
              {saving ? t('submitting') : t('summarySave')}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost">
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : summary ? (
        <div className="card p-4">
          <div className="mb-3 flex gap-2">
            <button
              type="button"
              onClick={() => setViewLang('bn')}
              className={`chip ${viewLang === 'bn' ? 'chip-on' : ''}`}
              aria-pressed={viewLang === 'bn'}
            >
              {t('bnLang')}
            </button>
            <button
              type="button"
              onClick={() => setViewLang('en')}
              className={`chip ${viewLang === 'en' ? 'chip-on' : ''}`}
              aria-pressed={viewLang === 'en'}
            >
              {t('enLang')}
            </button>
          </div>
          <p className="text-[15px] leading-relaxed text-ink2">{shown}</p>
        </div>
      ) : (
        <p className="text-sm text-mut">{t('summaryEmpty')}</p>
      )}
    </section>
  )
}
