// FamilySection — family plan management on the Dashboard (Feature batch 2, #5).
//
// Three states, all from src/lib/family.ts:
//   - Owner of an active family plan: member list + invite by email
//     (owner + up to 3 invited members = 4 total, enforced in
//     inviteMember()).
//   - Accepted member of someone else's family: the covering plan +
//     a leave button.
//   - Pending invite addressed to the user's email: an accept button.
// Anyone else sees the "buy a family plan" note + a Premium link.
// The plan itself is bought with the normal SSLCommerz flow; this
// section only manages the members.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { PLANS } from '../data/books'
import {
  inviteMember,
  acceptInvite,
  listMembers,
  removeMember,
  leaveFamily,
  familyPlanForMember,
  familyPlanOwned,
  pendingInviteForEmail,
  type FamilyMember,
  type FamilyPlanCover,
} from '../lib/family'

function planName(slug: string, lang: 'bn' | 'en'): string {
  const p = PLANS.find((x) => x.id === slug)
  return p ? (lang === 'bn' ? p.nameBn : p.nameEn) : slug
}

export default function FamilySection() {
  const { t, lang, toast } = useApp()
  const { user } = useAuth()
  const [owned, setOwned] = useState<FamilyPlanCover | null>(null)
  const [memberCover, setMemberCover] = useState<FamilyPlanCover | null>(null)
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [pending, setPending] = useState<FamilyMember | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!user) return
    const [own, asMember, invite] = await Promise.all([
      familyPlanOwned(user.id),
      familyPlanForMember(user.id),
      pendingInviteForEmail(user.email ?? null),
    ])
    setOwned(own)
    setMemberCover(asMember)
    setPending(invite)
    setMembers(own ? await listMembers(user.id) : [])
  }, [user?.id, user?.email])

  useEffect(() => {
    if (!user) {
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    void refresh().finally(() => {
      if (alive) setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [user, refresh])

  if (!user) return null

  const handleInvite = async () => {
    if (!owned) return
    if (members.length >= 3) {
      toast(t('famMax'))
      return
    }
    setBusy(true)
    try {
      const created = await inviteMember(user.id, email)
      if (!created) {
        toast(t('famInviteFail'))
        return
      }
      setEmail('')
      setMembers(await listMembers(user.id))
      toast(t('famInvited'))
    } finally {
      setBusy(false)
    }
  }

  const handleAccept = async () => {
    setBusy(true)
    try {
      const ok = await acceptInvite(user.id)
      if (ok) {
        toast(t('famAcceptedToast'))
        await refresh()
      } else {
        toast(t('famInviteFail'))
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (id: string) => {
    const ok = await removeMember(user.id, id)
    if (ok) {
      setMembers((prev) => prev.filter((m) => m.id !== id))
      toast(t('famRemoved'))
    }
  }

  const handleLeave = async () => {
    const ok = await leaveFamily(user.id)
    if (ok) {
      toast(t('famLeft'))
      await refresh()
    }
  }

  if (loading) {
    return <p className="py-6 text-center text-sm text-mut">{t('loading')}</p>
  }

  const validLabel = (validUntil: string | null) =>
    validUntil
      ? new Date(validUntil).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : ''

  return (
    <div className="space-y-4">
      {pending && !memberCover && (
        <div className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-ink">{t('famInviteAccept')}</p>
            <p className="text-xs text-mut">{pending.member_email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleAccept()}
            disabled={busy}
            className="btn-primary flex-none disabled:opacity-50"
          >
            {t('famInviteAccept')}
          </button>
        </div>
      )}

      {owned ? (
        <div>
          <p className="text-sm text-mut">
            {planName(owned.planSlug, lang)}
            {owned.validUntil ? ` · ${validLabel(owned.validUntil)}` : ''}
            {` · ${t('famOwner')}`}
          </p>
          <h3 className="mt-3 text-sm font-bold text-ink">{t('famMembers')}</h3>
          {members.length === 0 ? (
            <p className="mt-1 text-sm text-mut">{t('famMax')}</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-glass px-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">
                      {m.member_email}
                    </span>
                    <span className="text-xs text-mut">
                      {m.status === 'accepted' ? t('famAccepted') : t('pending')}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRemove(m.id)}
                    className="flex-none text-xs font-semibold text-red-600 hover:underline"
                  >
                    {t('famRemove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold text-mut">
              {t('famInvite')}
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleInvite()
                }}
                placeholder={t('famEmailPh')}
                className="input min-w-0 flex-1"
                aria-label={t('famEmailPh')}
                disabled={busy || members.length >= 3}
              />
              <button
                type="button"
                onClick={() => void handleInvite()}
                disabled={busy || members.length >= 3}
                className="btn-gold flex-none disabled:opacity-50"
              >
                {t('famInviteBtn')}
              </button>
            </div>
            {members.length >= 3 && (
              <p className="mt-1 text-xs text-mut">{t('famMax')}</p>
            )}
          </div>
        </div>
      ) : memberCover ? (
        <div className="card p-4">
          <p className="text-sm font-bold text-ink">{t('famYouAreMember')}</p>
          <p className="mt-1 text-sm text-mut">
            {planName(memberCover.planSlug, lang)}
            {memberCover.validUntil ? ` · ${validLabel(memberCover.validUntil)}` : ''}
          </p>
          <button
            type="button"
            onClick={() => void handleLeave()}
            className="btn-ghost mt-3 !px-3 !py-1.5 text-xs"
          >
            {t('famLeave')}
          </button>
        </div>
      ) : (
        <div className="card p-4">
          <p className="text-sm text-mut">{t('famNoPlan')}</p>
          <Link
            to="/premium"
            className="mt-2 inline-block text-sm font-semibold text-acc hover:underline"
          >
            {t('famTitle')} →
          </Link>
        </div>
      )}
    </div>
  )
}
