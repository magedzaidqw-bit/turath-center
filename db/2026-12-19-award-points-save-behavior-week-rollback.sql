-- تراجع عن 1-تطبيق-الدالتين.sql: يحذف الدالتين فقط. لا بيانات تحتاج تراجعاً.
-- يُنفَّذ بعد إرجاع الواجهة إلى ما قبل استعمالهما (git revert)، وإلا فشل منح النقاط وحفظ السلوك في الواجهة الجديدة.
BEGIN;
DROP FUNCTION IF EXISTS public.save_behavior_week(date, jsonb);
DROP FUNCTION IF EXISTS public.award_points(uuid, integer, text, uuid);
COMMIT;
