import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchBooks } from '../lib/catalog'
import type { Book } from '../data/books'
import { createClub, fetchClubs } from '../lib/clubs'
import type { ClubSummary } from '../lib/clubs'
import { isSupabaseConfigured } from '../lib/supabase'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import EmptyState from '../components/EmptyState'
import SectionHeader from '../components/SectionHeader'

export default function ClubsPage() {
  const { t, lang, toast, theme } = useApp()
  const { user } = useAuth()
  const [clubs, setClubs] = useState<ClubSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [books, setBooks] = useState<Book[]>([])
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [bookSlug, setBookSlug] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    void fetchClubs(t('reviewAnon')).then((c) => {
      if (!alive) return
      setClubs(c)
      setLoading(false)
    })
    void fetchBooks().then((b) => {
      if (alive) setBooks(b)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cardCls =
    theme === 'editorial'
      ? 'rounded-xl border border-[#e6d9ba] bg-[#fffaf0] p-4'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-xl border border-line bg-white p-4'
        : 'card p-4'

  const onCreate = async () => {
    if (!user || creating) return
    if (!name.trim()) {
      toast(t('clubNeedName'))
      return
    }
    setCreating(true)
    const { id, error } = await createClub(name, description, bookSlug || null)
    setCreating(false)
    if (error || !id) {
      toast(t('somethingWrong'))
      return
    }
    toast(t('clubCreated'))
    setName('')
    setDescription('')
    setBookSlug('')
    setShowForm(false)
    const refreshed = await fetchClubs(t('reviewAnon'))
    setClubs(refreshed)
  }

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  return (
    <div>
      <h1
        className={
          theme === 'minimal' || theme === 'library'
            ? 'text-2xl font-bold text-ink'
            : 'font-serif text-2xl font-bold text-ink'
        }
      >
        {t('clubs')}
      </h1>
      <p className="mt-1 text-sm text-mut">{t('clubsSub')}</p>

      {user && isSupabaseConfigured() && (
        <div className="mt-4">
          {!showForm ? (
            <button type="button" onClick={() => setShowForm(true)} className="btn-primary">
              {t('createClub')}
            </button>
          ) : (
            <div className={cardCls}>
              <b className="text-sm text-ink">{t('createClub')}</b>
              <label className="mt-3 block text-sm font-semibold text-ink2">
                {t('clubName')}
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder={t('clubNamePh')}
                  className="input mt-1"
                />
              </label>
              <label className="mt-3 block text-sm font-semibold text-ink2">
                {t('clubDesc')}
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder={t('clubDescPh')}
                  className="input mt-1 resize-y"
                />
              </label>
              <label className="mt-3 block text-sm font-semibold text-ink2">
                {t('clubCurrentBook')}
                <select
                  value={bookSlug}
                  onChange={(e) => setBookSlug(e.target.value)}
                  className="input select mt-1"
                >
                  <option value="">{t('noBookSelected')}</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} — {b.author}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void onCreate()}
                  disabled={creating}
                  className="btn-primary"
                >
                  {creating ? t('loading') : t('createClub')}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="btn-ghost">
                  {t('cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {!user && isSupabaseConfigured() && (
        <p className="mt-4 text-sm text-mut">
          {t('clubCreateNeedLogin')}{' '}
          <Link to="/auth" className="font-semibold text-acc underline">
            {t('signIn')}
          </Link>
        </p>
      )}
      {!isSupabaseConfigured() && (
        <p className="mt-4 text-sm text-mut">{t('clubDemoNote')}</p>
      )}

      <SectionHeader title={t('clubs')} />
      {clubs.length === 0 ? (
        <EmptyState title={t('noClubs')} sub={t('noClubsSub')} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {clubs.map((club) => {
            const memberCount =
              lang === 'bn' ? bnDigits(club.memberCount) : String(club.memberCount)
            return (
              <Link key={club.id} to={`/club/${club.id}`} className={`${cardCls} block transition-transform hover:-translate-y-0.5`}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-serif text-lg font-bold leading-snug text-ink">
                    {club.name}
                  </h3>
                  {club.isMember && (
                    <span className="flex-none rounded-full bg-chip px-2.5 py-0.5 text-[11px] font-bold text-acc">
                      {t('youAreMember')}
                    </span>
                  )}
                </div>
                {club.description && (
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink2">
                    {club.description}
                  </p>
                )}
                <p className="mt-2 text-sm text-mut">
                  {memberCount} {t('members')}
                  {club.currentBookTitle ? (
                    <>
                      {' · '}
                      <span className="text-ink2">{t('currentBook')}: {club.currentBookTitle}</span>
                    </>
                  ) : (
                    <>
                      {' · '}
                      <span>{t('clubNoBook')}</span>
                    </>
                  )}
                </p>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
