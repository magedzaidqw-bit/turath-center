-- اختبار صلاحيات مكافآت المتفوقين على PostgreSQL محلي فارغ (لا تشغّله على الإنتاج أبداً):
-- createdb t && psql -d t -v ON_ERROR_STOP=1 -f checks/rewards-iban.sql
\set QUIET on
\pset tuples_only on
-- ===== محاكاة مختصرة لما في Supabase =====
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema auth; create schema storage; grant usage on schema auth, storage to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table public.profiles (id uuid primary key, role text, full_name text);
create table public.circles (id uuid primary key, name text, teacher_id uuid);
create table public.students (id uuid primary key, full_name text not null, circle_id uuid references public.circles(id), parent_id uuid references public.profiles(id), parent_phone text, civil_id text);
create function public.is_admin() returns boolean language sql stable security definer set search_path to 'public' as $$ select coalesce((select role='admin' from public.profiles where id=auth.uid()), false) $$;
create function public.account_active() returns boolean language sql stable as $$ select auth.uid() is not null and coalesce(current_setting('t.inactive', true), '') <> '1' $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, created_at timestamptz default now(), unique (bucket_id, name));
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
alter table storage.objects enable row level security;
grant all on storage.objects to anon, authenticated;
create policy acct_active_required on storage.objects as restrictive for all to authenticated using ((select public.account_active())) with check ((select public.account_active()));
create policy other_bucket on storage.objects for select to authenticated using (bucket_id = 'student-photos');

\ir ../db/2026-12-24-rewards-iban.sql

-- أ = مدير، 1 = ولي أمر لثلاثة أبناء، 2 = ولي أمر آخر، م = محفظ، ش = مشرف
insert into public.profiles values
 ('00000000-0000-0000-0000-00000000000a','admin','مدير'),('00000000-0000-0000-0000-000000000001','parent','ولي 1'),
 ('00000000-0000-0000-0000-000000000002','parent','ولي 2'),('00000000-0000-0000-0000-00000000000c','teacher','محفظ'),
 ('00000000-0000-0000-0000-00000000000d','supervisor','مشرف');
insert into public.circles values ('10000000-0000-0000-0000-000000000001','حلقة','00000000-0000-0000-0000-00000000000c');
insert into public.students select ('20000000-0000-0000-0000-00000000000'||i)::uuid, 'طالب '||i, '10000000-0000-0000-0000-000000000001',
 case when i<=3 then '00000000-0000-0000-0000-000000000001'::uuid when i=4 then '00000000-0000-0000-0000-000000000002'::uuid end, '9999000'||i from generate_series(1,5) i;

create table public.t_log(n serial, name text); grant all on public.t_log, public.t_log_n_seq to authenticated, anon;
create function public.t_as(u text) returns void language sql as $$ select set_config('t.uid', case u when 'admin' then '00000000-0000-0000-0000-00000000000a' when 'p1' then '00000000-0000-0000-0000-000000000001' when 'p2' then '00000000-0000-0000-0000-000000000002' when 'teacher' then '00000000-0000-0000-0000-00000000000c' when 'sup' then '00000000-0000-0000-0000-00000000000d' else '' end, false) $$;
create function public.t_ok(name text, b boolean) returns void language plpgsql as $$ begin if b is not true then raise exception '✗ %', name; end if; insert into public.t_log(name) values(name); raise notice '✓ %', name; end $$;
create function public.t_no(name text, q text, want text) returns void language plpgsql as $$ declare m text; begin
  begin execute q; exception when others then m := sqlerrm; end;
  perform public.t_ok(name || ' (' || coalesce(left(m,60),'نجح!') || ')', m is not null and m like '%'||want||'%'); end $$;
create function public.t_del() returns int language plpgsql as $$ declare n int; begin delete from storage.objects; get diagnostics n = row_count; return n; end $$;
create function public.sid(i int) returns uuid language sql as $$ select ('20000000-0000-0000-0000-00000000000'||i)::uuid $$;
create function public.t_sub(i int, c text, ib text default 'KW81CBKU0000000000001234560101') returns text language sql as $$ select format('select public.reward_submit(%L,''315010100009'',''كويتي'',''parent'',''سعد ناصر'',%L,%L)', public.sid(i), ib, c) $$;

select t_ok('آيبان الكويت الصحيح', reward_iban_ok('KW81CBKU0000000000001234560101'));
select t_ok('رفض رقم فيه خطأ أو ناقص أو فارغ أو سعودي', not reward_iban_ok('KW82CBKU0000000000001234560101') and not reward_iban_ok('KW81CBKU000000000000123456010') and not reward_iban_ok('') and not reward_iban_ok(null) and not reward_iban_ok('SA0380000000608010167519'));

-- ===== الصلاحيات =====
set role anon; select t_as('');
select t_no('الزائر لا يقرأ الجداول','select * from reward_accounts','permission denied');
select t_no('الزائر لا يستدعي الدوال','select reward_my()','permission denied');
reset role; set role authenticated;
select t_as('p1');
select t_no('ولي الأمر لا يقرأ الجدول مباشرة','select * from reward_accounts','permission denied');
select t_no('ولي الأمر لا يكتب في الجدول مباشرة','delete from reward_accounts','permission denied');
select t_no('ولي الأمر لا يرى قائمة الإدارة','select reward_admin_list()','للمدير فقط');
select t_no('ولي الأمر لا يعتمد',format('select reward_review(%L,true,null,now())',sid(1)),'للمدير فقط');
select t_no('ولي الأمر لا يختار المتفوقين',format('select reward_set_winners(array[%L]::uuid[],null)',sid(1)),'للمدير فقط');
select t_no('ولي الأمر لا يغلق','select reward_close()','للمدير فقط');
select t_no('ولي الأمر لا يفتح جولة','select reward_start(''س ص'')','للمدير فقط');
select t_ok('لا طلب قبل فتح الجولة', reward_my() = '[]');
select t_ok('لا رفع قبل فتح الجولة', not reward_can_upload());
select t_as('teacher'); select t_no('المحفظ لا يرى القائمة','select reward_admin_list()','للمدير فقط');
select t_as('sup'); select t_no('المشرف لا يرى القائمة','select reward_admin_list()','للمدير فقط');

-- ===== المدير =====
select t_as('admin');
select t_ok('القائمة قبل الجولة', reward_admin_list()->'round' = 'null' and jsonb_array_length(reward_admin_list()->'students') = 5);
select reward_start('اختبارات يناير');
select t_no('لا جولتان معاً','select reward_start(''أخرى'')','مفتوحة');
select reward_set_winners(array[sid(1),sid(2),sid(4),sid(5)], null);
select reward_set_winners(array[sid(1),sid(3)], array[sid(3)]);
select t_ok('اختيار المتفوقين بلا تكرار', (select count(*) from jsonb_array_elements(reward_admin_list()->'students') x where (x->>'win')::boolean) = 5);
select reward_set_winners(null, array[sid(3)]);

-- ===== ولي الأمر =====
select t_as('p1');
select t_ok('يرى ابنيه المتفوقين فقط', jsonb_array_length(reward_my()) = 2 and reward_my()->0->>'status' = 'none');
insert into storage.objects(bucket_id,name) values ('iban-certs','00000000-0000-0000-0000-000000000001/a.jpg');
select t_ok('يرفع في مجلده', true);
select t_no('لا يرفع في مجلد غيره','insert into storage.objects(bucket_id,name) values (''iban-certs'',''00000000-0000-0000-0000-000000000002/x.jpg'')','row-level security');
select t_no('لا يرفع خارج أي مجلد','insert into storage.objects(bucket_id,name) values (''iban-certs'',''x.jpg'')','row-level security');
select t_no('لا يرسل لابن غيره', t_sub(4,'00000000-0000-0000-0000-000000000001/a.jpg'),'غير مصرح');
select t_no('لا يرسل لابن غير متفوق', t_sub(3,'00000000-0000-0000-0000-000000000001/a.jpg'),'لا يوجد طلب');
select t_no('القاعدة ترفض الرقم الخطأ', t_sub(1,'00000000-0000-0000-0000-000000000001/a.jpg','KW82CBKU0000000000001234560101'),'غير صحيح');
select t_no('لا إرسال بلا شهادة', t_sub(1,'00000000-0000-0000-0000-000000000001/none.jpg'),'أرفق');
reset role;
select t_ok('الرقم المدني: صحيح، وشهر 13، و31 فبراير، ومستقبلي، وناقص، وفارغ', reward_civil_ok('315010100009') and not reward_civil_ok('315130100009') and not reward_civil_ok('315023100009') and not reward_civil_ok('399010100009') and not reward_civil_ok('31501010000') and not reward_civil_ok(null));
set role authenticated;
select t_no('القاعدة ترفض الرقم المدني الخطأ', format('select reward_submit(%L,''315130100009'',''كويتي'',''parent'',''سعد'',''KW81CBKU0000000000001234560101'',''00000000-0000-0000-0000-000000000001/a.jpg'')',sid(1)),'المدني');
select t_no('الجنسية مطلوبة', format('select reward_submit(%L,''315010100009'','' '',''parent'',''سعد'',''KW81CBKU0000000000001234560101'',''00000000-0000-0000-0000-000000000001/a.jpg'')',sid(1)),'جنسية');
select t_no('ولي الأمر أو الطالب فقط', format('select reward_submit(%L,''315010100009'',''كويتي'',''other'',''سعد'',''KW81CBKU0000000000001234560101'',''00000000-0000-0000-0000-000000000001/a.jpg'')',sid(1)),'باسم من');
select reward_submit(sid(1),'315010100009','كويتي','parent',' سعد ناصر ','kw81 CBKU 0000 0000 0000 1234 5601 01','00000000-0000-0000-0000-000000000001/a.jpg');
select t_ok('يصل الطلب', reward_my()->0->>'status' = 'sent' and reward_my()->0->>'last4' = '0101' and reward_my()->0->>'holder' = 'سعد ناصر');
select reward_same(sid(2), sid(1), '316010100001', 'كويتي');
select t_ok('الحساب نفسه لأخيه', reward_my()->1->>'status' = 'sent' and reward_my()->1->>'iban' = reward_my()->0->>'iban');
select t_ok('لكل ابن رقمه المدني', reward_my()->0->>'civil' = '315010100009' and reward_my()->1->>'civil' = '316010100001');
select t_ok('لا يحذف الشهادة', t_del() = 0);

select t_as('p2');
select t_ok('ولي أمر آخر لا يرى شيئاً من ابن غيره', jsonb_array_length(reward_my()) = 1 and reward_my()::text not like '%CBKU%');
select t_ok('ولا يرى شهادة غيره', (select count(*) from storage.objects) = 0);
select t_no('ولا يستعمل شهادة غيره', t_sub(4,'00000000-0000-0000-0000-000000000001/a.jpg'),'أرفق');
select t_no('ولا ينسخ حساب ابن غيره', format('select reward_same(%L,%L,''315010100009'',''كويتي'')',sid(4),sid(1)),'تعذر');
select set_config('t.inactive','1',false);
select t_no('الحساب الموقوف لا يقرأ','select reward_my()','غير مفعّل');
select t_no('ولا يرسل', t_sub(4,'x'),'غير مفعّل');
select set_config('t.inactive','',false);
select t_as('teacher'); select t_ok('المحفظ لا يرى الشهادات', (select count(*) from storage.objects) = 0);
select t_ok('ولا طلبات', reward_my() = '[]');
select t_no('ولا يرسل لطالبه', t_sub(1,'x'),'غير مصرح');
select t_no('ولا يرفع','insert into storage.objects(bucket_id,name) values (''iban-certs'',''00000000-0000-0000-0000-00000000000c/x.jpg'')','row-level security');
select t_as('sup'); select t_ok('المشرف لا يرى الشهادات', (select count(*) from storage.objects) = 0);

-- ===== المراجعة =====
select t_as('admin');
create temp table seen as select (x->>'id')::uuid id, (x->>'at')::timestamptz at from jsonb_array_elements(reward_admin_list()->'students') x;
select t_ok('المدير يرى الشهادات', (select count(*) from storage.objects) = 1);
select t_no('الإعادة تحتاج سبباً', format('select reward_review(%L,false,'''',%L)',sid(1),(select at from seen where id=sid(1))),'سبب');
select reward_review(sid(1), false, 'الصورة غير واضحة', (select at from seen where id=sid(1)));
select t_no('لا يُزال من أرسل', format('select reward_set_winners(null,array[%L]::uuid[])',sid(1)),'لا يُزال');
select t_as('p1');
select t_ok('السبب يصل إلى ولي الأمر', reward_my()->0->>'status' = 'fix' and reward_my()->0->>'reason' like '%واضحة%');
select reward_submit(sid(1),'315010100009','كويتي','parent','سعد ناصر علي','KW81CBKU0000000000001234560101','00000000-0000-0000-0000-000000000001/a.jpg');
select t_as('admin');
select t_no('لا يُعتمد ما عُدّل بعد فتحه', format('select reward_review(%L,true,null,%L)',sid(1),(select at from seen where id=sid(1))),'تغيّرت');
select reward_review(sid(1), true, null, (select (x->>'at')::timestamptz from jsonb_array_elements(reward_admin_list()->'students') x where x->>'id'=sid(1)::text));
insert into storage.objects(bucket_id,name) values ('iban-certs','00000000-0000-0000-0000-00000000000a/p.pdf');
select reward_submit(sid(5),'315010100009','يمني','student','ناصر','KW81CBKU0000000000001234560101','00000000-0000-0000-0000-00000000000a/p.pdf');
select t_ok('المدير يُدخل لمن لا حساب له', (select x->>'status' from jsonb_array_elements(reward_admin_list()->'students') x where x->>'id'=sid(5)::text) = 'sent');
select t_as('p1');
select t_no('لا تعديل بعد الاعتماد', t_sub(1,'00000000-0000-0000-0000-000000000001/a.jpg'),'اعتمدت');
select t_ok('الرقم الكامل يختفي بعد الاعتماد', reward_my()->0->>'iban' is null and reward_my()->0->>'last4' = '0101');

-- ===== الجولة الثانية: البيانات محفوظة =====
select t_as('admin'); select reward_close();
select t_ok('أُغلقت الجولة والبيانات باقية', reward_admin_list()->'round' = 'null' and (select count(*) from jsonb_array_elements(reward_admin_list()->'students') x where (x->>'saved')::boolean) = 3);
select t_as('p1'); select t_ok('لا طلب بين الجولتين', reward_my() = '[]');
select t_no('ولا تأكيد', format('select reward_again(%L)',sid(1)),'لا يوجد طلب');
select t_as('admin'); select reward_start('الفصل الثاني');
select t_ok('جولة جديدة تبدأ بلا متفوقين', (select count(*) from jsonb_array_elements(reward_admin_list()->'students') x where (x->>'win')::boolean) = 0);
select reward_set_winners(array[sid(1),sid(2),sid(4),sid(5)], null);
select t_as('p1');
select t_ok('يُعرض الحساب السابق المعتمد مخفياً إلا آخره', reward_my()->0->'prev'->>'last4' = '0101' and reward_my()->0->>'status' = 'none' and reward_my()::text not like '%CBKU%');
select t_ok('غير المعتمد لا يُعرض', reward_my()->1->'prev' = 'null');
select t_no('ولا يؤكَّد', format('select reward_again(%L)',sid(2)),'لا يوجد حساب سابق');
select t_as('p2'); select t_no('ولي أمر آخر لا يؤكد', format('select reward_again(%L)',sid(1)),'لا يوجد حساب سابق');
select t_as('teacher'); select t_no('المحفظ لا يؤكد', format('select reward_again(%L)',sid(1)),'لا يوجد حساب سابق');
select t_no('المحفظ لا يحذف', format('select reward_forget(%L,false)',sid(1)),'للمدير فقط');
select t_as('p1'); select t_no('ولي الأمر لا يحذف بيانات غيره','select reward_forget(null,true)','للمدير فقط');
select t_no('ولا يرى المتروك','select reward_orphans()','للمدير فقط');
select t_no('لا يستدعي الدالة الداخلية', format('select reward_prev(%L)',sid(1)),'permission denied');
select reward_again(sid(1));
select t_ok('تأكيد بضغطة يعتمد مباشرة', reward_my()->0->>'status' = 'ok');
select t_no('لا تأكيد مرتين', format('select reward_again(%L)',sid(1)),'من قبل');
select t_as('admin');
select t_ok('يدخل الكشف ببياناته', (select x->>'iban' = 'KW81CBKU0000000000001234560101' and x->>'civil' = '315010100009' and x->>'status' = 'ok' from jsonb_array_elements(reward_admin_list()->'students') x where x->>'id' = sid(1)::text));

-- ===== الحذف الاختياري =====
select t_no('الحذف يحتاج طالباً أو «الجميع» صراحة','select reward_forget(null,false)','حدد');
select t_no('ولا الاثنين معاً', format('select reward_forget(%L,true)',sid(1)),'حدد');
select t_ok('شهادة يستعملها الأخ لا تُحذف مع أخيه', reward_forget(sid(1),false) = '{}');
select t_ok('حُذف وحده، ومن كل الجولات', (select count(*) filter (where (x->>'saved')::boolean and x->>'id' = sid(1)::text) = 0 and count(*) filter (where (x->>'saved')::boolean) = 2 from jsonb_array_elements(reward_admin_list()->'students') x));
select t_ok('آخر مستعمل للشهادة يحذفها', reward_forget(sid(2),false) = array['00000000-0000-0000-0000-000000000001/a.jpg']);
select t_ok('لا متروك قبل يوم', reward_orphans() = '{}');
reset role; update storage.objects set created_at = now() - interval '2 days'; set role authenticated;
select t_ok('المتروك بعد يوم هو غير المستعمل فقط', reward_orphans() = array['00000000-0000-0000-0000-000000000001/a.jpg']);
reset role; delete from public.students where id = sid(5); select t_ok('حذف الطالب يحذف بياناته البنكية', not exists (select 1 from reward_accounts where student_id = sid(5)));
set role authenticated; select t_as('p1'); do $$ begin execute t_sub(1,'00000000-0000-0000-0000-000000000001/a.jpg'); end $$; reset role;
update students set parent_id = null where parent_id = '00000000-0000-0000-0000-000000000001'; delete from profiles where id = '00000000-0000-0000-0000-000000000001';
select t_ok('حذف حساب ولي الأمر يحذف بياناته البنكية', (select count(*) from reward_accounts) = 0);
set role authenticated; select t_as('p2'); insert into storage.objects(bucket_id,name) values ('iban-certs','00000000-0000-0000-0000-000000000002/b.pdf');
do $$ begin execute t_sub(4,'00000000-0000-0000-0000-000000000002/b.pdf'); end $$;
select t_as('admin'); select t_ok('حذف الجميع يعيد كل الملفات', cardinality(reward_forget(null,true)) = 3);
select t_ok('المدير يحذف كل الشهادات', t_del() = 3);
reset role; select t_ok('لا رقم آيبان باقياً', (select count(*) from reward_accounts) = 0);
reset role;
\ir ../db/2026-12-24-rewards-iban-rollback.sql
select t_ok('التراجع يزيل كل شيء', (select count(*) from pg_class where relname like 'reward\_%') + (select count(*) from pg_proc where proname like 'reward\_%') + (select count(*) from pg_policies where policyname like 'iban\_%') = 0);
select '✅ ' || count(*) || ' اختباراً' from t_log;
