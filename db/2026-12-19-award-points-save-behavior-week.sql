-- SOFTWARE-20261219 (الدفعة الثانية، البندان 1 و2) — مركز التراث
-- يضيف دالتين فقط. لا يغيّر جدولاً ولا سياسة ولا بيانات. الدالتان بصلاحيات المستدعي (SECURITY INVOKER)،
-- فسياسات RLS الحالية هي التي تقرر من يمنح النقاط ومن يقيّم السلوك، كما هي اليوم.
-- المسار القديم في الواجهة وتطبيق iOS لا يتأثر: يبقى يعمل كما هو.
-- التراجع: 2-تراجع-حذف-الدالتين.sql

BEGIN;

-- 1) منح النقاط: تسجيل في السجل وزيادة المجموع في معاملة واحدة.
--    p_op: معرّف العملية من الواجهة؛ إعادة إرسال العملية نفسها (نقرة مزدوجة أو إعادة محاولة) لا تُسجَّل مرتين.
--    تعيد مجموع الطالب بعد العملية.
CREATE OR REPLACE FUNCTION public.award_points(p_student uuid, p_points integer, p_reason text, p_op uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total integer;
  v_rows  integer;
BEGIN
  IF p_student IS NULL OR p_points IS NULL OR p_points = 0 OR abs(p_points) > 1000 THEN
    RAISE EXCEPTION 'عدد نقاط غير صالح' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.points_log (id, student_id, points, reason, awarded_by)
  VALUES (coalesce(p_op, gen_random_uuid()), p_student, p_points, p_reason, auth.uid())
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    -- العملية سُجّلت من قبل: لا نزيد المجموع مرة ثانية
    SELECT total_points INTO v_total FROM public.students WHERE id = p_student;
    RETURN v_total;
  END IF;

  -- زيادة ذرّية: القاعدة تقفل الصف، فمنحتان متزامنتان لا تضيع إحداهما
  UPDATE public.students
     SET total_points = coalesce(total_points, 0) + p_points
   WHERE id = p_student
  RETURNING total_points INTO v_total;

  IF NOT FOUND THEN
    -- لا صلاحية على الطالب أو غير موجود: تُلغى العملية كلها ومعها سطر السجل
    RAISE EXCEPTION 'تعذر تحديث مجموع نقاط الطالب' USING ERRCODE = '42501';
  END IF;

  RETURN v_total;
END;
$$;

-- 2) حفظ سلوك الأسبوع: استبدال تقييم الأسبوع ومنح نقاطه في معاملة واحدة.
--    p_entries: [{"student_id": "...", "score": 1..5, "notes": "..."}]
--    نقاط «سلوك متميز» تُمنح عند أول تقييم للطالب في الأسبوع فقط (الأسبوع يبدأ الأحد).
--    تعيد عدد الطلاب المحفوظين.
CREATE OR REPLACE FUNCTION public.save_behavior_week(p_date date, p_entries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ws    date := p_date - extract(dow FROM p_date)::int;
  v_we    date := v_ws + 6;
  e       jsonb;
  v_sid   uuid;
  v_score integer;
  v_had   boolean;
  n       integer := 0;
BEGIN
  IF p_date IS NULL OR p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'بيانات غير صالحة' USING ERRCODE = '22023';
  END IF;

  FOR e IN SELECT * FROM jsonb_array_elements(p_entries) ORDER BY 1 LOOP
    v_sid   := (e->>'student_id')::uuid;
    v_score := (e->>'score')::integer;

    -- قفل لكل طالب حتى نهاية المعاملة: حفظان متزامنان للطالب نفسه ينفَّذان واحداً بعد الآخر
    PERFORM pg_advisory_xact_lock(hashtextextended('behavior_week:' || v_sid::text, 0));

    SELECT EXISTS (SELECT 1 FROM public.behavior_log WHERE student_id = v_sid AND date BETWEEN v_ws AND v_we) INTO v_had;
    DELETE FROM public.behavior_log WHERE student_id = v_sid AND date BETWEEN v_ws AND v_we;

    INSERT INTO public.behavior_log (student_id, date, score, notes, recorded_by)
    VALUES (v_sid, p_date, v_score, nullif(e->>'notes', ''), auth.uid());

    IF v_score >= 4 AND NOT v_had THEN
      PERFORM public.award_points(v_sid, CASE WHEN v_score = 5 THEN 8 ELSE 4 END, 'سلوك متميز');
    END IF;
    n := n + 1;
  END LOOP;

  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.award_points(uuid, integer, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_behavior_week(date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_points(uuid, integer, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_behavior_week(date, jsonb) TO authenticated;

COMMIT;
