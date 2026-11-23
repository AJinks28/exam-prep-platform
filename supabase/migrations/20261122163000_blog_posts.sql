-- Migration 23: blogs (DEC-78, item 2 of the client's revision list).
--
-- blog_posts: one row per post. The body is plain text in a small format that the page
-- renders as React text (nothing here or in the page produces HTML), so the database only
-- limits its size. RLS on.
--
-- Who can do what (the same two layers as subjects, DEC-41, plus column lists):
--   anonymous visitors  read PUBLISHED posts, through a column list that leaves created_by out;
--   students            read published posts (same rows, every column except created_by);
--   an admin            reads every post, inserts one (created_by must be their own id), updates
--                       only the content columns (so slug and created_by cannot be changed
--                       through the API) and deletes one.
-- Nothing else is granted: id, created_at and updated_at have defaults and a trigger.

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null
    check (char_length(title) <= 150 and btrim(title, E' \t\r\n') <> ''),
  -- Made from the title when the post is created and never changed, so a rename cannot break
  -- a link. Lower-case letters and digits in words joined by single hyphens.
  slug text not null
    check (char_length(slug) <= 100 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  summary text not null
    check (char_length(summary) <= 300 and btrim(summary, E' \t\r\n') <> ''),
  body text not null
    check (char_length(body) <= 60000 and btrim(body, E' \t\r\n') <> ''),
  is_published boolean not null default false,
  -- When the post first went live. Kept when a post is unpublished and published again.
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_published_has_date
    check (not is_published or published_at is not null)
);

create unique index blog_posts_slug_key on public.blog_posts (slug);
-- The public list and the homepage read published posts, newest first.
create index blog_posts_published_idx on public.blog_posts (published_at desc, id)
  where is_published;

create trigger blog_posts_set_updated_at
  before update on public.blog_posts
  for each row execute function public.set_updated_at();

alter table public.blog_posts enable row level security;
revoke all on public.blog_posts from public, anon, authenticated;

grant select (id, title, slug, summary, body, is_published, published_at)
  on public.blog_posts to anon;
grant select (id, title, slug, summary, body, is_published, published_at, created_at, updated_at)
  on public.blog_posts to authenticated;
grant insert (title, slug, summary, body, is_published, published_at, created_by)
  on public.blog_posts to authenticated;
grant update (title, summary, body, is_published, published_at)
  on public.blog_posts to authenticated;
grant delete on public.blog_posts to authenticated;

create policy blog_posts_select_published on public.blog_posts
  for select to anon, authenticated
  using (is_published);

create policy blog_posts_select_admin on public.blog_posts
  for select to authenticated
  using ((select public.is_admin()));

create policy blog_posts_insert_admin on public.blog_posts
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));

create policy blog_posts_update_admin on public.blog_posts
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy blog_posts_delete_admin on public.blog_posts
  for delete to authenticated
  using ((select public.is_admin()));
