-- فرسان الحلقة لولي الأمر: أسماء الثلاثة الأوائل ونقاطهم فقط، دون فتح جدول الطلاب.
-- إضافة دالة فقط، لا تغيير في أي جدول أو سياسة. لا تُطبَّق قبل نسخة احتياطية وموافقة.
begin;
create or replace function public.circle_heroes(p_student uuid)
returns table(place integer, full_name text, points integer, is_mine boolean)
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with me as (
    -- الابن يجب أن يكون لصاحب الطلب نفسه، وإلا لا نتيجة
    select s.id, s.circle_id from public.students s
    where s.id = p_student and s.parent_id = auth.uid() and s.circle_id is not null
      and public.account_active()
  ), ranked as (
    -- المتساوون في النقاط لهم المركز نفسه، ولا يُتخطى المركز الذي بعدهم (الأول، الثاني، الثالث دائماً)
    select dense_rank() over (order by s.total_points desc)::int as place, s.id, s.full_name, s.total_points::int as points
    from public.students s join me on s.circle_id = me.circle_id
    where s.total_points > 0
  )
  select r.place, r.full_name, r.points, r.id = me.id
  from ranked r cross join me where r.place <= 3
  order by r.place, r.full_name
$function$;
revoke all on function public.circle_heroes(uuid) from public, anon, authenticated;
grant execute on function public.circle_heroes(uuid) to authenticated;
commit;
