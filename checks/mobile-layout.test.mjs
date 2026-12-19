// عيوب العرض على الجوال: مؤشر التحميل داخل الجداول، إظهار التبويب المفتوح، وقواعد التثبيت.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const core = readFileSync(join(root, 'core.js'), 'utf8');
const css = readFileSync(join(root, 'styles.css'), 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '✓ ' : '✗ ') + m); };
const fn = name => { const i = core.indexOf('function ' + name + '('); let d = 0, j = core.indexOf('{', i);
  for (let k = j; k < core.length; k++) { if (core[k] === '{') d++; else if (core[k] === '}' && --d === 0) return core.slice(i, k + 1); } };

// 1) showLoading
const els = { tb: { tagName: 'TBODY', innerHTML: '' }, dv: { tagName: 'DIV', innerHTML: '' } };
const ctx = { document: { getElementById: id => els[id] || null } };
vm.runInNewContext(fn('showLoading') + ';showLoading("tb");showLoading("dv");showLoading("none");', ctx);
ok(/^<tr><td colspan="99"/.test(els.tb.innerHTML) && els.tb.innerHTML.endsWith('</td></tr>'), 'التحميل داخل tbody يُلفّ في صف وخلية تمتد على الأعمدة');
ok(els.dv.innerHTML.startsWith('<div') && !els.dv.innerHTML.includes('<tr>'), 'التحميل خارج الجداول يبقى div كما هو');
ok(els.tb.innerHTML.includes('جارٍ التحميل') && els.dv.innerHTML.includes('جارٍ التحميل'), 'نص التحميل موجود في الحالتين');

// 2) navReveal
const run = (nbRect, navRect, scrollLeft) => { let got = null;
  const nav = { scrollLeft, getBoundingClientRect: () => navRect, scrollTo: o => { got = o.left; } };
  vm.runInNewContext(fn('navReveal') + ';navReveal(nb);', { document: { getElementById: () => nav }, nb: nbRect && { getBoundingClientRect: () => nbRect } });
  return got; };
const navR = { left: 0, right: 360, width: 360 };
ok(run({ left: 100, right: 200, width: 100 }, navR, 50) === null, 'تبويب ظاهر كله: لا تمرير');
ok(run({ left: -300, right: -200, width: 100 }, navR, 0) === -430, 'تبويب خارج اليسار: يُمرَّر إلى الوسط');
ok(run({ left: 500, right: 600, width: 100 }, navR, -400) === -30, 'تبويب خارج اليمين: يُمرَّر إلى الوسط');
ok(run(null, navR, 0) === null, 'بلا تبويب: لا خطأ ولا تمرير');
ok(/nb\.classList\.add\('active'\);\s*navReveal\(nb\);/.test(core), 'goPage تستدعي navReveal بعد تفعيل التبويب');

// 3) قواعد التنسيق
ok(/body, #app \{ overflow-x:clip; \}/.test(css), 'body و #app: overflow-x:clip حتى يعمل تثبيت الشريط العلوي');
ok(css.indexOf('overflow-x:clip') > css.indexOf('#app { width:100%; overflow-x:hidden; }'), 'clip يأتي بعد hidden (hidden احتياط للمتصفحات القديمة)');
ok(/\.nav \{ position:sticky; top:calc\(70px \+ env\(safe-area-inset-top,0px\)\); z-index:99; \}/.test(css), 'شريط التبويبات ثابت تحت الشريط العلوي');
ok(/@media\(max-width:600px\)\{ \.nav \{ top:calc\(60px \+ env\(safe-area-inset-top,0px\)\); \} \}/.test(css), 'على الجوال: تحت شريط ارتفاعه 60');
ok(/\.fg input\[type="date"\][^}]*-webkit-appearance:none[^}]*min-width:0[^}]*max-width:100%/.test(css), 'خانة التاريخ لا تتجاوز عرض بطاقتها');
console.log(`\n${pass} نجح، ${fail} فشل`); process.exit(fail ? 1 : 0);
