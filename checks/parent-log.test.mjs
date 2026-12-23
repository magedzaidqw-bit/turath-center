// اختبار سجل الحفظ والمراجعة في نافذة ولي الأمر ببيانات اصطناعية: node checks/parent-log.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const read = f => readFileSync(fileURLToPath(new URL('../' + f, import.meta.url)), 'utf8');
const html = read('index.html'), core = read('core.js');
const a = html.indexOf('const PLOG_PAGE = 30;'), b = html.indexOf('// ===================== TEACHER HOME');
assert.ok(a > 0 && b > a, 'تعذر استخراج كود السجل');
const escSrc = core.split('\n').find(l => l.startsWith('function esc('));
// تعريف الآيات الموحّد وجدول السور من الكود نفسه
const va = html.indexOf('function verseSegments('), versesSrc = html.slice(va, html.indexOf('function editMemoFillVerses', va));
const admin = read('admin.js'), sa = admin.indexOf('const SURAHS = ['), surahsSrc = admin.slice(sa, admin.indexOf('];', sa) + 2);
const pa = html.indexOf('async function pagedRes('), pagedSrc = html.slice(pa, html.indexOf('\n}\n', pa) + 3);

// showAll: الاختبارات القديمة ترى «الكل» بعد الفتح؛ اختبارات المدة تُبقي الافتراضي (هذا الشهر). اليوم ثابت: الأحد... السبت 19 ديسمبر 2026
function makeEnv({ memo = [], review = [], fail = false, slow = 0, showAll = true, today = '2026-12-19' } = {}) {
  const calls = []; let ov = null;
  const sb = { from(table) { const q = { table, cols: '', filters: {} }; calls.push(q);
    const chain = { select(c) { q.cols = c; return chain; }, eq(c, v) { q.filters[c] = v; return chain; }, order() { return chain; },
      async range(from, to) { if (slow) await new Promise(r => setTimeout(r, slow));
        if (fail) return { data: null, error: { message: 'فشل اصطناعي' } };
        return { data: (table === 'memorization_log' ? memo : review).slice(from, to + 1), error: null }; } };
    return chain; } };
  const mkEl = () => { const inner = { innerHTML: '' }; return { id: '', style: {}, firstElementChild: inner, set innerHTML(v) {}, addEventListener() {}, remove() { ov = null; } }; };
  const document = { createElement: mkEl, body: { appendChild(d) { ov = d; } }, getElementById: id => id === 'plog-ov' ? ov : null };
  const fetchAllRows = async mk => { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await mk().order('id').range(f, f + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } };
  const inputs = {}; const gid = document.getElementById; document.getElementById = id => id in inputs ? { value: inputs[id] } : gid(id);
  const g = { sb, document, fetchAllRows, ymdLocal: () => today, console: { error() {} } };
  const fns = new Function(...Object.keys(g), escSrc + '\n' + surahsSrc + '\n' + versesSrc + '\n' + pagedSrc + '\n' + html.slice(a, b) +
    '; return { openParentLog, closeParentLog, plogTab, plogMore, plogPeriod, plogDates, plogBounds, plogFilter, plogListHtml, plogRange, plogDate, state: () => _plog };')(...Object.values(g));
  const open0 = fns.openParentLog; fns.openParentLog = async (...x) => { await open0(...x); if (showAll && fns.state()) fns.plogPeriod('all'); };
  return { ...fns, calls, inputs, view: () => ov && ov.firstElementChild.innerHTML };
}
// المقاطع متداخلة (1–5 ثم 2–6 ...): المجموع بلا تكرار
const row = (i, extra = {}) => ({ id: 'r' + i, date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`, surah_from: 'البقرة', ayah_from: i, surah_to: 'البقرة', ayah_to: i + 4, verses_count: 5, mastery: 'excellent', notes: '', created_at: '2026-11-01T10:00:00Z', ...extra });
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('✓ ' + name); };

await ok('المدى: سورة وآية من–إلى، وسورة واحدة بلا تكرار، وفراغ بشرطة', () => {
  const e = makeEnv();
  assert.equal(e.plogRange({ surah_from: 'النبأ', ayah_from: 1, surah_to: 'النازعات', ayah_to: 14 }), 'النبأ 1 ← النازعات 14');
  assert.equal(e.plogRange({ surah_from: 'الفاتحة', surah_to: 'الفاتحة' }), 'الفاتحة');
  assert.equal(e.plogRange({ surah_from: 'الملك', ayah_from: 25, surah_to: 'الملك', ayah_to: 26 }), 'الملك 25–26');
  assert.equal(e.plogRange({ surah_from: 'الملك', ayah_from: 5, surah_to: 'الملك', ayah_to: 5 }), 'الملك 5');
  assert.equal(e.plogRange({}), '—');
});
await ok('التاريخ يُعرض باليوم نفسه محلياً (لا انزياح UTC)', () => {
  assert.match(makeEnv().plogDate('2026-12-01'), /1\/12\/2026$/);
});
await ok('الطلب: جدولا الحفظ والمراجعة للابن المطلوب فقط، بلا كتابة', async () => {
  const e = makeEnv({ memo: [row(1)], review: [row(2)] }); await e.openParentLog('kid-1', 'أحمد');
  assert.deepEqual(e.calls.map(c => c.table).sort(), ['memorization_log', 'review_log']);
  for (const c of e.calls) assert.deepEqual(c.filters, { student_id: 'kid-1' });
});
await ok('الترتيب: الأحدث أولاً', async () => {
  const e = makeEnv({ memo: [row(1, { date: '2026-10-01' }), row(2, { date: '2026-12-05' }), row(3, { date: '2026-11-10' })] }); await e.openParentLog('k', 'أحمد');
  assert.deepEqual(e.state().memo.map(r => r.date), ['2026-12-05', '2026-11-10', '2026-10-01']);
});
await ok('العرض: العدد ومجموع الآيات والتقدير والملاحظة، والتبويب يبدّل للمراجعة', async () => {
  const e = makeEnv({ memo: [row(1, { notes: 'أحسنت' }), row(2, { mastery: 'weak' })], review: [row(3, { mastery: 'good', verses_count: undefined })] }); await e.openParentLog('k', 'أحمد');
  let v = e.view(); assert.match(v, /2 جلسة · 6 آية/); assert.match(v, /ممتاز/); assert.match(v, /ضعيف/); assert.match(v, /أحسنت/); assert.match(v, /سجل أحمد/);
  e.plogTab('review'); v = e.view(); assert.match(v, /1 جلسة/); assert.doesNotMatch(v, /آية/); assert.match(v, /جيد/);
});
await ok('سجل طويل: 30 أولاً ثم «عرض المزيد»، ولا يُقطع عند 1000 صف', async () => {
  const e = makeEnv({ memo: Array.from({ length: 1005 }, (_, i) => row(i)) }); await e.openParentLog('k', 'أحمد');
  assert.equal(e.state().memo.length, 1005);
  const cnt = () => (e.view().match(/border:1px solid #eee/g) || []).length;
  assert.equal(cnt(), 30); assert.match(e.view(), /عرض المزيد \(975 باقية\)/);
  e.plogMore(); assert.equal(cnt(), 60);
});
await ok('سجل فارغ: رسالة واضحة لكل تبويب', async () => {
  const e = makeEnv(); await e.openParentLog('k', 'أحمد');
  assert.match(e.view(), /لا توجد سجلات حفظ بعد/); e.plogTab('review'); assert.match(e.view(), /لا توجد سجلات مراجعة بعد/);
});
await ok('فشل التحميل يظهر خطأً ولا يُعرض سجل فارغ مضلِّل', async () => {
  const e = makeEnv({ fail: true }); await e.openParentLog('k', 'أحمد');
  assert.match(e.view(), /تعذّر تحميل السجل/); assert.doesNotMatch(e.view(), /لا توجد سجلات/);
});
await ok('نص المحفظ يُعرض آمناً (لا يُنفَّذ HTML)', async () => {
  const e = makeEnv({ memo: [row(1, { notes: '<img src=x onerror=alert(1)>', surah_from: '<b>x</b>' })] }); await e.openParentLog('k', '<i>أحمد</i>');
  assert.doesNotMatch(e.view(), /<img|<b>|<i>/); assert.match(e.view(), /&lt;img/);
});
await ok('فتح سجل ابن آخر أثناء التحميل: لا تختلط البيانات', async () => {
  const e = makeEnv({ memo: [row(1)], slow: 10 });
  const p1 = e.openParentLog('kid-1', 'أحمد'); const p2 = e.openParentLog('kid-2', 'خالد'); await Promise.all([p1, p2]);
  assert.equal(e.state().sid, 'kid-2'); assert.match(e.view(), /سجل خالد/);
});
await ok('حدود المدة: الأسبوع يبدأ الأحد، والشهر الماضي كاملاً، وآخر 3 أشهر، وعبور رأس السنة', () => {
  const e = makeEnv();
  assert.deepEqual(e.plogBounds('week', '2026-12-19'), ['2026-12-13', '2026-12-19']); // السبت ← الأحد 13
  assert.deepEqual(e.plogBounds('week', '2026-12-13'), ['2026-12-13', '2026-12-13']); // الأحد نفسه
  assert.deepEqual(e.plogBounds('month', '2026-12-19'), ['2026-12-01', '2026-12-19']);
  assert.deepEqual(e.plogBounds('prev', '2026-12-19'), ['2026-11-01', '2026-11-30']);
  assert.deepEqual(e.plogBounds('prev', '2027-01-05'), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(e.plogBounds('prev', '2027-03-31'), ['2027-02-01', '2027-02-28']);
  assert.deepEqual(e.plogBounds('q', '2026-12-19'), ['2026-09-19', '2026-12-19']);
  assert.deepEqual(e.plogBounds('all', '2026-12-19'), ['', '']);
  assert.deepEqual(e.plogBounds('custom', '2026-12-19', '2026-12-10', '2026-12-01'), ['2026-12-01', '2026-12-10']); // معكوسة تُصحَّح
  assert.deepEqual(e.plogBounds('custom', '2026-12-19', '2026-12-01', ''), ['2026-12-01', '']);
});
const dated = [row(1, { date: '2026-12-19' }), row(2, { date: '2026-12-13' }), row(3, { date: '2026-12-12' }), row(4, { date: '2026-12-01' }), row(5, { date: '2026-11-30' }), row(6, { date: '2026-11-01' }), row(7, { date: '2026-10-05' }), row(8, { date: '2026-06-01' })];
const cnt = e => (e.view().match(/border:1px solid #eee/g) || []).length;
await ok('المدة الافتراضية «هذا الشهر»، والعدد ومجموع الآيات للمدة المختارة فقط', async () => {
  const e = makeEnv({ memo: dated, showAll: false }); await e.openParentLog('k', 'أحمد');
  assert.equal(e.state().period, 'month'); assert.equal(cnt(e), 4); assert.match(e.view(), /4 جلسة · 8 آية/);
});
await ok('تبديل المدة: أسبوع 2، الشهر الماضي 2، آخر 3 أشهر 7، الكل 8', async () => {
  const e = makeEnv({ memo: dated, showAll: false }); await e.openParentLog('k', 'أحمد');
  for (const [k, n] of [['week', 2], ['prev', 2], ['q', 7], ['all', 8], ['month', 4]]) { e.plogPeriod(k); assert.equal(cnt(e), n, k); }
});
await ok('مدة محددة: من–إلى شاملة الطرفين، وطرف واحد يكفي', async () => {
  const e = makeEnv({ memo: dated, showAll: false }); await e.openParentLog('k', 'أحمد');
  e.plogPeriod('custom'); assert.match(e.view(), /id="plog-from"/); assert.equal(cnt(e), 8); // بلا تواريخ بعد: الكل
  e.inputs['plog-from'] = '2026-11-30'; e.inputs['plog-to'] = '2026-12-12'; e.plogDates(); assert.equal(cnt(e), 3);
  e.inputs['plog-to'] = ''; e.plogDates(); assert.equal(cnt(e), 5);
  e.plogPeriod('month'); assert.doesNotMatch(e.view(), /id="plog-from"/);
});
await ok('مدة بلا جلسات: رسالة «في هذه المدة» لا «بعد»، والمدة تبقى عند تبديل التبويب', async () => {
  const e = makeEnv({ memo: [row(1, { date: '2026-06-01' })], review: [row(2, { date: '2026-12-18' })], showAll: false }); await e.openParentLog('k', 'أحمد');
  assert.match(e.view(), /لا توجد جلسات حفظ في هذه المدة/);
  e.plogPeriod('week'); e.plogTab('review'); assert.equal(e.state().period, 'week'); assert.equal(cnt(e), 1);
});
await ok('تغيير المدة يعيد العرض إلى أول 30', async () => {
  const e = makeEnv({ memo: Array.from({ length: 100 }, (_, i) => row(i, { date: '2026-12-10' })), showAll: false }); await e.openParentLog('k', 'أحمد');
  e.plogMore(); assert.equal(cnt(e), 60); e.plogPeriod('all'); assert.equal(cnt(e), 30);
});
await ok('الزر موجود في صفحة ولي الأمر، والكود لا يكتب في الجدولين', () => {
  const lp = html.slice(html.indexOf('async function loadParent() {'), a);
  assert.match(lp, /openParentLog\('\$\{s\.id\}','\$\{escJs\(s\.full_name\)\}'\)/);
  assert.doesNotMatch(html.slice(a, b), /\.(insert|update|delete|upsert|rpc)\(/);
});
console.log(`\n✅ ${n} اختبارات ناجحة`);
