// عند استعادة جلسة محفوظة يستدعي الإقلاع loadProfile ثم initApp دون المرور بزر «دخول النظام».
// يجب أن تُخفي initApp شاشة البداية، وإلا غطّت التطبيق وطُلب الدخول من جديد.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'core.js'), 'utf8');
const start = src.indexOf('function initApp() {');
if (start < 0) { console.error('✗ initApp غير موجودة'); process.exit(1); }
// نشغّل أول الدالة فقط (حتى إظهار التطبيق) على مستند وهمي
const end = src.indexOf("document.getElementById('app').style.display = 'block';", start);
const body = src.slice(src.indexOf('{', start) + 1, end) + "document.getElementById('app').style.display = 'block';";
const els = {}; const el = id => (els[id] ??= { style: { display: id === 'app' ? 'none' : 'flex' } });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '✓ ' : '✗ ') + m); };
vm.runInNewContext(body, { document: { getElementById: el } });
ok(els.splash?.style.display === 'none', 'initApp تخفي شاشة البداية');
ok(els.auth?.style.display === 'none', 'initApp تخفي شاشة الدخول');
ok(els.app?.style.display === 'block', 'initApp تُظهر التطبيق');
// لا تنكسر إن لم توجد شاشة بداية
let threw = false; try { vm.runInNewContext(body, { document: { getElementById: id => id === 'splash' ? null : el(id) } }); } catch { threw = true; }
ok(!threw, 'لا خطأ إن غابت شاشة البداية');
const html = readFileSync(join(root, 'index.html'), 'utf8');
ok(/getSession\(\)\.then[\s\S]{0,120}loadProfile\(\)/.test(html), 'الإقلاع يستعيد الجلسة ويستدعي loadProfile');
console.log(`\n${pass} نجح، ${fail} فشل`); process.exit(fail ? 1 : 0);
