-- اختبار نهاية الفصل: حفظ 30 + مراجعة 30 (يدخلهما المختبِر) + حضور 20 + سلوك 20 (من سجل الفصل)
begin;
alter table public.terms
  add column exam_date date,
  add column pass_total smallint not null default 80 check (pass_total between 0 and 100),
  add column pass_part_pct smallint not null default 0 check (pass_part_pct between 0 and 100);

create table public.exam_assignments (
  term_id uuid not null references public.terms(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  examiner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (term_id, circle_id)
);

create table public.exam_results (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.terms(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete cascade,
  circle_id uuid references public.circles(id) on delete set null,
  status text not null default 'present' check (status in ('present','absent','excused')),
  hifz numeric(4,1) check (hifz between 0 and 30),
  review numeric(4,1) check (review between 0 and 30),
  attendance numeric(4,1), behavior numeric(4,1), total numeric(5,1), passed boolean,
  entered_by uuid, approved_by uuid, approved_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (term_id, student_id)
);
create index on public.exam_results (term_id, circle_id);

create function public.is_examiner(tid uuid, cid uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.exam_assignments a join public.profiles p on p.id = a.examiner_id
    where a.term_id = tid and a.circle_id = cid and a.examiner_id = auth.uid() and p.role = 'teacher') $$;

-- المختبِر محفظ من حلقة أخرى، دون تبادل بين محفظين
create function public.exam_assignments_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare t uuid; t2 uuid;
begin
  if not exists (select 1 from public.profiles where id = new.examiner_id and role = 'teacher') then
    raise exception 'المختبِر يجب أن يكون محفظاً'; end if;
  select teacher_id, co_teacher_id into t, t2 from public.circles where id = new.circle_id;
  if new.examiner_id = t or new.examiner_id = t2 then
    raise exception 'لا يختبر المحفظ حلقته'; end if;
  if exists (select 1 from public.exam_assignments a join public.circles c on c.id = a.circle_id
             where a.term_id = new.term_id and a.circle_id <> new.circle_id
               and (c.teacher_id = new.examiner_id or c.co_teacher_id = new.examiner_id)
               and (a.examiner_id = t or a.examiner_id = t2)) then
    raise exception 'لا يجوز تبادل الاختبار بين محفظين'; end if;
  return new;
end $$;
create trigger exam_assignments_guard before insert or update on public.exam_assignments
  for each row execute function public.exam_assignments_guard();

create function public.exam_results_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.circle_id := public.student_circle(new.student_id);
  else
    new.term_id := old.term_id; new.student_id := old.student_id;
  end if;
  if not public.is_admin() then
    if tg_op = 'UPDATE' then
      if old.approved_at is not null then raise exception 'النتيجة معتمدة، راجع المدير'; end if;
      new.circle_id := public.student_circle(old.student_id);
    end if;
    new.attendance := null; new.behavior := null; new.total := null; new.passed := null;
    new.approved_by := null; new.approved_at := null;
    new.entered_by := auth.uid();
  end if;
  if new.status <> 'present' then new.hifz := null; new.review := null; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger exam_results_guard before insert or update on public.exam_results
  for each row execute function public.exam_results_guard();

alter table public.exam_assignments enable row level security;
alter table public.exam_results enable row level security;
create policy exam_assign_admin on public.exam_assignments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy exam_assign_read on public.exam_assignments for select to authenticated
  using (examiner_id = auth.uid() or public.is_circle_teacher(circle_id) or public.is_circle_supervisor(circle_id));
create policy exam_res_admin on public.exam_results for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy exam_res_read on public.exam_results for select to authenticated
  using (public.is_examiner(term_id, circle_id) or public.is_circle_supervisor(circle_id)
         or (public.is_circle_teacher(circle_id) and approved_at is not null));
create policy exam_res_insert on public.exam_results for insert to authenticated
  with check (public.is_examiner(term_id, public.student_circle(student_id)));
create policy exam_res_update on public.exam_results for update to authenticated
  using (public.is_examiner(term_id, public.student_circle(student_id)) and approved_at is null)
  with check (public.is_examiner(term_id, public.student_circle(student_id)));

-- قائمة حلقات الاختبار بحسب صلاحية المستخدم
create function public.exam_overview(p_term uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('circle_id', c.id, 'name', c.name, 'teacher_id', c.teacher_id, 'co_teacher_id', c.co_teacher_id,
      'teacher_name', c.teacher_name, 'examiner_id', a.examiner_id, 'examiner_name', p.full_name,
      'is_examiner', public.is_examiner(t.id, c.id), 'is_teacher', public.is_circle_teacher(c.id),
      'students', (select count(*) from public.students s where s.circle_id = c.id),
      'entered', case when public.is_admin() or public.is_circle_supervisor(c.id) or public.is_examiner(t.id, c.id)
        then (select count(*) from public.exam_results r where r.term_id = t.id and r.circle_id = c.id and (r.status <> 'present' or (r.hifz is not null and r.review is not null))) end,
      'approved', (select count(*) from public.exam_results r where r.term_id = t.id and r.circle_id = c.id and r.approved_at is not null)) x
    from public.terms t
    join public.circles c on c.is_official is not false and (t.pilot_circle_ids is null or c.id = any(t.pilot_circle_ids))
    left join public.exam_assignments a on a.term_id = t.id and a.circle_id = c.id
    left join public.profiles p on p.id = a.examiner_id
    where t.id = p_term
      and (public.is_admin() or public.is_circle_supervisor(c.id) or public.is_examiner(t.id, c.id) or public.is_circle_teacher(c.id))
      and (public.is_admin() or public.current_user_role() in ('supervisor','teacher'))
  ) q $$;

-- كشف حلقة: المقرر والسجل والنتيجة. المختبِر لا يرى الحضور والسلوك، والمحفظ لا يرى الدرجة قبل الاعتماد
create function public.exam_sheet(p_term uuid, p_circle uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare t public.terms; adm boolean; sup boolean; exm boolean; tch boolean; full_view boolean; out jsonb;
begin
  select * into t from public.terms where id = p_term;
  adm := public.is_admin(); sup := public.is_circle_supervisor(p_circle);
  exm := public.is_examiner(p_term, p_circle);
  tch := public.is_circle_teacher(p_circle) and public.current_user_role() = 'teacher';
  if t.id is null or not (coalesce(adm,false) or coalesce(sup,false) or coalesce(exm,false) or coalesce(tch,false)) then raise exception 'غير مصرح'; end if;
  full_view := adm or sup;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'name', s.full_name,
    'plan', (select to_jsonb(p) from public.student_plans p where p.term_id = t.id and p.student_id = s.id),
    'hifz_logs', (select coalesce(jsonb_agg(jsonb_build_object('surah_from', m.surah_from, 'ayah_from', m.ayah_from, 'surah_to', m.surah_to, 'ayah_to', m.ayah_to)), '[]'::jsonb)
        from public.memorization_log m where m.student_id = s.id and m.date between t.start_date and t.end_date),
    'review_logs', (select coalesce(jsonb_agg(jsonb_build_object('surah_from', m.surah_from, 'ayah_from', m.ayah_from, 'surah_to', m.surah_to, 'ayah_to', m.ayah_to)), '[]'::jsonb)
        from public.review_log m where m.student_id = s.id and m.date between t.start_date and t.end_date),
    'auto', case when full_view or tch then jsonb_build_object(
        'present', (select count(*) from public.attendance a where a.student_id = s.id and a.status = 'present' and a.date between t.start_date and t.end_date),
        'absent', (select count(*) from public.attendance a where a.student_id = s.id and a.status = 'absent' and a.date between t.start_date and t.end_date),
        'behavior_avg', (select avg(b.score) from public.behavior_log b where b.student_id = s.id and b.date between t.start_date and t.end_date)) end,
    'result', (select case when exm and not full_view then to_jsonb(r) - 'attendance' - 'behavior' - 'total' - 'passed' else to_jsonb(r) end
        from public.exam_results r where r.term_id = t.id and r.student_id = s.id and (full_view or exm or r.approved_at is not null))
  ) order by s.full_name), '[]'::jsonb) into out
  from public.students s where s.circle_id = p_circle;
  return out;
end $$;

-- الاعتماد (المدير): يثبّت درجتي الحضور والسلوك ويحسب المجموع والنجاح
create function public.exam_approve(p_term uuid, p_circle uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare t public.terms; r record; att numeric; beh numeric; n int := 0; bad jsonb := '[]'::jsonb;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'الاعتماد للمدير فقط'; end if;
  select * into t from public.terms where id = p_term;
  if not p_approve then
    update public.exam_results set approved_at = null, approved_by = null, attendance = null, behavior = null, total = null, passed = null
      where term_id = p_term and circle_id = p_circle and approved_at is not null;
    get diagnostics n = row_count;
    return jsonb_build_object('approved', n, 'incomplete', bad);
  end if;
  for r in select e.*, s.full_name from public.exam_results e join public.students s on s.id = e.student_id
           where e.term_id = p_term and e.circle_id = p_circle and e.approved_at is null order by s.full_name loop
    select round(20.0 * count(*) filter (where status = 'present') / nullif(count(*) filter (where status in ('present','absent')), 0), 1)
      into att from public.attendance where student_id = r.student_id and date between t.start_date and t.end_date;
    select round(avg(score) / 5.0 * 20, 1) into beh from public.behavior_log where student_id = r.student_id and date between t.start_date and t.end_date;
    if r.status = 'present' and (r.hifz is null or r.review is null or att is null or beh is null) then
      bad := bad || to_jsonb(r.full_name || ' (' || concat_ws('، ', case when r.hifz is null or r.review is null then 'درجة الاختبار' end,
              case when att is null then 'الحضور' end, case when beh is null then 'السلوك' end) || ')');
      continue;
    end if;
    update public.exam_results set attendance = att, behavior = beh,
      total = case when r.status = 'present' then r.hifz + r.review + att + beh end,
      passed = case r.status when 'present' then (r.hifz + r.review + att + beh >= t.pass_total
                 and r.hifz >= 30 * t.pass_part_pct / 100.0 and r.review >= 30 * t.pass_part_pct / 100.0)
               when 'absent' then false end,
      approved_at = now(), approved_by = auth.uid()
      where id = r.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('approved', n, 'incomplete', bad);
end $$;

revoke all on public.exam_assignments, public.exam_results from anon;
grant select, insert, update, delete on public.exam_assignments, public.exam_results to authenticated;
revoke all on function public.is_examiner(uuid,uuid), public.exam_overview(uuid), public.exam_sheet(uuid,uuid), public.exam_approve(uuid,uuid,boolean),
  public.exam_assignments_guard(), public.exam_results_guard() from public, anon;
grant execute on function public.is_examiner(uuid,uuid), public.exam_overview(uuid), public.exam_sheet(uuid,uuid), public.exam_approve(uuid,uuid,boolean) to authenticated;
commit;
