-- إقفال تقرير أي شهر على المحفظ بعد يوم 10 من الشهر التالي (بتوقيت الكويت). المدير مستثنى.
create or replace function public.monthly_reports_close_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if (now() at time zone 'Asia/Kuwait')::date > (make_date(new.year, new.month, 1) + interval '1 month 9 days')::date
     or (tg_op = 'UPDATE' and (now() at time zone 'Asia/Kuwait')::date > (make_date(old.year, old.month, 1) + interval '1 month 9 days')::date) then
    raise exception 'أُقفل إرسال تقرير هذا الشهر، تواصل مع إدارة المركز';
  end if;
  return new;
end $$;
revoke execute on function public.monthly_reports_close_guard() from public, anon, authenticated;
drop trigger if exists monthly_reports_close_guard on public.monthly_reports;
create trigger monthly_reports_close_guard before insert or update on public.monthly_reports
  for each row execute function public.monthly_reports_close_guard();
-- التراجع: drop trigger monthly_reports_close_guard on public.monthly_reports; drop function public.monthly_reports_close_guard();
