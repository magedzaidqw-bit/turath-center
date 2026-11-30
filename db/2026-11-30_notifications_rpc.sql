-- تراث 2026-11-30: إرسال رسالة ولي الأمر وإشعار التقرير الشهري من الخادم
-- التراجع: DROP FUNCTION public.send_parent_note(text,text); DROP FUNCTION public.notify_report_submitted(uuid);

CREATE OR REPLACE FUNCTION public.send_parent_note(p_type text, p_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_text text := btrim(coalesce(p_text, ''));
  v_student text;
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'parent' THEN
    RAISE EXCEPTION 'هذه الرسالة متاحة لولي الأمر فقط';
  END IF;
  IF p_type IS NULL OR p_type NOT IN ('ملاحظة','شكر','اقتراح','استفسار') THEN
    RAISE EXCEPTION 'نوع الرسالة غير صحيح';
  END IF;
  IF v_text = '' THEN RAISE EXCEPTION 'اكتب رسالتك أولاً'; END IF;
  IF length(v_text) > 1000 THEN RAISE EXCEPTION 'الرسالة طويلة، الحد 1000 حرف'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text));
  IF (SELECT count(DISTINCT created_at) FROM notifications
      WHERE from_user_id = v_uid AND type = 'parent_note' AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'وصلت إلى الحد اليومي (5 رسائل). حاول غداً';
  END IF;
  SELECT full_name INTO v_student FROM students WHERE parent_id = v_uid ORDER BY full_name LIMIT 1;
  INSERT INTO notifications (to_user_id, from_user_id, type, title, body, is_read)
  SELECT id, v_uid, 'parent_note', p_type || ' من ولي أمر ' || coalesce(v_student, 'أحد الطلاب'), v_text, false
  FROM profiles WHERE role = 'admin';
  IF NOT FOUND THEN RAISE EXCEPTION 'لا يوجد حساب مدير لاستقبال الرسالة'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.notify_report_submitted(p_report uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  r record;
  v_name text;
  v_month text;
BEGIN
  SELECT * INTO r FROM monthly_reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND OR r.teacher_id IS DISTINCT FROM v_uid OR r.status IS DISTINCT FROM 'submitted' THEN
    RAISE EXCEPTION 'لا يمكن إرسال إشعار لهذا التقرير';
  END IF;
  -- لا نكرر الإشعار خلال عشر دقائق
  IF EXISTS (SELECT 1 FROM notifications WHERE related_id = p_report AND type = 'monthly_report'
             AND from_user_id = v_uid AND created_at > now() - interval '10 minutes') THEN
    RETURN;
  END IF;
  SELECT full_name INTO v_name FROM profiles WHERE id = v_uid;
  v_month := (ARRAY['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])[r.month];
  INSERT INTO notifications (to_user_id, from_user_id, type, title, body, related_id)
  SELECT p.id, v_uid, 'monthly_report',
         '📋 تقرير شهري جديد — ' || coalesce(v_month,'') || ' ' || r.year,
         'رفع ' || coalesce(v_name,'') || ' التقرير الشهري لشهر ' || coalesce(v_month,'') || ' ' || r.year,
         p_report
  FROM profiles p
  WHERE p.role = 'admin'
     OR (p.role = 'supervisor' AND EXISTS (
           SELECT 1 FROM supervisor_circles s JOIN circles c ON c.id = s.circle_id
           WHERE s.supervisor_id = p.id AND (c.teacher_id = v_uid OR c.co_teacher_id = v_uid)));
END $$;

REVOKE ALL ON FUNCTION public.send_parent_note(text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_report_submitted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_parent_note(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_report_submitted(uuid) TO authenticated;
