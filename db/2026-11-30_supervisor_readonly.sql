-- تراث 2026-11-30: المشرف يطّلع ولا يعدّل، وتعديل الملف الشخصي للمدير فقط
BEGIN;
ALTER POLICY teacher_own_attendance ON public.attendance
  USING ((public.is_circle_teacher(circle_id)) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_attendance ON public.attendance FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY teacher_own_memo ON public.memorization_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = memorization_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_memorization_log ON public.memorization_log FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY teacher_own_review ON public.review_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = review_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_review_log ON public.review_log FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY teacher_own_behavior ON public.behavior_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = behavior_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_behavior_log ON public.behavior_log FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY teacher_own_leave ON public.student_leave
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_leave.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_student_leave ON public.student_leave FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY teacher_own_reports ON public.monthly_reports
  USING ((auth.uid() = teacher_id) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin'])));
CREATE POLICY supervisor_read_monthly_reports ON public.monthly_reports FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
ALTER POLICY points_teacher_own ON public.points_log
  USING (public.is_admin() OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = points_log.student_id AND public.is_circle_teacher(s.circle_id)))
  WITH CHECK (public.is_admin() OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = points_log.student_id AND public.is_circle_teacher(s.circle_id)));
CREATE POLICY supervisor_read_points_log ON public.points_log FOR SELECT TO authenticated
  USING (public.current_user_role() = 'supervisor');
DROP POLICY profiles_update_own ON public.profiles;
COMMIT;
