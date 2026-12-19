// اختبار التاريخ المحلي: node checks/dates.test.mjs
// يتأكد أن «اليوم» ونهاية الشهر تُحسب بتوقيت الجهاز (الكويت) لا بتوقيت UTC،
// وأن صيغة toISOString للتاريخ لا تعود إلى الكود إلا في الموضعين المقصودين.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
process.env.TZ = 'Asia/Kuwait';
const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const m = html.match(/function ymdLocal\(d\) \{[\s\S]*?\n\}/);
assert.ok(m, 'ymdLocal غير موجودة');
const ymdLocal = new Function(m[0] + '; return ymdLocal;')();
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✓ ' + name); };

ok('الساعة 1 فجراً بتوقيت الكويت تعطي تاريخ اليوم لا الأمس', () => {
  const d = new Date('2026-12-20T01:00:00+03:00');
  assert.equal(ymdLocal(d), '2026-12-20');
  assert.equal(d.toISOString().split('T')[0], '2026-12-19'); // الخلل القديم
});
ok('نهاية الشهر هي آخر يوم فيه', () => {
  assert.equal(ymdLocal(new Date(2026, 12, 0)), '2026-12-31');
  assert.equal(new Date(2026, 12, 0).toISOString().split('T')[0], '2026-12-30'); // الخلل القديم
  assert.equal(ymdLocal(new Date(2027, 2, 0)), '2027-02-28');
});
ok('بداية الشهر هي اليوم الأول', () => {
  assert.equal(ymdLocal(new Date(2026, 11, 1)), '2026-12-01');
});
ok('بداية الأسبوع (الأحد) منتصف الليل', () => {
  const d = new Date('2026-12-20T00:30:00+03:00'); d.setDate(d.getDate() - d.getDay());
  assert.equal(ymdLocal(d), '2026-12-20');
});
ok('لا عودة لصيغة toISOString للتاريخ خارج المواضع المقصودة', () => {
  const allowed = /weekStart\.toISOString|weekEnd\.toISOString/; // حذف سلوك الأسبوع: التاريخ فيه مُحلَّل من نص UTC
  for (const f of ['index.html', 'core.js', 'admin.js', 'config.js', 'weekly-parents.js', 'attendance-print.js']) {
    readFileSync(root + f, 'utf8').split('\n').forEach((line, i) => {
      if (/toISOString\(\)\s*\.\s*(split|slice|substr)/.test(line) && !allowed.test(line))
        assert.fail(`${f}:${i + 1} يحسب التاريخ بتوقيت UTC، استعمل ymdLocal`);
    });
  }
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
