// اختبار قراءة الدرجة وترتيب كشف الدرجات: node checks/marks.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const f = n => readFileSync(fileURLToPath(new URL('../' + n, import.meta.url)), 'utf8');
const M = new Function('window', f('rewards.js') + f('marks.js') + '; return { mkNum, mkTotal, mkSheetRows, RW_BANDS };')({});
for (const [x, y] of [['37', 37], [' ٣٤٫٥ ', 34.5], ['38,5', 38.5], ['0', 0], ['40', 40], ['', null]]) assert.equal(M.mkNum(x, 40), y, x);
for (const x of ['41', '40.5', '-1', 'أ', '9.55', '100', '9 5']) assert.ok(Number.isNaN(M.mkNum(x, 40)), x);
assert.ok(Number.isNaN(M.mkNum('21', 20)));
console.log('✓ قراءة الدرجة وحد كل خانة');
const g = (name, hifz, tajweed, attend, absent) => ({ name, hifz, tajweed, attend, absent });
assert.equal(M.mkTotal(g('', 39.1, 38.2, 19.3)), 96.6); assert.equal(M.mkTotal(g('', 0, 0, 0)), 0); assert.equal(M.mkTotal(g('', 40, null, 20)), null);
console.log('✓ المجموع، ولا مجموع لخانات ناقصة');
const rows = M.mkSheetRows([{ name: 'أ', teacher: 'م', students: [g('س', 34.9, 30, 20), g('ص', null, null, null, true), g('ع', 40, null, 20)] }, { name: 'ب', students: [g('ط', 38, 37, 20), g('ب', 0, 0, 0)] }], M.RW_BANDS.map(([name, min]) => ({ name, min })));
assert.deepEqual(rows.map(r => [r[0], r[1], r[4], r[7], r[8]]), [[1, 'ط', 38, 95, 'ممتاز'], [2, 'س', 34.9, 84.9, ''], [3, 'ب', 0, 0, ''], [4, 'ص', '', 'غائب', ''], [5, 'ع', 40, 'لم تكتمل', '']]);
console.log('✓ كشف الدرجات: الأعلى أولاً، والغائب ومن لم تكتمل درجته في آخره');
