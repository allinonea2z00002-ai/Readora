// sslcommerz-init — Edge Function (deploy-ready, see README §4 ধাপ ৬–৭).
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY,
// SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASS, SSLCOMMERZ_DEMO
// ('true' = sandbox; 'false' = live — live also needs
// SSLCOMMERZ_BASE_URL). Optional: VITE_SITE_URL (redirect base;
// falls back to the request origin). Legacy SSLCZ_STORE_ID /
// SSLCZ_STORE_PASSWD / SSLCOMMERZ_SANDBOX names still work as fallback.
//
// NOTE: payment stays OFF by user decision — this function is only
// deploy-ready for when selling is enabled later; nothing here turns
// payment on in the app.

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

/** SSLCommerz sandbox gateway host — the default when demo/sandbox mode is on. */
const SSLCOMMERZ_SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com'

/**
 * Server-side demo flag: `SSLCOMMERZ_DEMO` wins when set, otherwise the
 * legacy `SSLCOMMERZ_SANDBOX` is used; unset means sandbox (`'true'`).
 * `'false'` / `'0'` / `'no'` = live mode. This — not any client-side flag —
 * decides which gateway the payment actually goes through.
 */
function isDemoMode(): boolean {
  const raw = (
    Deno.env.get('SSLCOMMERZ_DEMO') ?? Deno.env.get('SSLCOMMERZ_SANDBOX') ?? 'true'
  ).trim().toLowerCase()
  return raw !== 'false' && raw !== '0' && raw !== 'no'
}

/**
 * Live gateway base URL — must come from the `SSLCOMMERZ_BASE_URL` secret.
 * It is never hardcoded: live credentials must never silently point at a
 * baked-in host. Returns `null` in live mode when the secret is missing.
 */
function gatewayBaseUrl(): string | null {
  if (isDemoMode()) return SSLCOMMERZ_SANDBOX_BASE_URL
  const live = (Deno.env.get('SSLCOMMERZ_BASE_URL') ?? '').trim().replace(/\/+$/, '')
  return live === '' ? null : live
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    if (!supabaseUrl || !anonKey) {
      return json({ error: 'পেমেন্ট সেট করা হয়নি — SUPABASE_URL / SUPABASE_ANON_KEY secret বসান।' }, 500)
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
      return json({ error: 'অনুমোদন প্রয়োজন — লগইন করুন।' }, 401)
    }

    const body = (await req.json().catch(() => ({}))) as {
      planId?: string
      item_type?: string
      book_id?: string
    }

    const tranId = `RD${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`

    // What is being bought: a premium plan (existing flow) or a single
    // book (Feature 7). The amount always comes from the server-side
    // record — never from the client — so a tampered request cannot buy
    // a cheaper item than the pending purchase records.
    let amountBdt: number
    let productName: string
    let productCategory: string
    let redirectPath: string
    let purchaseInsert: Record<string, unknown>

    if (body.item_type === 'book') {
      const bookSlug = typeof body.book_id === 'string' ? body.book_id.trim() : ''
      if (!bookSlug) {
        return json({ error: 'বই বাছুন।' }, 400)
      }
      const { data: book, error: bookError } = await supabase
        .from('books')
        .select('id, slug, title, tier, price_bdt, status')
        .eq('slug', bookSlug)
        .single()
      if (bookError || !book) {
        return json({ error: 'বই পাওয়া যায়নি।' }, 400)
      }
      if (book.status && book.status !== 'approved') {
        return json({ error: 'বইটি এখনো অনুমোদিত হয়নি।' }, 400)
      }
      if (book.tier === 'free') {
        return json({ error: 'এই বইটি ফ্রি — কেনার দরকার নেই।' }, 400)
      }
      // Already owns this book — no second purchase.
      const { data: owned } = await supabase
        .from('purchases')
        .select('id')
        .eq('user_id', user.id)
        .eq('item_type', 'book')
        .eq('book_id', book.id)
        .eq('status', 'completed')
        .limit(1)
        .maybeSingle()
      if (owned) {
        return json({ error: 'এই বইটি আপনার কেনা আছে।' }, 400)
      }
      // Price from the book record; fall back to the tier constants
      // (mirror src/lib/purchases.ts: STANDARD_BOOK_PRICE_BDT = 49,
      // PREMIUM_BOOK_PRICE_BDT = 99).
      const stored = Number(book.price_bdt) || 0
      amountBdt = stored > 0 ? stored : book.tier === 'premium' ? 99 : 49
      productName = `READORA — ${book.title}`
      productCategory = 'Book'
      redirectPath = `/book/${book.slug}`
      purchaseInsert = {
        user_id: user.id,
        plan_id: null,
        book_id: book.id,
        item_type: 'book',
        amount_bdt: amountBdt,
        currency: 'BDT',
        ssl_tran_id: tranId,
        status: 'pending',
      }
    } else {
      const planId = body.planId
      // Batch 2 — family plans are normal plans (slug 'family-*'); the
      // webhook needs no change: valid_until comes from
      // plans.duration_days, seeded 30 / 365 / null for the family plans.
      if (
        !planId ||
        ![
          'monthly',
          'yearly',
          'lifetime',
          'family-monthly',
          'family-yearly',
          'family-lifetime',
        ].includes(planId)
      ) {
        return json({ error: 'সঠিক প্ল্যান বাছুন।' }, 400)
      }
      const { data: plan, error: planError } = await supabase
        .from('plans')
        .select('id, slug, name_en, price_bdt')
        .eq('slug', planId)
        .single()
      if (planError || !plan) {
        return json({ error: 'প্ল্যান পাওয়া যায়নি।' }, 400)
      }
      amountBdt = plan.price_bdt
      productName = 'READORA Premium'
      productCategory = 'Subscription'
      redirectPath = '/premium'
      purchaseInsert = {
        user_id: user.id,
        plan_id: plan.id,
        book_id: null,
        item_type: 'plan',
        amount_bdt: plan.price_bdt,
        currency: 'BDT',
        ssl_tran_id: tranId,
        status: 'pending',
      }
    }

    // Documented names first, legacy SSLCZ_ names as fallback.
    const storeId = Deno.env.get('SSLCOMMERZ_STORE_ID') ?? Deno.env.get('SSLCZ_STORE_ID') ?? ''
    const storePasswd = Deno.env.get('SSLCOMMERZ_STORE_PASS') ?? Deno.env.get('SSLCZ_STORE_PASSWD') ?? ''
    if (!storeId || !storePasswd) {
      return json({ error: 'পেমেন্ট সেট করা হয়নি।' }, 500)
    }

    // Sandbox by default; live only when SSLCOMMERZ_DEMO=false AND the live
    // gateway URL is set via the SSLCOMMERZ_BASE_URL secret.
    const gateway = gatewayBaseUrl()
    if (!gateway) {
      return json({ error: 'লাইভ পেমেন্টের ঠিকানা সেট করা হয়নি।' }, 500)
    }

    const { error: insertError } = await supabase.from('purchases').insert(purchaseInsert)
    if (insertError) {
      return json({ error: 'অর্ডার তৈরি করা যায়নি।' }, 500)
    }

    // Real customer phone from the authenticated user (Supabase Auth stores
    // it for phone-auth users, otherwise it may live in user_metadata).
    // The profiles table has no phone column, so there is nowhere else to
    // read it from. Never send a fake number: when no phone is available
    // the field is omitted entirely.
    const customerPhone =
      (typeof user.phone === 'string' && user.phone.trim() !== ''
        ? user.phone.trim()
        : null) ??
      (typeof user.user_metadata?.phone === 'string' &&
      user.user_metadata.phone.trim() !== ''
        ? user.user_metadata.phone.trim()
        : null)

    const baseUrl =
      Deno.env.get('VITE_SITE_URL') ?? req.headers.get('origin') ?? ''
    const params = new URLSearchParams({
      store_id: storeId,
      store_passwd: storePasswd,
      total_amount: String(amountBdt),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${baseUrl}${redirectPath}?status=success&tran_id=${tranId}`,
      fail_url: `${baseUrl}${redirectPath}?status=failed&tran_id=${tranId}`,
      cancel_url: `${baseUrl}${redirectPath}?status=cancelled&tran_id=${tranId}`,
      cus_name: user.user_metadata?.display_name ?? user.email ?? 'READORA User',
      cus_email: user.email ?? 'user@readora.app',
      product_name: productName,
      product_category: productCategory,
    })
    if (customerPhone) params.set('cus_phone', customerPhone)

    const initRes = await fetch(`${gateway}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    })
    const initData = (await initRes.json().catch(() => ({}))) as {
      GatewayPageURL?: string
      failedreason?: string
    }

    if (!initData.GatewayPageURL) {
      await supabase
        .from('purchases')
        .update({ status: 'failed' })
        .eq('ssl_tran_id', tranId)
      return json(
        { error: initData.failedreason ?? 'পেমেন্ট গেটওয়ে খোলা যায়নি।' },
        400,
      )
    }

    return json({ gatewayUrl: initData.GatewayPageURL })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
