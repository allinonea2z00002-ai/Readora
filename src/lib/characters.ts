// Characters data layer — চরিত্রের পরিচিতি (Feature: characters).
//
// - Supabase configured: characters come from the `characters` table
//   (see supabase/migrations/012_characters.sql). The app identifies
//   books by slug (Book.id is the slug); the table references books by
//   uuid, so the slug is resolved to the uuid with one cheap lookup —
//   the same pattern as reviews.ts (resolveBookUuid is reused here).
// - Supabase NOT configured (demo / offline mode): returns [] — there
//   is no offline sample pool for characters, so the section simply
//   stays hidden instead of showing stale data.
// - On a DB error: returns [] (no silent fallback, which would hide
//   DB state — same rule as catalog.ts / reviews.ts).
//
// This layer is read-only for fetching. Character writes are an
// admin/author job (RLS allows only is_admin() / is_author());
// insertCharacters() below is the write path the AdminPage auto
// feature uses — the admin reviews the auto-found candidates first,
// then confirms, and only then are they upserted.

import { isSupabaseConfigured, supabase } from './supabase'
import { resolveBookUuid } from './reviews'
import type { AutoCharacterCandidate } from './characterAuto'

export type CharacterRole = 'প্রধান' | 'সহায়ক'

export interface Character {
  id: string
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  role: CharacterRole
  sortOrder: number
}

interface CharacterRow {
  id: string
  name: string
  name_en: string | null
  description: string | null
  description_en: string | null
  role: string | null
  sort_order: number | null
}

const CHARACTER_COLUMNS =
  'id, name, name_en, description, description_en, role, sort_order'

function asRole(value: string | null): CharacterRole {
  return value === 'প্রধান' ? 'প্রধান' : 'সহায়ক'
}

function mapRow(row: CharacterRow): Character {
  return {
    id: row.id,
    name: row.name ?? '',
    nameEn: row.name_en ?? row.name ?? '',
    description: row.description ?? '',
    descriptionEn: row.description_en ?? row.description ?? '',
    role: asRole(row.role),
    sortOrder: row.sort_order ?? 0,
  }
}

/**
 * Characters for a book, in sort_order. `bookSlug` is the app's Book.id
 * (the slug, e.g. "nodir-dak"). Returns [] when Supabase is not
 * configured, the book has no characters, or the query fails.
 */
export async function fetchCharacters(bookSlug: string): Promise<Character[]> {
  if (!bookSlug || !isSupabaseConfigured()) return []
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return []
  const { data, error } = await supabase
    .from('characters')
    .select(CHARACTER_COLUMNS)
    .eq('book_id', bookUuid)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (error) {
    console.error('characters: failed to load characters', bookSlug, error.message)
    return []
  }
  return ((data ?? []) as unknown as CharacterRow[]).map(mapRow)
}

export interface InsertCharactersResult {
  ok: boolean
  inserted: number
  error?: string
}

/**
 * Insert (or update, on the UNIQUE (book_id, name) constraint) the
 * admin-reviewed auto character candidates for a book. Returns an
 * error string instead of throwing, so the AdminPage can show it.
 */
export async function insertCharacters(
  bookSlug: string,
  candidates: AutoCharacterCandidate[],
): Promise<InsertCharactersResult> {
  if (!bookSlug || candidates.length === 0) {
    return { ok: false, inserted: 0, error: 'কোনো চরিত্র পাওয়া যায়নি।' }
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, inserted: 0, error: 'Supabase যুক্ত করা হয়নি।' }
  }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) {
    return { ok: false, inserted: 0, error: 'বইটি Supabase-এ পাওয়া যায়নি।' }
  }
  const rows = candidates.map((c) => ({
    book_id: bookUuid,
    name: c.name,
    name_en: c.nameEn || null,
    description: c.description,
    description_en: c.descriptionEn,
    role: c.role,
    sort_order: c.sortOrder,
  }))
  const { error } = await supabase
    .from('characters')
    .upsert(rows, { onConflict: 'book_id,name' })
  if (error) {
    console.error('characters: failed to save characters', bookSlug, error.message)
    return { ok: false, inserted: 0, error: error.message }
  }
  return { ok: true, inserted: rows.length }
}
