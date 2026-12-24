-- تراجع كامل عن db/2026-12-24-rewards-iban.sql
-- قبله: تُفرَّغ شهادات iban-certs من البرنامج («حذف بيانات الجميع») أو من لوحة Supabase، لأن التخزين لا يُحذف من SQL.
-- ثم يُحذف المجلد iban-certs نفسه من لوحة Supabase. تحذير: يحذف هذا الملف أرقام الآيبان المسجلة.
begin;
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'iban-certs') then raise exception 'فرّغ مجلد iban-certs أولاً'; end if;
end $$;
drop policy if exists iban_certs_insert on storage.objects;
drop policy if exists iban_certs_read on storage.objects;
drop policy if exists iban_certs_delete on storage.objects;
drop function if exists public.reward_prev(uuid); -- نوع نتيجتها هو الجدول
drop table if exists public.reward_accounts, public.reward_winners, public.reward_rounds;
drop function if exists public.reward_can_upload(), public.reward_same(uuid,uuid,text,text), public.reward_submit(uuid,text,text,text,text,text,text),
  public.reward_my(), public.reward_again(uuid), public.reward_forget(uuid,boolean), public.reward_orphans(), public.reward_close(), public.reward_review(uuid,boolean,text,timestamptz), public.reward_admin_list(),
  public.reward_set_winners(uuid[],uuid[]), public.reward_start(text), public.reward_open_round(), public.reward_need_admin(), public.reward_iban_ok(text), public.reward_civil_ok(text);
commit;
