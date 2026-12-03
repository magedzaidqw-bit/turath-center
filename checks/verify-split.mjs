// إثبات أن تقسيم الملف لم يغيّر حرفاً: node checks/verify-split.mjs <إيداع-الأساس>
// يعيد تركيب index.html القديم من الملفات الجديدة ويقارنه حرفاً بحرف بالنسخة الأصلية.
// الاستثناء الوحيد الموثّق: عبارة استرجاع الجلسة (getSession) تُنفَّذ في آخر الصفحة (سكربت boot)
// بدل مكانها الأصلي، لأن السكربتات الخارجية تُحمَّل بعد تأخير شبكي (انظر claude/turath-split-map.md).
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.argv[2];
if (!base) { console.log('الاستعمال: node checks/verify-split.mjs <ref>'); process.exit(2); }
const gitShow = f => execFileSync('git', ['show', `${base}:${f}`], { maxBuffer: 1 << 28 }).toString('utf8');
let old = gitShow('index.html');
// إن كان الأساس نفسه يستعمل styles.css فنُرجع أنماطه إلى مكانها ليقارَن الطرفان على صورة واحدة
old = old.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]*">/, () => '<style>\n' + gitShow('styles.css').replace(/\n$/, '') + '\n</style>');
let now = readFileSync('index.html', 'utf8');
const rd = f => readFileSync(f, 'utf8');
const fail = m => { console.log('❌ ' + m); process.exit(1); };
// 1) CSS
now = now.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]*">/, () => '<style>\n' + rd('styles.css').replace(/\n$/, '') + '\n</style>');
// 2) سكربت boot: نُزيله ونحتفظ بنصّه لإعادته إلى مكانه الأصلي
let boot = '';
now = now.replace(/<script>\n\/\/@@BOOT-START@@\n([\s\S]*?)\/\/@@BOOT-END@@\n<\/script>\n/, (_, b) => { boot = b; return ''; });
// 3) config.js
if (existsSync('config.js') && /<script src="config\.js\?v=[^"]*"><\/script>/.test(now)) {
  const c = rd('config.js').replace(/\n$/, '');
  if (!c.includes('//@@BOOT@@\n')) fail('علامة //@@BOOT@@ غير موجودة في config.js');
  now = now.replace(/<script src="config\.js\?v=[^"]*"><\/script>/, () => '<script>\n' + c.replace('//@@BOOT@@\n', () => boot) + '\n</script>');
}
// 4) core.js يُدمج مع السكربت التالي له مباشرة
if (existsSync('core.js') && /<script src="core\.js\?v=[^"]*"><\/script>\n<script>\n/.test(now)) {
  now = now.replace(/<script src="core\.js\?v=[^"]*"><\/script>\n<script>\n/, () => '<script>\n' + rd('core.js'));
}
if (now === old) console.log(`✅ مطابق حرفاً لحرف للإيداع ${base} (${old.length} حرفاً)`);
else {
  let i = 0; while (i < old.length && old[i] === now[i]) i++;
  fail(`يوجد اختلاف عن الأصل عند الحرف ${i}: «${old.slice(i, i + 60).replace(/\n/g, '⏎')}» ≠ «${now.slice(i, i + 60).replace(/\n/g, '⏎')}»`);
}
