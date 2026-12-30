-- بوابة مؤقتة لدرجات اختبار لا يعتمد على الخطة: كل محفظ يكتب درجات حلقته (حفظ 40، تجويد 40، حضور 20)، والإدارة تفتحها وتغلقها.
-- لا وصول مباشراً إلى الجداول لأحد: كل قراءة وكتابة عبر الدوال أدناه. ولي الأمر والمشرف لا يريان شيئاً.
-- مستقلة عن exam_results (اختبار الفصل على الخطة). التراجع: db/2026-12-30-exam-marks-rollback.sql
begin;

create table public.mark_exams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index mark_exams_one_open on public.mark_exams ((true)) where closed_at is null;

create table public.mark_results (
  exam_id uuid not null references public.mark_exams(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  hifz numeric(4,1) check (hifz between 0 and 40),
  tajweed numeric(4,1) check (tajweed between 0 and 40),
  attend numeric(4,1) check (attend between 0 and 20),
  -- المجموع من 100، وهو فارغ ما دامت خانة ناقصة
  score numeric(4,1) generated always as (hifz + tajweed + attend) stored,
  absent boolean not null default false,
  entered_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (exam_id, student_id),
  check (absent = (num_nonnulls(hifz, tajweed, attend) = 0))
);
create index on public.mark_results (student_id);
create index on public.mark_results (entered_by);

-- حلقة أرسلت درجاتها: تُقفل على المحفظ حتى تعيدها الإدارة
create table public.mark_sent (
  exam_id uuid not null references public.mark_exams(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz not null default now(),
  primary key (exam_id, circle_id)
);
create index on public.mark_sent (circle_id);
create index on public.mark_sent (sent_by);

alter table public.mark_exams enable row level security;
alter table public.mark_results enable row level security;
alter table public.mark_sent enable row level security;
revoke all on public.mark_exams, public.mark_results, public.mark_sent from public, anon, authenticated;

create function public.marks_need_admin() returns void
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
begin
  if not (public.account_active() and public.is_admin()) then
    raise exception 'هذه الصفحة للمدير فقط' using errcode = '42501'; end if;
end $$;

create function public.marks_circle(p_exam uuid, p_circle uuid) returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'official', c.is_official is not false,
    'teacher', c.teacher_name, 'sent_at', (select sent_at from public.mark_sent where exam_id = p_exam and circle_id = c.id),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name, 'hifz', r.hifz, 'tajweed', r.tajweed, 'attend', r.attend, 'score', r.score, 'absent', coalesce(r.absent, false)) order by s.full_name, s.id), '[]'::jsonb)
      from public.students s left join public.mark_results r on r.exam_id = p_exam and r.student_id = s.id where s.circle_id = c.id))
  from public.circles c where c.id = p_circle $$;

-- ---------- المحفظ: حلقته فقط، وما دامت البوابة مفتوحة ----------
create function public.marks_my() returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare e public.mark_exams;
begin
  if not public.account_active() then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  select * into e from public.mark_exams where closed_at is null;
  if e.id is null or public.current_user_role() is distinct from 'teacher' then return null; end if;
  return jsonb_build_object('id', e.id, 'name', e.name, 'circles',
    (select coalesce(jsonb_agg(public.marks_circle(e.id, c.id) order by c.name), '[]'::jsonb) from public.circles c where public.is_circle_teacher(c.id)));
end $$;

-- p_rows: [{id, hifz, tajweed, attend, absent}]. تُقبل خانات ناقصة أثناء الإدخال، والصف الفارغ يمسح ما سبق. p_send يقفل الحلقة بعد اكتمال كل طلابها
create function public.marks_save(p_exam uuid, p_circle uuid, p_rows jsonb, p_send boolean) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare adm boolean := public.is_admin(); n int;
begin
  if not public.account_active() then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  if not (adm or (public.current_user_role() = 'teacher' and public.is_circle_teacher(p_circle))) then
    raise exception 'هذه ليست حلقتك' using errcode = '42501'; end if;
  -- قفل الاختبار يرتّب الحفظ والإرسال والإغلاق إن تزامنت
  perform 1 from public.mark_exams where id = p_exam and closed_at is null for update;
  if not found then raise exception 'أُغلقت بوابة الدرجات. تواصل مع الإدارة'; end if;
  if not adm and exists (select 1 from public.mark_sent where exam_id = p_exam and circle_id = p_circle) then
    raise exception 'أُرسلت درجات هذه الحلقة. للتعديل تواصل مع الإدارة'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
      where not exists (select 1 from public.students s where s.id = (x->>'id')::uuid and s.circle_id = p_circle)) then
    raise exception 'تغيّر طلاب الحلقة. حدّث الصفحة'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
      cross join lateral (values ((x->>'hifz')::numeric, 40), ((x->>'tajweed')::numeric, 40), ((x->>'attend')::numeric, 20)) d(g, top)
      where g not between 0 and top or g <> round(g, 1)) then
    raise exception 'الحفظ من 40، والتجويد من 40، والحضور من 20'; end if;
  delete from public.mark_results r using jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
    where r.exam_id = p_exam and r.student_id = (x->>'id')::uuid and num_nonnulls(x->>'hifz', x->>'tajweed', x->>'attend') = 0 and coalesce((x->>'absent')::boolean, false) = false;
  insert into public.mark_results (exam_id, student_id, hifz, tajweed, attend, absent, entered_by)
    select p_exam, (x->>'id')::uuid, case when not a then (x->>'hifz')::numeric end, case when not a then (x->>'tajweed')::numeric end,
      case when not a then (x->>'attend')::numeric end, a, auth.uid()
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x cross join lateral (select coalesce((x->>'absent')::boolean, false) a) y
    where a or num_nonnulls(x->>'hifz', x->>'tajweed', x->>'attend') > 0
  on conflict (exam_id, student_id) do update set hifz = excluded.hifz, tajweed = excluded.tajweed, attend = excluded.attend, absent = excluded.absent, entered_by = excluded.entered_by, updated_at = now()
    where (public.mark_results.hifz, public.mark_results.tajweed, public.mark_results.attend, public.mark_results.absent)
      is distinct from (excluded.hifz, excluded.tajweed, excluded.attend, excluded.absent);
  if p_send then
    select count(*) into n from public.students s where s.circle_id = p_circle
      and not exists (select 1 from public.mark_results r where r.exam_id = p_exam and r.student_id = s.id and (r.absent or r.score is not null));
    if n > 0 then raise exception 'بقي % بلا درجة كاملة ولا غياب', n; end if;
    insert into public.mark_sent (exam_id, circle_id, sent_by) values (p_exam, p_circle, auth.uid()) on conflict do nothing;
  end if;
end $$;

-- ---------- الإدارة ----------
create function public.marks_open(p_name text) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.marks_need_admin();
  if exists (select 1 from public.mark_exams where closed_at is null) then raise exception 'توجد بوابة مفتوحة'; end if;
  insert into public.mark_exams (name) values (trim(p_name));
end $$;

-- الإغلاق يخفي البوابة عن المحفظين وتبقى الدرجات. وإعادة الفتح لآخر اختبار فقط
create function public.marks_close(p_exam uuid, p_close boolean) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.marks_need_admin();
  if not p_close and p_exam is distinct from (select id from public.mark_exams order by opened_at desc limit 1) then raise exception 'يُعاد فتح آخر اختبار فقط'; end if;
  update public.mark_exams set closed_at = case when p_close then now() end where id = p_exam and (closed_at is null) = p_close;
  if not found then raise exception 'تغيّرت حالة البوابة. حدّث الصفحة'; end if;
end $$;

create function public.marks_return(p_exam uuid, p_circle uuid) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.marks_need_admin();
  delete from public.mark_sent where exam_id = p_exam and circle_id = p_circle;
end $$;

-- آخر اختبار، مفتوحاً كان أو مغلقاً، بكل حلقاته
create function public.marks_admin() returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare e public.mark_exams;
begin
  perform public.marks_need_admin();
  select * into e from public.mark_exams order by opened_at desc limit 1;
  if e.id is null then return null; end if;
  return jsonb_build_object('id', e.id, 'name', e.name, 'open', e.closed_at is null, 'circles',
    (select coalesce(jsonb_agg(public.marks_circle(e.id, c.id) order by c.name), '[]'::jsonb) from public.circles c
      where exists (select 1 from public.students s where s.circle_id = c.id)));
end $$;

revoke all on function public.marks_need_admin(), public.marks_circle(uuid,uuid), public.marks_my(), public.marks_save(uuid,uuid,jsonb,boolean),
  public.marks_open(text), public.marks_close(uuid,boolean), public.marks_return(uuid,uuid), public.marks_admin() from public, anon, authenticated;
grant execute on function public.marks_my(), public.marks_save(uuid,uuid,jsonb,boolean), public.marks_open(text), public.marks_close(uuid,boolean),
  public.marks_return(uuid,uuid), public.marks_admin() to authenticated;
commit;
