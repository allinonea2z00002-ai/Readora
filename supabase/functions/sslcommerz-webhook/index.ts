// sslcommerz-webhook — Edge Function (deploy-ready, see README §4 ধাপ ৬–৭).
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASS, SSLCOMMERZ_DEMO
// ('true' = sandbox; 'false' = live — live also needs
// SSLCOMMERZ_BASE_URL). Legacy SSLCZ_ / SSLCOMMERZ_SANDBOX names
// still work as fallback.
//
// IMPORTANT — JWT verification must be OFF for this function:
// SSLCommerz calls it server-to-server with no JWT, so deploying it
// with the default `verify_jwt = true` makes every callback fail
// with 401 before this code runs. Deploy with JWT verification
// disabled for sslcommerz-webhook only (see README §4 ধাপ ৬).
//
// NOTE: payment stays OFF by user decision — deploy-ready only.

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
 * decides which gateway the validation call actually goes to. It must match
 * the flag used by `sslcommerz-init`, or validation will fail.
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

/** Referral reward (Feature 6): 7 days of free premium for the referrer.
 *
 * Runs after a plan purchase completes. The reward is paid ONLY on the
 * buyer's FIRST completed plan purchase, and only while their referral
 * row is still 'pending' — so a re-delivered webhook, a second plan, or
 * a book purchase can never pay twice.
 *
 * How the 7 days are granted: premium is derived from `purchases`
 * rows (see verify-premium: any completed PLAN or REWARD purchase
 * whose valid_until is null or in the future means premium — book
 * purchases never count). So the reward is a new
 * completed `item_type = 'reward'` purchase row for the referrer with
 * amount 0 and valid_until = (referrer's current premium expiry, or
 * now when they have none) + 7 days. No stored expiry field is ever
 * mutated, and the original plan purchase keeps its own history. A
 * referrer who already has lifetime premium (valid_until null) gets
 * nothing extra — the row is still marked rewarded, since the reward
 * itself was granted.
 *
 * The referral row is claimed (pending -> rewarded) BEFORE the reward
 * row is inserted, so two concurrent webhook deliveries cannot both
 * pay: only the delivery that wins the claim inserts the reward.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function grantReferralReward(supabase: any, buyerId: string, purchaseId: string): Promise<void> {
  const { data: ref } = await supabase
    .from('referrals')
    .select('id, referrer_id, code')
    .eq('referred_user_id', buyerId)
    .eq('status', 'pending')
    .maybeSingle()
  if (!ref) return

  // First plan purchase only: any OTHER completed plan purchase means
  // this is not the buyer's first, so no reward.
  const { count } = await supabase
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', buyerId)
    .eq('item_type', 'plan')
    .eq('status', 'completed')
    .neq('id', purchaseId)
  if ((count ?? 0) > 0) return

  // The code on the row must still be the referrer's real code.
  const { data: profile } = await supabase
    .from('profiles')
    .select('referral_code')
    .eq('id', ref.referrer_id)
    .single()
  if (!profile || profile.referral_code !== ref.code) return

  // Claim the referral first (idempotency — see the header comment).
  const { data: claimed } = await supabase
    .from('referrals')
    .update({ status: 'rewarded', rewarded_at: new Date().toISOString() })
    .eq('id', ref.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()
  if (!claimed) return

  // Referrer's current premium expiry: the latest active completed
  // PLAN or REWARD purchase (same read as verify-premium). A4: book
  // purchases are excluded — a bought book has valid_until null
  // (permanent ownership), which used to look like lifetime premium
  // here and would wrongly skip the referrer's 7-day reward.
  // Lifetime (valid_until null) needs no extension.
  const { data: existing } = await supabase
    .from('purchases')
    .select('valid_until')
    .eq('user_id', ref.referrer_id)
    .eq('status', 'completed')
    .in('item_type', ['plan', 'reward'])
    .order('valid_until', { ascending: false, nullsFirst: true })
  const now = new Date()
  const active = ((existing ?? []) as Array<{ valid_until: string | null }>).find(
    (p) => !p.valid_until || new Date(p.valid_until) > now,
  )
  if (active && !active.valid_until) return
  const base = active ? new Date(active.valid_until as string) : now
  const validUntil = new Date(base.getTime() + 7 * 86400000).toISOString()

  await supabase.from('purchases').insert({
    user_id: ref.referrer_id,
    plan_id: null,
    book_id: null,
    item_type: 'reward',
    amount_bdt: 0,
    currency: 'BDT',
    ssl_tran_id: null,
    status: 'completed',
    valid_until: validUntil,
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return json({ ok: false, error: 'POST only' }, 405)
  }

  try {
    const contentType = req.headers.get('content-type') ?? ''
    const params: Record<string, string> = {}
    if (contentType.includes('application/json')) {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      for (const [k, v] of Object.entries(body)) params[k] = String(v ?? '')
    } else {
      const form = await req.formData()
      form.forEach((v, k) => {
        params[k] = String(v)
      })
    }

    const { val_id, tran_id, status } = params
    if (!val_id || !tran_id) {
      return json({ ok: false, error: 'val_id and tran_id are required' }, 400)
    }

    // Documented names first, legacy SSLCZ_ names as fallback.
    const storeId = Deno.env.get('SSLCOMMERZ_STORE_ID') ?? Deno.env.get('SSLCZ_STORE_ID') ?? ''
    const storePasswd = Deno.env.get('SSLCOMMERZ_STORE_PASS') ?? Deno.env.get('SSLCZ_STORE_PASSWD') ?? ''
    if (!storeId || !storePasswd) {
      return json({ ok: false, error: 'Payment not configured' }, 500)
    }
    if (!Deno.env.get('SUPABASE_URL') || !Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
      return json({ ok: false, error: 'Function not configured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY secret missing.' }, 500)
    }

    // Sandbox by default; live only when SSLCOMMERZ_DEMO=false AND the live
    // gateway URL is set via the SSLCOMMERZ_BASE_URL secret.
    const gateway = gatewayBaseUrl()
    if (!gateway) {
      return json({ ok: false, error: 'Live gateway URL not configured' }, 500)
    }

    const validateUrl =
      `${gateway}/validator/api/validationserverAPI.php` +
      `?val_id=${encodeURIComponent(val_id)}` +
      `&store_id=${encodeURIComponent(storeId)}` +
      `&store_passwd=${encodeURIComponent(storePasswd)}` +
      '&v=1&format=json'
    const validateRes = await fetch(validateUrl)
    const validateData = (await validateRes.json().catch(() => ({}))) as {
      status?: string
      tran_id?: string
      amount?: string
      currency?: string
    }

    if (status !== 'VALID' || validateData.status !== 'VALID') {
      return json({ ok: false, error: 'Payment validation failed' })
    }

    // The validator's tran_id must be the one this callback carries — a
    // mismatch means the validation does not belong to this payment.
    if (validateData.tran_id !== tran_id) {
      console.error('sslcommerz-webhook: tran_id mismatch', {
        callbackTranId: tran_id,
        validatorTranId: validateData.tran_id,
      })
      return json({ ok: false, error: 'Transaction id mismatch' }, 400)
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .select('id, user_id, plan_id, book_id, item_type, amount_bdt, currency')
      .eq('ssl_tran_id', tran_id)
      .single()
    if (purchaseError || !purchase) {
      return json({ ok: false, error: 'Purchase not found' }, 404)
    }

    // The paid amount and currency must match the pending purchase exactly.
    // A mismatch (e.g. a cheaper amount validated against a dearer plan)
    // must never mark the purchase completed. Compared in paisa to avoid
    // float dust; a missing/non-numeric validator amount fails closed.
    const expectedAmount = Math.round(Number(purchase.amount_bdt) * 100)
    const paidAmount = Math.round(Number(validateData.amount) * 100)
    if (!Number.isFinite(paidAmount) || paidAmount !== expectedAmount) {
      console.error('sslcommerz-webhook: amount mismatch', {
        tranId: tran_id,
        expectedAmountBdt: purchase.amount_bdt,
        validatorAmount: validateData.amount,
      })
      return json({ ok: false, error: 'Amount mismatch' }, 400)
    }
    if (validateData.currency !== purchase.currency) {
      console.error('sslcommerz-webhook: currency mismatch', {
        tranId: tran_id,
        expectedCurrency: purchase.currency,
        validatorCurrency: validateData.currency,
      })
      return json({ ok: false, error: 'Currency mismatch' }, 400)
    }

    // Single-book purchase (Feature 7): ownership is permanent, so
    // valid_until stays null — the completed row IS the ownership. No
    // plan duration, no referral reward (the reward pays on a first
    // PLAN purchase only).
    if (purchase.item_type === 'book') {
      const { error: updateError } = await supabase
        .from('purchases')
        .update({ status: 'completed' })
        .eq('ssl_tran_id', tran_id)
      if (updateError) {
        return json({ ok: false, error: 'Could not update purchase' }, 500)
      }
      return json({ ok: true })
    }

    let validUntil: string | null = null
    const { data: plan } = await supabase
      .from('plans')
      .select('duration_days')
      .eq('id', purchase.plan_id)
      .single()
    const durationDays = (plan as { duration_days: number | null } | null)?.duration_days
    if (durationDays) {
      validUntil = new Date(Date.now() + durationDays * 86400000).toISOString()
    }

    const { error: updateError } = await supabase
      .from('purchases')
      .update({ status: 'completed', valid_until: validUntil })
      .eq('ssl_tran_id', tran_id)
    if (updateError) {
      return json({ ok: false, error: 'Could not update purchase' }, 500)
    }

    // Referral reward (Feature 6): the buyer's first completed plan
    // purchase earns their referrer 7 days of free premium. Best-effort
    // — a failure here must not fail the payment itself.
    try {
      await grantReferralReward(supabase, purchase.user_id, purchase.id)
    } catch (e) {
      console.error('sslcommerz-webhook: referral reward failed', String(e))
    }

    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: String(e) }, 500)
  }
})
