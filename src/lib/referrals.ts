// src/lib/referrals.ts — Feature 6: Referral (বন্ধুদের আমন্ত্রণ)
//
// Flow:
//   1. Every user has a short code ('RD-' + 8 hex chars, stored on
//      profiles.referral_code by migration 007 — derived deterministically
//      from their user id). Dashboard shows the code + invite link
//      /auth?ref=CODE.
//   2. A visitor opens /auth?ref=CODE. AuthPage stashes the code in
//      localStorage (it must survive the email-confirmation round trip
//      and the Google OAuth redirect) and, once the new user has a
//      session, records one `referrals` row (status 'pending').
//   3. Reward: when that referred friend buys their FIRST premium plan,
//      the sslcommerz-webhook flips the row to 'rewarded' and inserts a
//      completed 'reward' purchase row for the referrer with valid_until
//      = referrer's premium expiry + 7 days. verify-premium already
//      treats any completed purchase with a future valid_until as
//      premium, so the reward extends premium with no other change.
//
// Security notes (do not weaken):
// - The code -> referrer lookup goes through the SECURITY DEFINER rpc
//   `referral_code_owner` (007): an anonymous visitor cannot read the
//   profiles table (own-or-admin select), the rpc returns only a uuid.
// - The insert RLS policy on `referrals` (007) checks the code really
//   belongs to the named referrer, so a client cannot credit an
//   arbitrary user. Self-referral is rejected here and by the table
//   check constraint. One row per referred user (partial unique index).
// - No `createSignedUrl`, no `file_path` anywhere in this file.

import { supabase, isSupabaseConfigured } from './supabase'

/** Days of free premium the referrer earns per rewarded referral. */
export const REFERRAL_REWARD_DAYS = 7

/** Invite-code prefix — codes look like `RD-1A2B3C4D`. */
export const REFERRAL_CODE_PREFIX = 'RD-'

/** localStorage key for a referral code awaiting a signed-in user. */
const PENDING_REF_KEY = 'readora_pending_ref'

export function isValidReferralCode(code: string): boolean {
  return /^RD-[0-9A-F]{8}$/i.test(code.trim())
}

export function normalizeReferralCode(code: string): string {
  return code.trim().toUpperCase()
}

/** Stash a referral code until the new user has a session. Best-effort. */
export function savePendingReferralCode(code: string): void {
  if (!isValidReferralCode(code)) return
  try {
    window.localStorage.setItem(PENDING_REF_KEY, normalizeReferralCode(code))
  } catch {
    // Storage unavailable (private mode, etc.) — referral is lost, the
    // signup itself is unaffected.
  }
}

export function getPendingReferralCode(): string | null {
  try {
    const v = window.localStorage.getItem(PENDING_REF_KEY)
    return v && isValidReferralCode(v) ? normalizeReferralCode(v) : null
  } catch {
    return null
  }
}

export function clearPendingReferralCode(): void {
  try {
    window.localStorage.removeItem(PENDING_REF_KEY)
  } catch {
    // Ignore.
  }
}

/** Full invite link for a code, e.g. https://readora.app/auth?ref=RD-XXXX. */
export function inviteLinkFor(code: string): string {
  return `${window.location.origin}/auth?ref=${encodeURIComponent(normalizeReferralCode(code))}`
}

export interface ReferralStats {
  /** Friends who signed up with this user's link. */
  joined: number
  /** Referrals already rewarded with 7 days of premium. */
  rewarded: number
}

/** The signed-in user's own referral code (null in demo mode). */
export async function fetchReferralCode(userId: string): Promise<string | null> {
  if (!userId || !isSupabaseConfigured()) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('referral_code')
    .eq('id', userId)
    .maybeSingle()
  if (error || !data) return null
  const code = (data as { referral_code?: string | null }).referral_code
  return typeof code === 'string' && code !== '' ? code : null
}

export async function fetchReferralStats(userId: string): Promise<ReferralStats> {
  if (!userId || !isSupabaseConfigured()) return { joined: 0, rewarded: 0 }
  const { data, error } = await supabase
    .from('referrals')
    .select('status')
    .eq('referrer_id', userId)
  if (error || !data) return { joined: 0, rewarded: 0 }
  const rows = data as Array<{ status: string }>
  return {
    joined: rows.length,
    rewarded: rows.filter((r) => r.status === 'rewarded').length,
  }
}

/**
 * Record a referral: resolve the invite code to its referrer (server-side
 * rpc) and insert the pending row linking referrer + new user. Returns
 * ok:false for an unknown code, a self-referral, or a user who already
 * has a referral row — none of these should block the signup.
 */
export async function recordReferral(
  code: string,
  referredUserId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isValidReferralCode(code) || !referredUserId || !isSupabaseConfigured()) {
    return { ok: false, error: 'invalid' }
  }
  const normalized = normalizeReferralCode(code)
  const { data: referrerId, error: rpcError } = await supabase.rpc(
    'referral_code_owner',
    { p_code: normalized },
  )
  if (rpcError || typeof referrerId !== 'string' || referrerId === '') {
    return { ok: false, error: 'unknown-code' }
  }
  if (referrerId === referredUserId) return { ok: false, error: 'self' }
  const { error } = await supabase.from('referrals').insert({
    referrer_id: referrerId,
    referred_user_id: referredUserId,
    code: normalized,
    status: 'pending',
  })
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

/**
 * Record the stashed invite code (if any) for a freshly signed-in user,
 * then clear it either way so a bad or duplicate code is not retried
 * forever. Returns true when a referral row was actually created.
 */
export async function maybeRecordPendingReferral(userId: string): Promise<boolean> {
  const code = getPendingReferralCode()
  if (!code || !userId) return false
  const res = await recordReferral(code, userId)
  clearPendingReferralCode()
  return res.ok
}
