// قاعدة PostgreSQL محلية مؤقتة للاختبار: تُنشأ قاعدة جديدة ثم تُزال. ترفض أي خادم غير الجهاز نفسه، فلا تمس الإنتاج أبداً.
// الإعداد: PGHOST (المسار المحلي أو localhost) وPGUSER كما في psql.
import { execFile, execFileSync } from 'node:child_process';
const host = process.env.PGHOST || '';
if (host && !host.startsWith('/') && !['localhost', '127.0.0.1'].includes(host)) { console.error('مرفوض: اختبارات القاعدة على الجهاز المحلي فقط، لا على ' + host); process.exit(2); }
for (const k of ['DATABASE_URL', 'PGSERVICE', 'PGHOSTADDR']) delete process.env[k];
const psql = (db, args, input) => execFileSync('psql', ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
export function tempDb() {
  const name = 'checks_' + process.pid; psql('postgres', ['-c', `create database ${name}`]);
  const sql = s => psql(name, ['-f', '-'], s);
  sql(`do $$ begin if not exists (select from pg_roles where rolname='anon') then create role anon; end if; if not exists (select from pg_roles where rolname='authenticated') then create role authenticated; end if; end $$;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
    create function public.account_active() returns boolean language sql stable as $$ select coalesce(current_setting('t.active', true),'1') <> '0' $$;
    create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid $$;`);
  // جلسات متزامنة فعلاً، كل واحدة باتصال مستقل
  const parallel = list => Promise.all(list.map(c => new Promise((yes, no) => execFile('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', name, '-c', c], err => err ? no(err) : yes()))));
  return { sql, parallel, drop: () => psql('postgres', ['-c', `drop database ${name}`]) };
}
export const uid = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
// سجلات حفظ عشوائية ثابتة البذرة، فيها اتجاهان ومدى مقلوب وتكرار كثير
export function randomMemo(SURAHS, n, students) {
  let s = 7; const rnd = k => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * k); };
  return Array.from({ length: n }, () => { const a = SURAHS[rnd(4) ? 77 + rnd(37) : rnd(114)], b = rnd(3) ? a : SURAHS[Math.max(0, Math.min(113, a.n - 1 + rnd(7) - 3))];
    return { student_id: students[rnd(students.length)], surah_from: a.name, ayah_from: 1 + rnd(a.v), surah_to: b.name, ayah_to: 1 + rnd(b.v), verses_count: rnd(30) }; });
}
const q = x => x == null ? 'null' : typeof x === 'number' ? x : `'${String(x).replace(/'/g, "''")}'`;
export const insertMemo = (rows, date = 'current_date') => rows.length ? `insert into memorization_log(student_id,surah_from,ayah_from,surah_to,ayah_to,verses_count,date) values ${rows.map(r => `(${[r.student_id, r.surah_from, r.ayah_from, r.surah_to, r.ayah_to, r.verses_count].map(q).join(',')},${date})`).join(',')};` : '';
