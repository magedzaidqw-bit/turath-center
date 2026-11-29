-- مقرر المراجعة: الباقي من المحفوظ موزعاً على الفصول الباقية
alter table public.student_plans add column if not exists review_done jsonb;
comment on column public.student_plans.review_done is 'مقاطع الآيات المراجعة في فصول السنة السابقة [[من,إلى]]؛ فارغ = لا خطة سابقة';
