// اختبار حفظ السلوك والنقاط ببيانات اصطناعية وقاعدة وهمية: node checks/points-behavior.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const grab = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, 'تعذر استخراج: ' + start); return html.slice(a, b); };
const src = grab('async function saveAllBehavior() {', 'async function loadBehavior() {') + grab('let _ptsSaving = false', '\n// ===================== CHANGE PASSWORD') ;

// قاعدة وهمية: تسجّل كل عملية، وتفشل ما يُطلب منها أن تفشله
function makeEnv({ fail = {}, oldRows = [], slow = false } = {}) {
  const ops = [], alerts = [];
  const sb = { async rpc(fn, args) {
      if (slow) await new Promise(r => setTimeout(r, 5));
      ops.push({ table: 'rpc', op: fn, payload: args });
      if (fail['rpc.' + fn]) return { data: null, error: { message: 'فشل اصطناعي ' + fn } };
      return { data: 1, error: null };
    }, from(table) {
    const q = { table, op: 'select', filters: {} };
    const done = async () => {
      if (slow) await new Promise(r => setTimeout(r, 5));
      ops.push({ table, op: q.op, payload: q.payload, filters: q.filters });
      const key = table + '.' + q.op;
      if (fail[key]) return { data: null, error: { message: 'فشل اصطناعي ' + key } };
      if (key === 'behavior_log.select') return { data: oldRows, error: null };
      if (key === 'students.select') return { data: { total_points: 50 }, error: null };
      return { data: [], error: null };
    };
    const chain = {
      select() { if (q.op === 'select') q.op = 'select'; return chain; },
      insert(p) { q.op = 'insert'; q.payload = p; return chain; },
      update(p) { q.op = 'update'; q.payload = p; return chain; },
      delete() { q.op = 'delete'; return chain; },
      in(c, v) { q.filters[c] = v; return chain; }, eq(c, v) { q.filters[c] = v; return chain; },
      gte() { return chain; }, lte() { return chain; }, single() { return chain; },
      then(res, rej) { return done().then(res, rej); },
    };
    return chain;
  } };
  const btn = { disabled: false, textContent: '' };
  const vals = { 'beh-week-date': '2026-12-16', 'pts-sid': 's1', 'pts-amt': '10', 'pts-reason': 'اختبار', 'beh-student': 's1', 'beh-date': '2026-12-16', 'beh-notes': '' };
  const closed = [];
  const g = { sb, CU: { id: 'teacher-1' }, behData: {}, v: id => vals[id], today: () => '2026-12-16', alert: m => alerts.push(m),
    document: { querySelector: s => s.includes('beh-save-area') ? btn : null }, closeM: id => closed.push(id), loadBehavior() {}, loadStudents() {}, console: { error() {} } };
  const fns = new Function(...Object.keys(g), src + '; return { saveAllBehavior, saveBehavior, savePts, addPts };')(...Object.values(g));
  return { ...fns, ops, alerts, btn, vals, closed, g };
}
const count = (ops, table, op) => ops.filter(o => o.table === table && o.op === op).length;
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('✓ ' + name); };

await ok('سلوك الأسبوع: طلب واحد للقاعدة يحمل كل الطلاب، بلا كتابة مباشرة في الجداول', async () => {
  const e = makeEnv(); e.g.behData.s1 = { score: 5, notes: 'ممتاز' }; e.g.behData.s2 = { score: 2 }; await e.saveAllBehavior();
  assert.equal(e.ops.length, 1); assert.equal(e.ops[0].op, 'save_behavior_week');
  assert.equal(e.ops[0].payload.p_date, '2026-12-16');
  assert.deepEqual(e.ops[0].payload.p_entries, [{ student_id: 's1', score: 5, notes: 'ممتاز' }, { student_id: 's2', score: 2, notes: '' }]);
  assert.match(e.alerts[0], /✅ تم حفظ تقييمات 2 طالب/);
});
await ok('سلوك الأسبوع: الفشل يظهر خطأً ولا يُدّعى النجاح ويُعاد تفعيل الزر', async () => {
  const e = makeEnv({ fail: { 'rpc.save_behavior_week': true } }); e.g.behData.s1 = { score: 5 }; await e.saveAllBehavior();
  assert.equal(e.alerts.length, 1); assert.match(e.alerts[0], /تعذّر حفظ التقييمات/); assert.equal(e.btn.disabled, false);
});
await ok('سلوك الأسبوع: نقرتان متتاليتان تحفظان مرة واحدة', async () => {
  const e = makeEnv({ slow: true }); e.g.behData.s1 = { score: 3 };
  await Promise.all([e.saveAllBehavior(), e.saveAllBehavior()]);
  assert.equal(count(e.ops, 'rpc', 'save_behavior_week'), 1);
});
await ok('منح النقاط: طلب واحد للقاعدة (award_points) بلا قراءة ثم كتابة للمجموع في المتصفح', async () => {
  const e = makeEnv(); await e.savePts();
  assert.equal(e.ops.length, 1); const o = e.ops[0];
  assert.equal(o.op, 'award_points'); assert.equal(o.payload.p_student, 's1'); assert.equal(o.payload.p_points, 10); assert.equal(o.payload.p_reason, 'اختبار');
  assert.match(o.payload.p_op, /^[0-9a-f-]{36}$/);
  assert.deepEqual(e.alerts, ['✅ تم منح النقاط']); assert.deepEqual(e.closed, ['m-points']);
});
await ok('منح النقاط: نقرتان متتاليتان تمنحان مرة واحدة', async () => {
  const e = makeEnv({ slow: true }); await Promise.all([e.savePts(), e.savePts()]);
  assert.equal(count(e.ops, 'rpc', 'award_points'), 1);
});
await ok('منح النقاط: الفشل يظهر ولا تُغلق النافذة، وإعادة المحاولة بالقيم نفسها تحمل معرّف العملية نفسه', async () => {
  const fail = { 'rpc.award_points': true }; const e = makeEnv({ fail }); await e.savePts();
  assert.match(e.alerts[0], /تعذّر منح النقاط/); assert.deepEqual(e.closed, []);
  delete fail['rpc.award_points']; await e.savePts();
  assert.equal(e.ops[0].payload.p_op, e.ops[1].payload.p_op); assert.deepEqual(e.closed, ['m-points']);
  await e.savePts(); assert.notEqual(e.ops[2].payload.p_op, e.ops[1].payload.p_op); // منحة جديدة بعد النجاح: معرّف جديد
});
await ok('منح النقاط: تغيير القيمة بعد الفشل يعدّ عملية جديدة', async () => {
  const fail = { 'rpc.award_points': true }; const e = makeEnv({ fail }); await e.savePts();
  e.vals['pts-amt'] = '5'; await e.savePts();
  assert.notEqual(e.ops[0].payload.p_op, e.ops[1].payload.p_op);
});
await ok('منح النقاط: قيمة فارغة أو صفر تُرفض قبل أي طلب', async () => {
  const e = makeEnv(); e.vals['pts-amt'] = ''; await e.savePts(); e.vals['pts-amt'] = '0'; await e.savePts();
  assert.equal(e.ops.length, 0); assert.equal(e.alerts.length, 2);
});
await ok('addPts تعيد false عند الفشل و true عند النجاح، ولكل استدعاء معرّف مختلف', async () => {
  assert.equal(await makeEnv({ fail: { 'rpc.award_points': true } }).addPts('s1', 5, 'x'), false);
  const e = makeEnv(); assert.equal(await e.addPts('s1', 5, 'x'), true); await e.addPts('s1', 5, 'x');
  assert.notEqual(e.ops[0].payload.p_op, e.ops[1].payload.p_op);
});
await ok('قاعدة ثابتة: لا كتابة مباشرة في سجل النقاط ولا في مجموع النقاط من أي ملف', async () => {
  for (const f of ['index.html', 'core.js', 'admin.js', 'attendance-print.js', 'weekly-parents.js']) {
    const c = readFileSync(fileURLToPath(new URL('../' + f, import.meta.url)), 'utf8');
    assert.ok(!/from\('points_log'\)\s*\.\s*(insert|update|upsert)/.test(c), f + ': كتابة مباشرة في points_log');
    assert.ok(!/update\(\{\s*total_points/.test(c), f + ': تحديث مباشر لـ total_points');
  }
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
