// FollowSearch — find users by display name and follow / unfollow
// (Feature batch 2, #8).
//
// Search goes through the SECURITY DEFINER `search_public_profiles`
// RPC (migration 008), which returns only id + display_name — never
// emails. Follows themselves go through src/lib/follows.ts. The
// "following" list below is the user's current follows, with an
// unfollow button each.

import { useCallback, useEffect, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  follow,
  unfollow,
  listFollowing,
  type FollowUser,
} from '../lib/follows'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'

interface FoundUser {
  id: string
  displayName: string | null
}

export default function FollowSearch() {
  const { t, toast } = useApp()
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FoundUser[]>([])
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set())
  const [followingList, setFollowingList] = useState<FollowUser[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const refreshFollowing = useCallback(async () => {
    if (!user) return
    const list = await listFollowing(user.id)
    setFollowingList(list)
    setFollowingIds(new Set(list.map((f) => f.id)))
  }, [user?.id])

  useEffect(() => {
    void refreshFollowing()
  }, [refreshFollowing])

  if (!user) return null

  const handleSearch = async () => {
    const q = query.trim()
    if (!q) return
    setSearching(true)
    try {
      if (!isSupabaseConfigured()) {
        setResults([])
        setSearched(true)
        return
      }
      const { data, error } = await supabase.rpc('search_public_profiles', {
        p_query: q,
        p_limit: 10,
      })
      if (error || !data) {
        setResults([])
      } else {
        const rows = (data as unknown as Array<{ id: string; display_name: string | null }>)
          .filter((r) => r.id !== user.id)
          .map((r) => ({ id: r.id, displayName: r.display_name }))
        setResults(rows)
      }
      setSearched(true)
    } finally {
      setSearching(false)
    }
  }

  const toggleFollow = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    try {
      const isF = followingIds.has(id)
      const ok = isF ? await unfollow(user.id, id) : await follow(user.id, id)
      if (!ok) return
      toast(t(isF ? 'unfollowDone' : 'followDone'))
      await refreshFollowing()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-mut">{t('followSub')}</p>
      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSearch()
          }}
          placeholder={t('followSearchPh')}
          className="input min-w-0 flex-1"
          aria-label={t('followSearchPh')}
        />
        <button
          type="button"
          onClick={() => void handleSearch()}
          disabled={searching || query.trim().length === 0}
          className="btn-primary flex-none disabled:opacity-50"
        >
          {searching ? t('loading') : t('inBookSearchBtn')}
        </button>
      </div>
      {!isSupabaseConfigured() && (
        <p className="text-xs text-mut">{t('demoMode')}</p>
      )}
      {searched && results.length === 0 && (
        <p className="text-sm text-mut">{t('noResults')}</p>
      )}
      {results.length > 0 && (
        <ul className="space-y-2">
          {results.map((r) => {
            const isF = followingIds.has(r.id)
            return (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-glass px-3 py-2"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-8 flex-none place-items-center rounded-full bg-acc text-sm font-bold text-white"
                  >
                    {(r.displayName ?? '?').charAt(0)}
                  </span>
                  <span className="truncate text-sm font-semibold text-ink">
                    {r.displayName ?? t('reviewAnon')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void toggleFollow(r.id)}
                  disabled={busyId === r.id}
                  className={`flex-none rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                    isF
                      ? 'border border-line bg-glass text-ink'
                      : 'bg-acc text-white'
                  }`}
                >
                  {t(isF ? 'unfollowBtn' : 'followBtn')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div>
        <h3 className="text-sm font-bold text-ink">{t('followingTitle')}</h3>
        {followingList.length === 0 ? (
          <p className="mt-1 text-sm text-mut">{t('noFollowing')}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {followingList.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-glass px-3 py-2"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-8 flex-none place-items-center rounded-full bg-acc text-sm font-bold text-white"
                  >
                    {(f.displayName ?? '?').charAt(0)}
                  </span>
                  <span className="truncate text-sm font-semibold text-ink">
                    {f.displayName ?? t('reviewAnon')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void toggleFollow(f.id)}
                  disabled={busyId === f.id}
                  className="flex-none rounded-xl border border-line bg-glass px-3 py-1.5 text-xs font-bold text-ink disabled:opacity-50"
                >
                  {t('unfollowBtn')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
