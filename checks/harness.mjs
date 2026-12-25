// بيئة اختبار بلا شبكة ولا متصفح: تشغّل كود البرنامج الحقيقي كاملاً فوق قاعدة وهمية في الذاكرة.
// القاعدة الوهمية تحترم حد 1000 صف لكل طلب كما في Supabase، فتنكشف التقارير المبتورة.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
process.env.TZ = 'Asia/Kuwait';
const root = fileURLToPath(new URL('..', import.meta.url));
export const read = f => readFileSync(root + f, 'utf8');
const plain = x => x === undefined ? x : JSON.parse(JSON.stringify(x));
const MAX_ROWS = 1000;

// علاقات الجداول المستعملة في select المتداخل
const REL = { circles: 'circle_id', students: 'student_id' };
function makeSb(db, rpcs, log) {
  const embed = (row, cols) => {
    const out = { ...row };
    for (const [, name] of String(cols || '').matchAll(/(circles|students)(?:![a-z]+)?\(/g)) if (!(name in out)) {
      const t = (db[name] || []).find(x => x.id === row[REL[name]]);
      out[name] = t ? { ...t } : null;
    }
    return out;
  };
  const val = (row, col) => {
    const [t, c] = col.split('.');
    return c ? ((db[t] || []).find(x => x.id === row[REL[t]]) || {})[c] : row[col];
  };
  const from = table => {
    const q = { op: 'select', f: [], ord: [], lim: null, rng: null, one: null };
    const run = () => {
      log.push({ table, op: q.op, payload: q.payload });
      let rows = (db[table] || []).filter(r => q.f.every(p => p(r)));
      if (q.op === 'insert') { const p = [].concat(q.payload); (db[table] ||= []).push(...p.map((x, i) => ({ id: table + '-new-' + ((db[table] || []).length + i), ...x }))); return { data: q.one ? p[0] : p, error: null }; }
      if (q.op === 'update') { rows.forEach(r => Object.assign(r, q.payload)); return { data: rows, error: null }; }
      if (q.op === 'delete') { db[table] = db[table].filter(r => !rows.includes(r)); return { data: null, error: null }; }
      const count = rows.length;
      for (const [c, asc] of [...q.ord].reverse()) rows = [...rows].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1));
      if (q.rng) rows = rows.slice(q.rng[0], q.rng[1] + 1);
      rows = rows.slice(0, Math.min(q.lim ?? MAX_ROWS, MAX_ROWS)).map(r => embed(r, q.cols));
      if (q.one) return { data: rows[0] || null, error: null, count };
      return { data: rows, error: null, count };
    };
    const c = {
      select(cols) { q.cols = cols; return c; },
      insert(p) { q.op = 'insert'; q.payload = plain(p); return c; }, update(p) { q.op = 'update'; q.payload = plain(p); return c; },
      delete() { q.op = 'delete'; return c; },
      eq(k, v) { q.f.push(r => val(r, k) === v); return c; }, neq(k, v) { q.f.push(r => val(r, k) !== v); return c; },
      in(k, v) { const s = new Set(v); q.f.push(r => s.has(val(r, k))); return c; },
      gte(k, v) { q.f.push(r => val(r, k) >= v); return c; }, lte(k, v) { q.f.push(r => val(r, k) <= v); return c; }, lt(k, v) { q.f.push(r => val(r, k) < v); return c; },
      or(s) { const ps = s.split(',').map(x => x.split('.')); q.f.push(r => ps.some(([k, , v]) => r[k] === v)); return c; },
      order(k, o) { q.ord.push([k, !o || o.ascending !== false]); return c; }, limit(n) { q.lim = n; return c; }, range(a, b) { q.rng = [a, b]; return c; },
      single() { q.one = 1; return c; }, maybeSingle() { q.one = 1; return c; },
      then(ok, bad) { return Promise.resolve().then(run).then(ok, bad); },
    };
    return new Proxy(c, { get: (t, k) => { if (k in t || typeof k === 'symbol') return t[k]; throw new Error('القاعدة الوهمية لا تعرف: ' + String(k)); } });
  };
  const rpc = async (fn, args) => { log.push({ table: 'rpc', op: fn, payload: plain(args) }); return rpcs[fn] ? { data: await rpcs[fn](args), error: null } : { data: null, error: { message: 'دالة غير معرّفة في الاختبار: ' + fn } }; };
  const auth = new Proxy({}, { get: () => async () => ({ data: { session: null }, error: null }) });
  return { from, rpc, auth, storage: { from: () => ({}) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
}

// عناصر صفحة وهمية: تحفظ القيمة والنص، وتبقى نفسها لكل معرّف
function makeDom() {
  const els = {};
  const mk = id => {
    const e = { id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, options: [], selectedIndex: -1, checked: false, disabled: false, children: [], parentNode: null,
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, removeEventListener() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {}, setAttribute() {}, getAttribute: () => null,
      appendChild(x) { this.children.push(x); return x; }, insertAdjacentHTML(_, h) { this.innerHTML += h; }, closest: () => null, querySelector: () => null, querySelectorAll: () => [], getContext: () => ({}) };
    // escapeHtml في البرنامج يكتب textContent ثم يقرأ innerHTML
    let text = '', html = '';
    Object.defineProperty(e, 'textContent', { get: () => text, set: v => { text = String(v ?? ''); html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); } });
    Object.defineProperty(e, 'innerHTML', { get: () => html, set: v => { html = String(v); } });
    return e;
  };
  const byId = id => (els[id] ||= mk(id));
  return { byId, document: { getElementById: byId, createElement: () => mk(''), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, body: mk('body'), head: mk('head'), documentElement: mk('html'), cookie: '', visibilityState: 'visible', readyState: 'loading' } };
}

function sources() {
  const html = read('index.html'), out = [];
  for (const m of html.matchAll(/^<script([^>]*)>([\s\S]*?)<\/script>/gm)) {
    const src = (m[1].match(/\bsrc="([^"]+)"/) || [])[1];
    if (!src) out.push(['index.html', m[2]]);
    else if (!/^https?:/.test(src)) out.push([src.split('?')[0], read(src.split('?')[0])]);
  }
  return out;
}
const SRC = sources();

// now: ساعة الجهاز الوهمية بتوقيت الكويت
export function boot({ db = {}, rpc = {}, now = '2026-12-16T18:00:00', user = { id: 'u1' }, role = 'teacher' } = {}) {
  const log = [], alerts = [], opened = [], charts = [], { byId, document } = makeDom();
  const fixed = new Date(now + '+03:00').getTime();
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(fixed); } static now() { return fixed; } }
  const store = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem(k, v) { m[k] = String(v); }, removeItem(k) { delete m[k]; } }; };
  const sb = makeSb(db, rpc, log);
  const g = { document, Date: FakeDate, console: { log() {}, warn() {}, error(...a) { log.push({ table: 'console', op: 'error', payload: a.map(String).join(' ') }); }, info() {} },
    supabase: { createClient: () => sb }, navigator: { userAgent: 'test', clipboard: {} }, location: { href: 'http://localhost/', search: '', hash: '', pathname: '/', origin: 'http://localhost', reload() {} }, history: { replaceState() {}, pushState() {} },
    localStorage: store(), sessionStorage: store(), setTimeout: f => setTimeout(f, 0), clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false, addEventListener() {} }),
    alert: m => { alerts.push(String(m)); }, confirm: () => true, prompt: () => '', open: u => { opened.push(decodeURIComponent(String(u))); return null; }, fetch: async () => { throw new Error('لا شبكة في الاختبار'); },
    Chart: class { constructor(_, cfg) { charts.push(plain({ type: cfg.type, labels: cfg.data.labels, data: cfg.data.datasets.map(d => d.data) })); } }, innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {}, scrollTo() {}, Image: class {}, URL, URLSearchParams, Blob, TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, btoa };
  g.window = g; g.self = g; g.globalThis = g;
  const ctx = vm.createContext(g);
  for (const [name, code] of SRC) vm.runInContext(code, ctx, { filename: name });
  g.__u = user; g.__p = { ...user, role, full_name: 'مستخدم وهمي' };
  vm.runInContext('CU = __u; CP = __p;', ctx);
  return { db, log, alerts, opened, charts, el: byId, ev: code => vm.runInContext(code, ctx), html: id => byId(id).innerHTML, writes: () => log.filter(o => ['insert', 'update', 'delete'].includes(o.op)) };
}
// نص ظاهر بلا وسوم
export const text = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// عدّاد الفحوص. known: خطأ معروف لم يُصحح بعد، يظهر تنبيهاً ولا يُسقط الفحص؛ وإن صُحح البرنامج يُطلب تحويله إلى فحص عادي
export function suite() {
  let pass = 0; const fails = [], knowns = [], fixed = [];
  return {
    async ok(name, fn) { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fails.push(name); console.log('✗ ' + name + '\n   ' + String(e.message).split('\n').slice(0, 12).join('\n   ')); } },
    async known(name, fn) { try { await fn(); } catch (e) { if (e?.code !== 'ERR_ASSERTION') { fails.push(name); console.log('✗ ' + name + ' (تعذر تشغيله: ' + e.message + ')'); return; } knowns.push(name); console.log('⚠ خطأ معروف لم يُصحح: ' + name); return; } fixed.push(name); console.log('✗ صار صحيحاً، حوّله من known إلى ok: ' + name); },
    done() { console.log(`\n${pass} نجح، ${fails.length} فشل، ${knowns.length} خطأ معروف`); if (fails.length || fixed.length) process.exitCode = 1; },
  };
}
