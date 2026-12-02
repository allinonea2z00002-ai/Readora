-- 008_features2.sql
-- READORA — Feature batch 2: shelves, badges, family plans, wishlist,
-- notifications, publishers, follows + activity feed, children books.
-- Depends on 001_init.sql / 002_rls.sql / 005_reviews_clubs.sql /
-- 006_authors.sql / 007_referrals_purchases.sql.
--
-- What this adds:
--   * `shelves` + `shelf_books` — user-created book shelves. Two system
--     shelves ("পরে পড়বো" / "প্রিয় বই") are auto-created client-side
--     on first use (see src/lib/shelves.ts); is_system only marks them
--     so the UI can refuse to delete them.
--   * `badges` + `user_badges` — badge definitions (seeded below, one
--     row per rule) and earned badges. Clients insert their own earned
--     row; the UNIQUE (user_id, badge_id) constraint makes re-awards
--     a no-op. Badge definitions are public; only admins may change them.
--   * `family_members` — a family-plan owner's invited members. The
--     owner inserts a 'pending' row by email; the member accepts it
--     (see src/lib/family.ts). Member rows are what
--     `family_premium_for()` below reads.
--   * `wishlist` — a user's wanted books, optionally with a target
--     price. `notify_price_drop()` (below) is the price-drop notifier:
--     a SECURITY DEFINER function so one caller can insert a
--     notification row for every wishlisted user whose target is met —
--     clients cannot insert notifications for other users directly.
--   * `notifications` — per-user inbox rows (bn + en title/body).
--     Clients read/update only their own rows.
--   * `publishers` — publisher pages; public read, admin write.
--   * `follows` + `activity_events` — social graph and the activity
--     feed. `activity_events` rows are readable by the owner and by
--     their followers; `activity_feed_for()` (below) is the feed
--     query: SECURITY DEFINER so it can enforce the author's
--     `profiles.share_activity` flag, which clients cannot read for
--     other users (profiles select is own-or-admin, 002_rls.sql).
--   * `books` gains audio_url (audiobook file URL, empty until an
--     audio file is uploaded), publisher_id and is_children.
--   * `profiles` gains share_activity (default true) — turning it off
--     hides the user from everyone else's activity feed.
--   * `family_premium_for(p_user)` — SECURITY DEFINER: returns the
--     (plan_slug, valid_until) of the family plan covering p_user, or
--     no row. It finds an accepted family_members row where
--     member_user_id = p_user, then that owner's latest completed
--     purchase whose plan slug starts with 'family-' and is still
--     valid (valid_until null = lifetime, or in the future). The
--     `verify-premium` Edge Function calls this as a fallback when
--     the user has no direct active purchase; `book-file-url` needs
--     the identical fallback call (it re-implements the premium check
--     inline instead of calling verify-premium — see its step 4).
--   * `public_profile_min(p_user_id)` — SECURITY DEFINER: returns one
--     user's (id, display_name) so follower/following lists can show
--     names without opening profiles to public read.
--   * `search_public_profiles(p_query, p_limit)` — SECURITY DEFINER:
--     id + display_name of up to 10 users whose display name matches
--     the query, so users can find friends to follow by name.
--
-- What this does NOT do:
--   * No change to the premium gate itself — the Edge Function patch
--     is a coordinator step (see the worker report): verify-premium
--     adds the rpc fallback; book-file-url adds the same fallback.
--   * No audio playback, no family checkout UI, no badge art upload:
--     badge `icon` is a short text/emoji key the UI maps to a glyph.

-- --------------------------------------------------------------- shelves
create table if not exists public.shelves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists shelves_user_idx on public.shelves (user_id, created_at);

create table if not exists public.shelf_books (
  shelf_id uuid not null references public.shelves (id) on delete cascade,
  book_id text not null,
  added_at timestamptz not null default now(),
  primary key (shelf_id, book_id)
);

create index if not exists shelf_books_book_idx on public.shelf_books (book_id);

alter table public.shelves enable row level security;
alter table public.shelf_books enable row level security;

-- Shelves belong to their owner.
drop policy if exists "own all" on public.shelves;
create policy "own all" on public.shelves for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- A shelf's books are writable only through a shelf the caller owns.
drop policy if exists "own shelf all" on public.shelf_books;
create policy "own shelf all" on public.shelf_books for all
  using (
    exists (
      select 1 from public.shelves
      where shelves.id = shelf_books.shelf_id
        and shelves.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shelves
      where shelves.id = shelf_books.shelf_id
        and shelves.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------- badges
create table if not exists public.badges (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name_bn text not null,
  name_en text not null,
  desc_bn text not null default '',
  desc_en text not null default '',
  icon text not null default '✦'
);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id uuid not null references public.badges (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create index if not exists user_badges_user_idx on public.user_badges (user_id, earned_at desc);

alter table public.badges enable row level security;
alter table public.user_badges enable row level security;

-- Badge definitions are public; only admins may change them.
drop policy if exists "public read" on public.badges;
create policy "public read" on public.badges for select using (true);

drop policy if exists "admin write" on public.badges;
create policy "admin write" on public.badges for all
  using (public.is_admin())
  with check (public.is_admin());

-- A user reads/inserts only their own earned badges.
drop policy if exists "own read" on public.user_badges;
create policy "own read" on public.user_badges for select
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "own insert" on public.user_badges;
create policy "own insert" on public.user_badges for insert
  with check (user_id = auth.uid());

-- No update / delete policy: earned badges are permanent.

-- Seed the six badge definitions (idempotent on `key`).
insert into public.badges (key, name_bn, name_en, desc_bn, desc_en, icon) values
  ('first-book', 'প্রথম বই', 'First Book',
    'প্রথম বই শেষ করলেন', 'Finished your first book', '✦'),
  ('five-books', 'পাঁচ বই', 'Five Books',
    '৫টি বই শেষ করলেন', 'Finished 5 books', '★'),
  ('streak-7', '৭ দিনের স্ট্রিক', '7-Day Streak',
    'টানা ৭ দিন পড়লেন', 'Read 7 days in a row', '◆'),
  ('pages-100-day', 'একদিনে ১০০ পাতা', '100 Pages in a Day',
    'একদিনে ১০০ পাতা পড়লেন', 'Read 100 pages in one day', '●'),
  ('first-review', 'প্রথম রিভিউ', 'First Review',
    'প্রথম রিভিউ লিখলেন', 'Wrote your first review', '✎'),
  ('first-club', 'প্রথম ক্লাব', 'First Club',
    'প্রথম বুক ক্লাবে যোগ দিলেন', 'Joined your first book club', '♥')
on conflict (key) do update set
  name_bn = excluded.name_bn,
  name_en = excluded.name_en,
  desc_bn = excluded.desc_bn,
  desc_en = excluded.desc_en,
  icon = excluded.icon;

-- --------------------------------------------------------- family_members
create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  member_user_id uuid references public.profiles (id) on delete cascade,
  member_email text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz
);

create index if not exists family_members_owner_idx on public.family_members (owner_id);
create index if not exists family_members_member_idx on public.family_members (member_user_id);
create index if not exists family_members_email_idx on public.family_members (member_email);

alter table public.family_members enable row level security;

-- The owner and the invited member (by id, or — while the invite is
-- still pending and member_user_id is null — by the email in their
-- JWT) may read a row.
drop policy if exists "owner or member read" on public.family_members;
create policy "owner or member read" on public.family_members for select
  using (
    owner_id = auth.uid()
    or member_user_id = auth.uid()
    or (
      status = 'pending'
      and member_email = (auth.jwt() ->> 'email')
    )
    or public.is_admin()
  );

-- The owner invites by email (member_user_id is null until accepted).
drop policy if exists "owner insert" on public.family_members;
create policy "owner insert" on public.family_members for insert
  with check (owner_id = auth.uid());

-- The invited member accepts their own row (sets member_user_id +
-- status); while pending, the row is matched by the JWT email, since
-- member_user_id is still null. The owner may also edit their rows.
drop policy if exists "member accept" on public.family_members;
create policy "member accept" on public.family_members for update
  using (
    member_user_id = auth.uid()
    or owner_id = auth.uid()
    or (
      status = 'pending'
      and member_email = (auth.jwt() ->> 'email')
    )
  )
  with check (
    (member_user_id = auth.uid() and status = 'accepted')
    or owner_id = auth.uid()
  );

-- The owner removes a member; a member may also leave (delete own row).
drop policy if exists "owner or member delete" on public.family_members;
create policy "owner or member delete" on public.family_members for delete
  using (
    owner_id = auth.uid()
    or member_user_id = auth.uid()
  );

-- --------------------------------------------------------------- wishlist
create table if not exists public.wishlist (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id text not null,
  target_price numeric,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create index if not exists wishlist_book_idx on public.wishlist (book_id);

alter table public.wishlist enable row level security;

drop policy if exists "own all" on public.wishlist;
create policy "own all" on public.wishlist for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ------------------------------------------------------------ notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title_bn text not null default '',
  title_en text not null default '',
  body_bn text not null default '',
  body_en text not null default '',
  book_id text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

-- A user reads/updates/deletes only their own inbox. No client insert
-- policy: rows are written by the SECURITY DEFINER notify_price_drop()
-- below (and, later, by server-side triggers), never by one user for
-- another.
drop policy if exists "own read" on public.notifications;
create policy "own read" on public.notifications for select
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "own update" on public.notifications;
create policy "own update" on public.notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "own delete" on public.notifications;
create policy "own delete" on public.notifications for delete
  using (user_id = auth.uid());

-- -------------------------------------------------------------- publishers
create table if not exists public.publishers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_en text,
  description text,
  logo_url text,
  created_at timestamptz not null default now()
);

alter table public.publishers enable row level security;

drop policy if exists "public read" on public.publishers;
create policy "public read" on public.publishers for select using (true);

drop policy if exists "admin write" on public.publishers;
create policy "admin write" on public.publishers for all
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------------- follows
create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists follows_following_idx on public.follows (following_id);

alter table public.follows enable row level security;

-- Follow lists are public (like club member lists); a user may only
-- follow/unfollow as themself, never themself.
drop policy if exists "public read" on public.follows;
create policy "public read" on public.follows for select using (true);

drop policy if exists "own insert" on public.follows;
create policy "own insert" on public.follows for insert
  with check (follower_id = auth.uid() and following_id <> auth.uid());

drop policy if exists "own delete" on public.follows;
create policy "own delete" on public.follows for delete
  using (follower_id = auth.uid());

-- ---------------------------------------------------------- activity_events
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('finished', 'rated', 'reviewed', 'joined_club', 'badge')),
  book_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_events_user_idx
  on public.activity_events (user_id, created_at desc);

alter table public.activity_events enable row level security;

-- A user reads their own events and events of people they follow.
-- (Whether a followed user actually shares is enforced by
-- activity_feed_for(), not here — profiles.share_activity is not
-- readable for other users under the 002 profiles policy.)
drop policy if exists "own or followed read" on public.activity_events;
create policy "own or followed read" on public.activity_events for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.follows
      where follows.follower_id = auth.uid()
        and follows.following_id = activity_events.user_id
    )
    or public.is_admin()
  );

drop policy if exists "own insert" on public.activity_events;
create policy "own insert" on public.activity_events for insert
  with check (user_id = auth.uid());

-- No update / delete policy: activity is append-only history.

-- ------------------------------------------- books / profiles: new columns
alter table public.books
  add column if not exists audio_url text,
  add column if not exists publisher_id uuid references public.publishers (id) on delete set null,
  add column if not exists is_children boolean not null default false;

create index if not exists books_publisher_idx on public.books (publisher_id);
create index if not exists books_children_idx on public.books (is_children) where is_children;

alter table public.profiles
  add column if not exists share_activity boolean not null default true;

-- ------------------------------------------- family_premium_for (RPC)
-- Returns the family plan covering p_user, or no row. SECURITY DEFINER
-- so the verify-premium / book-file-url Edge Functions (which run with
-- the caller's JWT) can resolve a member to their owner's purchase
-- without reading the purchases table for other users.
create or replace function public.family_premium_for(p_user uuid)
returns table (plan_slug text, valid_until timestamptz)
language sql
security definer
stable
as $$
  select pl.slug, pu.valid_until
  from public.family_members fm
  join public.purchases pu
    on pu.user_id = fm.owner_id
    and pu.status = 'completed'
    and (pu.valid_until is null or pu.valid_until > now())
  join public.plans pl
    on pl.id = pu.plan_id
    and pl.slug like 'family-%'
  where fm.member_user_id = p_user
    and fm.status = 'accepted'
  order by pu.valid_until nulls first, pu.valid_until desc
  limit 1;
$$;

grant execute on function public.family_premium_for(uuid) to authenticated;

-- ------------------------------------------- notify_price_drop (RPC)
-- Insert one 'price_drop' notification for every user who wishlisted
-- p_book_id and whose target price is met (target_price null = any
-- drop). SECURITY DEFINER so the caller can write other users'
-- notification rows; the notifications table has no client insert
-- policy, so this function is the only writer. Callers pass the old
-- and new price; nothing is inserted when new >= old.
create or replace function public.notify_price_drop(
  p_book_id text,
  p_old_price numeric,
  p_new_price numeric
)
returns integer
language plpgsql
security definer
as $$
declare
  v_count integer := 0;
begin
  if p_book_id is null or p_new_price is null or p_old_price is null then
    return 0;
  end if;
  if p_new_price >= p_old_price then
    return 0;
  end if;

  insert into public.notifications
    (user_id, type, title_bn, title_en, body_bn, body_en, book_id)
  select
    w.user_id,
    'price_drop',
    'দাম কমেছে!',
    'Price drop!',
    'আপনার উইশলিস্টের বইটির দাম ৳' || p_old_price::text || ' থেকে ৳' || p_new_price::text || ' হয়েছে।',
    'A book on your wishlist dropped from ৳' || p_old_price::text || ' to ৳' || p_new_price::text || '.',
    p_book_id
  from public.wishlist w
  where w.book_id = p_book_id
    and (w.target_price is null or p_new_price <= w.target_price);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.notify_price_drop(text, numeric, numeric) to authenticated;

-- ------------------------------------------- activity_feed_for (RPC)
-- The activity feed for p_user: their own events plus events from users
-- they follow — but only from authors who share (share_activity = true).
-- SECURITY DEFINER so it can read profiles.share_activity for other
-- users, which the 002 profiles policy hides from clients.
create or replace function public.activity_feed_for(
  p_user uuid,
  p_limit integer default 30
)
returns table (
  id uuid,
  user_id uuid,
  type text,
  book_id text,
  meta jsonb,
  created_at timestamptz
)
language sql
security definer
stable
as $$
  select ae.id, ae.user_id, ae.type, ae.book_id, ae.meta, ae.created_at
  from public.activity_events ae
  join public.profiles pr on pr.id = ae.user_id
  where (
    ae.user_id = p_user
    or exists (
      select 1 from public.follows f
      where f.follower_id = p_user
        and f.following_id = ae.user_id
    )
  )
  and (ae.user_id = p_user or pr.share_activity = true)
  order by ae.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

grant execute on function public.activity_feed_for(uuid, integer) to authenticated;

-- ------------------------------------------- public_profile_min (RPC)
-- One user's (id, display_name) for follower/following lists. SECURITY
-- DEFINER so names can be shown without opening profiles to public read.
create or replace function public.public_profile_min(p_user_id uuid)
returns table (id uuid, display_name text)
language sql
security definer
stable
as $$
  select id, display_name from public.profiles where id = p_user_id;
$$;

grant execute on function public.public_profile_min(uuid) to authenticated;

-- ------------------------------------------- search_public_profiles (RPC)
-- Find users by display name so a reader can follow friends. SECURITY
-- DEFINER (profiles are not public-read) and returns only id +
-- display_name — never email or anything else. The caller filters
-- themself out; follows still go through the follows table policies.
create or replace function public.search_public_profiles(
  p_query text,
  p_limit integer default 10
)
returns table (id uuid, display_name text)
language sql
security definer
stable
as $$
  select id, display_name
  from public.profiles
  where display_name is not null
    and display_name ilike '%' || coalesce(p_query, '') || '%'
  order by display_name asc
  limit least(greatest(coalesce(p_limit, 10), 1), 10);
$$;

grant execute on function public.search_public_profiles(text, integer) to authenticated;
