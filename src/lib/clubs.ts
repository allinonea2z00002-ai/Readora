// Book clubs data layer (Feature 4).
//
// - Supabase configured: clubs / club_members / club_discussions come
//   from the database (see supabase/migrations/005_reviews_clubs.sql).
//   Anyone can read club pages; only members can post; only the
//   creator can change the current book or delete the club (RLS).
// - Supabase NOT configured (demo / offline mode): two sample clubs are
//   shown read-only so the page is not empty. Joining, posting and
//   creating need a configured Supabase + a signed-in user, and those
//   calls return an error the UI turns into a sign-in/demo note.
//
// The app identifies books by slug (Book.id is the slug); the `clubs`
// table references books by uuid, so slugs are resolved with
// resolveBookUuid from ./reviews.

import { BOOKS } from '../data/books'
import { isSupabaseConfigured, supabase } from './supabase'
import { fetchDisplayNames, resolveBookUuid } from './reviews'

export interface ClubSummary {
  id: string
  name: string
  description: string
  currentBookId: string | null
  currentBookSlug: string | null
  currentBookTitle: string | null
  currentBookAuthor: string | null
  memberCount: number
  createdBy: string
  createdAt: string
  isMember: boolean
}

export interface ClubMember {
  userId: string
  displayName: string
  joinedAt: string
}

export interface ClubDiscussion {
  id: string
  userId: string
  userName: string
  message: string
  createdAt: string
  mine: boolean
}

export interface ClubDetail {
  club: ClubSummary
  createdByName: string
  isCreator: boolean
  members: ClubMember[]
  discussions: ClubDiscussion[]
}

/** Demo-mode sample clubs (offline fallback only, never written to the DB). */
const SAMPLE_CLUBS: ClubDetail[] = [
  {
    club: {
      id: 'demo-club-nodir-dak',
      name: 'নদীর ডাক পাঠচক্র',
      description:
        'রুবাইয়াত করিমের "নদীর ডাক" নিয়ে আলোচনা — প্রতি শুক্রবার রাত ৯টায় নতুন অধ্যায়ের গল্প।',
      currentBookId: null,
      currentBookSlug: 'nodir-dak',
      currentBookTitle: 'নদীর ডাক',
      currentBookAuthor: 'রুবাইয়াত করিম',
      memberCount: 3,
      createdBy: '',
      createdAt: '',
      isMember: false,
    },
    createdByName: 'তানিয়া রহমান',
    isCreator: false,
    members: [
      { userId: 'demo-1', displayName: 'তানিয়া রহমান', joinedAt: '' },
      { userId: 'demo-2', displayName: 'সাকিব হোসেন', joinedAt: '' },
      { userId: 'demo-3', displayName: 'মেহজাবিন চৌধুরী', joinedAt: '' },
    ],
    discussions: [
      {
        id: 'demo-msg-1',
        userId: 'demo-1',
        userName: 'তানিয়া রহমান',
        message: 'নাবিলের গ্রামে ফেরার দৃশ্যটা পড়ে চোখে পানি চলে এসেছে। তোমাদের কেমন লেগেছে?',
        createdAt: '',
        mine: false,
      },
      {
        id: 'demo-msg-2',
        userId: 'demo-2',
        userName: 'সাকিব হোসেন',
        message: 'ভাঙা নৌকার প্রতীকটা অসাধারণ — হারানো আর ফিরে পাওয়ার গল্প একসঙ্গে।',
        createdAt: '',
        mine: false,
      },
    ],
  },
  {
    club: {
      id: 'demo-club-silent-orbit',
      name: 'Silent Orbit Readers',
      description:
        'Sci-fi lovers discussing "Silent Orbit" — spoilers welcome, theories encouraged.',
      currentBookId: null,
      currentBookSlug: 'silent-orbit',
      currentBookTitle: 'Silent Orbit',
      currentBookAuthor: 'David Chen',
      memberCount: 2,
      createdBy: '',
      createdAt: '',
      isMember: false,
    },
    createdByName: 'Amelia R.',
    isCreator: false,
    members: [
      { userId: 'demo-4', displayName: 'Amelia R.', joinedAt: '' },
      { userId: 'demo-5', displayName: 'Jonas K.', joinedAt: '' },
    ],
    discussions: [],
  },
]

interface ClubRow {
  id: string
  name: string
  description: string
  current_book_id: string | null
  created_by: string
  created_at: string
}

interface MemberRow {
  club_id: string
  user_id: string
  joined_at: string
  profiles: { display_name: string | null } | { display_name: string | null }[] | null
}

interface DiscussionRow {
  id: string
  club_id: string
  user_id: string
  message: string
  created_at: string
  profiles: { display_name: string | null } | { display_name: string | null }[] | null
}

interface BookMini {
  id: string
  slug: string
  title: string
  author: string
}

function profileName(
  value: { display_name: string | null } | { display_name: string | null }[] | null,
): string {
  const p = Array.isArray(value) ? value[0] : value
  return p?.display_name?.trim() || ''
}

async function currentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

/** uuid -> { slug, title, author } for every book, used to show club books. */
async function fetchBookMap(): Promise<Map<string, BookMini>> {
  const map = new Map<string, BookMini>()
  if (!isSupabaseConfigured()) {
    for (const b of BOOKS) {
      map.set(b.id, { id: b.id, slug: b.id, title: b.title, author: b.author })
    }
    return map
  }
  const { data, error } = await supabase
    .from('books')
    .select('id, slug, title, author')
    // Trash (soft delete): trashed books never appear as club books.
    .is('deleted_at', null)
  if (error) {
    console.error('clubs: failed to load book map', error.message)
    return map
  }
  for (const row of (data ?? []) as unknown as BookMini[]) {
    map.set(row.id, row)
  }
  return map
}

function toSummary(
  row: ClubRow,
  bookMap: Map<string, BookMini>,
  memberCount: number,
  isMember: boolean,
): ClubSummary {
  const book = row.current_book_id ? bookMap.get(row.current_book_id) : undefined
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    currentBookId: row.current_book_id,
    currentBookSlug: book?.slug ?? null,
    currentBookTitle: book?.title ?? null,
    currentBookAuthor: book?.author ?? null,
    memberCount,
    createdBy: row.created_by,
    createdAt: row.created_at,
    isMember,
  }
}

/** All clubs, newest first, with member counts and current-book titles. */
export async function fetchClubs(anonName: string): Promise<ClubSummary[]> {
  void anonName
  if (!isSupabaseConfigured()) {
    return SAMPLE_CLUBS.map((c) => c.club)
  }
  const myId = await currentUserId()
  const [clubsRes, membersRes, bookMap] = await Promise.all([
    supabase.from('clubs').select('id, name, description, current_book_id, created_by, created_at').order('created_at', { ascending: false }),
    supabase.from('club_members').select('club_id, user_id'),
    fetchBookMap(),
  ])
  if (clubsRes.error) {
    console.error('clubs: failed to load clubs', clubsRes.error.message)
    return []
  }
  const memberships = ((membersRes.data ?? []) as { club_id: string; user_id: string }[])
  const counts = new Map<string, number>()
  const mine = new Set<string>()
  for (const m of memberships) {
    counts.set(m.club_id, (counts.get(m.club_id) ?? 0) + 1)
    if (myId && m.user_id === myId) mine.add(m.club_id)
  }
  return ((clubsRes.data ?? []) as unknown as ClubRow[]).map((row) =>
    toSummary(row, bookMap, counts.get(row.id) ?? 0, mine.has(row.id)),
  )
}

/** One club with its members and discussion thread (oldest message first). */
export async function fetchClub(
  clubId: string,
  anonName: string,
): Promise<ClubDetail | null> {
  if (!isSupabaseConfigured()) {
    return SAMPLE_CLUBS.find((c) => c.club.id === clubId) ?? null
  }
  const myId = await currentUserId()
  const [clubRes, membersRes, discussionsRes, bookMap] = await Promise.all([
    supabase
      .from('clubs')
      .select('id, name, description, current_book_id, created_by, created_at')
      .eq('id', clubId)
      .maybeSingle(),
    supabase
      .from('club_members')
      .select('club_id, user_id, joined_at, profiles(display_name)')
      .eq('club_id', clubId)
      .order('joined_at', { ascending: true }),
    supabase
      .from('club_discussions')
      .select('id, club_id, user_id, message, created_at, profiles(display_name)')
      .eq('club_id', clubId)
      .order('created_at', { ascending: true }),
    fetchBookMap(),
  ])
  if (clubRes.error || !clubRes.data) {
    if (clubRes.error) console.error('clubs: failed to load club', clubId, clubRes.error.message)
    return null
  }
  const row = clubRes.data as unknown as ClubRow
  // Names the profiles join could not see (profiles select is
  // own-or-admin, so other members/discussers came back "অজানা" —
  // audit B8) are filled in via the public_profile_min() RPC.
  const memberRows = (membersRes.data ?? []) as unknown as MemberRow[]
  const discussionRows = (discussionsRes.data ?? []) as unknown as DiscussionRow[]
  const unknownIds = [
    ...memberRows.filter((m) => !profileName(m.profiles)).map((m) => m.user_id),
    ...discussionRows.filter((d) => !profileName(d.profiles)).map((d) => d.user_id),
  ]
  const rpcNames = await fetchDisplayNames(unknownIds)
  const members = memberRows.map((m) => ({
    userId: m.user_id,
    displayName: profileName(m.profiles) || rpcNames.get(m.user_id) || anonName,
    joinedAt: m.joined_at,
  }))
  const discussions = discussionRows.map((d) => ({
    id: d.id,
    userId: d.user_id,
    userName: profileName(d.profiles) || rpcNames.get(d.user_id) || anonName,
    message: d.message,
    createdAt: d.created_at,
    mine: myId !== null && d.user_id === myId,
  }))
  const isMember = myId !== null && members.some((m) => m.userId === myId)
  const creator = members.find((m) => m.userId === row.created_by)
  return {
    club: toSummary(row, bookMap, members.length, isMember),
    createdByName: creator?.displayName ?? anonName,
    isCreator: myId !== null && row.created_by === myId,
    members,
    discussions,
  }
}

/**
 * Create a club. The creator is automatically added as its first member.
 * Returns the new club id, or null + an error code on failure.
 */
export async function createClub(
  name: string,
  description: string,
  currentBookSlug: string | null,
): Promise<{ id: string | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { id: null, error: 'not-configured' }
  const myId = await currentUserId()
  if (!myId) return { id: null, error: 'not-signed-in' }
  const currentBookId = currentBookSlug ? await resolveBookUuid(currentBookSlug) : null
  const { data, error } = await supabase
    .from('clubs')
    .insert({
      name: name.trim(),
      description: description.trim(),
      current_book_id: currentBookId,
      created_by: myId,
    })
    .select('id')
    .single()
  if (error || !data) {
    console.error('clubs: failed to create club', error?.message)
    return { id: null, error: 'save-failed' }
  }
  const clubId = (data as { id: string }).id
  // Creator joins automatically; a failure here is non-fatal (they can join manually).
  const { error: joinError } = await supabase
    .from('club_members')
    .insert({ club_id: clubId, user_id: myId })
  if (joinError) console.error('clubs: creator auto-join failed', joinError.message)
  return { id: clubId, error: null }
}

/** Join a club (inserts the signed-in user's own membership row). */
export async function joinClub(clubId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  const myId = await currentUserId()
  if (!myId) return false
  const { error } = await supabase
    .from('club_members')
    .insert({ club_id: clubId, user_id: myId })
  if (error) {
    console.error('clubs: failed to join club', error.message)
    return false
  }
  return true
}

/** Leave a club (deletes the signed-in user's own membership row). */
export async function leaveClub(clubId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  const myId = await currentUserId()
  if (!myId) return false
  const { error } = await supabase
    .from('club_members')
    .delete()
    .eq('club_id', clubId)
    .eq('user_id', myId)
  if (error) {
    console.error('clubs: failed to leave club', error.message)
    return false
  }
  return true
}

/** Post a message to a club's discussion (members only — enforced by RLS). */
export async function postDiscussion(
  clubId: string,
  message: string,
  anonName: string,
): Promise<{ discussion: ClubDiscussion | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { discussion: null, error: 'not-configured' }
  const myId = await currentUserId()
  if (!myId) return { discussion: null, error: 'not-signed-in' }
  const { data, error } = await supabase
    .from('club_discussions')
    .insert({ club_id: clubId, user_id: myId, message: message.trim() })
    .select('id, club_id, user_id, message, created_at, profiles(display_name)')
    .single()
  if (error || !data) {
    console.error('clubs: failed to post discussion', error?.message)
    return { discussion: null, error: 'save-failed' }
  }
  const row = data as unknown as DiscussionRow
  // The poster's own row usually resolves via the profiles join; fall
  // back to the RPC (audit B8) so the new message never shows "অজানা".
  const rpcNames = profileName(row.profiles)
    ? undefined
    : await fetchDisplayNames([row.user_id])
  return {
    discussion: {
      id: row.id,
      userId: row.user_id,
      userName: profileName(row.profiles) || rpcNames?.get(row.user_id) || anonName,
      message: row.message,
      createdAt: row.created_at,
      mine: true,
    },
    error: null,
  }
}

/** Delete one discussion message (author or club creator — enforced by RLS). */
export async function deleteDiscussion(discussionId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !discussionId) return false
  const { error } = await supabase
    .from('club_discussions')
    .delete()
    .eq('id', discussionId)
  if (error) {
    console.error('clubs: failed to delete discussion', error.message)
    return false
  }
  return true
}

/** Change a club's current book (creator only — enforced by RLS). */
export async function updateClubBook(
  clubId: string,
  bookSlug: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  const currentBookId = bookSlug ? await resolveBookUuid(bookSlug) : null
  const { error } = await supabase
    .from('clubs')
    .update({ current_book_id: currentBookId })
    .eq('id', clubId)
  if (error) {
    console.error('clubs: failed to update current book', error.message)
    return false
  }
  return true
}

/** Delete a club (creator or admin — enforced by RLS). */
export async function deleteClub(clubId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !clubId) return false
  const { error } = await supabase.from('clubs').delete().eq('id', clubId)
  if (error) {
    console.error('clubs: failed to delete club', error.message)
    return false
  }
  return true
}
