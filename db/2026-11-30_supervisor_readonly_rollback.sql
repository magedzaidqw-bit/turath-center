-- تراجع كامل
BEGIN;
DROP POLICY supervisor_read_attendance ON public.attendance;
ALTER POLICY teacher_own_attendance ON public.attendance
  USING ((public.is_circle_teacher(circle_id)) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_memorization_log ON public.memorization_log;
ALTER POLICY teacher_own_memo ON public.memorization_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = memorization_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_review_log ON public.review_log;
ALTER POLICY teacher_own_review ON public.review_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = review_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_behavior_log ON public.behavior_log;
ALTER POLICY teacher_own_behavior ON public.behavior_log
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = behavior_log.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_student_leave ON public.student_leave;
ALTER POLICY teacher_own_leave ON public.student_leave
  USING ((EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_leave.student_id AND public.is_circle_teacher(s.circle_id))) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_monthly_reports ON public.monthly_reports;
ALTER POLICY teacher_own_reports ON public.monthly_reports
  USING ((auth.uid() = teacher_id) OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['admin', 'supervisor'])));
DROP POLICY supervisor_read_points_log ON public.points_log;
ALTER POLICY points_teacher_own ON public.points_log
  USING (public.is_staff() OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = points_log.student_id AND public.is_circle_teacher(s.circle_id)))
  WITH CHECK (public.is_staff() OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = points_log.student_id AND public.is_circle_teacher(s.circle_id)));
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = public.current_user_role());
COMMIT;
