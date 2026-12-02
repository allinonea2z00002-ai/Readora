import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fetchBooks } from '../lib/catalog'
import type { Book } from '../data/books'
import {
  deleteClub,
  deleteDiscussion,
  fetchClub,
  joinClub,
  leaveClub,
  postDiscussion,
  updateClubBook,
} from '../lib/clubs'
import type { ClubDetail } from '../lib/clubs'
import { isSupabaseConfigured } from '../lib/supabase'
import { logActivity } from '../lib/follows'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import EmptyState from '../components/EmptyState'
import SectionHeader from '../components/SectionHeader'

export default function ClubPage() {
  const { id } = useParams<{ id: string }>()
  const { t, lang, toast, theme } = useApp()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<ClubDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [books, setBooks] = useState<Book[]>([])
  const [message, setMessage] = useState('')
  const [posting, setPosting] = useState(false)
  const [joining, setJoining] = useState(false)
  const [bookSlug, setBookSlug] = useState('')
  const [savingBook, setSavingBook] = useState(false)
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null)

  const load = async () => {
    if (!id) return
    const d = await fetchClub(id, t('reviewAnon'))
    if (!d) {
      setNotFound(true)
      setDetail(null)
    } else {
      setDetail(d)
      setBookSlug(d.club.currentBookSlug ?? '')
    }
  }

  useEffect(() => {
    let alive = true
    setLoading(true)
    setNotFound(false)
    void load().then(() => {
      if (alive) setLoading(false)
    })
    void fetchBooks().then((b) => {
      if (alive) setBooks(b)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const cardCls =
    theme === 'editorial'
      ? 'rounded-xl border border-[#e6d9ba] bg-[#fffaf0] p-4'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-xl border border-line bg-white p-4'
        : 'card p-4'
  const msgCls =
    theme === 'editorial'
      ? 'rounded-xl border border-[#e6d9ba] bg-[#fffaf0] px-3 py-2.5'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-xl border border-line bg-white px-3 py-2.5'
        : 'card px-3 py-2.5'

  const formatDate = (iso: string): string => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  const onJoinLeave = async () => {
    if (!detail || !user || joining) return
    setJoining(true)
    const ok = detail.club.isMember
      ? await leaveClub(detail.club.id)
      : await joinClub(detail.club.id)
    setJoining(false)
    if (!ok) {
      toast(t('somethingWrong'))
      return
    }
    toast(detail.club.isMember ? t('leftClub') : t('joinedClub'))
    // Batch 2 — a club join is public activity for followers (the feed
    // RPC enforces share_activity server-side).
    if (!detail.club.isMember) {
      void logActivity(user.id, 'joined_club', null, { club_name: detail.club.name })
    }
    await load()
  }

  const onPost = async () => {
    if (!detail || !user || posting) return
    if (!message.trim()) return
    setPosting(true)
    const { discussion, error } = await postDiscussion(detail.club.id, message, t('reviewAnon'))
    setPosting(false)
    if (error || !discussion) {
      toast(t('somethingWrong'))
      return
    }
    setMessage('')
    setDetail((prev) =>
      prev ? { ...prev, discussions: [...prev.discussions, discussion] } : prev,
    )
    toast(t('messageSent'))
  }

  const onDeleteMessage = async (discussionId: string) => {
    if (!detail || deletingMsgId) return
    if (!window.confirm(t('reviewDeleteConfirm'))) return
    setDeletingMsgId(discussionId)
    const ok = await deleteDiscussion(discussionId)
    setDeletingMsgId(null)
    if (!ok) {
      toast(t('somethingWrong'))
      return
    }
    setDetail((prev) =>
      prev
        ? { ...prev, discussions: prev.discussions.filter((d) => d.id !== discussionId) }
        : prev,
    )
    toast(t('reviewDeleted'))
  }

  const onSaveBook = async () => {
    if (!detail || savingBook) return
    setSavingBook(true)
    const ok = await updateClubBook(detail.club.id, bookSlug || null)
    setSavingBook(false)
    if (!ok) {
      toast(t('somethingWrong'))
      return
    }
    toast(t('bookChanged'))
    await load()
  }

  const onDeleteClub = async () => {
    if (!detail) return
    if (!window.confirm(t('clubDeleteConfirm'))) return
    const ok = await deleteClub(detail.club.id)
    if (!ok) {
      toast(t('somethingWrong'))
      return
    }
    toast(t('clubDeleted'))
    navigate('/clubs')
  }

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  if (notFound || !detail) {
    return (
      <div>
        <EmptyState title={t('notFound')} sub={t('clubNotFound')} />
        <div className="mt-4 text-center">
          <Link to="/clubs" className="btn-primary">
            {t('clubs')}
          </Link>
        </div>
      </div>
    )
  }

  const { club, members, discussions, isCreator } = detail
  const memberCount = lang === 'bn' ? bnDigits(members.length) : String(members.length)

  return (
    <div>
      <button type="button" onClick={() => navigate('/clubs')} className="mb-4 text-sm font-semibold text-ink2 hover:text-acc">
        ← {t('back')}
      </button>

      <h1
        className={
          theme === 'minimal' || theme === 'library'
            ? 'text-2xl font-bold leading-snug text-ink'
            : 'font-serif text-2xl font-bold leading-snug text-ink'
        }
      >
        {club.name}
      </h1>
      {club.description && (
        <p className="mt-1 text-[15px] leading-relaxed text-ink2">{club.description}</p>
      )}
      <p className="mt-2 text-sm text-mut">
        {memberCount} {t('members')} · {t('createdBy')} {detail.createdByName}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {user && isSupabaseConfigured() && (
          <button
            type="button"
            onClick={() => void onJoinLeave()}
            disabled={joining}
            className={club.isMember ? 'btn-ghost' : 'btn-primary'}
          >
            {club.isMember ? t('leaveClub') : t('joinClub')}
          </button>
        )}
        {isCreator && isSupabaseConfigured() && (
          <button type="button" onClick={() => void onDeleteClub()} className="btn-ghost">
            {t('deleteClub')}
          </button>
        )}
      </div>
      {!user && isSupabaseConfigured() && (
        <p className="mt-3 text-sm text-mut">
          {t('signInToJoin')}{' '}
          <Link to="/auth" className="font-semibold text-acc underline">
            {t('signIn')}
          </Link>
        </p>
      )}
      {!isSupabaseConfigured() && (
        <p className="mt-3 text-sm text-mut">{t('clubDemoNote')}</p>
      )}

      <SectionHeader title={t('currentBook')} />
      {club.currentBookSlug && club.currentBookTitle ? (
        <Link to={`/book/${club.currentBookSlug}`} className={`${cardCls} block transition-transform hover:-translate-y-0.5`}>
          <b className="font-serif text-lg text-ink">{club.currentBookTitle}</b>
          {club.currentBookAuthor && (
            <span className="mt-0.5 block text-sm text-mut">{club.currentBookAuthor}</span>
          )}
          <span className="mt-2 inline-block text-sm font-semibold text-acc">{t('readNow')} →</span>
        </Link>
      ) : (
        <p className="text-sm text-mut">{t('clubNoBook')}</p>
      )}
      {isCreator && isSupabaseConfigured() && (
        <div className={`${cardCls} mt-3`}>
          <label className="block text-sm font-semibold text-ink2">
            {t('changeBook')}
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
          <button
            type="button"
            onClick={() => void onSaveBook()}
            disabled={savingBook}
            className="btn-primary mt-3"
          >
            {savingBook ? t('loading') : t('save')}
          </button>
        </div>
      )}

      <SectionHeader title={t('clubMembers')} />
      {members.length === 0 ? (
        <p className="text-sm text-mut">{t('noMembers')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span
              key={m.userId}
              className="rounded-full border border-line bg-glass px-3 py-1.5 text-sm font-medium text-ink"
            >
              {m.displayName}
              {m.joinedAt && (
                <span className="ml-1.5 text-xs text-mut">{formatDate(m.joinedAt)}</span>
              )}
            </span>
          ))}
        </div>
      )}

      <SectionHeader title={t('discussion')} />
      <div className="space-y-3">
        {discussions.length === 0 ? (
          <p className="text-sm text-mut">{t('noDiscussion')}</p>
        ) : (
          discussions.map((d) => (
            <div key={d.id} className={msgCls}>
              <div className="flex items-center justify-between gap-3">
                <b className="text-sm text-ink">
                  {d.userName}
                  {d.createdAt && (
                    <span className="ml-2 font-normal text-xs text-mut">
                      {formatDate(d.createdAt)}
                    </span>
                  )}
                </b>
                {(d.mine || isCreator) && isSupabaseConfigured() && (
                  <button
                    type="button"
                    onClick={() => void onDeleteMessage(d.id)}
                    disabled={deletingMsgId !== null}
                    className="text-xs font-semibold text-mut hover:text-ink"
                  >
                    {t('deleteReview')}
                  </button>
                )}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-ink2">{d.message}</p>
            </div>
          ))
        )}
      </div>

      {user && club.isMember && isSupabaseConfigured() && (
        <div className={`${cardCls} mt-4`}>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder={t('discussionPh')}
            className="input resize-y"
          />
          <button
            type="button"
            onClick={() => void onPost()}
            disabled={posting || !message.trim()}
            className="btn-primary mt-3"
          >
            {posting ? t('loading') : t('postMessage')}
          </button>
        </div>
      )}
      {user && !club.isMember && isSupabaseConfigured() && (
        <p className="mt-4 text-sm text-mut">{t('joinToDiscuss')}</p>
      )}
    </div>
  )
}
