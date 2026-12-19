

create table if not exists public.transactions (
  id            uuid primary key default gen_random_uuid(),
  client_name   text not null,
  amount        numeric(12,2) not null check (amount >= 0),
  method        text not null check (method in ('cash','instapay','vodafone')),
  evidence_path text,
  notes         text,
  created_at    timestamptz not null default now()
);

alter table public.transactions enable row level security;

-- صلاحية الوصول للمستخدمين المسجّلين (مطلوبة في مشاريع Supabase الجديدة)
grant usage on schema public to authenticated;
grant select, insert, delete on public.transactions to authenticated;

-- أي مستخدم مسجّل دخول فقط يقدر يقرأ/يضيف/يحذف
create policy "auth select" on public.transactions for select to authenticated using (true);
create policy "auth insert" on public.transactions for insert to authenticated with check (true);
create policy "auth delete" on public.transactions for delete to authenticated using (true);

-- مخزن الصور (خاص)
insert into storage.buckets (id, name, public) values ('evidence', 'evidence', false)
on conflict (id) do nothing;

create policy "evidence select" on storage.objects for select to authenticated using (bucket_id = 'evidence');
create policy "evidence insert" on storage.objects for insert to authenticated with check (bucket_id = 'evidence');
create policy "evidence delete" on storage.objects for delete to authenticated using (bucket_id = 'evidence');
