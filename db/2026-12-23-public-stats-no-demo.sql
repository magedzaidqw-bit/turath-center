-- صفحة التبرع العامة: لا تُحسب الحلقتان التجريبيتان وطلابهما في الأعداد.
-- بالمعرّف لا بعلامة «غير رسمية»، لأن في الحلقات غير الرسمية حلقات حقيقية.
-- تغيير نص دالة واحدة فقط، والصلاحيات كما هي.
create or replace function public.public_stats__acct_base()
returns json
language sql stable security definer set search_path to 'public'
as $function$
  with demo as (
    select unnest(array[
      'e2c869f5-03c7-402a-bb7f-eee32817086d',
      'd9693b59-7aaf-4a21-a77e-64c409260c5e'
    ]::uuid[]) as id
  )
  select json_build_object(
    'circles_count', (select count(*) from circles c where c.id not in (select id from demo)),
    'students_count', (select count(*) from students s where s.circle_id is null or s.circle_id not in (select id from demo)),
    'total_verses_memorized', (
      select coalesce(sum(m.verses_count), 0)
      from memorization_log m
      where m.date >= date_trunc('month', current_date)::date
        and not exists (select 1 from students s where s.id = m.student_id and s.circle_id in (select id from demo))
    )
  );
$function$;
