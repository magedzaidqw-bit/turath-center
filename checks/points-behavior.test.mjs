// اختبار حفظ السلوك والنقاط ببيانات اصطناعية وقاعدة وهمية: node checks/points-behavior.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const grab = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, 'تعذر استخراج: ' + start); return html.slice(a, b); };
const src = grab('async function saveAllBehavior() {', 'async function loadBehavior() {') + grab('let _ptsSaving = false;', '\n// ===================== CHANGE PASSWORD') ;

// قاعدة وهمية: تسجّل كل عملية، وتفشل ما يُطلب منها أن تفشله
function makeEnv({ fail = {}, oldRows = [], slow = false } = {}) {
  const ops = [], alerts = [];
  const sb = { from(table) {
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

await ok('سلوك الأسبوع: فشل الإدراج لا يحذف شيئاً ويظهر خطأ ويُعاد تفعيل الزر', async () => {
  const e = makeEnv({ fail: { 'behavior_log.insert': true }, oldRows: [{ id: 'o1', student_id: 's1' }] });
  e.g.behData.s1 = { score: 5 }; await e.saveAllBehavior();
  assert.equal(count(e.ops, 'behavior_log', 'delete'), 0);
  assert.equal(count(e.ops, 'points_log', 'insert'), 0);
  assert.match(e.alerts[0], /تعذّر حفظ التقييمات/); assert.equal(e.btn.disabled, false);
});
await ok('سلوك الأسبوع: الإدراج يسبق الحذف، والحذف بمعرّفات السجلات القديمة فقط', async () => {
  const e = makeEnv({ oldRows: [{ id: 'o1', student_id: 's1' }, { id: 'o2', student_id: 's2' }] });
  e.g.behData.s1 = { score: 3 }; e.g.behData.s2 = { score: 2 }; await e.saveAllBehavior();
  const seq = e.ops.filter(o => o.table === 'behavior_log').map(o => o.op);
  assert.deepEqual(seq, ['select', 'insert', 'delete']);
  assert.deepEqual(e.ops.find(o => o.op === 'delete').filters.id, ['o1', 'o2']);
  assert.match(e.alerts[0], /✅ تم حفظ تقييمات 2 طالب/);
});
await ok('سلوك الأسبوع: النقاط لأول تقييم في الأسبوع فقط (إعادة الحفظ لا تكرر النقاط)', async () => {
  const e = makeEnv({ oldRows: [{ id: 'o1', student_id: 's1' }] });
  e.g.behData.s1 = { score: 5 }; e.g.behData.s2 = { score: 5 }; e.g.behData.s3 = { score: 3 }; await e.saveAllBehavior();
  const pts = e.ops.filter(o => o.table === 'points_log' && o.op === 'insert');
  assert.equal(pts.length, 1); assert.equal(pts[0].payload.student_id, 's2'); assert.equal(pts[0].payload.points, 8);
});
await ok('سلوك الأسبوع: نقرتان متتاليتان تحفظان مرة واحدة', async () => {
  const e = makeEnv({ slow: true }); e.g.behData.s1 = { score: 3 };
  await Promise.all([e.saveAllBehavior(), e.saveAllBehavior()]);
  assert.equal(count(e.ops, 'behavior_log', 'insert'), 1);
});
await ok('سلوك الأسبوع: فشل حذف القديم يُبلَّغ ولا يُدّعى النجاح', async () => {
  const e = makeEnv({ fail: { 'behavior_log.delete': true }, oldRows: [{ id: 'o1', student_id: 's1' }] });
  e.g.behData.s1 = { score: 3 }; await e.saveAllBehavior();
  assert.match(e.alerts[0], /تعذّر حذف تقييمات الأسبوع السابقة/);
});
await ok('منح النقاط: نقرتان متتاليتان تمنحان مرة واحدة', async () => {
  const e = makeEnv({ slow: true }); await Promise.all([e.savePts(), e.savePts()]);
  assert.equal(count(e.ops, 'points_log', 'insert'), 1);
  assert.equal(e.ops.find(o => o.table === 'students' && o.op === 'update').payload.total_points, 60);
  assert.deepEqual(e.alerts, ['✅ تم منح النقاط']);
});
await ok('منح النقاط: الفشل يظهر للمستخدم ولا تُغلق النافذة ولا يُحدَّث المجموع', async () => {
  const e = makeEnv({ fail: { 'points_log.insert': true } }); await e.savePts();
  assert.match(e.alerts[0], /تعذّر منح النقاط/); assert.deepEqual(e.closed, []);
  assert.equal(count(e.ops, 'students', 'update'), 0);
  await e.savePts(); assert.equal(e.alerts.length, 2); // القفل يُفك بعد الفشل
});
await ok('منح النقاط: قيمة فارغة أو صفر تُرفض قبل أي طلب', async () => {
  const e = makeEnv(); e.vals['pts-amt'] = ''; await e.savePts(); e.vals['pts-amt'] = '0'; await e.savePts();
  assert.equal(e.ops.length, 0); assert.equal(e.alerts.length, 2);
});
await ok('addPts تعيد false عند فشل تحديث المجموع و true عند النجاح', async () => {
  assert.equal(await makeEnv({ fail: { 'students.update': true } }).addPts('s1', 5, 'x'), false);
  assert.equal(await makeEnv().addPts('s1', 5, 'x'), true);
});
await ok('السلوك الفردي: فشل الحفظ يظهر ولا تُغلق النافذة، ونقرتان تحفظان مرة', async () => {
  const f = makeEnv({ fail: { 'behavior_log.insert': true } }); f.g.document.querySelector = () => ({ value: '5' });
  await f.saveBehavior(); assert.match(f.alerts[0], /تعذّر حفظ التقييم/); assert.deepEqual(f.closed, []);
  const e = makeEnv({ slow: true }); e.g.document.querySelector = () => ({ value: '3' });
  await Promise.all([e.saveBehavior(), e.saveBehavior()]);
  assert.equal(count(e.ops, 'behavior_log', 'insert'), 1); assert.deepEqual(e.closed, ['m-behavior']);
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
