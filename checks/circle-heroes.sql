-- اختبار circle_heroes على قاعدة محلية فارغة ببيانات وهمية (لا يُشغَّل على الإنتاج)
\set ON_ERROR_STOP 1
create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
grant usage on schema auth to anon, authenticated;
create function public.account_active() returns boolean language sql stable as $$ select coalesce(current_setting('t.active', true),'1') <> '0' $$;
create table public.students(id uuid primary key, full_name text, circle_id uuid, parent_id uuid, total_points int default 0);
alter table students enable row level security; grant select on students to authenticated;
create policy parent_own_child on students for select to authenticated using (parent_id = auth.uid());
create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid $$;
insert into students values (u(1),'أ',u(100),u(201),50),(u(2),'ب',u(100),u(202),90),(u(3),'ج',u(100),u(203),70),(u(4),'د',u(100),u(204),60),
 (u(5),'هـ',u(100),u(205),0),(u(6),'و',u(101),u(206),500),(u(7),'ز',u(102),u(207),30),(u(8),'ح',u(102),u(208),30),(u(9),'ط',null,u(209),40),(u(10),'ي',u(103),u(210),0),
 (u(11),'ك',u(104),u(211),80),(u(12),'ل',u(104),u(212),80),(u(13),'م',u(104),u(213),60),(u(14),'ن',u(104),u(214),40),(u(15),'س',u(104),u(215),20);
\i db/2026-12-23-circle-heroes.sql
create function got(p int, s int) returns text language plpgsql as $$ begin perform set_config('t.uid', u(p)::text, false);
 return (select string_agg(place||full_name||points||case when is_mine then '*' else '' end, ' ' order by place, full_name) from circle_heroes(u(s))); end $$;
set role authenticated;
do $$ begin
 assert got(203,3) = '1ب90 2ج70* 3د60', 'ابن ثانٍ: ' || got(203,3);
 assert got(201,1) = '1ب90 2ج70 3د60', 'الرابع يرى الثلاثة دون ترتيبه';
 assert got(201,3) is null, 'ولي أمر لا يسأل عن ابن غيره';
 assert got(207,7) = '1ز30* 1ح30' or got(207,7) = '1ح30 1ز30*', 'المتساويان الأول معاً';
 assert got(215,15) = '1ك80 1ل80 2م60 3ن40', 'لا يُتخطى مركز بعد التساوي: ' || got(215,15);
 assert got(209,9) is null, 'بلا حلقة'; assert got(210,10) is null, 'لا نقاط لأحد';
 perform set_config('t.active','0',false); assert got(203,3) is null, 'حساب موقوف'; perform set_config('t.active','1',false);
 perform set_config('t.uid', u(203)::text, false); assert (select count(*) from students) = 1, 'جدول الطلاب بقي مغلقاً';
end $$;
reset role; set role anon;
do $$ begin begin perform * from circle_heroes(u(3)); raise exception 'anon استطاع'; exception when insufficient_privilege then null; end; end $$;
reset role;
\i db/2026-12-23-circle-heroes-rollback.sql
select '✅ نجح اختبار فرسان الحلقة' as result;
