-- شغّل هذا الملف مرة واحدة في Supabase > SQL Editor
-- بيعمل جدول العملاء ويملّيه بالأسماء الموجودة فعلاً في المعاملات.

create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

-- منع تكرار نفس الاسم (بدون حساسية لحالة الأحرف)
create unique index if not exists clients_name_unique on public.clients (lower(trim(name)));

alter table public.clients enable row level security;

grant select, insert on public.clients to authenticated;

drop policy if exists "auth select clients" on public.clients;
drop policy if exists "auth insert clients" on public.clients;
create policy "auth select clients" on public.clients for select to authenticated using (true);
create policy "auth insert clients" on public.clients for insert to authenticated with check (true);

-- نقل العملاء الموجودين في المعاملات للجدول الجديد
insert into public.clients (name)
select distinct on (lower(trim(client_name))) trim(client_name)
from public.transactions
where length(trim(client_name)) > 0
on conflict do nothing;
