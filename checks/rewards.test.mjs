// اختبار فحص الآيبان ومطابقة الأسماء وملف Excel ببيانات وهمية: node checks/rewards.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const src = readFileSync(fileURLToPath(new URL('../rewards.js', import.meta.url)), 'utf8');
const R = new Function('window', src + '; return { rwCheck, rwFmt, rwClean, rwBank, rwMatchNames, rwXlsx, rwZip };')({});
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
ok('الأسماء: لا تحديد إلا عند تطابق كامل لاسم واحد', () => {
  const S = ['أنس سعد ناصر', 'أنس سعد خالد', 'عبد الله فهد سالم', 'بلال علي', 'بلال علي'].map((name, id) => ({ id, name }));
  const r = R.rwMatchNames('1- انس سعد ناصر\n٢) عبدالله فهد سالم\nأنس سعد\nبلال علي\n\nغريب', S);
  assert.deepEqual(r.hit, [0, 2]); assert.deepEqual(r.miss.map(m => m.near.map(s => s.id)), [[0, 1], [3, 4], []]);
});
ok('Excel: من اليمين لليسار، والآيبان نص، والرموز الخاصة مهرّبة', () => {
  const t = new TextDecoder().decode(R.rwXlsx('يناير', ['م', 'الاسم'], [[1, 'أ & <ب>']]));
  assert.ok(t.startsWith('PK') && t.includes('rightToLeft="1"') && t.includes('أ &amp; &lt;ب&gt;') && !t.includes('<ب>'));
});
console.log(`\nنجحت ${n} اختبارات`);
