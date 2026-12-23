// اختبار دوال القاعدة على PostgreSQL محلي ببيانات وهمية (لا يتصل بالإنتاج): node checks/db.test.mjs
import assert from 'node:assert/strict';
import { boot, read, suite } from './harness.mjs';
import { tempDb, uid, randomMemo, insertMemo } from './db-harness.mjs';
const { ok, done } = suite(), db = tempDb();
try {
  const e = boot(), SURAHS = e.ev('SURAHS'), total = e.ev('totalUniqueVerses');
  const file = 'db/2026-12-23-public-stats-no-waiting-students.sql', demo = [...read(file).matchAll(/'([0-9a-f]{8}-[0-9a-f-]{27})'/g)].map(m => m[1]);
  const [demo1, demo2, waiting] = demo;
  db.sql(`create table circles(id uuid primary key); create table students(id uuid primary key, circle_id uuid);
    create table memorization_log(id uuid primary key default gen_random_uuid(), student_id uuid, date date, surah_from text, ayah_from int, surah_to text, ayah_to int, verses_count int);
    insert into circles values (u(1)),(u(2)),('${demo1}'),('${demo2}'),('${waiting}');
    insert into students values (u(11),u(1)),(u(12),u(1)),(u(13),u(2)),(u(14),null),(u(15),'${demo1}'),(u(16),'${waiting}');`);
  db.sql(read(file));
  const stats = () => JSON.parse(db.sql('select public_stats__acct_base()'));
  const real = [uid(11), uid(12), uid(13), uid(14)];

  await ok('صفحة التبرع: التجريبية و«بانتظار المراجعة» لا تُعدّ في الحلقات ولا الطلاب', () => {
    const s = stats(); assert.deepEqual([s.circles_count, s.students_count, s.total_verses_memorized], [2, 4, 0]);
  });
  await ok('صفحة التبرع: المكرر مرة، والاتجاه النازل كامل، والشاذ والتجريبي والشهر الماضي خارجها', () => {
    const m = (student_id, surah_from, ayah_from, surah_to, ayah_to, verses_count = 0) => ({ student_id, surah_from, ayah_from, surah_to, ayah_to, verses_count });
    db.sql(insertMemo([m(uid(11), 'البقرة', 1, 'البقرة', 10), m(uid(11), 'البقرة', 6, 'البقرة', 15), m(uid(12), 'الفيل', 1, 'التكاثر', 8), m(uid(13), 'طه', 1, 'الفتح', 16, 2251), m(uid(15), 'البقرة', 1, 'البقرة', 50)])
      + insertMemo([m(uid(11), 'النساء', 1, 'النساء', 90)], "date_trunc('month', current_date)::date - 1"));
    assert.equal(stats().total_verses_memorized, 15 + 25);
  });
  await ok('صفحة التبرع تساوي حساب البرنامج نفسه على 600 سجل عشوائي', () => {
    db.sql('truncate memorization_log'); const rows = randomMemo(SURAHS, 600, real); db.sql(insertMemo(rows));
    const want = total(rows); assert.ok(want > 500); assert.equal(stats().total_verses_memorized, want);
  });
} finally { db.drop(); }
done();
