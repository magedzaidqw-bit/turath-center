-- مكافآت المتفوقين: جمع رقم الآيبان وشهادته من ولي الأمر.
-- لا وصول مباشراً إلى الجداول لأحد: كل قراءة وكتابة عبر الدوال أدناه.
-- المدير يرى كل شيء، وولي الأمر أبناءه فقط، والمحفظ والمشرف لا يريان شيئاً.
-- التراجع: db/2026-12-24-rewards-iban-rollback.sql
begin;

create table public.reward_rounds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
-- جولة مفتوحة واحدة في كل وقت
create unique index reward_rounds_one_open on public.reward_rounds ((true)) where closed_at is null;

create table public.reward_winners (
  round_id uuid not null references public.reward_rounds(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (round_id, student_id)
);
create index on public.reward_winners (student_id);

-- تبقى بعد إغلاق الجولة حتى يؤكدها ولي الأمر بضغطة في المكافأة القادمة، ويحذفها المدير متى شاء (reward_forget)
create table public.reward_accounts (
  round_id uuid not null,
  student_id uuid not null,
  -- الرقم المدني والجنسية كما أدخلهما ولي الأمر للكشف، ولا يُعدَّل بهما سجل الطالب. العمر يُحسب من الرقم المدني
  civil_id text not null check (civil_id ~ '^[23][0-9]{11}$'),
  nationality text not null check (length(nationality) between 2 and 40),
  relation text not null check (relation in ('parent','student')), -- الإدارة الرئيسية تقبل حساب ولي الأمر أو الطالب فقط
  holder text not null check (length(holder) between 2 and 120),
  iban text not null,
  cert_path text not null,
  status text not null default 'sent' check (status in ('sent','ok','fix')),
  reason text check (length(reason) <= 200),
  submitted_by uuid not null references public.profiles(id) on delete cascade, -- حذف الحساب يحذف بياناته البنكية
  submitted_at timestamptz not null default clock_timestamp(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  primary key (round_id, student_id),
  foreign key (round_id, student_id) references public.reward_winners(round_id, student_id) on delete cascade
);
create index on public.reward_accounts (submitted_by);
create index on public.reward_accounts (reviewed_by);

alter table public.reward_rounds enable row level security;
alter table public.reward_winners enable row level security;
alter table public.reward_accounts enable row level security;
revoke all on public.reward_rounds, public.reward_winners, public.reward_accounts from public, anon, authenticated;

-- آيبان الكويت: 30 خانة مع رقم التحقق (ISO 13616، باقي القسمة على 97 = 1)
create function public.reward_iban_ok(p text) returns boolean
language plpgsql immutable set search_path to 'public', 'pg_temp' as $$
declare s text; c text; r int := 0; i int;
begin
  if p is null or p !~ '^KW[0-9]{2}[A-Z]{4}[A-Z0-9]{22}$' then return false; end if;
  s := substr(p, 5) || substr(p, 1, 4);
  for i in 1..length(s) loop
    c := substr(s, i, 1);
    if c ~ '[0-9]' then r := (r * 10 + c::int) % 97;
    else r := (r * 100 + ascii(c) - 55) % 97; end if;
  end loop;
  return r = 1;
end $$;
alter table public.reward_accounts add constraint reward_accounts_iban_ok check (public.reward_iban_ok(iban));

-- الرقم المدني الكويتي: خانة القرن (2 أو 3) ثم تاريخ الميلاد سنة وشهر ويوم
create function public.reward_civil_ok(p text) returns boolean
language plpgsql stable set search_path to 'public', 'pg_temp' as $$
begin
  if p is null or p !~ '^[23][0-9]{11}$' then return false; end if;
  return make_date(1700 + substr(p, 1, 1)::int * 100 + substr(p, 2, 2)::int, substr(p, 4, 2)::int, substr(p, 6, 2)::int) < current_date;
exception when datetime_field_overflow then return false;
end $$;

create function public.reward_need_admin() returns void
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
begin
  if not (public.account_active() and public.is_admin()) then
    raise exception 'هذه الصفحة للمدير فقط' using errcode = '42501'; end if;
end $$;

create function public.reward_open_round() returns uuid
language sql stable security definer set search_path to 'public', 'pg_temp' as
$$ select id from public.reward_rounds where closed_at is null $$;

-- آخر بيانات الطالب من جولة سابقة، ولا تُعاد إلا إن كانت معتمدة
create function public.reward_prev(p_student uuid) returns public.reward_accounts
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select x from (select a from public.reward_accounts a join public.reward_rounds r on r.id = a.round_id
    where a.student_id = p_student and r.closed_at is not null order by r.closed_at desc limit 1) t(x) where (x).status = 'ok' $$;

-- ---------- المدير ----------
create function public.reward_start(p_name text) returns uuid
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v uuid;
begin
  perform public.reward_need_admin();
  if public.reward_open_round() is not null then raise exception 'توجد مكافآت مفتوحة لم تُغلق بعد'; end if;
  insert into public.reward_rounds (name) values (trim(p_name)) returning id into v;
  return v;
end $$;

create function public.reward_set_winners(p_add uuid[], p_remove uuid[]) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v uuid := public.reward_open_round();
begin
  perform public.reward_need_admin();
  if v is null then raise exception 'لا توجد مكافآت مفتوحة'; end if;
  if exists (select 1 from public.reward_accounts where round_id = v and student_id = any(coalesce(p_remove, '{}'))) then
    raise exception 'لا يُزال طالب أُرسلت بياناته'; end if;
  delete from public.reward_winners where round_id = v and student_id = any(coalesce(p_remove, '{}'));
  insert into public.reward_winners (round_id, student_id)
    select v, s.id from public.students s where s.id = any(coalesce(p_add, '{}')) on conflict do nothing;
end $$;

create function public.reward_admin_list() returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare v uuid := public.reward_open_round();
begin
  perform public.reward_need_admin();
  return jsonb_build_object(
    'round', (select jsonb_build_object('id', id, 'name', name) from public.reward_rounds where id = v),
    'students', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.full_name, 'circle', coalesce(c.name, 'بلا حلقة'), 'phone', s.parent_phone,
        'has_account', s.parent_id is not null, 'win', w.student_id is not null,
        'status', case when w.student_id is null then null else coalesce(a.status, 'none') end,
        'civil', a.civil_id, 'civil_db', s.civil_id, 'nat', a.nationality, 'relation', a.relation, 'holder', a.holder, 'iban', a.iban,
        'cert', a.cert_path, 'reason', a.reason, 'at', a.submitted_at,
        'saved', exists (select 1 from public.reward_accounts z where z.student_id = s.id),
        'prev', case when w.student_id is not null and a.student_id is null and p.student_id is not null then jsonb_build_object('holder', p.holder, 'last4', right(p.iban, 4)) end)
        order by c.name nulls last, s.full_name, s.id), '[]'::jsonb)
      from public.students s
      left join public.circles c on c.id = s.circle_id
      left join public.reward_winners w on w.round_id = v and w.student_id = s.id
      left join public.reward_accounts a on a.round_id = v and a.student_id = s.id
      left join lateral public.reward_prev(s.id) p on true));
end $$;

-- p_seen: وقت الإرسال الذي رآه المدير؛ إن عدّل ولي الأمر بعده يُرفض الاعتماد حتى يرى المدير الجديد
create function public.reward_review(p_student uuid, p_ok boolean, p_reason text, p_seen timestamptz) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.reward_need_admin();
  if p_ok is null or (not p_ok and length(trim(coalesce(p_reason, ''))) < 2) then raise exception 'اختر سبب الإعادة'; end if;
  update public.reward_accounts set status = case when p_ok then 'ok' else 'fix' end,
      reason = case when p_ok then null else trim(p_reason) end, reviewed_by = auth.uid(), reviewed_at = now()
    where round_id = public.reward_open_round() and student_id = p_student and submitted_at = p_seen;
  if not found then raise exception 'تغيّرت البيانات بعد فتحها. حدّث الصفحة وراجعها من جديد'; end if;
end $$;

-- إنهاء الجولة بعد الصرف. البيانات تبقى محفوظة للمكافأة القادمة
create function public.reward_close() returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.reward_need_admin();
  update public.reward_rounds set closed_at = now() where closed_at is null;
  if not found then raise exception 'لا توجد مكافآت مفتوحة'; end if;
end $$;

-- حذف اختياري لبيانات طالب واحد أو الجميع. تعيد مسارات الشهادات التي لم يعد يستعملها أحد لتحذفها الواجهة (التخزين لا يُحذف من SQL)
create function public.reward_forget(p_student uuid, p_all boolean) returns text[]
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v text[];
begin
  perform public.reward_need_admin();
  if (p_student is null) = (p_all is not true) then raise exception 'حدد الطالب'; end if;
  select array_agg(distinct cert_path) into v from public.reward_accounts where p_all or student_id = p_student;
  delete from public.reward_accounts where p_all or student_id = p_student;
  if p_all then return array(select name from storage.objects where bucket_id = 'iban-certs'); end if;
  return array(select x from unnest(v) x where not exists (select 1 from public.reward_accounts where cert_path = x));
end $$;

-- شهادات متروكة: استُبدلت، أو حُذف صاحبها. مهلة يوم حتى لا تُمس شهادة رُفعت ولم تُرسل بعد
create function public.reward_orphans() returns text[]
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform public.reward_need_admin();
  return array(select o.name from storage.objects o where o.bucket_id = 'iban-certs' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.reward_accounts a where a.cert_path = o.name));
end $$;

-- ---------- ولي الأمر (والمدير نيابة عنه) ----------
create function public.reward_my() returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
begin
  if not public.account_active() then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.full_name, 'status', coalesce(a.status, 'none'), 'reason', a.reason,
      'civil', coalesce(a.civil_id, case when p.submitted_by = auth.uid() then p.civil_id end, s.civil_id),
      'nat', coalesce(a.nationality, case when p.submitted_by = auth.uid() then p.nationality end), 'relation', a.relation, 'holder', a.holder,
      'bank', substr(a.iban, 5, 4), 'last4', right(a.iban, 4),
      -- الرقم كاملاً لمن أدخله فقط، ليصححه دون كتابته من جديد
      'iban', case when a.submitted_by = auth.uid() and a.status <> 'ok' then a.iban end,
      'cert', case when a.submitted_by = auth.uid() then a.cert_path end,
      -- الحساب السابق لمن أدخله نفسه فقط
      'prev', case when a.student_id is null and p.submitted_by = auth.uid() then jsonb_build_object('holder', p.holder, 'last4', right(p.iban, 4)) end) order by s.full_name, s.id), '[]'::jsonb)
    from public.reward_winners w
    join public.students s on s.id = w.student_id
    left join public.reward_accounts a on a.round_id = w.round_id and a.student_id = w.student_id
    left join lateral public.reward_prev(s.id) p on true
    where w.round_id = public.reward_open_round() and s.parent_id = auth.uid());
end $$;

create function public.reward_submit(p_student uuid, p_civil text, p_nat text, p_relation text, p_holder text, p_iban text, p_cert text) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v uuid := public.reward_open_round(); v_iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
begin
  if not public.account_active() then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  if not (public.is_admin() or exists (select 1 from public.students where id = p_student and parent_id = auth.uid())) then
    raise exception 'غير مصرح' using errcode = '42501'; end if;
  if not exists (select 1 from public.reward_winners where round_id = v and student_id = p_student) then
    raise exception 'لا يوجد طلب آيبان لهذا الطالب'; end if;
  if not public.reward_iban_ok(v_iban) then raise exception 'رقم الآيبان غير صحيح'; end if;
  if not public.reward_civil_ok(p_civil) then raise exception 'الرقم المدني للطالب غير صحيح'; end if;
  if length(trim(coalesce(p_nat, ''))) < 2 then raise exception 'اختر جنسية الطالب'; end if;
  if p_relation is null or p_relation not in ('parent','student') then
    raise exception 'حدد الحساب باسم من'; end if;
  if length(trim(coalesce(p_holder, ''))) < 2 then raise exception 'اكتب اسم صاحب الحساب'; end if;
  -- الشهادة ملف رفعه صاحب الطلب نفسه
  if split_part(coalesce(p_cert, ''), '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects where bucket_id = 'iban-certs' and name = p_cert) then
    raise exception 'أرفق صورة الشهادة'; end if;
  insert into public.reward_accounts as a (round_id, student_id, civil_id, nationality, relation, holder, iban, cert_path, submitted_by)
    values (v, p_student, p_civil, trim(p_nat), p_relation, trim(p_holder), v_iban, p_cert, auth.uid())
  on conflict (round_id, student_id) do update set civil_id = excluded.civil_id, nationality = excluded.nationality, relation = excluded.relation,
      holder = excluded.holder, iban = excluded.iban, cert_path = excluded.cert_path, submitted_by = excluded.submitted_by,
      status = 'sent', reason = null, submitted_at = clock_timestamp(), reviewed_by = null, reviewed_at = null
    where a.status <> 'ok';
  if not found then raise exception 'اعتمدت الإدارة هذه البيانات. للتعديل تواصل مع المركز'; end if;
end $$;

-- الحساب نفسه المرسل لأخيه، مع الرقم المدني والجنسية لهذا الابن
create function public.reward_same(p_student uuid, p_from uuid, p_civil text, p_nat text) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare a public.reward_accounts;
begin
  select x.* into a from public.reward_accounts x join public.students s on s.id = x.student_id
    where x.round_id = public.reward_open_round() and x.student_id = p_from and x.submitted_by = auth.uid()
      and s.parent_id = auth.uid() and x.relation <> 'student' and x.status <> 'fix';
  if not found then raise exception 'تعذر نسخ بيانات الأخ. أدخل الرقم'; end if;
  perform public.reward_submit(p_student, p_civil, p_nat, a.relation, a.holder, a.iban, a.cert_path);
end $$;

-- مكافأة جديدة على الحساب السابق المعتمد نفسه: تُعتمد مباشرة لأن المدير راجعها من قبل ولم تتغير
create function public.reward_again(p_student uuid) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v uuid := public.reward_open_round(); p public.reward_accounts := public.reward_prev(p_student);
begin
  if not public.account_active() then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  if not (public.is_admin() or (coalesce(p.submitted_by = auth.uid(), false) and exists (select 1 from public.students where id = p_student and parent_id = auth.uid()))) then
    raise exception 'لا يوجد حساب سابق معتمد. أدخل الرقم'; end if;
  if p.student_id is null then raise exception 'لا يوجد حساب سابق معتمد. أدخل الرقم'; end if;
  if not exists (select 1 from public.reward_winners where round_id = v and student_id = p_student) then
    raise exception 'لا يوجد طلب آيبان لهذا الطالب'; end if;
  insert into public.reward_accounts (round_id, student_id, civil_id, nationality, relation, holder, iban, cert_path, status, submitted_by, reviewed_by, reviewed_at)
    values (v, p_student, p.civil_id, p.nationality, p.relation, p.holder, p.iban, p.cert_path, 'ok', p.submitted_by, p.reviewed_by, p.reviewed_at)
    on conflict do nothing;
  if not found then raise exception 'أُرسلت بيانات هذا الطالب من قبل. حدّث الصفحة'; end if;
end $$;

-- يرفع الشهادة المديرُ، أو وليُّ أمر متفوق لم تُعتمد بياناته، وبحد 15 ملفاً في الشهر
create function public.reward_can_upload() returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select public.account_active() and public.reward_open_round() is not null and (public.is_admin() or (
    exists (select 1 from public.reward_winners w join public.students s on s.id = w.student_id
      left join public.reward_accounts a on a.round_id = w.round_id and a.student_id = w.student_id
      where w.round_id = public.reward_open_round() and s.parent_id = auth.uid() and coalesce(a.status, 'none') <> 'ok')
    and (select count(*) from storage.objects where bucket_id = 'iban-certs' and name like auth.uid()::text || '/%' and created_at > now() - interval '30 days') < 15)) $$;

-- ---------- التخزين: مجلد خاص، 10 م.ب، صور وPDF فقط ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('iban-certs', 'iban-certs', false, 10485760, array['image/jpeg','image/png','application/pdf']);
create policy iban_certs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'iban-certs' and (storage.foldername(name))[1] = (select auth.uid())::text and public.reward_can_upload());
create policy iban_certs_read on storage.objects for select to authenticated
  using (bucket_id = 'iban-certs' and ((select public.is_admin()) or (storage.foldername(name))[1] = (select auth.uid())::text));
create policy iban_certs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'iban-certs' and (select public.is_admin()));

-- ---------- الصلاحيات ----------
revoke all on function public.reward_iban_ok(text), public.reward_civil_ok(text), public.reward_need_admin(), public.reward_open_round(), public.reward_start(text),
  public.reward_set_winners(uuid[],uuid[]), public.reward_admin_list(), public.reward_review(uuid,boolean,text,timestamptz), public.reward_close(),
  public.reward_prev(uuid), public.reward_forget(uuid,boolean), public.reward_orphans(), public.reward_again(uuid), public.reward_my(), public.reward_submit(uuid,text,text,text,text,text,text), public.reward_same(uuid,uuid,text,text), public.reward_can_upload()
  from public, anon, authenticated;
grant execute on function public.reward_start(text), public.reward_set_winners(uuid[],uuid[]), public.reward_admin_list(),
  public.reward_review(uuid,boolean,text,timestamptz), public.reward_close(), public.reward_my(),
  public.reward_forget(uuid,boolean), public.reward_orphans(), public.reward_again(uuid),
  public.reward_submit(uuid,text,text,text,text,text,text), public.reward_same(uuid,uuid,text,text), public.reward_can_upload() to authenticated;
commit;
