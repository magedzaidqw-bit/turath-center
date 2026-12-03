// إثبات أن تقسيم الملف لم يغيّر حرفاً: node checks/verify-split.mjs <إيداع-الأساس>
// يعيد تركيب index.html القديم من الملفات الجديدة ويقارنه حرفاً بحرف بالنسخة الأصلية.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.argv[2];
if (!base) { console.log('الاستعمال: node checks/verify-split.mjs <ref>'); process.exit(2); }
const old = execFileSync('git', ['show', `${base}:index.html`], { maxBuffer: 1 << 28 }).toString('utf8');
let now = readFileSync('index.html', 'utf8');
// إعادة CSS إلى مكانه
now = now.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]*">/, () => '<style>\n' + readFileSync('styles.css', 'utf8').replace(/\n$/, '') + '\n</style>');
if (now === old) console.log(`✅ مطابق حرفاً لحرف للإيداع ${base} (${old.length} حرفاً)`);
else { console.log('❌ يوجد اختلاف عن الأصل'); process.exit(1); }
