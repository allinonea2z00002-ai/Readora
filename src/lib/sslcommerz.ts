import { supabase, isSupabaseConfigured } from './supabase'

export type PlanId =
  | 'monthly'
  | 'yearly'
  | 'lifetime'
  | 'family-monthly'
  | 'family-yearly'
  | 'family-lifetime'

/** SSLCommerz sandbox gateway host — the default when demo/sandbox mode is on. */
export const SSLCOMMERZ_SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com'

/**
 * Client-side demo flag: `VITE_SSLCOMMERZ_DEMO`.
 * - `'true'` (or unset) = sandbox/test mode — no real money moves.
 * - `'false'` / `'0'` / `'no'` = live mode.
 *
 * This only mirrors the mode for the client. The gateway actually used is
 * chosen server-side by the `sslcommerz-init` / `sslcommerz-webhook` Edge
 * Functions from their own `SSLCOMMERZ_DEMO` secret (falling back to
 * `SSLCOMMERZ_SANDBOX`), so the server value always wins. Keep the client
 * flag and the server secret in sync — if they disagree, the server decides.
 */
export function isSslcommerzDemoMode(): boolean {
  const raw = (import.meta.env.VITE_SSLCOMMERZ_DEMO ?? 'true').trim().toLowerCase()
  return raw !== 'false' && raw !== '0' && raw !== 'no'
}

/**
 * Gateway base URL the client expects for the current mode.
 * - Demo/sandbox mode: the sandbox host (the default above).
 * - Live mode: `VITE_SSLCOMMERZ_BASE_URL` (empty string when not set).
 *
 * The live URL comes from env only — it is never hardcoded here, matching
 * the Edge Functions, which read it from their `SSLCOMMERZ_BASE_URL` secret.
 * The client never calls the gateway directly (checkout goes through the
 * `sslcommerz-init` Edge Function); this helper exists so callers can tell
 * sandbox from live without guessing.
 */
export function getSslcommerzBaseUrl(): string {
  if (isSslcommerzDemoMode()) return SSLCOMMERZ_SANDBOX_BASE_URL
  return (import.meta.env.VITE_SSLCOMMERZ_BASE_URL ?? '').trim()
}

/**
 * Start an SSLCommerz checkout for a premium plan.
 * Returns the gateway URL the browser should be redirected to.
 */
export async function initiatePayment(planId: string): Promise<{ url?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { error: 'ডেমো — পেমেন্ট চালু নয়' }
  }
  try {
    const { data, error } = await supabase.functions.invoke('sslcommerz-init', {
      body: { planId },
    })
    if (error) return { error: error.message }
    const url = (data as { gatewayUrl?: string; error?: string } | null)?.gatewayUrl
    if (!url) {
      const msg = (data as { error?: string } | null)?.error
      return { error: msg ?? 'পেমেন্ট গেটওয়ে খোলা যায়নি।' }
    }
    return { url }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'পেমেন্ট শুরু করা যায়নি।' }
  }
}

/**
 * Start an SSLCommerz checkout for a single book (Feature 7).
 * `bookId` is the book slug (the app's Book.id). The server
 * (`sslcommerz-init`) looks the price up from the book record
 * (`price_bdt`, falling back to the tier constants in
 * src/lib/purchases.ts), refuses free books and books the user already
 * owns, and creates a pending `item_type = 'book'` purchase; the
 * webhook marks it completed after the gateway validates the payment.
 * Returns the gateway URL the browser should be redirected to.
 */
export async function initiateBookPurchase(
  bookId: string,
): Promise<{ url?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { error: 'ডেমো — পেমেন্ট চালু নয়' }
  }
  try {
    const { data, error } = await supabase.functions.invoke('sslcommerz-init', {
      body: { item_type: 'book', book_id: bookId },
    })
    if (error) return { error: error.message }
    const url = (data as { gatewayUrl?: string; error?: string } | null)?.gatewayUrl
    if (!url) {
      const msg = (data as { error?: string } | null)?.error
      return { error: msg ?? 'পেমেন্ট গেটওয়ে খোলা যায়নি।' }
    }
    return { url }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'পেমেন্ট শুরু করা যায়নি।' }
  }
}
