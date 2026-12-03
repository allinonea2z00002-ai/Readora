// Publishers data layer (Feature batch 2).
//
// Publishers are public-read (migration 008). The offline fallback is
// the two publishers seeded in supabase/seed_features2.sql, so
// publisher pages still render in demo mode — but their book lists
// are empty offline, because the offline BOOKS list carries no
// publisher link (booksByPublisher needs the DB publisher_id).

import { supabase, isSupabaseConfigured } from './supabase'
import { fetchBooks } from './catalog'
import type { Book } from '../data/books'

export interface Publisher {
  id: string
  name: string
  name_en: string | null
  description: string | null
  logo_url: string | null
  created_at: string
}

/** Offline copy of the two publishers in supabase/seed_features2.sql. */
export const OFFLINE_PUBLISHERS: Publisher[] = [
  {
    id: 'alo-prokashoni',
    name: 'আলো প্রকাশনী',
    name_en: 'Alo Prokashoni',
    description: 'শিশু ও কিশোর সাহিত্য এবং সমকালীন বাংলা উপন্যাসের প্রকাশনী।',
    logo_url: null,
    created_at: '',
  },
  {
    id: 'nodi-books',
    name: 'নদী বুকস',
    name_en: 'Nodi Books',
    description: 'স্বাধীন লেখকদের গল্প, কবিতা ও অনুবাদ প্রকাশ করে।',
    logo_url: null,
    created_at: '',
  },
]

interface PublisherRow {
  id: string
  name: string
  name_en: string | null
  description: string | null
  logo_url: string | null
  created_at: string
}

function mapRow(row: PublisherRow): Publisher {
  return {
    id: row.id,
    name: row.name ?? '',
    name_en: row.name_en ?? null,
    description: row.description ?? null,
    logo_url: row.logo_url ?? null,
    created_at: row.created_at ?? '',
  }
}

const PUBLISHER_COLUMNS = 'id, name, name_en, description, logo_url, created_at'

export async function listPublishers(): Promise<Publisher[]> {
  if (!isSupabaseConfigured()) return [...OFFLINE_PUBLISHERS]
  try {
    const { data, error } = await supabase
      .from('publishers')
      .select(PUBLISHER_COLUMNS)
      .order('name')
    if (error || !data) return []
    return (data as unknown as PublisherRow[]).map(mapRow)
  } catch {
    return []
  }
}

export async function getPublisher(
  publisherId: string,
): Promise<Publisher | null> {
  if (!publisherId) return null
  if (!isSupabaseConfigured()) {
    return OFFLINE_PUBLISHERS.find((p) => p.id === publisherId) ?? null
  }
  try {
    const { data, error } = await supabase
      .from('publishers')
      .select(PUBLISHER_COLUMNS)
      .eq('id', publisherId)
      .maybeSingle()
    if (error || !data) return null
    return mapRow(data as unknown as PublisherRow)
  } catch {
    return null
  }
}

/**
 * Books of one publisher, newest trend first. The DB query selects
 * only slugs (never file paths); the full Book records come from the
 * catalog, so covers/descriptions stay consistent with the storefront.
 * Returns [] offline — the offline BOOKS list has no publisher link.
 */
export async function booksByPublisher(publisherId: string): Promise<Book[]> {
  if (!publisherId || !isSupabaseConfigured()) return []
  try {
    const { data, error } = await supabase
      .from('books')
      .select('slug')
      .eq('publisher_id', publisherId)
      .eq('status', 'approved')
      // Trash (soft delete): trashed books never appear on the
      // publisher page (the fetchBooks() call below filters too).
      .is('deleted_at', null)
    if (error || !data) return []
    const slugs = new Set(
      (data as unknown as Array<{ slug: string }>)
        .map((r) => r.slug)
        .filter(Boolean),
    )
    if (slugs.size === 0) return []
    const books = await fetchBooks()
    return books
      .filter((b) => slugs.has(b.id))
      .sort((a, b) => b.trend - a.trend)
  } catch {
    return []
  }
}
