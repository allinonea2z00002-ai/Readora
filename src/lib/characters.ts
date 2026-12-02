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
// This layer is read-only. Character writes are an admin/author job
// (RLS allows only is_admin() / is_author()); the AdminPage integrator
// can add insert/update/delete calls here later if needed.

import { isSupabaseConfigured, supabase } from './supabase'
import { resolveBookUuid } from './reviews'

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
