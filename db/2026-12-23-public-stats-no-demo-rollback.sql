-- التراجع: نص الدالة كما كان قبل 2026-12-23. الصلاحيات لا تتغير.
create or replace function public.public_stats__acct_base()
returns json
language sql stable security definer set search_path to 'public'
as $function$
  select json_build_object(
    'circles_count', (select count(*) from circles),
    'students_count', (select count(*) from students),
    'total_verses_memorized', (
      select coalesce(sum(verses_count), 0)
      from memorization_log
      where date >= date_trunc('month', current_date)::date
    )
  );
$function$;
