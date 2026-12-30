-- تراجع كامل عن db/2026-12-30-exam-marks.sql. تحذير: يحذف درجات البوابة، فيُنزَّل كشف الدرجات قبله.
begin;
drop function if exists public.marks_admin(), public.marks_return(uuid,uuid), public.marks_close(uuid,boolean), public.marks_open(text),
  public.marks_save(uuid,uuid,jsonb,boolean), public.marks_my(), public.marks_circle(uuid,uuid), public.marks_need_admin();
drop table if exists public.mark_sent, public.mark_results, public.mark_exams;
commit;
