// إثبات أن تقسيم الملف لم يغيّر حرفاً: node checks/verify-split.mjs <إيداع-الأساس>
// يعيد تركيب index.html القديم من الملفات الخارجية في كلا الطرفين (الأساس والحالي) إلى «صورة موحّدة»
// ثم يقارنهما حرفاً بحرف. فمهما كان عدد الملفات المقسومة في كل طرف تبقى المقارنة صحيحة.
// الاستثناء الوحيد الموثّق: عبارة استرجاع الجلسة (getSession) تُنفَّذ في آخر الصفحة (سكربت boot)
// بدل مكانها الأصلي، لأن السكربتات الخارجية تُحمَّل بعد تأخير شبكي (انظر claude/turath-split-map.md).
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.argv[2];
if (!base) { console.log('الاستعمال: node checks/verify-split.mjs <ref>'); process.exit(2); }
const fail = m => { console.log('❌ ' + m); process.exit(1); };
const gitShow = f => execFileSync('git', ['show', `${base}:${f}`], { maxBuffer: 1 << 28 }).toString('utf8');
const rdNow = f => readFileSync(f, 'utf8');
// ترتيب الوحدات المتتابعة بعد config.js كما هو في الصفحة. أضِف كل وحدة جديدة هنا بترتيبها الأصلي.
const MODS = ['core.js', 'admin.js', 'weekly-parents.js', 'attendance-print.js'];

function unify(html, rd, label) {
  // 1) CSS
  html = html.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]*">/, () => '<style>\n' + rd('styles.css').replace(/\n$/, '') + '\n</style>');
  // 2) سكربت boot: نُزيله ونحتفظ بنصّه لإعادته إلى مكانه الأصلي
  let boot = '';
  html = html.replace(/<script>\n\/\/@@BOOT-START@@\n([\s\S]*?)\/\/@@BOOT-END@@\n<\/script>\n/, (_, b) => { boot = b; return ''; });
  // 3) config.js
  if (/<script src="config\.js\?v=[^"]*"><\/script>/.test(html)) {
    const c = rd('config.js').replace(/\n$/, '');
    if (!c.includes('//@@BOOT@@\n')) fail(`علامة //@@BOOT@@ غير موجودة في config.js (${label})`);
    html = html.replace(/<script src="config\.js\?v=[^"]*"><\/script>/, () => '<script>\n' + c.replace('//@@BOOT@@\n', () => boot) + '\n</script>');
  }
  // 4) الوحدات المتتابعة تُدمج مع السكربت الداخلي التالي لها مباشرة
  const re = new RegExp('((?:<script src="(?:' + MODS.map(m => m.replace('.', '\\.')).join('|') + ')\\?v=[^"]*"></script>\\n)+)<script>\\n');
  const m = html.match(re);
  if (m) {
    const names = [...m[1].matchAll(/src="([^"?]+)\?/g)].map(x => x[1]);
    const order = MODS.filter(x => names.includes(x));
    if (names.join() !== order.join()) fail(`ترتيب الوحدات في index.html (${label}) مخالف للترتيب المعتمد: ` + names.join(' ← '));
    html = html.replace(re, () => '<script>\n' + names.map(rd).join(''));
  }
  // لا يجوز أن تبقى وحدة مقسومة غير مدمجة
  const left = [...html.matchAll(/<script src="((?:config|core|admin|weekly-parents|attendance-print)\.js)/g)].map(x => x[1]);
  if (left.length) fail(`وحدات لم تُدمج في ${label}: ${left.join(', ')} (هل نسيتَ إضافتها إلى MODS؟)`);
  return html;
}

const old = unify(gitShow('index.html'), gitShow, `الأساس ${base}`);
const now = unify(rdNow('index.html'), rdNow, 'الحالي');
if (now === old) console.log(`✅ مطابق حرفاً لحرف للإيداع ${base} (${old.length} حرفاً)`);
else {
  let i = 0; while (i < old.length && old[i] === now[i]) i++;
  fail(`يوجد اختلاف عن الأصل عند الحرف ${i}: «${old.slice(i, i + 60).replace(/\n/g, '⏎')}» ≠ «${now.slice(i, i + 60).replace(/\n/g, '⏎')}»`);
}
