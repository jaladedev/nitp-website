create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text, email text,
  role text not null default 'member' check (role in ('admin','member')),
  created_at timestamptz not null default now()
);

-- Role is never taken from signup data.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, new.raw_user_meta_data->>'name', new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, email) select id, email from auth.users;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create table public.news (
  id bigint generated always as identity primary key, title text not null, slug text not null unique,
  content text not null, image text, is_published boolean not null default false,
  published_at timestamptz, created_at timestamptz not null default now());
create table public.events (
  id bigint generated always as identity primary key, title text not null, description text,
  location text, start_date date not null, end_date date, banner text,
  created_at timestamptz not null default now());
create table public.projects (
  id bigint generated always as identity primary key, title text not null, slug text not null unique,
  summary text not null, body text not null, cover text, published boolean not null default false,
  created_at timestamptz not null default now());
create table public.partners (
  id bigint generated always as identity primary key, name text not null, logo text, website text,
  created_at timestamptz not null default now());
create table public.galleries (
  id bigint generated always as identity primary key, title text not null, caption text,
  image text not null, created_at timestamptz not null default now());
create table public.resource_files (
  id bigint generated always as identity primary key, title text not null, file text not null,
  description text, created_at timestamptz not null default now());
create table public.contact_messages (
  id bigint generated always as identity primary key,
  name text not null check (length(name) <= 200),
  email text not null check (length(email) <= 320),
  message text not null check (length(message) <= 5000),
  created_at timestamptz not null default now());

do $$
declare t text; visible text;
begin
  foreach t in array array['news','events','projects','partners','galleries','resource_files'] loop
    visible := case t when 'news' then 'is_published or public.is_admin()'
                      when 'projects' then 'published or public.is_admin()'
                      else 'true' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read" on public.%I for select using (%s)', t, visible);
    execute format('create policy "admin write" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('grant select on public.%I to anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "own or admin read" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "admin update" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, update on public.profiles to authenticated;

alter table public.contact_messages enable row level security;
create policy "anyone can send" on public.contact_messages for insert with check (true);
create policy "admin read" on public.contact_messages for select to authenticated using (public.is_admin());
grant insert on public.contact_messages to anon, authenticated;
grant select on public.contact_messages to authenticated;

insert into storage.buckets (id, name, public) values ('media', 'media', true);
create policy "admin media" on storage.objects for all to authenticated
  using (bucket_id = 'media' and public.is_admin()) with check (bucket_id = 'media' and public.is_admin());
