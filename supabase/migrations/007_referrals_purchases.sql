-- 007_referrals_purchases.sql
-- READORA — Feature 6 (Referral) + Feature 7 (Single-book purchase)
-- Depends on 001_init.sql / 002_rls.sql / 003_file_path_lockdown.sql /
-- 006_authors.sql.
--
-- What this adds:
--   * `profiles.referral_code` — one short code per user, derived
--     deterministically from their id ('RD-' + first 8 hex chars of
--     md5(id)). A BEFORE INSERT trigger sets it for new profiles (the
--     handle_new_user trigger in 001 does not know about it), and
--     existing rows are backfilled here. The code is the invite link:
--     /auth?ref=RD-XXXXXXXX.
--   * `referral_code_owner(p_code)` — SECURITY DEFINER lookup so an
--     anonymous visitor on /auth?ref=CODE can resolve the code to the
--     referrer's id without reading the profiles table (profiles select
--     is own-or-admin only). It returns only a uuid, nothing else.
--   * `referrals` table — one row per referred signup
--     (referrer_id, referred_user_id, code, status pending/rewarded,
--     created_at, rewarded_at). A referred user inserts their own row;
--     the insert policy checks the code really belongs to the named
--     referrer (via the SECURITY DEFINER profile_referral_code()),
--     so a client cannot credit an arbitrary user. No client update /
--     delete policy: only the sslcommerz-webhook (service-role key)
--     flips a row to 'rewarded'.
--   * `purchases.item_type` ('plan' | 'book' | 'reward') + `purchases.book_id`
--     — single-book purchases link to books(id); existing plan rows
--     default to item_type = 'plan' and are unaffected. 'reward' rows
--     are inserted ONLY by the sslcommerz-webhook (service-role key)
--     when a referral pays out: amount 0, status 'completed',
--     valid_until = referrer's premium expiry + 7 days. verify-premium
--     already treats ANY completed purchase with a future (or null)
--     valid_until as premium, so a reward row extends premium exactly
--     like a plan row — no change to verify-premium was needed.
--   * Author sales policy on purchases — an author may SELECT purchase
--     rows for books they authored (book_id -> books.author_id), so
--     fetchAuthorSales() can sum real sales. The author sees only the
--     amount (and the buyer uuid, which they cannot resolve to a name
--     or email — profiles select stays own-or-admin).
--
-- What this does NOT do:
--   * The `book-file-url` Edge Function still gates premium files on a
--     premium purchase only — the owned-book branch for it is an exact
--     patch in .integration/feature-6-7-patch.md (coordinator applies
--     it). Until then an owned book passes the reader gate but the
--     file request falls back to the sample text.
--   * No client-side storage read is added anywhere: book files still
--     come only through `book-file-url` (002/003).

-- ------------------------------------------------- profiles.referral_code
alter table public.profiles
  add column if not exists referral_code text;

-- Backfill existing profiles with the deterministic code.
update public.profiles
  set referral_code = 'RD-' || upper(substr(md5(id::text), 1, 8))
  where referral_code is null;

-- Uniqueness (idempotent: a unique index, not a constraint add).
create unique index if not exists profiles_referral_code_key
  on public.profiles (referral_code);

-- New profiles get their code automatically, whatever inserts them
-- (the handle_new_user trigger in 001 inserts without a code).
create or replace function public.set_referral_code()
returns trigger
language plpgsql
as $$
begin
  if new.referral_code is null then
    new.referral_code := 'RD-' || upper(substr(md5(new.id::text), 1, 8));
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_referral_code on public.profiles;

create trigger profiles_referral_code
  before insert on public.profiles
  for each row execute function public.set_referral_code();

-- ------------------------------------------- referral code lookups (RPC)
-- Resolve an invite code to the referrer's user id. SECURITY DEFINER so
-- an anonymous visitor can call it; it returns only a uuid.
create or replace function public.referral_code_owner(p_code text)
returns uuid
language sql
security definer
stable
as $$
  select id from public.profiles
  where referral_code = upper(btrim(p_code))
  limit 1;
$$;

grant execute on function public.referral_code_owner(text) to anon, authenticated;

-- The code belonging to one user id. SECURITY DEFINER so the referrals
-- insert policy can verify code <-> referrer without the caller being
-- able to read other users' profile rows.
create or replace function public.profile_referral_code(p_user_id uuid)
returns text
language sql
security definer
stable
as $$
  select referral_code from public.profiles where id = p_user_id;
$$;

grant execute on function public.profile_referral_code(uuid) to authenticated;

-- ---------------------------------------------------------------- referrals
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  referred_user_id uuid references public.profiles (id) on delete cascade,
  code text not null,
  status text not null default 'pending'
    check (status in ('pending', 'rewarded')),
  created_at timestamptz default now(),
  rewarded_at timestamptz,
  -- A user can never refer themself (null referred_user_id passes a
  -- check constraint, so this only bites once the row is linked).
  check (referrer_id <> referred_user_id)
);

alter table public.referrals enable row level security;

-- One referral row per referred user: a second signup attempt (or a
-- second invite link) cannot create a second reward.
create unique index if not exists referrals_referred_user_unique
  on public.referrals (referred_user_id)
  where referred_user_id is not null;

drop policy if exists "referrer or referred or admin read" on public.referrals;

create policy "referrer or referred or admin read" on public.referrals for select
  using (
    referrer_id = auth.uid()
    or referred_user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "referred user insert" on public.referrals;

-- The referred user records their own signup. The code must be the
-- referrer's real code, so a client cannot credit an arbitrary user.
create policy "referred user insert" on public.referrals for insert
  with check (
    referred_user_id = auth.uid()
    and referrer_id <> auth.uid()
    and code = public.profile_referral_code(referrer_id)
  );

-- No update / delete policy for clients: only the webhook (service-role
-- key, bypasses RLS) marks a referral 'rewarded'.

-- ------------------------------------------- purchases: item_type + book_id
alter table public.purchases
  add column if not exists item_type text not null default 'plan',
  add column if not exists book_id uuid references public.books (id) on delete set null;

-- 'plan' = premium subscription (existing rows), 'book' = a single-book
-- purchase, 'reward' = a referral payout row written by the webhook.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'purchases_item_type_check'
  ) then
    alter table public.purchases
      add constraint purchases_item_type_check
      check (item_type in ('plan', 'book', 'reward'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'purchases_item_link_check'
  ) then
    alter table public.purchases
      add constraint purchases_item_link_check
      check (
        (item_type = 'plan' and plan_id is not null)
        or (item_type = 'book' and book_id is not null)
        or (item_type = 'reward')
      );
  end if;
end $$;

-- --------------------------------------- purchases: author read own sales
-- An author may read purchase rows for books they authored, so
-- fetchAuthorSales() can sum real per-book sales. They see the amount
-- and the buyer uuid only; buyer names/emails stay behind the profiles
-- own-or-admin policy.
drop policy if exists "author read own book sales" on public.purchases;

create policy "author read own book sales" on public.purchases for select
  using (
    book_id is not null
    and exists (
      select 1 from public.books
      where books.id = purchases.book_id
        and books.author_id = auth.uid()
    )
  );
