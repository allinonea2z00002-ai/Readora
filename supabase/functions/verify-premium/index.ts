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
      return json({ premium: false, plan: null, validUntil: null }, 401)
    }

    const { data, error } = await supabase
      .from('purchases')
      .select('valid_until, plans(slug)')
      .eq('user_id', user.id)
      .eq('status', 'completed')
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
