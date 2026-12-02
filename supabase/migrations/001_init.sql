-- READORA — initial schema (001_init.sql)
-- Run with `supabase db push` or via the Supabase SQL editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz default now()
);

-- -------------------------------------------------------------- categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name_bn text not null,
  name_en text not null,
  slug text unique not null,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------- books
create table public.books (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  author text not null,
  category_id uuid references public.categories (id),
  lang text not null check (lang in ('bn', 'en')),
  format text not null check (format in ('PDF', 'EPUB')),
  tier text not null default 'free' check (tier in ('free', 'premium')),
  pages int,
  rating numeric(2, 1) default 0,
  rating_count int default 0,
  year int,
  featured boolean default false,
  trend int default 0,
  cover_c1 text,
  cover_c2 text,
  cover_pat int default 0,
  cover_orn text,
  desc_bn text,
  desc_en text,
  file_path text,
  created_at timestamptz default now()
);

-- --------------------------------------------------------------- bookmarks
create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  created_at timestamptz default now(),
  unique (user_id, book_id)
);

-- --------------------------------------------------------- reading_progress
create table public.reading_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  pct numeric(5, 2) default 0,
  page int default 0,
  chapter int default 0,
  updated_at timestamptz default now(),
  unique (user_id, book_id)
);

-- --------------------------------------------------------- notes_highlights
create table public.notes_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  kind text check (kind in ('note', 'highlight')),
  text text,
  note text,
  page int,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------- plans
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name_bn text,
  name_en text,
  price_bdt int not null,
  duration_days int,
  features_bn jsonb default '[]',
  features_en jsonb default '[]',
  created_at timestamptz default now()
);

-- --------------------------------------------------------------- purchases
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  plan_id uuid references public.plans (id),
  amount_bdt int,
  currency text default 'BDT',
  ssl_tran_id text unique,
  status text default 'pending' check (status in ('pending', 'completed', 'failed', 'cancelled')),
  valid_until timestamptz,
  created_at timestamptz default now()
);

-- --------------------------------------------------------- storage buckets
insert into storage.buckets (id, name, public)
values
  ('book-files', 'book-files', false),
  ('covers', 'covers', true)
on conflict (id) do nothing;

-- --------------------------- auto-create a profile when a user signs up --
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles (id, display_name, avatar_url, role)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- --------------------------------- keep reading_progress.updated_at fresh --
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists reading_progress_updated_at on public.reading_progress;

create trigger reading_progress_updated_at
  before update on public.reading_progress
  for each row execute function public.set_updated_at();
