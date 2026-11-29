-- خطة الحفظ الفصلية (المرحلة الأولى). إضافة فقط: لا يعدّل أي جدول أو بيانات موجودة.
-- طُبِّق على قاعدة البيانات في 29 نوفمبر 2026.
begin;

create table public.terms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  open_date date not null,            -- تظهر الميزة للمحفظ والمشرف ابتداءً من هذا التاريخ
  plan_deadline date not null,        -- آخر موعد لإدخال الخطط
  pilot_circle_ids uuid[],            -- فارغ = كل الحلقات
  created_at timestamptz not null default now(),
  check (end_date > start_date),
  check (plan_deadline >= open_date)
);

create table public.student_plans (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.terms(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete cascade,
  direction text not null default 'desc' check (direction in ('desc','asc')),
  start_surah int not null check (start_surah between 1 and 114),
  start_ayah int not null check (start_ayah >= 1),
  target_surah int not null check (target_surah between 1 and 114),
  target_ayah int not null check (target_ayah >= 1),
  status text not null default 'submitted' check (status in ('submitted','approved','returned')),
  supervisor_note text,
  created_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (term_id, student_id)
);
create index student_plans_student on public.student_plans(student_id);

create or replace function public.is_circle_supervisor(cid uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.supervisor_circles s join public.profiles p on p.id = s.supervisor_id
                 where s.circle_id = cid and s.supervisor_id = auth.uid() and p.role = 'supervisor')
$$;

-- حلقة الطالب الحالية: إذا انتقل الطالب انتقلت صلاحية خطته معه
create or replace function public.student_circle(sid uuid) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select circle_id from public.students where id = sid
$$;

-- يمنع المحفظ من اعتماد خطته أو تعديلها بعد الاعتماد
create or replace function public.student_plans_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare approver boolean;
begin
  if tg_op = 'UPDATE' then
    if new.student_id <> old.student_id or new.term_id <> old.term_id then
      raise exception 'لا يمكن نقل الخطة إلى طالب أو فصل آخر';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
  end if;
  new.updated_at := now();
  approver := public.is_admin() or public.is_circle_supervisor(public.student_circle(new.student_id));
  if not approver then
    if tg_op = 'UPDATE' and old.status = 'approved' then
      raise exception 'الخطة معتمدة، اطلب من المشرف إعادتها للتعديل';
    end if;
    new.status := 'submitted';
    new.approved_by := null; new.approved_at := null;
    if tg_op = 'UPDATE' then new.supervisor_note := old.supervisor_note; else new.supervisor_note := null; end if;
  elsif new.status = 'approved' then
    if tg_op = 'INSERT' or old.status <> 'approved' then
      new.approved_by := auth.uid(); new.approved_at := now();
    else
      new.approved_by := old.approved_by; new.approved_at := old.approved_at;
    end if;
  else
    new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
create trigger student_plans_guard before insert or update on public.student_plans
  for each row execute function public.student_plans_guard();

alter table public.terms enable row level security;
alter table public.student_plans enable row level security;

create policy terms_read on public.terms for select to authenticated
  using (public.current_user_role() in ('admin','supervisor','teacher'));
create policy terms_admin on public.terms for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy plans_admin on public.student_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy plans_supervisor on public.student_plans for all to authenticated
  using (public.is_circle_supervisor(public.student_circle(student_id))) with check (public.is_circle_supervisor(public.student_circle(student_id)));
create policy plans_teacher_select on public.student_plans for select to authenticated
  using (public.is_circle_teacher(public.student_circle(student_id)));
create policy plans_teacher_insert on public.student_plans for insert to authenticated
  with check (public.is_circle_teacher(public.student_circle(student_id)));
create policy plans_teacher_update on public.student_plans for update to authenticated
  using (public.is_circle_teacher(public.student_circle(student_id))) with check (public.is_circle_teacher(public.student_circle(student_id)));

revoke all on public.terms, public.student_plans from anon;
grant select, insert, update, delete on public.terms, public.student_plans to authenticated;
revoke execute on function public.is_circle_supervisor(uuid), public.student_circle(uuid) from anon, public;
grant execute on function public.is_circle_supervisor(uuid), public.student_circle(uuid) to authenticated;
revoke execute on function public.student_plans_guard() from anon, public, authenticated;

commit;
