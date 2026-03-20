-- ============================================================
-- Rate My Outfit — Supabase Schema
-- Run this entire file in the Supabase SQL Editor
-- ============================================================

-- ── Tables ──────────────────────────────────────────────────

create table if not exists public.profiles (
  id          uuid references auth.users on delete cascade primary key,
  username    text unique not null,
  bio         text not null default '',
  avatar_url  text not null default '',
  style_tags  text[] not null default '{}',
  created_at  timestamptz not null default now()
);

-- Migration: add style_tags to existing databases that were created without it
alter table public.profiles
  add column if not exists style_tags text[] not null default '{}';

create table if not exists public.posts (
  id          uuid default gen_random_uuid() primary key,
  user_id     uuid references public.profiles on delete cascade not null,
  image_url   text not null,
  caption     text not null default '',
  is_public   boolean not null default true,
  fire_count  int not null default 0,
  ok_count    int not null default 0,
  trash_count int not null default 0,
  score       int generated always as (fire_count * 3 + ok_count - trash_count * 2) stored,
  created_at  timestamptz not null default now()
);

create table if not exists public.ratings (
  id          uuid default gen_random_uuid() primary key,
  post_id     uuid references public.posts on delete cascade not null,
  user_id     uuid references public.profiles on delete cascade not null,
  rating_type text not null check (rating_type in ('fire', 'ok', 'trash')),
  created_at  timestamptz not null default now(),
  unique (post_id, user_id)
);

create table if not exists public.comments (
  id                 uuid default gen_random_uuid() primary key,
  post_id            uuid references public.posts on delete cascade not null,
  user_id            uuid references public.profiles on delete cascade not null,
  content            text not null,
  parent_comment_id  uuid references public.comments on delete cascade,
  created_at         timestamptz not null default now()
);

-- Migration: add parent_comment_id to existing databases
alter table public.comments
  add column if not exists parent_comment_id uuid references public.comments on delete cascade;

create table if not exists public.follows (
  follower_id  uuid references public.profiles on delete cascade not null,
  following_id uuid references public.profiles on delete cascade not null,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- ── Indexes ─────────────────────────────────────────────────

create index if not exists posts_created_at_idx  on public.posts (created_at desc);
create index if not exists posts_score_idx        on public.posts (score desc);
create index if not exists posts_user_id_idx      on public.posts (user_id);
create index if not exists ratings_post_user_idx  on public.ratings (post_id, user_id);
create index if not exists comments_post_id_idx   on public.comments (post_id);
create index if not exists comments_parent_id_idx on public.comments (parent_comment_id);
create index if not exists follows_following_idx  on public.follows (following_id);

-- ── Row Level Security ───────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.posts     enable row level security;
alter table public.ratings   enable row level security;
alter table public.comments  enable row level security;
alter table public.follows   enable row level security;

-- profiles
create policy "Profiles are viewable by everyone"
  on public.profiles for select using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update using (auth.uid() = id);

-- posts
-- Visibility rules:
--   public posts       → visible to everyone
--   friends-only posts → visible to the author and accepted friends
create policy "Posts are viewable based on visibility"
  on public.posts for select using (
    is_public = true
    or auth.uid() = user_id
    or exists (
      select 1 from public.friendships
      where status = 'accepted'
      and (
        (requester_id = auth.uid() and addressee_id = user_id)
        or
        (addressee_id = auth.uid() and requester_id = user_id)
      )
    )
  );

create policy "Users can insert their own posts"
  on public.posts for insert with check (auth.uid() = user_id);

create policy "Users can update their own posts"
  on public.posts for update using (auth.uid() = user_id);

create policy "Users can delete their own posts"
  on public.posts for delete using (auth.uid() = user_id);

-- ratings
create policy "Ratings are viewable by everyone"
  on public.ratings for select using (true);

create policy "Authenticated users can insert ratings"
  on public.ratings for insert with check (auth.uid() = user_id);

create policy "Users can update their own ratings"
  on public.ratings for update using (auth.uid() = user_id);

create policy "Users can delete their own ratings"
  on public.ratings for delete using (auth.uid() = user_id);

-- comments
create policy "Comments are viewable by everyone"
  on public.comments for select using (true);

create policy "Authenticated users can comment"
  on public.comments for insert with check (auth.uid() = user_id);

create policy "Users can delete their own comments"
  on public.comments for delete using (auth.uid() = user_id);

-- follows
create policy "Follows are viewable by everyone"
  on public.follows for select using (true);

create policy "Users can follow others"
  on public.follows for insert with check (auth.uid() = follower_id);

create policy "Users can unfollow"
  on public.follows for delete using (auth.uid() = follower_id);

-- ── Auth Trigger: create profile on sign up ──────────────────

create or replace function public.handle_new_user()
returns trigger as $$
declare
  base_username text;
  final_username text;
  counter int := 0;
begin
  base_username  := split_part(new.email, '@', 1);
  final_username := base_username;

  -- Ensure username uniqueness
  while exists (select 1 from public.profiles where username = final_username) loop
    counter        := counter + 1;
    final_username := base_username || counter::text;
  end loop;

  insert into public.profiles (id, username)
  values (new.id, final_username);

  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ── RPC: rate_post (atomic, race-condition-safe) ─────────────
-- Call from client: supabase.rpc('rate_post', { p_post_id, p_rating_type })
-- Toggling the same rating removes it.

create or replace function public.rate_post(p_post_id uuid, p_rating_type text)
returns jsonb as $$
declare
  p_user_id  uuid := auth.uid();
  old_rating text;
begin
  if p_user_id is null then
    raise exception 'not authenticated';
  end if;

  select rating_type into old_rating
  from public.ratings
  where post_id = p_post_id and user_id = p_user_id;

  -- Decrement old rating counter
  if old_rating = 'fire'  then update public.posts set fire_count  = fire_count  - 1 where id = p_post_id; end if;
  if old_rating = 'ok'    then update public.posts set ok_count    = ok_count    - 1 where id = p_post_id; end if;
  if old_rating = 'trash' then update public.posts set trash_count = trash_count - 1 where id = p_post_id; end if;

  if old_rating = p_rating_type then
    -- Toggle off: remove rating
    delete from public.ratings where post_id = p_post_id and user_id = p_user_id;
    return jsonb_build_object('action', 'removed');
  else
    -- Upsert new rating
    insert into public.ratings (post_id, user_id, rating_type)
    values (p_post_id, p_user_id, p_rating_type)
    on conflict (post_id, user_id) do update set rating_type = excluded.rating_type;

    -- Increment new counter
    if p_rating_type = 'fire'  then update public.posts set fire_count  = fire_count  + 1 where id = p_post_id; end if;
    if p_rating_type = 'ok'    then update public.posts set ok_count    = ok_count    + 1 where id = p_post_id; end if;
    if p_rating_type = 'trash' then update public.posts set trash_count = trash_count + 1 where id = p_post_id; end if;

    return jsonb_build_object('action', 'rated', 'type', p_rating_type);
  end if;
end;
$$ language plpgsql security definer;

-- ── Friendships ──────────────────────────────────────────────
-- Two users become friends only through an explicit request/accept flow.
-- status: 'pending' = request sent, not yet accepted
--         'accepted' = friends
-- Declining = deleting the row. Unfriending = deleting the row.

create table if not exists public.friendships (
  id           uuid default gen_random_uuid() primary key,
  requester_id uuid references public.profiles on delete cascade not null,
  addressee_id uuid references public.profiles on delete cascade not null,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  unique (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

create index if not exists friendships_addressee_status_idx on public.friendships (addressee_id, status);
create index if not exists friendships_requester_idx        on public.friendships (requester_id);

alter table public.friendships enable row level security;

create policy "Users can view their own friendships"
  on public.friendships for select using (
    auth.uid() = requester_id or auth.uid() = addressee_id
  );

create policy "Users can send friend requests"
  on public.friendships for insert with check (auth.uid() = requester_id);

-- Only the addressee can accept (update status to accepted)
create policy "Addressee can accept friend requests"
  on public.friendships for update using (auth.uid() = addressee_id);

-- Either party can cancel or unfriend (delete the row)
create policy "Either party can remove a friendship"
  on public.friendships for delete using (
    auth.uid() = requester_id or auth.uid() = addressee_id
  );

-- ── Storage ──────────────────────────────────────────────────
-- Create the bucket in Supabase Dashboard → Storage → New Bucket:
--   Name: outfit-images
--   Public: YES
--
-- Then add these storage policies in Dashboard → Storage → outfit-images → Policies:
--
-- Policy 1 — Allow public reads:
--   SELECT: true
--
-- Policy 2 — Allow authenticated uploads to own folder:
--   INSERT: (auth.uid()::text) = (storage.foldername(name))[1]
--
-- Policy 3 — Allow authenticated updates of own files (required for upsert/re-upload):
--   UPDATE: (auth.uid()::text) = (storage.foldername(name))[1]
--
-- Policy 4 — Allow authenticated deletes of own files:
--   DELETE: (auth.uid()::text) = (storage.foldername(name))[1]

-- ── Outfit Items ──────────────────────────────────────────────
-- Items attached to a post (name, brand, link, price). Up to 5 per post.

create table if not exists public.outfit_items (
  id         uuid default gen_random_uuid() primary key,
  post_id    uuid references public.posts on delete cascade not null,
  name       text not null,
  brand      text not null default '',
  link       text not null default '',
  price      text not null default '',
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists outfit_items_post_id_idx on public.outfit_items (post_id);

alter table public.outfit_items enable row level security;

create policy "Outfit items are viewable by everyone"
  on public.outfit_items for select using (true);

create policy "Post owner can insert outfit items"
  on public.outfit_items for insert with check (
    exists (select 1 from public.posts where id = post_id and user_id = auth.uid())
  );

create policy "Post owner can delete outfit items"
  on public.outfit_items for delete using (
    exists (select 1 from public.posts where id = post_id and user_id = auth.uid())
  );

-- ── Saved Items ───────────────────────────────────────────────
-- Users save individual outfit items from posts.

create table if not exists public.saved_items (
  id             uuid default gen_random_uuid() primary key,
  user_id        uuid references public.profiles on delete cascade not null,
  outfit_item_id uuid references public.outfit_items on delete cascade not null,
  created_at     timestamptz not null default now(),
  unique (user_id, outfit_item_id)
);

create index if not exists saved_items_user_id_idx on public.saved_items (user_id);

alter table public.saved_items enable row level security;

create policy "Users can view their own saved items"
  on public.saved_items for select using (auth.uid() = user_id);

create policy "Users can save items"
  on public.saved_items for insert with check (auth.uid() = user_id);

create policy "Users can unsave items"
  on public.saved_items for delete using (auth.uid() = user_id);

-- ── Admin role ────────────────────────────────────────────────
-- Add is_admin flag to profiles. Grant via SQL Editor (see below).

alter table public.profiles
  add column if not exists is_admin boolean not null default false;

-- Extend delete policies to allow admins to remove any post or comment.
-- Run these even if the original policies already exist (drop + recreate).

drop policy if exists "Users can delete their own posts"   on public.posts;
drop policy if exists "Users and admins can delete posts"  on public.posts;
create policy "Users and admins can delete posts"
  on public.posts for delete using (
    auth.uid() = user_id
    or exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

drop policy if exists "Users can delete their own comments"   on public.comments;
drop policy if exists "Users and admins can delete comments"  on public.comments;
create policy "Users and admins can delete comments"
  on public.comments for delete using (
    auth.uid() = user_id
    or exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- To grant admin to your account, run in the Supabase SQL Editor:
--   update public.profiles set is_admin = true where id = '<your-user-id>';

-- ── Blocked Users ─────────────────────────────────────────────

create table if not exists public.blocked_users (
  id         uuid default gen_random_uuid() primary key,
  blocker_id uuid references public.profiles on delete cascade not null,
  blocked_id uuid references public.profiles on delete cascade not null,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists blocked_users_blocker_idx on public.blocked_users (blocker_id);
create index if not exists blocked_users_blocked_idx on public.blocked_users (blocked_id);

alter table public.blocked_users enable row level security;

-- Visible to both parties so the app can fetch mutual block status
create policy "Users can view blocks they are part of"
  on public.blocked_users for select using (
    auth.uid() = blocker_id or auth.uid() = blocked_id
  );

create policy "Users can block others"
  on public.blocked_users for insert with check (auth.uid() = blocker_id);

create policy "Users can unblock"
  on public.blocked_users for delete using (auth.uid() = blocker_id);

-- ── Reports ───────────────────────────────────────────────────
-- Users report a post once with a reason. Admins review via dashboard.

create table if not exists public.reports (
  id         uuid default gen_random_uuid() primary key,
  post_id    uuid references public.posts on delete cascade not null,
  user_id    uuid references public.profiles on delete cascade not null,
  reason     text not null,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists reports_post_id_idx on public.reports (post_id);

alter table public.reports enable row level security;

create policy "Users can submit reports"
  on public.reports for insert with check (auth.uid() = user_id);

create policy "Admins can view reports"
  on public.reports for select using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- ── Collections ───────────────────────────────────────────────
-- Named folders users create to organise saved posts and outfit items.

create table if not exists public.collections (
  id         uuid default gen_random_uuid() primary key,
  user_id    uuid references public.profiles on delete cascade not null,
  name       text not null,
  created_at timestamptz not null default now()
);

create index if not exists collections_user_id_idx on public.collections (user_id);

alter table public.collections enable row level security;

create policy "Users can view their own collections"
  on public.collections for select using (auth.uid() = user_id);

create policy "Users can create collections"
  on public.collections for insert with check (auth.uid() = user_id);

create policy "Users can delete their collections"
  on public.collections for delete using (auth.uid() = user_id);

-- Posts saved into a collection
create table if not exists public.collection_posts (
  id            uuid default gen_random_uuid() primary key,
  collection_id uuid references public.collections on delete cascade not null,
  post_id       uuid references public.posts on delete cascade not null,
  created_at    timestamptz not null default now(),
  unique (collection_id, post_id)
);

create index if not exists collection_posts_coll_idx on public.collection_posts (collection_id);

alter table public.collection_posts enable row level security;

create policy "Collection owner can manage collection posts"
  on public.collection_posts for all using (
    exists (select 1 from public.collections where id = collection_id and user_id = auth.uid())
  );

-- Outfit items saved into a collection
create table if not exists public.collection_items (
  id             uuid default gen_random_uuid() primary key,
  collection_id  uuid references public.collections on delete cascade not null,
  outfit_item_id uuid references public.outfit_items on delete cascade not null,
  created_at     timestamptz not null default now(),
  unique (collection_id, outfit_item_id)
);

create index if not exists collection_items_coll_idx on public.collection_items (collection_id);

alter table public.collection_items enable row level security;

create policy "Collection owner can manage collection items"
  on public.collection_items for all using (
    exists (select 1 from public.collections where id = collection_id and user_id = auth.uid())
  );

-- ── Outfit Swipe Likes (Match feature) ────────────────────────
-- Records when a user fires 🔥 on someone else's outfit via the swipe screen.
-- A mutual like (A liked B's post AND B liked A's post) creates a match.

create table if not exists public.outfit_swipe_likes (
  id             uuid default gen_random_uuid() primary key,
  liker_id       uuid references public.profiles on delete cascade not null,
  post_id        uuid references public.posts on delete cascade not null,
  liked_user_id  uuid references public.profiles on delete cascade not null,
  created_at     timestamptz not null default now(),
  unique (liker_id, post_id)
);

create index if not exists swipe_likes_liker_idx      on public.outfit_swipe_likes (liker_id);
create index if not exists swipe_likes_liked_user_idx on public.outfit_swipe_likes (liked_user_id);
create index if not exists swipe_likes_created_idx    on public.outfit_swipe_likes (liker_id, created_at desc);

alter table public.outfit_swipe_likes enable row level security;

create policy "Users can insert their own swipe likes"
  on public.outfit_swipe_likes for insert with check (auth.uid() = liker_id);

create policy "Users can view their own likes and likes on their posts"
  on public.outfit_swipe_likes for select using (
    auth.uid() = liker_id or auth.uid() = liked_user_id
  );
