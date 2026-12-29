-- يسمح للمستخدمين المسجّلين يعدّلوا المعاملات. شغّله مرة واحدة في Supabase → SQL Editor
grant update on public.transactions to authenticated;

drop policy if exists "auth update" on public.transactions;
create policy "auth update" on public.transactions for update to authenticated using (true) with check (true);
