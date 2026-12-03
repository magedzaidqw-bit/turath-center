// فحص قبل النشر: node checks/check.mjs  — ينتهي برمز 1 إن وُجد خطأ
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const read = f => readFileSync(join(root, f), 'utf8');
const files = readdirSync(root).filter(f => /\.(html|js)$/.test(f));

for (const f of files) {
  const s = read(f);
  // 1) صياغة السكربتات
  const blocks = f.endsWith('.js') ? [s]
    : [...s.matchAll(/^[ \t]*<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gm)].filter(m => !/json/.test(m[1])).map(m => m[2]);
  blocks.forEach((code, i) => { try { new Function(code); } catch (e) { errors.push(`${f}: خطأ صياغة في السكربت ${i + 1}: ${e.message}`); } });
  // 2) كل مكتبة خارجية مثبتة ببصمة (محمّل Sentry مستثنى لأنه متغير بطبيعته)
  for (const m of s.matchAll(/^[ \t]*<script[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/gm)) {
    if (m[1].includes('sentry-cdn.com')) continue;
    if (!/\bintegrity=["']sha(256|384|512)-/.test(m[0]) || !/\bcrossorigin=/.test(m[0])) errors.push(`${f}: مكتبة خارجية دون بصمة: ${m[1]}`);
  }
  // 3) مفاتيح سرية
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(s)) errors.push(`${f}: يحوي مفتاحاً سرياً`);
  for (const m of s.matchAll(/eyJ[A-Za-z0-9_-]+\.(eyJ[A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
    if (Buffer.from(m[1], 'base64url').toString().includes('service_role')) errors.push(`${f}: يحوي مفتاح service_role`);
  }
}

// 7) ملفات الأنماط الخارجية: موجودة، برقم إصدار، وأقواسها متوازنة
for (const f of files.filter(f => f.endsWith('.html'))) {
  for (const m of read(f).matchAll(/<link[^>]*rel=["']stylesheet["'][^>]*href=["']([^"':]+)["'][^>]*>/g)) {
    const [path, q] = m[1].split('?');
    let css; try { css = read(path); } catch { errors.push(`${f}: ملف الأنماط ${path} غير موجود`); continue; }
    if (!/^v=/.test(q || '')) errors.push(`${f}: رابط ${path} بلا رقم إصدار (?v=)`);
    if (/<\/style/i.test(css)) errors.push(`${path}: يحوي وسم </style`);
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    if ((clean.match(/\{/g) || []).length !== (clean.match(/\}/g) || []).length) errors.push(`${path}: أقواس { } غير متوازنة`);
  }
}

// 8) سكربتات محلية: موجودة وبرقم إصدار، وتُضم إلى نص البرنامج في الفحوص التالية
const localScripts = [...read('index.html').matchAll(/<script[^>]*\bsrc=["']([^"':]+)["'][^>]*>/g)].map(m => m[1]);
for (const ref of localScripts) {
  const [path, q] = ref.split('?');
  try { read(path); } catch { errors.push(`index.html: السكربت ${path} غير موجود`); continue; }
  if (!/^v=/.test(q || '')) errors.push(`index.html: رابط ${path} بلا رقم إصدار (?v=)`);
}
const app = read('index.html') + '\n' + localScripts.map(r => { try { return read(r.split('?')[0]); } catch { return ''; } }).join('\n');
const defs = [...app.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(m => m[1]);
// 4) دالة معرفة مرتين (الثانية تلغي الأولى بصمت)
[...new Set(defs.filter((n, i) => defs.indexOf(n) !== i))].forEach(n => errors.push(`index.html: الدالة ${n} معرفة أكثر من مرة`));
// 5) زر يستدعي دالة غير موجودة
const known = new Set([...app.matchAll(/(?:function\s+|window\.|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)\s*(?:\(|=)/g)].map(m => m[1]));
const builtin = new Set(['if', 'alert', 'confirm', 'prompt', 'setTimeout', 'parseInt', 'Number', 'String', 'encodeURIComponent', 'decodeURIComponent']);
for (const m of app.matchAll(/\bon(?:click|change|input|submit|keyup|keydown)=(?:"|\\')\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
  if (!known.has(m[1]) && !builtin.has(m[1])) errors.push(`index.html: زر يستدعي دالة غير موجودة: ${m[1]}`);
}
// 6) جلب البيانات الكبيرة: ترتيب ثابت، وكل الصفوف، وخطأ صريح بدل البتر
const src = app.match(/^async function fetchAllRows\([\s\S]*?^}/m)?.[0];
if (!src) errors.push('index.html: دالة fetchAllRows غير موجودة');
else {
  const fetchAll = new Function(src + '; return fetchAllRows;')();
  const fake = total => { const log = { orders: [] }; const make = () => { const q = {
    order(c) { log.orders.push(c); return q; },
    range(a, b) { return Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(b + 1, total) - a) }, (_, i) => a + i) }); } }; return q; }; return { make, log }; };
  for (const n of [0, 999, 1000, 2500, 45000]) {
    const t = fake(n); const out = await fetchAll(t.make);
    if (out.length !== n || new Set(out).size !== n) errors.push(`fetchAllRows: المتوقع ${n} صفاً والناتج ${out.length}`);
    if (!t.log.orders.includes('id')) errors.push('fetchAllRows: لا ترتيب ثابت');
  }
  try { await fetchAll(fake(100001).make); errors.push('fetchAllRows: تجاوز الحد ولم يُظهر خطأ'); } catch { /* المطلوب */ }
}

if (errors.length) { console.log('❌ فشل الفحص:\n' + errors.join('\n')); process.exit(1); }
console.log(`✅ الفحص ناجح (${files.length} ملفات، ${defs.length} دالة)`);
