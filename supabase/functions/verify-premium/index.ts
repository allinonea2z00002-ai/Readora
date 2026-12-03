// verify-premium — Edge Function (deploy-ready, see README §4 ধাপ ৬–৭).
//
// Required secrets (Supabase Dashboard → Edge Functions → Secrets, or
// `supabase secrets set`): SUPABASE_URL, SUPABASE_ANON_KEY.
// (Supabase also auto-provides both on deploy; setting them explicitly is
// the documented path — without them auth fails. See README for deploy.)
//
// Premium rule (A4 fix): ONLY `item_type = 'plan'` or `'reward'`
// purchases count as premium. A completed single-book purchase
// (`item_type = 'book'`, valid_until null = permanent ownership) must
// NEVER unlock premium — it unlocks only that one book, via the
// owned-book check in book-file-url. Family-plan members are covered
// by the family_premium_for() RPC fallback below.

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
    // A1: fail fast with a clear 500 when the function was deployed
    // without its secrets, instead of a misleading 401 from auth.
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    if (!supabaseUrl || !anonKey) {
      return json(
        { premium: false, plan: null, validUntil: null, error: 'Function not configured: SUPABASE_URL / SUPABASE_ANON_KEY secret missing.' },
        500,
      )
    }
    const authHeader = req.headers.get('Authorization') ?? ''
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()
    if (userError || !user) {
      return json({ premium: false, plan: null, validUntil: null }, 401)
    }

    // A4: only plan / reward purchases are premium. Single-book
    // purchases (item_type = 'book') are excluded here — a ৳49 book
    // must not unlock all premium books. (The book itself is unlocked
    // separately by book-file-url's owned-book check.)
    const { data, error } = await supabase
      .from('purchases')
      .select('valid_until, plans(slug)')
      .eq('user_id', user.id)
      .eq('status', 'completed')
      .in('item_type', ['plan', 'reward'])
      .order('valid_until', { ascending: false, nullsFirst: true })

    if (error) {
      return json({ premium: false, plan: null, validUntil: null })
    }

    const now = new Date()
    const active = ((data ?? []) as unknown as PurchaseRow[]).find(
      (p) => !p.valid_until || new Date(p.valid_until) > now,
    )

    if (!active) {
      // Family plan (Batch 2): the user may be covered as an accepted
      // member of an owner's family plan — same server-side RPC the
      // client mirror (isFamilyPremium) uses.
      const { data: fam } = await supabase.rpc('family_premium_for', {
        p_user: user.id,
      })
      const famRow = (Array.isArray(fam) ? fam[0] : fam) as {
        plan_slug?: string
        valid_until?: string | null
      } | null
      if (famRow?.plan_slug) {
        return json({
          premium: true,
          plan: famRow.plan_slug,
          validUntil: famRow.valid_until ?? null,
        })
      }
      return json({ premium: false, plan: null, validUntil: null })
    }

    return json({
      premium: true,
      plan: active.plans?.slug ?? null,
      validUntil: active.valid_until,
    })
  } catch (e) {
    return json(
      { premium: false, plan: null, validUntil: null, error: String(e) },
      500,
    )
  }
})
