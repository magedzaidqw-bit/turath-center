-- خطة المراجعة (إضافة أعمدة فقط). تُطبَّق بعد المراجعة وقول «انشر».
alter table public.terms add column term_no smallint not null default 1 check (term_no between 1 and 3);
alter table public.student_plans
  add column mem_nas_surah int check (mem_nas_surah between 1 and 114),
  add column mem_nas_ayah  int check (mem_nas_ayah >= 1),
  add column mem_bq_surah  int check (mem_bq_surah between 1 and 114),
  add column mem_bq_ayah   int check (mem_bq_ayah >= 1),
  add column review_share  smallint not null default 1 check (review_share between 1 and 3);
