// اختبار تعريف الآيات ونسبة الحضور ببيانات اصطناعية: node checks/numbers.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const read = f => readFileSync(fileURLToPath(new URL('../' + f, import.meta.url)), 'utf8');
const html = read('index.html'), admin = read('admin.js');
const a = html.indexOf('function verseSegments('), b = html.indexOf('function editMemoFillVerses', a);
const sa = admin.indexOf('const SURAHS = ['), surahs = admin.slice(sa, admin.indexOf('];', sa) + 2);
assert.ok(a > 0 && b > a && sa > 0, 'تعذر استخراج الكود');
const f = new Function(surahs + '\n' + html.slice(a, b) + '; return { countVerses, recVerses, uniqueVerses, totalUniqueVerses, isOversized, oversizedNote, attRateOf, attPct };')();
const r = (sf, af, st, at, vc = 0, sid = 1) => ({ surah_from: sf, ayah_from: af, surah_to: st, ayah_to: at, verses_count: vc, student_id: sid });
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✓ ' + name); };

ok('العدّ داخل السورة وبين سورتين متتاليتين', () => {
  assert.equal(f.countVerses('البقرة', 21, 'البقرة', 30), 10);
  assert.equal(f.countVerses('الفلق', 1, 'الناس', 6), 11);
});
ok('العدّ من سورة إلى سورة قبلها يشمل السور التي بينهما', () => {
  // الفيل 5 + الهمزة 9 + العصر 3 + التكاثر 8
  assert.equal(f.countVerses('الفيل', 1, 'التكاثر', 8), 25);
  assert.equal(f.countVerses('الناس', 1, 'الفلق', 5), 11);
});
ok('المدى المقلوب داخل السورة مرفوض (صفر)', () => assert.equal(f.countVerses('البقرة', 30, 'البقرة', 21), 0));
ok('المقطع المعاد يُحسب مرة، والمتداخل لا يُضاعف', () => {
  assert.equal(f.uniqueVerses([r('البقرة', 21, 'البقرة', 30), r('البقرة', 21, 'البقرة', 30)]), 10);
  assert.equal(f.uniqueVerses([r('البقرة', 1, 'البقرة', 10), r('البقرة', 6, 'البقرة', 15)]), 15);
});
ok('المدى نفسه في الاتجاهين لا يُحسب مرتين', () => assert.equal(f.uniqueVerses([r('الفلق', 1, 'الناس', 6), r('الناس', 1, 'الفلق', 5)]), 11));
ok('طالبان حفظا المقطع نفسه: يُحسب لكل واحد', () => assert.equal(f.totalUniqueVerses([r('البقرة', 1, 'البقرة', 10, 0, 1), r('البقرة', 1, 'البقرة', 10, 0, 2)]), 20));
ok('السجل الشاذ لا يدخل المجموع وعليه تنبيه، وجزء عمّ كاملاً يدخل', () => {
  const big = r('طه', 1, 'الفتح', 16, 2251), amma = r('النبأ', 1, 'الناس', 6);
  assert.equal(f.recVerses(amma), 564);
  assert.equal(f.uniqueVerses([big, r('البقرة', 1, 'البقرة', 5)]), 5);
  assert.equal(f.uniqueVerses([amma]), 564);
  assert.match(f.oversizedNote([big]), /سجل حفظ واحد/); assert.equal(f.oversizedNote([amma]), '');
});
ok('سجل قديم بلا مدى يُحسب من عدده المخزَّن', () => assert.equal(f.uniqueVerses([{ verses_count: 7 }]), 7));
ok('«بعذر» لا يدخل النسبة، ومن لا سجل له تظهر له شرطة لا صفر', () => {
  assert.equal(f.attRateOf(3, 1), 75); assert.equal(f.attRateOf(0, 2), 0);
  assert.equal(f.attRateOf(0, 0), null); assert.equal(f.attPct(null), '—'); assert.equal(f.attPct(0), '0%');
});
ok('لا جمع مباشر لعدد الآيات ولا حساب نسبة حضور خارج التعريف الموحّد', () => {
  assert.doesNotMatch(html.slice(0, a) + html.slice(b), /\+\s*\(m\.verses_count\s*\|\|\s*0\)/);
  assert.doesNotMatch(html, /present\s*\/\s*totalAtt/);
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
