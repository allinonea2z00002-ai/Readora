// Family plans data layer (Feature batch 2).
//
// A family plan is a normal plan whose slug starts with 'family-'
// (family-monthly / family-yearly / family-lifetime — seeded in
// supabase/seed_features2.sql). The owner buys it with the normal
// SSLCommerz flow (initiatePayment in src/lib/sslcommerz.ts); this
// module only manages the members.
//
// Premium for a member is decided server-side by the SECURITY DEFINER
// `family_premium_for()` RPC (migration 008): it finds an accepted
// family_members row for the user, then the owner's latest completed
// family-plan purchase that is still valid. isFamilyPremium() below
// checks both directions — the user as a member (via the RPC) and the
// user as an owner (their own family purchase).
//
// The `verify-premium` / `book-file-url` Edge Functions must NOT
// re-implement this in TypeScript: they call the same RPC as a
// fallback (see the patch description in the worker report).

import { supabase, isSupabaseConfigured } from './supabase'

export type FamilyMemberStatus = 'pending' | 'accepted'

export interface FamilyMember {
  id: string
  owner_id: string
  member_user_id: string | null
  member_email: string
  status: FamilyMemberStatus
  invited_at: string
  accepted_at: string | null
}

export interface FamilyPlanCover {
  planSlug: string
  validUntil: string | null
}

interface FamilyMemberRow {
  id: string
  owner_id: string
  member_user_id: string | null
  member_email: string
  status: string
  invited_at: string
  accepted_at: string | null
}

function mapRow(row: FamilyMemberRow): FamilyMember {
  return {
    id: row.id,
    owner_id: row.owner_id,
    member_user_id: row.member_user_id ?? null,
    member_email: row.member_email ?? '',
    status: row.status === 'accepted' ? 'accepted' : 'pending',
    invited_at: row.invited_at ?? '',
    accepted_at: row.accepted_at ?? null,
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

/**
 * Invite someone to the owner's family plan by email. Creates a
 * 'pending' row (member_user_id stays null until they accept).
 * Returns the created member row, or null on invalid input / error.
 * The owner is expected to share the invite out-of-band (the app
 * sends no email itself); the invitee accepts from their account.
 */
export async function inviteMember(
  ownerId: string | null,
  email: string,
): Promise<FamilyMember | null> {
  const clean = email.trim().toLowerCase()
  if (!ownerId || !isValidEmail(clean) || !isSupabaseConfigured()) return null
  // Family plan covers the owner + up to 3 invited members (4 total).
  const existing = await listMembers(ownerId)
  if (existing.length >= 3) return null
  try {
    const { data, error } = await supabase
      .from('family_members')
      .insert({ owner_id: ownerId, member_email: clean, status: 'pending' })
      .select('id, owner_id, member_user_id, member_email, status, invited_at, accepted_at')
      .single()
    if (error || !data) return null
    return mapRow(data as unknown as FamilyMemberRow)
  } catch {
    return null
  }
}

/**
 * Accept a pending family invite for the signed-in user. The invite
 * is matched by the email on the user's account; the update policy
 * (migration 008) matches pending rows by the JWT email claim, so
 * the member can accept before member_user_id is set. Returns true
 * when an invite was accepted.
 */
export async function acceptInvite(userId: string | null): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    const email = user?.email?.trim().toLowerCase()
    if (!email || !user || user.id !== userId) return false
    const { data, error } = await supabase
      .from('family_members')
      .update({
        member_user_id: userId,
        status: 'accepted',
        accepted_at: new Date().toISOString(),
      })
      .eq('member_email', email)
      .eq('status', 'pending')
      .select('id')
    if (error || !data || (data as unknown[]).length === 0) return false
    return true
  } catch {
    return false
  }
}

/**
 * A pending family invite addressed to this email, if any — so the
 * invitee's Dashboard can offer an "accept" button. The select policy
 * (migration 008) lets a user see pending rows addressed to their own
 * JWT email, so this works before member_user_id is set.
 */
export async function pendingInviteForEmail(
  email: string | null,
): Promise<FamilyMember | null> {
  const clean = (email ?? '').trim().toLowerCase()
  if (!clean || !isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase
      .from('family_members')
      .select('id, owner_id, member_user_id, member_email, status, invited_at, accepted_at')
      .eq('member_email', clean)
      .eq('status', 'pending')
      .order('invited_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error || !data) return null
    return mapRow(data as unknown as FamilyMemberRow)
  } catch {
    return null
  }
}

/** All members (pending + accepted) of one owner's family plan. */
export async function listMembers(ownerId: string | null): Promise<FamilyMember[]> {
  if (!ownerId || !isSupabaseConfigured()) return []
  try {
    const { data, error } = await supabase
      .from('family_members')
      .select('id, owner_id, member_user_id, member_email, status, invited_at, accepted_at')
      .eq('owner_id', ownerId)
      .order('invited_at', { ascending: true })
    if (error || !data) return []
    return (data as unknown as FamilyMemberRow[]).map(mapRow)
  } catch {
    return []
  }
}

/**
 * Remove a member from a family plan (owner-only: the row must belong
 * to ownerId). A member who wants to leave calls leaveFamily() below
 * instead.
 */
export async function removeMember(
  ownerId: string | null,
  memberId: string,
): Promise<boolean> {
  if (!ownerId || !memberId || !isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('family_members')
      .delete()
      .eq('id', memberId)
      .eq('owner_id', ownerId)
    return !error
  } catch {
    return false
  }
}

/** Leave a family plan you were accepted into (deletes your own row). */
export async function leaveFamily(userId: string | null): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('family_members')
      .delete()
      .eq('member_user_id', userId)
      .eq('status', 'accepted')
    return !error
  } catch {
    return false
  }
}

/**
 * The family plan covering this user as a MEMBER (via the
 * family_premium_for RPC), or null. The returned slug is a
 * 'family-*' plan slug and validUntil is null for lifetime plans.
 */
export async function familyPlanForMember(
  userId: string | null,
): Promise<FamilyPlanCover | null> {
  if (!userId || !isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase.rpc('family_premium_for', {
      p_user: userId,
    })
    if (error || !data) return null
    const row = (Array.isArray(data) ? data[0] : data) as {
      plan_slug?: string
      valid_until?: string | null
    } | null
    if (!row?.plan_slug) return null
    return { planSlug: row.plan_slug, validUntil: row.valid_until ?? null }
  } catch {
    return null
  }
}

/**
 * The user's OWN active family-plan purchase (as the plan owner), or
 * null. A purchase counts when it is completed, its plan slug starts
 * with 'family-', and valid_until is null (lifetime) or in the future.
 */
export async function familyPlanOwned(
  userId: string | null,
): Promise<FamilyPlanCover | null> {
  if (!userId || !isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase
      .from('purchases')
      .select('valid_until, plans(slug)')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .order('valid_until', { ascending: false, nullsFirst: true })
    if (error || !data) return null
    const now = new Date()
    const active = (data as unknown as Array<{
      valid_until: string | null
      plans: { slug?: string } | { slug?: string }[] | null
    }>).find((p) => {
      const plans = Array.isArray(p.plans) ? p.plans[0] : p.plans
      const slug = plans?.slug ?? ''
      if (!slug.startsWith('family-')) return false
      return !p.valid_until || new Date(p.valid_until) > now
    })
    if (!active) return null
    const plans = Array.isArray(active.plans) ? active.plans[0] : active.plans
    return { planSlug: plans?.slug ?? '', validUntil: active.valid_until }
  } catch {
    return null
  }
}

/**
 * Is this user covered by a family plan — either as the owner with
 * an active family-plan purchase, or as an accepted member of an
 * owner's family? (This is the client-side mirror of the server
 * check; the Edge Functions decide premium with the same RPC, so
 * this must never be the only gate for premium content.)
 */
export async function isFamilyPremium(userId: string | null): Promise<boolean> {
  if (!userId) return false
  const [asMember, asOwner] = await Promise.all([
    familyPlanForMember(userId),
    familyPlanOwned(userId),
  ])
  return Boolean(asMember ?? asOwner)
}
