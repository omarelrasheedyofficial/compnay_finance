-- شغّله مرة واحدة في Supabase → SQL Editor
-- بيضيف نوع المعاملة: in = داخل، out = خارج. المعاملات القديمة كلها هتبقى داخل.
alter table public.transactions
  add column if not exists direction text not null default 'in' check (direction in ('in', 'out'));
