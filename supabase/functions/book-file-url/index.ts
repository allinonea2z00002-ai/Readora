// book-file-url — Edge Function (deploy-ready, see README §4 ধাপ ৬–৭).
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY (caller auth),
// SUPABASE_SERVICE_ROLE_KEY (server-side file lookup + signed URLs).
//
// Premium rule (A4 fix): the premium gate below counts ONLY
// `item_type = 'plan'` / `'reward'` purchases. A single-book purchase
// never counts as premium; it unlocks ONLY that exact book, via the
// owned-book fallback (`item_type = 'book'` + `book_id` = this book)
// further down — that fallback is the intended single-book unlock and
// is intentionally kept.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

interface PurchaseRow {
  valid_until: string | null
  plans: { slug: string } | null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // A1: fail fast with a clear 500 when secrets are missing, instead
    // of a misleading 401 / silent fallback to sample text.
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json({ error: 'ফাংশন সেট করা হয়নি — সিক্রেট (SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY) বসান।' }, 500)
    }

    // 1. Authenticate the caller via JWT. No anonymous file access: without
    //    a valid session there is no signed URL (the reader falls back to
    //    the built-in sample text instead).
    const authHeader = req.headers.get('Authorization') ?? ''
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()
    if (userError || !user) {
      return json({ error: 'অনুমোদন প্রয়োজন — লগইন করুন।' }, 401)
    }

    // 2. The client sends only a book id/slug — never a storage path. A
    //    client-supplied path must never be trusted or signed.
    const body = (await req.json().catch(() => ({}))) as {
      bookId?: unknown
      slug?: unknown
      kind?: unknown
    }
    const bookId =
      typeof body.bookId === 'string' && body.bookId.trim() !== ''
        ? body.bookId.trim()
        : typeof body.slug === 'string'
          ? body.slug.trim()
          : ''
    if (!bookId) {
      return json({ error: 'বই বাছুন।' }, 400)
    }

    // 3. Service-role client: looks the file path up server-side from the
    //    books table and signs the URL. It bypasses RLS, so the removal of
    //    the direct client read policy on the `book-files` bucket in
    //    002_rls.sql does not affect this function.
    const service = createClient(supabaseUrl, serviceRoleKey)

    // The client sends the book's UUID id (requestBookFileUrl(book.id)
    // in catalog.ts, and the reader opens /read/<book.id>), but older
    // callers send the slug — accept either. Slug first (the historical
    // lookup), then id; a UUID never equals a slug, so the old
    // slug-only lookup 404d every real book and the reader fell back
    // to the "no content yet" message. maybeSingle() keeps a miss as
    // a null row instead of an error; an id lookup with a non-UUID
    // value errors the same way and is also treated as a miss.
    const bookCols = 'id, slug, tier, file_path, audio_url, deleted_at'
    const { data: bySlug } = await service
      .from('books')
      .select(bookCols)
      .eq('slug', bookId)
      .maybeSingle()
    let book = bySlug as
      | {
          id: string
          slug: string
          tier: string
          file_path: string | null
          audio_url: string | null
          deleted_at?: string | null
        }
      | null
    if (!book) {
      const { data: byId } = await service
        .from('books')
        .select(bookCols)
        .eq('id', bookId)
        .maybeSingle()
      book = (byId as typeof book) ?? null
    }
    if (!book) {
      return json({ error: 'বইয়ের ফাইল পাওয়া যায়নি।', code: 'not-found' }, 404)
    }

    // Trash (soft delete): a trashed book's file — book or audio — is
    // never signed, even for a premium / owning reader. 410 Gone: the
    // book existed and was deliberately removed.
    if ((book as { deleted_at?: string | null }).deleted_at) {
      return json({ error: 'বইটি সরিয়ে ফেলা হয়েছে।' }, 410)
    }

    // Batch 2 — audio: kind 'audio' signs books.audio_url instead of
    // file_path, under the same premium gate below. The path still comes
    // only from the server-side row, never from the client.
    const kind = body.kind === 'audio' ? 'audio' : 'file'
    const storagePath =
      kind === 'audio'
        ? (book as { audio_url?: string | null }).audio_url
        : book.file_path
    if (!storagePath) {
      return json({ error: 'বইয়ের ফাইল পাওয়া যায়নি।', code: 'no-file' }, 404)
    }

    // 4. Premium gate — same completed-purchase check as verify-premium:
    //    a `completed` PLAN or REWARD purchase whose valid_until is null
    //    (lifetime) or in the future. Free books need no purchase.
    //    A4: single-book purchases (item_type = 'book') are EXCLUDED
    //    here — a ৳49 book must not unlock all premium books. The
    //    owned-book fallback below (this exact book bought on its own)
    //    is the only way a book purchase unlocks a file, and only
    //    that one book.
    if (book.tier === 'premium') {
      const { data, error } = await supabase
        .from('purchases')
        .select('valid_until, plans(slug)')
        .eq('user_id', user.id)
        .eq('status', 'completed')
        .in('item_type', ['plan', 'reward'])
        .order('valid_until', { ascending: false, nullsFirst: true })

      if (error) {
        return json({ error: 'প্রিমিয়াম যাচাই করা যায়নি।' }, 403)
      }

      const now = new Date()
      const active = ((data ?? []) as unknown as PurchaseRow[]).find(
        (p) => !p.valid_until || new Date(p.valid_until) > now,
      )
      if (!active) {
        // Family plan (Batch 2): an accepted member of an owner's
        // family plan is premium — same SECURITY DEFINER RPC the
        // client mirror uses.
        const { data: fam } = await supabase.rpc('family_premium_for', {
          p_user: user.id,
        })
        const famRow = (Array.isArray(fam) ? fam[0] : fam) as {
          plan_slug?: string
        } | null
        if (!famRow?.plan_slug) {
          // Owned-book fallback: this exact book bought on its own.
          const { data: owned, error: ownedError } = await supabase
            .from('purchases')
            .select('id')
            .eq('user_id', user.id)
            .eq('item_type', 'book')
            .eq('book_id', book.id)
            .eq('status', 'completed')
            .limit(1)
            .maybeSingle()
          if (ownedError || !owned) {
            return json({ error: 'এই বইটি পড়তে প্রিমিয়াম প্রয়োজন।' }, 403)
          }
        }
      }
    }

    // 5. Signed URL (600 seconds = 10 minutes, not 60 — a 2 MB PDF on a
    //    slow connection needs minutes to download; a 60-second URL can
    //    expire before the reader even starts fetching). The raw
    //    file_path is never returned to the client — the signed URL is
    //    all it gets.
    const { data: signed, error: signError } = await service.storage
      .from('book-files')
      .createSignedUrl(storagePath, 600)
    if (signError || !signed?.signedUrl) {
      return json({ error: 'বইয়ের ফাইল খোলা যায়নি।' }, 500)
    }

    return json({ signedUrl: signed.signedUrl, expiresIn: 600 })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
