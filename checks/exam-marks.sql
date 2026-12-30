-- اختبار بوابة درجات الاختبار على PostgreSQL محلي فارغ (لا تشغّله على الإنتاج أبداً):
-- createdb t && psql -d t -v ON_ERROR_STOP=1 -f checks/exam-marks.sql
\set QUIET on
\pset tuples_only on
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema auth; grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table public.profiles (id uuid primary key, role text, full_name text);
create table public.circles (id uuid primary key, name text, teacher_name text, teacher_id uuid, co_teacher_id uuid, is_official boolean);
create table public.students (id uuid primary key, full_name text not null, circle_id uuid references public.circles(id), parent_id uuid);
create function public.is_admin() returns boolean language sql stable security definer set search_path to 'public' as $$ select coalesce((select role='admin' from public.profiles where id=auth.uid()), false) $$;
create function public.current_user_role() returns text language sql stable security definer set search_path to 'public' as $$ select role from public.profiles where id=auth.uid() $$;
create function public.is_circle_teacher(cid uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.circles c where c.id=cid and (c.teacher_id=auth.uid() or c.co_teacher_id=auth.uid())) $$;
create function public.account_active() returns boolean language sql stable as $$ select auth.uid() is not null and coalesce(current_setting('t.inactive', true), '') <> '1' $$;

\ir ../db/2026-12-30-exam-marks.sql

create function public.i(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid $$;
-- 1 مدير، 2 محفظ حلقة 11، 3 محفظ حلقة 12، 4 مشرف، 5 ولي أمر
insert into profiles values (i(1),'admin','مدير'),(i(2),'teacher','محفظ أ'),(i(3),'teacher','محفظ ب'),(i(4),'supervisor','مشرف'),(i(5),'parent','ولي');
insert into circles values (i(11),'حلقة أ','محفظ أ',i(2),null,true),(i(12),'حلقة ب','محفظ ب',i(3),null,null),(i(13),'تجريبية','محفظ أ',i(2),null,false);
insert into students select i(100+n), 'طالب '||n, case when n<=3 then i(11) when n<=5 then i(12) else i(13) end, i(5) from generate_series(1,6) n;

create function public.t_ok(name text, b boolean) returns void language plpgsql as $$ begin if b is not true then raise exception '✗ %', name; end if; raise notice '✓ %', name; end $$;
create function public.t_no(name text, q text, want text) returns void language plpgsql as $$ declare m text; begin
  begin execute q; exception when others then m := sqlerrm; end;
  perform public.t_ok(name || ' (' || coalesce(left(m,60),'نجح!') || ')', m is not null and m like '%'||want||'%'); end $$;
create function public.t_as(n int) returns void language sql as $$ select set_config('t.uid', case when n is null then '' else public.i(n)::text end, false) $$;
create function public.ex() returns uuid language sql security definer as $$ select id from public.mark_exams order by opened_at desc limit 1 $$;
create function public.sv(c int, r text, s boolean default false) returns text language sql as $$ select format('select marks_save(ex(),i(%s),%L::jsonb,%L)', c, r, s) $$;
create function public.r(n int, g text, a text default 'false') returns text language sql as $$ select format('{"id":"%s","hifz":%s,"tajweed":%s,"attend":%s,"absent":%s}', public.i(100+n), split_part(g,'/',1), split_part(g,'/',2), split_part(g,'/',3), a) $$;

set role anon; select t_as(null);
select t_no('الزائر لا يقرأ الدرجات','select * from mark_results','permission denied');
select t_no('الزائر لا يستدعي الدوال','select marks_my()','permission denied');
reset role; set role authenticated;
select t_as(2);
select t_ok('لا يظهر شيء للمحفظ قبل الفتح', marks_my() is null);
select t_no('المحفظ لا يفتح البوابة','select marks_open(''اختبار'')','للمدير فقط');
select t_as(1); select marks_open('اختبار يناير 2027');
select t_no('بوابة واحدة مفتوحة','select marks_open(''ثانية'')','توجد بوابة مفتوحة');
select t_as(2);
select t_ok('المحفظ يرى حلقتيه فقط', (select array_agg(x->>'name' order by x->>'name') from jsonb_array_elements(marks_my()->'circles') x) = array['تجريبية','حلقة أ']);
select t_no('لا قراءة مباشرة','select * from mark_results','permission denied');
select t_no('لا كتابة مباشرة','delete from mark_sent','permission denied');
select t_no('لا يستدعي الدالة الداخلية لحلقة غيره','select marks_circle(ex(),i(12))','permission denied');
select t_no('لا يرى قائمة الإدارة','select marks_admin()','للمدير فقط');
select t_no('لا يغلق','select marks_close(ex(),true)','للمدير فقط');
select t_no('لا يعيد فتح حلقته','select marks_return(ex(),i(11))','للمدير فقط');
select t_no('لا يكتب في حلقة غيره', sv(12,'['||r(4,'30/30/20')||']'),'ليست حلقتك');
select t_no('لا يكتب لطالب ليس من حلقته', sv(11,'['||r(4,'30/30/20')||']'),'تغيّر طلاب');
select t_no('حفظ فوق 40', sv(11,'['||r(1,'40.5/0/0')||']'),'الحفظ من 40');
select t_no('تجويد فوق 40', sv(11,'['||r(1,'0/41/0')||']'),'الحفظ من 40');
select t_no('حضور فوق 20', sv(11,'['||r(1,'40/40/21')||']'),'الحفظ من 40');
select t_no('سالبة', sv(11,'['||r(1,'-1/0/0')||']'),'الحفظ من 40');
select t_no('كسر من خانتين', sv(11,'['||r(1,'30.55/0/0')||']'),'الحفظ من 40');
select marks_save(ex(),i(11),('['||r(1,'39.5/38/20')||','||r(2,'null/null/null','true')||']')::jsonb,false);
select t_ok('تُحفظ الدرجة والغياب', (select jsonb_agg(jsonb_build_array(s->'score',s->'absent') order by s->>'name') from jsonb_array_elements(marks_my()->'circles') c, jsonb_array_elements(c->'students') s where c->>'name'='حلقة أ') = '[[97.5,false],[null,true],[null,false]]');
select t_no('لا إرسال وفيها ناقص', sv(11,'[]',true),'بقي 1');
select marks_save(ex(),i(11),('['||r(3,'0/0/0')||']')::jsonb,false);
select marks_save(ex(),i(11),('['||r(3,'null/null/null')||']')::jsonb,false);
select t_no('المسح يعيدها ناقصة', sv(11,'[]',true),'بقي 1');
select marks_save(ex(),i(11),('['||r(3,'30/null/20')||']')::jsonb,false);
select t_no('خانة ناقصة تمنع الإرسال', sv(11,'[]',true),'بقي 1');
select marks_save(ex(),i(11),('['||r(3,'0/0/0')||']')::jsonb,true);
select t_no('بعد الإرسال لا تعديل', sv(11,'['||r(1,'40/40/20')||']'),'أُرسلت');
select t_as(3);
select t_ok('المحفظ الآخر لا يرى حلقة غيره', marks_my()::text not like '%حلقة أ%' and marks_my()::text not like '%97.5%');
select t_as(4); select t_ok('المشرف لا يرى شيئاً', marks_my() is null); select t_no('المشرف لا يكتب', sv(11,'[]'),'ليست حلقتك');
select t_as(5); select t_ok('ولي الأمر لا يرى شيئاً', marks_my() is null); select t_no('ولي الأمر لا يكتب', sv(11,'[]'),'ليست حلقتك');
select set_config('t.inactive','1',false); select t_as(2); select t_no('حساب غير مفعّل','select marks_my()','غير مفعّل'); select t_no('حساب غير مفعّل لا يكتب', sv(11,'[]'),'غير مفعّل'); select set_config('t.inactive','',false);
select t_as(1);
select t_ok('الإدارة ترى الحلقات الثلاث والمرسلة منها', (select count(*)=3 and count(x->>'sent_at')=1 from jsonb_array_elements(marks_admin()->'circles') x));
select marks_return(ex(),i(11)); select t_as(2); select marks_save(ex(),i(11),('['||r(1,'38/38/19')||']')::jsonb,true);
select t_as(1); select marks_close(ex(),true);
select t_as(3); select t_ok('الإغلاق يخفيها', marks_my() is null); select t_no('ولا حفظ بعده', sv(12,'['||r(4,'40/40/0')||']'),'أُغلقت');
select t_as(1); select t_ok('والدرجات باقية للإدارة', marks_admin()->>'open'='false' and marks_admin()::text like '%95%');
select t_no('لا إغلاق مرتين','select marks_close(ex(),true)','تغيّرت حالة');
select marks_close(ex(),false); select t_as(3); select t_ok('وإعادة الفتح تعيدها', marks_my() is not null);
reset role;
delete from students where id=i(101); select t_ok('حذف الطالب يحذف درجته', not exists (select 1 from mark_results where student_id=i(101)));
\ir ../db/2026-12-30-exam-marks-rollback.sql
select t_ok('التراجع لا يترك شيئاً', not exists (select 1 from pg_proc where proname like 'marks\_%') and to_regclass('mark_exams') is null);
\echo ✅ بوابة الدرجات: كل الفحوص ناجحة
