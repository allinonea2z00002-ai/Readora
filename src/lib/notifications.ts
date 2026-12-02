// Notifications data layer — per-user inbox (Feature batch 2).
//
// Notifications are server-owned: the `notifications` table has NO
// client insert policy (migration 008), so one user can never write
// another user's inbox. Rows are written by the SECURITY DEFINER
// `notify_price_drop()` RPC (migration 008) — see notifyPriceDrop
// below — and, later, by server-side triggers. Clients only read
// their own rows and mark them read.
//
// Reads are Supabase-only when configured: notifications have no
// offline meaning (they are written server-side for other users), so
// there is no localStorage fallback — an unconfigured Supabase simply
// returns an empty inbox.

import { supabase, isSupabaseConfigured } from './supabase'

export type NotificationType = 'price_drop' | 'general'

export interface AppNotification {
  id: string
  user_id: string
  type: string
  title_bn: string
  title_en: string
  body_bn: string
  body_en: string
  book_id: string | null
  is_read: boolean
  created_at: string
}

interface NotificationRow {
  id: string
  user_id: string
  type: string
  title_bn: string | null
  title_en: string | null
  body_bn: string | null
  body_en: string | null
  book_id: string | null
  is_read: boolean | null
  created_at: string
}

function mapRow(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type ?? 'general',
    title_bn: row.title_bn ?? '',
    title_en: row.title_en ?? '',
    body_bn: row.body_bn ?? '',
    body_en: row.body_en ?? '',
    book_id: row.book_id ?? null,
    is_read: row.is_read ?? false,
    created_at: row.created_at ?? new Date().toISOString(),
  }
}

const NOTIFICATION_COLUMNS =
  'id, user_id, type, title_bn, title_en, body_bn, body_en, book_id, is_read, created_at'

/** The user's inbox, newest first. Empty when Supabase is not configured. */
export async function listNotifications(
  userId: string | null,
): Promise<AppNotification[]> {
  if (!userId || !isSupabaseConfigured()) return []
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select(NOTIFICATION_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100)
    if (error || !data) return []
    return (data as unknown as NotificationRow[]).map(mapRow)
  } catch {
    return []
  }
}

/** Number of unread notifications for the inbox badge. */
export async function unreadCount(userId: string | null): Promise<number> {
  if (!userId || !isSupabaseConfigured()) return 0
  try {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false)
    if (error) return 0
    return count ?? 0
  } catch {
    return 0
  }
}

export async function markRead(
  userId: string | null,
  notificationId: string,
): Promise<boolean> {
  if (!userId || !notificationId || !isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', userId)
    return !error
  } catch {
    return false
  }
}

export async function markAllRead(userId: string | null): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false)
    return !error
  } catch {
    return false
  }
}

/**
 * Notify wishlisted users about a price drop. Calls the SECURITY
 * DEFINER `notify_price_drop()` RPC (migration 008), which inserts
 * one 'price_drop' notification per user who wishlisted `bookId` and
 * whose target price is met (target_price null = any drop). Returns
 * the number of users notified, or 0 when there was no drop
 * (newPrice >= oldPrice), Supabase is not configured, or the call
 * failed. This is normally called by an admin flow / price-change
 * handler, not by the wishlisted users themselves.
 */
export async function notifyPriceDrop(
  bookId: string,
  oldPrice: number,
  newPrice: number,
): Promise<number> {
  if (!bookId || !isSupabaseConfigured()) return 0
  if (
    !Number.isFinite(oldPrice) ||
    !Number.isFinite(newPrice) ||
    newPrice >= oldPrice
  ) {
    return 0
  }
  try {
    const { data, error } = await supabase.rpc('notify_price_drop', {
      p_book_id: bookId,
      p_old_price: oldPrice,
      p_new_price: newPrice,
    })
    if (error) return 0
    return typeof data === 'number' ? data : 0
  } catch {
    return 0
  }
}
