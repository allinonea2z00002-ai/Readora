-- READORA — reviews + book clubs (005_reviews_clubs.sql)
-- Depends on 001_init.sql (tables, handle_new_user, set_updated_at) and
-- 002_rls.sql (public.is_admin()).
--
-- Reviews: one review per user per book, enforced by a UNIQUE
-- (user_id, book_id) constraint AND by the client upserting on that
-- conflict (see src/lib/reviews.ts: submitReview). RLS additionally
-- restricts insert/update/delete to the review's owner.
--
-- Clubs: anyone can read club pages; only members can post in a club's
-- discussion; only the creator can change the current book or delete
-- the club. Joining/leaving is a row in club_members owned by the user.

-- ----------------------------------------------------------------- reviews
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  review_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, book_id)
);

create index reviews_book_idx on public.reviews (book_id, created_at desc);
create index reviews_user_idx on public.reviews (user_id, created_at desc);

drop trigger if exists reviews_updated_at on public.reviews;

create trigger reviews_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------- clubs
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '',
  current_book_id uuid references public.books (id) on delete set null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index clubs_created_idx on public.clubs (created_at desc);

-- ------------------------------------------------------------ club_members
create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create index club_members_user_idx on public.club_members (user_id);

-- --------------------------------------------------------- club_discussions
create table public.club_discussions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index club_discussions_club_idx
  on public.club_discussions (club_id, created_at asc);

-- --------------------------------------------------------------------- RLS
alter table public.reviews enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.club_discussions enable row level security;

-- Reviews: anyone (incl. anonymous) can read; only a signed-in user may
-- write, and only their own review.
create policy "public read" on public.reviews for select using (true);

create policy "own insert" on public.reviews for insert
  with check (user_id = auth.uid());

create policy "own update" on public.reviews for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own delete" on public.reviews for delete
  using (user_id = auth.uid());

-- Clubs: anyone can read; only signed-in users may create, and only the
-- creator (or an admin) may update / delete a club.
create policy "public read" on public.clubs for select using (true);

create policy "own insert" on public.clubs for insert
  with check (created_by = auth.uid());

create policy "creator or admin update" on public.clubs for update
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

create policy "creator or admin delete" on public.clubs for delete
  using (created_by = auth.uid() or public.is_admin());

-- Club members: anyone can read the member list (club pages are public);
-- a user joins/leaves by inserting/deleting their OWN row. The club
-- creator may also remove a member.
create policy "public read" on public.club_members for select using (true);

create policy "own insert" on public.club_members for insert
  with check (user_id = auth.uid());

create policy "own or creator delete" on public.club_members for delete
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.clubs
      where clubs.id = club_members.club_id
        and clubs.created_by = auth.uid()
    )
  );

-- Discussions: anyone can read; only club members may post, as
-- themselves; a message can be deleted by its author or the club creator.
create policy "public read" on public.club_discussions for select using (true);

create policy "member insert" on public.club_discussions for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.club_members
      where club_members.club_id = club_discussions.club_id
        and club_members.user_id = auth.uid()
    )
  );

create policy "author or creator delete" on public.club_discussions for delete
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.clubs
      where clubs.id = club_discussions.club_id
        and clubs.created_by = auth.uid()
    )
  );
