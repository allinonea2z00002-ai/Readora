// Follows + activity feed data layer (Feature batch 2).
//
// Follow lists are public-read (migration 008); a user may only
// follow/unfollow as themself. Activity events are append-only rows
// in `activity_events` (types: 'finished' | 'rated' | 'reviewed' |
// 'joined_club' | 'badge').
//
// The feed itself goes through the SECURITY DEFINER
// `activity_feed_for()` RPC (migration 008), not a direct table read:
// profiles.share_activity is not readable for other users (the 002
// profiles policy is own-or-admin), so only the RPC can enforce "only
// from users with share_activity = true". Own events are always
// included, even when the user turned sharing off.
//
// Display names for follower/following lists go through the SECURITY
// DEFINER `public_profile_min()` RPC for the same reason — names are
// null when the profile lookup fails, and the UI should fall back to
// a generic label ("একজন পাঠক").

import { supabase, isSupabaseConfigured } from './supabase'

export type ActivityType =
  | 'finished'
  | 'rated'
  | 'reviewed'
  | 'joined_club'
  | 'badge'

export interface FollowUser {
  id: string
  displayName: string | null
}

export interface ActivityEvent {
  id: string
  user_id: string
  type: ActivityType
  book_id: string | null
  meta: Record<string, unknown>
  created_at: string
}

/** Local activity log, used only when Supabase is not configured. */
const LOCAL_ACTIVITY_KEY = 'readora_activity_v1'

function readLocalActivity(): ActivityEvent[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ACTIVITY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ActivityEvent[]) : []
  } catch {
    return []
  }
}

/**
 * Append an activity event for the signed-in user. Best-effort: a
 * failed Supabase insert still leaves the local copy, and callers
 * should never let this throw.
 */
export async function logActivity(
  userId: string | null,
  type: ActivityType,
  bookId: string | null,
  meta: Record<string, unknown> = {},
): Promise<void> {
  if (!userId) return
  const event: ActivityEvent = {
    id: `local-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    user_id: userId,
    type,
    book_id: bookId,
    meta,
    created_at: new Date().toISOString(),
  }
  const local = readLocalActivity()
  try {
    window.localStorage.setItem(
      LOCAL_ACTIVITY_KEY,
      JSON.stringify([event, ...local].slice(0, 100)),
    )
  } catch {
    /* ignore */
  }
  if (!isSupabaseConfigured()) return
  try {
    await supabase.from('activity_events').insert({
      user_id: userId,
      type,
      book_id: bookId,
      meta,
    })
  } catch {
    /* local copy already recorded */
  }
}

export async function follow(
  userId: string | null,
  targetId: string,
): Promise<boolean> {
  if (!userId || !targetId || userId === targetId) return false
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('follows').upsert(
      { follower_id: userId, following_id: targetId },
      { onConflict: 'follower_id,following_id' },
    )
    return !error
  } catch {
    return false
  }
}

export async function unfollow(
  userId: string | null,
  targetId: string,
): Promise<boolean> {
  if (!userId || !targetId) return false
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', userId)
      .eq('following_id', targetId)
    return !error
  } catch {
    return false
  }
}

export async function isFollowing(
  userId: string | null,
  targetId: string,
): Promise<boolean> {
  if (!userId || !targetId || !isSupabaseConfigured()) return false
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('follower_id', userId)
      .eq('following_id', targetId)
      .maybeSingle()
    if (error) return false
    return Boolean(data)
  } catch {
    return false
  }
}

export async function displayNameFor(userId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase.rpc('public_profile_min', {
      p_user_id: userId,
    })
    if (error || !data) return null
    const row = (Array.isArray(data) ? data[0] : data) as {
      display_name?: string | null
    } | null
    return row?.display_name ?? null
  } catch {
    return null
  }
}

async function withNames(ids: string[]): Promise<FollowUser[]> {
  const out: FollowUser[] = []
  for (const id of ids) {
    out.push({ id, displayName: await displayNameFor(id) })
  }
  return out
}

/** Users following `userId`. */
export async function listFollowers(userId: string): Promise<FollowUser[]> {
  if (!userId || !isSupabaseConfigured()) return []
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
    if (error || !data) return []
    return withNames(
      (data as unknown as Array<{ follower_id: string }>).map((r) => r.follower_id),
    )
  } catch {
    return []
  }
}

/** Users `userId` follows. */
export async function listFollowing(userId: string): Promise<FollowUser[]> {
  if (!userId || !isSupabaseConfigured()) return []
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId)
      .order('created_at', { ascending: false })
    if (error || !data) return []
    return withNames(
      (data as unknown as Array<{ following_id: string }>).map((r) => r.following_id),
    )
  } catch {
    return []
  }
}

/**
 * The activity feed: the user's own events plus events from users
 * they follow who have share_activity = true (enforced server-side
 * by the activity_feed_for RPC). Offline: only the user's own locally
 * logged events, newest first.
 */
export async function activityFeed(
  userId: string | null,
  limit = 30,
): Promise<ActivityEvent[]> {
  if (!userId) return []
  const local = readLocalActivity()
    .filter((e) => e.user_id === userId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, limit)
  if (!isSupabaseConfigured()) return local
  try {
    const { data, error } = await supabase.rpc('activity_feed_for', {
      p_user: userId,
      p_limit: limit,
    })
    if (error || !data) return local
    const remote = (data as unknown as Array<{
      id: string
      user_id: string
      type: string
      book_id: string | null
      meta: Record<string, unknown> | null
      created_at: string
    }>).map((r) => ({
      id: r.id,
      user_id: r.user_id,
      type: r.type as ActivityType,
      book_id: r.book_id ?? null,
      meta: r.meta ?? {},
      created_at: r.created_at,
    }))
    const seen = new Set(remote.map((e) => e.id))
    return [...remote, ...local.filter((e) => !seen.has(e.id))].slice(0, limit)
  } catch {
    return local
  }
}
