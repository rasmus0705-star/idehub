begin;

-- ============ Hjælpere ============
create table if not exists public.hub_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.hub_is_member()
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (select 1 from public.hub_members where user_id = auth.uid());
$$;

create or replace function public.hub_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============ Projekter ============
create table if not exists public.hub_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  kind text not null default 'website'
    check (kind in ('website','app','event','other')),
  status text not null default 'idea'
    check (status in ('live','active','idea','paused','archived')),
  emoji text,
  color text,
  description text,
  next_task text,
  keywords text[] not null default '{}',
  status_url text check (status_url is null or status_url ~ '^https://'),
  freshness_url text check (freshness_url is null or freshness_url ~ '^https://'),
  freshness_json_path text,
  freshness_max_hours int not null default 48,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- ============ Links ============
create table if not exists public.hub_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid references public.hub_projects(id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  url text not null check (url ~ '^https?://'),
  type text not null default 'live'
    check (type in ('live','admin','repo','database','analytics','seo','docs','other')),
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  note text,
  sort_order int not null default 0,
  last_opened_at timestamptz,
  client_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ Idéer ============
create table if not exists public.hub_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid references public.hub_projects(id) on delete set null, -- null = Indbakke
  title text not null default '',
  body text not null default '',
  status text not null default 'new'
    check (status in ('new','considering','active','done','dropped')),
  tags text[] not null default '{}',
  priority smallint not null default 2 check (priority between 1 and 3),
  pinned boolean not null default false,
  remind_at timestamptz,
  reminder_done boolean not null default false,
  last_viewed_at timestamptz not null default now(),
  client_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ Vedhæftninger ============
create table if not exists public.hub_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  idea_id uuid not null references public.hub_ideas(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes int not null,
  created_at timestamptz not null default now()
);

-- ============ Site-status (skrives af GitHub Action) ============
create table if not exists public.hub_site_checks (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  http_status int,
  response_ms int,
  freshness_at timestamptz,
  error text
);

alter table public.hub_links add column if not exists is_archived boolean not null default false;

-- ============ Indeks ============
create index if not exists hub_links_user_idx   on public.hub_links (user_id, project_id);
create index if not exists hub_ideas_user_idx   on public.hub_ideas (user_id, status);
create index if not exists hub_ideas_remind_idx on public.hub_ideas (user_id, remind_at) where remind_at is not null;
create index if not exists hub_att_idea_idx     on public.hub_attachments (idea_id);
create index if not exists hub_checks_proj_idx  on public.hub_site_checks (project_id, checked_at desc);

-- ============ updated_at-triggere ============
drop trigger if exists hub_projects_updated on public.hub_projects;
create trigger hub_projects_updated before update on public.hub_projects
  for each row execute function public.hub_set_updated_at();

drop trigger if exists hub_links_updated on public.hub_links;
create trigger hub_links_updated before update on public.hub_links
  for each row execute function public.hub_set_updated_at();

drop trigger if exists hub_ideas_updated on public.hub_ideas;
create trigger hub_ideas_updated before update on public.hub_ideas
  for each row execute function public.hub_set_updated_at();

-- ============ RLS ============
alter table public.hub_members     enable row level security;
alter table public.hub_projects    enable row level security;
alter table public.hub_links       enable row level security;
alter table public.hub_ideas       enable row level security;
alter table public.hub_attachments enable row level security;
alter table public.hub_site_checks enable row level security;

-- members: man kan kun se sin egen række. Rækker indsættes manuelt i SQL Editor.
drop policy if exists hub_members_select on public.hub_members;
create policy hub_members_select on public.hub_members
  for select to authenticated using (user_id = (select auth.uid()));

-- projects
drop policy if exists hub_projects_select on public.hub_projects;
create policy hub_projects_select on public.hub_projects
  for select to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_projects_insert on public.hub_projects;
create policy hub_projects_insert on public.hub_projects
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_projects_update on public.hub_projects;
create policy hub_projects_update on public.hub_projects
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.hub_is_member())) with check (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_projects_delete on public.hub_projects;
create policy hub_projects_delete on public.hub_projects
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));

-- links (project_id skal tilhøre samme bruger)
drop policy if exists hub_links_select on public.hub_links;
create policy hub_links_select on public.hub_links
  for select to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_links_insert on public.hub_links;
create policy hub_links_insert on public.hub_links
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and (select public.hub_is_member())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_links_update on public.hub_links;
create policy hub_links_update on public.hub_links
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.hub_is_member()))
  with check (
    user_id = (select auth.uid()) and (select public.hub_is_member())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_links_delete on public.hub_links;
create policy hub_links_delete on public.hub_links
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));

-- ideas (samme mønster som links)
drop policy if exists hub_ideas_select on public.hub_ideas;
create policy hub_ideas_select on public.hub_ideas
  for select to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_ideas_insert on public.hub_ideas;
create policy hub_ideas_insert on public.hub_ideas
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and (select public.hub_is_member())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_ideas_update on public.hub_ideas;
create policy hub_ideas_update on public.hub_ideas
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.hub_is_member()))
  with check (
    user_id = (select auth.uid()) and (select public.hub_is_member())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_ideas_delete on public.hub_ideas;
create policy hub_ideas_delete on public.hub_ideas
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));

-- attachments (idéen skal tilhøre samme bruger)
drop policy if exists hub_att_select on public.hub_attachments;
create policy hub_att_select on public.hub_attachments
  for select to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));
drop policy if exists hub_att_insert on public.hub_attachments;
create policy hub_att_insert on public.hub_attachments
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and (select public.hub_is_member())
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and split_part(storage_path, '/', 2) = idea_id::text
    and exists (select 1 from public.hub_ideas i
                where i.id = idea_id and i.user_id = (select auth.uid()))
  );
drop policy if exists hub_att_delete on public.hub_attachments;
create policy hub_att_delete on public.hub_attachments
  for delete to authenticated using (user_id = (select auth.uid()) and (select public.hub_is_member()));

-- site checks: kun læsning via ejet projekt. Skrives med service role (omgår RLS).
drop policy if exists hub_checks_select on public.hub_site_checks;
create policy hub_checks_select on public.hub_site_checks
  for select to authenticated using ((select public.hub_is_member()) and exists (
    select 1 from public.hub_projects p
    where p.id = project_id and p.user_id = (select auth.uid())));

-- ============ Storage ============
insert into storage.buckets (id, name, public)
values ('hub-attachments', 'hub-attachments', false)
on conflict (id) do update set public = false;

drop policy if exists hub_storage_select on storage.objects;
create policy hub_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'hub-attachments'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select public.hub_is_member()));
drop policy if exists hub_storage_insert on storage.objects;
create policy hub_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'hub-attachments'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.hub_is_member()));
drop policy if exists hub_storage_delete on storage.objects;
create policy hub_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'hub-attachments'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select public.hub_is_member()));

revoke all on function public.hub_is_member() from public, anon, authenticated;
grant execute on function public.hub_is_member() to authenticated;
revoke all on function public.hub_set_updated_at() from public, anon, authenticated;

revoke all on public.hub_members, public.hub_projects, public.hub_links,
  public.hub_ideas, public.hub_attachments, public.hub_site_checks from public, anon, authenticated;
grant select on public.hub_members, public.hub_site_checks to authenticated;
grant select, insert, update, delete on public.hub_projects, public.hub_links, public.hub_ideas to authenticated;
grant select, insert, delete on public.hub_attachments to authenticated;
grant select on public.hub_members, public.hub_projects to service_role;
grant select, insert, delete on public.hub_site_checks to service_role;
grant usage on sequence public.hub_site_checks_id_seq to service_role;

-- Apply an owner check to IdéHub objects even when another app adds a permissive policy.
drop policy if exists hub_storage_anon_guard on storage.objects;
create policy hub_storage_anon_guard on storage.objects
  as restrictive for all to anon
  using (bucket_id <> 'hub-attachments')
  with check (bucket_id <> 'hub-attachments');

drop policy if exists hub_storage_member_guard on storage.objects;
create policy hub_storage_member_guard on storage.objects
  as restrictive for all to authenticated
  using (case when bucket_id = 'hub-attachments' then
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (select public.hub_is_member())
    else true end)
  with check (case when bucket_id = 'hub-attachments' then
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (select public.hub_is_member())
      and exists (select 1 from public.hub_ideas idea
        where idea.user_id = (select auth.uid()) and idea.id::text = (storage.foldername(name))[2])
    else true end);

update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf','image/jpeg']
where id = 'hub-attachments';

commit;

-- ============ Giv mig adgang (ret email) ============
-- insert into public.hub_members (user_id)
-- select id from auth.users where email = 'DIN@EMAIL.dk'
-- on conflict do nothing;
