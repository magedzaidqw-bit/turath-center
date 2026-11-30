-- تراث 2026-11-30: إحصاءات الحلقات تُحسب في القاعدة (حد الإرجاع 1000 كان يقطع الأرقام)
-- التراجع: DROP FUNCTION public.circle_stats(uuid[], date, date);
-- SECURITY INVOKER: تطبق صلاحيات المستخدم نفسه. p_to غير داخل في الفترة.
CREATE OR REPLACE FUNCTION public.circle_stats(p_circles uuid[], p_from date DEFAULT NULL, p_to date DEFAULT NULL)
RETURNS TABLE (circle_id uuid, att_total bigint, att_present bigint, present_students bigint,
               memo_count bigint, memo_grade_sum numeric, verses bigint, beh_count bigint, beh_sum bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  WITH st AS (
    SELECT s.id, s.circle_id FROM students s WHERE s.circle_id = ANY (p_circles)
  ), att AS (
    SELECT st.circle_id, count(*) AS total,
           count(*) FILTER (WHERE a.status = 'present') AS present,
           count(DISTINCT a.student_id) FILTER (WHERE a.status = 'present') AS students
    FROM attendance a JOIN st ON st.id = a.student_id
    WHERE (p_from IS NULL OR a.date >= p_from) AND (p_to IS NULL OR a.date < p_to)
    GROUP BY st.circle_id
  ), memo AS (
    SELECT st.circle_id, count(*) AS n,
           -- نفس سلم gradeFromMastery في البرنامج
           sum(CASE m.mastery WHEN 'excellent' THEN 5 WHEN 'very_good' THEN 4.5 WHEN 'good' THEN 4
                              WHEN 'needs_review' THEN 2 WHEN 'weak' THEN 1 ELSE 3 END) AS grade,
           sum(coalesce(m.verses_count, 0)) AS verses
    FROM memorization_log m JOIN st ON st.id = m.student_id
    WHERE (p_from IS NULL OR m.date >= p_from) AND (p_to IS NULL OR m.date < p_to)
    GROUP BY st.circle_id
  ), beh AS (
    SELECT st.circle_id, count(*) AS n, sum(coalesce(b.score, 0)) AS total
    FROM behavior_log b JOIN st ON st.id = b.student_id
    WHERE (p_from IS NULL OR b.date >= p_from) AND (p_to IS NULL OR b.date < p_to)
    GROUP BY st.circle_id
  )
  SELECT c.id, coalesce(att.total,0), coalesce(att.present,0), coalesce(att.students,0),
         coalesce(memo.n,0), coalesce(memo.grade,0), coalesce(memo.verses,0),
         coalesce(beh.n,0), coalesce(beh.total,0)
  FROM unnest(p_circles) AS c(id)
  LEFT JOIN att ON att.circle_id = c.id
  LEFT JOIN memo ON memo.circle_id = c.id
  LEFT JOIN beh ON beh.circle_id = c.id
$$;
REVOKE ALL ON FUNCTION public.circle_stats(uuid[], date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circle_stats(uuid[], date, date) TO authenticated;
