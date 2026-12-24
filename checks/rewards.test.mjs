// اختبار فحص الآيبان ومطابقة الأسماء وملف Excel ببيانات وهمية: node checks/rewards.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const src = readFileSync(fileURLToPath(new URL('../rewards.js', import.meta.url)), 'utf8');
const R = new Function('window', src + '; return { rwParseLine, rwBandOf, RW_BANDS, rwCivil, RW_HEAD, rwCheck, rwFmt, rwClean, rwBank, rwMatchNames, rwXlsx, rwZip };')({});
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✓ ' + name); };
const good = 'KW81CBKU0000000000001234560101'; // مثال منشور لصيغة آيبان الكويت، ليس حساباً حقيقياً

ok('الرقم الصحيح يُقبل بالمسافات والأحرف الصغيرة والأرقام العربية', () => {
  for (const x of [good, R.rwFmt(good), good.toLowerCase(), 'IBAN: ' + good, 'KW٨١CBKU٠٠٠٠٠٠٠٠٠٠٠٠١٢٣٤٥٦٠١٠١']) assert.equal(R.rwCheck(x).iban, good, x);
});
ok('كل خطأ في خانة رقمية واحدة أو تبديل خانتين متجاورتين يُكشف', () => {
  for (let i = 8; i < 30; i++) for (let d = 0; d < 10; d++) if (good[i] !== String(d)) assert.ok(!R.rwCheck(good.slice(0, i) + d + good.slice(i + 1)).ok, i + ':' + d);
  for (let i = 8; i < 29; i++) if (good[i] !== good[i + 1]) assert.ok(!R.rwCheck(good.slice(0, i) + good[i + 1] + good[i] + good.slice(i + 2)).ok, 'تبديل ' + i);
});
ok('الناقص والزائد وغير الكويتي برسالة واضحة', () => {
  assert.match(R.rwCheck(good.slice(0, 29)).wait, /باقي 1/); assert.match(R.rwCheck(good + '1').bad, /أطول/);
  assert.match(R.rwCheck('SA0380000000608010167519').bad, /ليس آيبان كويتياً/); assert.match(R.rwCheck('8100').bad, /KW/); assert.deepEqual(R.rwCheck(''), {});
});
ok('الرقم المدني: العمر بالسنوات الكاملة، والخطأ يُرفض أو يُنبَّه عليه', () => {
  const at = (y, m, d) => new Date(y, m - 1, d), age = (c, now) => R.rwCivil(c, now).age;
  assert.equal(age('315061500009', at(2027, 6, 14)), 11); assert.equal(age('315061500009', at(2027, 6, 15)), 12); assert.equal(age('٣١٥٠٦١٥٠٠٠٠٩', at(2027, 6, 16)), 12);
  assert.equal(age('290010100000', at(2027, 1, 1)), 37);
  const now = at(2027, 1, 20), good = Array.from({ length: 10 }, (_, i) => '31501010002' + i).filter(c => !R.rwCivil(c, now).warn);
  assert.equal(good.length, 1); // خانة تحقق واحدة صحيحة
  assert.match(R.rwCivil('315023100009', now).bad, /خطأ/); assert.match(R.rwCivil('399010100009', now).bad, /خطأ/); assert.match(R.rwCivil('123', now).bad, /يبدأ/);
  assert.match(R.rwCivil('3150101', now).wait, /باقي 5/); assert.match(R.rwCivil(good[0] + '1', now).bad, /12/); assert.deepEqual(R.rwCivil('', now), {});
});
ok('أعمدة الكشف كما طلبتها الإدارة الرئيسية', () => assert.deepEqual(R.RW_HEAD, ['م', 'الاسم', 'العمر', 'الجنسية', 'الرقم المدني', 'رقم الآيبان', 'الحساب باسم']));
ok('الأسماء: لا تحديد إلا عند تطابق كامل لاسم واحد', () => {
  const S = ['أنس سعد ناصر', 'أنس سعد خالد', 'عبد الله فهد سالم', 'بلال علي', 'بلال علي'].map((name, id) => ({ id, name }));
  const r = R.rwMatchNames('1- انس سعد ناصر\n٢) عبدالله فهد سالم\nأنس سعد\nبلال علي\n\nغريب', S);
  assert.deepEqual(r.hit, [0, 2]); assert.deepEqual(r.miss.map(m => m.near.map(s => s.id)), [[0, 1], [3, 4], []]);
});
ok('الدرجة: آخر رقم في السطر، والترقيم ليس درجة', () => {
  const f = x => { const r = R.rwParseLine(x); return [r.name, r.score]; };
  for (const [x, g] of [['1- أنس سعد ناصر 97', 97], ['أنس سعد ناصر\t٩٤٫٥', 94.5], ['٣. أنس سعد ناصر : 90%', 90], ['أنس سعد ناصر\t30\t29\t88', 88], ['7\tأنس سعد ناصر\tحلقة 12\t٩١٫٥', 91.5], ['7\tأنس سعد ناصر\tحلقة 12\t', null], ['أنس سعد ناصر\t0', 0], ['أنس سعد ناصر 85/100', 85], ['12) أنس سعد ناصر', null]]) assert.deepEqual(f(x), ['أنس سعد ناصر', g], x);
  assert.equal(R.rwParseLine('م\tالاسم\tالحلقة\tالدرجة من 100').name, ''); // ترويسة الكشف
});
ok('التقدير عند الحدود', () => {
  const B = R.RW_BANDS.map(([name, min]) => ({ name, min })), of = g => (R.rwBandOf(g, B) || {}).name;
  assert.deepEqual([100, 95, 94.5, 90, 89.5, 85, 84.5, 0].map(of), ['ممتاز', 'ممتاز', 'جيد جداً', 'جيد جداً', 'جيد', 'جيد', undefined, undefined]);
});
ok('قائمة بدرجات: الناقص والمكرر بدرجتين لا يمران بصمت', () => {
  const S = ['أنس سعد ناصر', 'بلال فهد علي'].map((name, id) => ({ id, name }));
  const r = R.rwMatchNames('أنس سعد ناصر 97\nأنس سعد ناصر 80\nبلال فهد علي\nبلال فهد 91\nبلال فهد علي 970', S);
  assert.deepEqual([...r.score], [[0, 97]]); assert.deepEqual(r.miss.map(m => [m.near.length, m.score ?? null]), [[0, null], [0, null], [1, 91], [0, null]]);
});
ok('Excel: من اليمين لليسار، والآيبان نص، والرموز الخاصة مهرّبة', () => {
  const t = new TextDecoder().decode(R.rwXlsx('يناير', ['م', 'الاسم'], [[1, 'أ & <ب>']]));
  assert.ok(t.startsWith('PK') && t.includes('rightToLeft="1"') && t.includes('أ &amp; &lt;ب&gt;') && !t.includes('<ب>'));
});
console.log(`\nنجحت ${n} اختبارات`);
