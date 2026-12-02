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
    // 1. Authenticate the caller via JWT. No anonymous file access: without
    //    a valid session there is no signed URL (the reader falls back to
    //    the built-in sample text instead).
    const authHeader = req.headers.get('Authorization') ?? ''
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } },
    )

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
    const service = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: book, error: bookError } = await service
      .from('books')
      .select('id, slug, tier, file_path, audio_url')
      .eq('slug', bookId)
      .single()
    if (bookError || !book) {
      return json({ error: 'বইয়ের ফাইল পাওয়া যায়নি।' }, 404)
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
      return json({ error: 'বইয়ের ফাইল পাওয়া যায়নি।' }, 404)
    }

    // 4. Premium gate — same completed-purchase check as verify-premium:
    //    a `completed` purchase whose valid_until is null (lifetime) or in
    //    the future. Free books need no purchase. A completed single-book
    //    purchase (item_type = 'book', book_id = this book) also unlocks
    //    the file, even without Premium (Feature 7).
    if (book.tier === 'premium') {
      const { data, error } = await supabase
        .from('purchases')
        .select('valid_until, plans(slug)')
        .eq('user_id', user.id)
        .eq('status', 'completed')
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

    // 5. Short-lived signed URL (60 seconds). The raw file_path is never
    //    returned to the client — the signed URL is all it gets.
    const { data: signed, error: signError } = await service.storage
      .from('book-files')
      .createSignedUrl(storagePath, 60)
    if (signError || !signed?.signedUrl) {
      return json({ error: 'বইয়ের ফাইল খোলা যায়নি।' }, 500)
    }

    return json({ signedUrl: signed.signedUrl, expiresIn: 60 })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
