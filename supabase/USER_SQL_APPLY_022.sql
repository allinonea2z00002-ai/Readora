-- 022: the Edge Functions' service-role client could not read the
-- books table at all (42501 permission denied) — the book-file-url
-- lookup silently found nothing and every real book 404d, so no PDF
-- ever opened. Migrations 001-021 granted anon/authenticated only.
-- Applied live 2026-12-04 ~19:0x via Management API; this file is the
-- record for fresh setups.
GRANT SELECT ON public.books TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.purchases TO service_role;
GRANT SELECT ON public.plans TO service_role;
GRANT SELECT, UPDATE ON public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.referrals TO service_role;
