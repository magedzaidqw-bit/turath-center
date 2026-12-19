// اختبار ترقيم تقارير الفترات: node checks/pagination.test.mjs
// القاعدة تعيد 1000 صف كحد أقصى لكل طلب؛ أي استعلام فترة على جداول السجلات بلا ترقيم يُنقص التقرير دون تنبيه.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a = html.indexOf('async function fetchAllRows('), b = html.indexOf('// تنسيق رقم واتساب', a);
assert.ok(a > 0 && b > a, 'تعذر استخراج fetchAllRows و pagedRes');
const { pagedRes } = new Function('console', html.slice(a, b) + '; return { pagedRes };')({ error() {} });
// قاعدة وهمية تحترم الحد 1000 والترقيم
const fake = (total, failAt = -1) => { let calls = 0; return { calls: () => calls, make: () => ({ order() { return this; }, range(f, t) { calls++; if (calls === failAt) return Promise.resolve({ data: null, error: { message: 'انقطاع اصطناعي' } }); return Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(t, total - 1) - f + 1) }, (_, i) => f + i), error: null }); } }) }; };
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('✓ ' + name); };

await ok('تقرير فيه 2500 صف يعود كاملاً (كان يُقتطع عند 1000)', async () => {
  const r = await pagedRes(fake(2500).make); assert.equal(r.error, null); assert.equal(r.data.length, 2500); assert.equal(new Set(r.data).size, 2500);
});
await ok('الحدود: 0 و 999 و 1000 و 1001 صفاً', async () => {
  for (const t of [0, 999, 1000, 1001]) assert.equal((await pagedRes(fake(t).make)).data.length, t);
});
await ok('فشل صفحة في المنتصف يعيد خطأً لا بيانات ناقصة', async () => {
  const r = await pagedRes(fake(2500, 2).make); assert.equal(r.data, null); assert.ok(r.error);
});
await ok('لا استعلام فترة جماعي على جداول السجلات بلا ترقيم', async () => {
  const big = /sb\.from\('(attendance|memorization_log|review_log|behavior_log|points_log)'\)\.select\(/g;
  for (const f of ['index.html', 'core.js', 'admin.js', 'weekly-parents.js', 'attendance-print.js']) {
    const lines = readFileSync(root + f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(big)) {
        const st = line.slice(m.index), pre = line.slice(Math.max(0, m.index - 40), m.index) + (lines[i - 1] || '').slice(-80);
        const group = /\.in\('(student_id|circle_id)'/.test(st) && /\.gte\('date'/.test(st); // عدة طلاب على مدى أيام
        const safe = /fetchAllRows\(|pagedRes\(|_chunkedRows\(|inChunks\(/.test(pre) || /\.limit\(|\.range\(|head:\s*true|\.single\(/.test(st) || /\.order\('id'\)\)/.test(st);
        if (group && !safe) assert.fail(`${f}:${i + 1} استعلام فترة بلا ترقيم على ${m[1]}، غلّفه بـ pagedRes أو fetchAllRows`);
      }
    });
  }
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
