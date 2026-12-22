// ===================== شاشة التسجيل السريع الجديدة (لوحة الأرقام) =====================
// واجهة فوق الشاشة السابقة: تكتب في حقولها نفسها (qk-*) وتستدعي quickSave كما هي،
// فالحفظ والحضور والنقاط ومنع التكرار والمسودة منطق واحد للشاشتين.
// للرجوع العام إلى الشاشة السابقة: اجعل QN_ON = false.
const QN_ON = true;
const QN_GR = [['excellent', 'ممتاز'], ['very_good', 'جيد جداً'], ['good', 'جيد'], ['weak', 'ضعيف']];
const QN_K = { hifz: 'الحفظ', muraja: 'المراجعة' };
let _qn = { cur: null, undo: null, saving: false, loading: false, timer: 0 };

function qnActive() { return document.getElementById('m-quick').classList.contains('qn'); }
function qnEl(kind, f, sid) { return document.getElementById(f === 'm' ? `qk-${kind === 'hifz' ? 'mh' : 'mm'}-${sid}` : `qk-${kind}-${f}-${sid}`); }
function qnGet(sid, kind) { const g = f => qnEl(kind, f, sid)?.value || ''; return { s: g('s'), f: g('f'), t: g('t'), ts: g('ts'), g: _qk.g?.[sid]?.[kind] || '' }; }
function qnSet(sid, kind, o) {
  Object.keys(o).forEach(f => { const e = qnEl(kind, f, sid); if (e) e.value = o[f]; });
  quickCnt(kind, sid);
}
function qnGrade(sid, kind, g) {
  const m = _qk.g[sid] = _qk.g[sid] || {};
  if (g) { m[kind] = g; qnSet(sid, kind, { m: g }); } else delete m[kind];
}
function qnSeg(e) { return qkSegments(e.s, parseInt(e.f), e.ts, parseInt(e.t)); }
function qnName(sid) { return _qk.students.find(s => s.id === sid)?.full_name || ''; }
function qnState(sid) {
  const parts = ['hifz', 'muraja'].map(k => qnGet(sid, k)).filter(e => e.t);
  if (parts.length) return parts.every(e => qnSeg(e) && e.g) ? 'ready' : 'need';
  const st = qkStatus(sid);
  if (qkOnLeave(sid)) return 'leave';
  if (st === 'absent' || st === 'excused') return 'absent';
  if (_qk.done && _qk.done.has(sid)) return 'done';
  if (st === 'present') return _qk.skip[sid] ? 'done' : 'here';
  return 'todo';
}
function qnUnsaved() { return _qk.students.filter(s => quickFilled(s.id) || _qk.att[s.id]).length; }

// ----- الفتح والتبديل بين الشاشتين -----
function qnPref() { try { return localStorage.getItem('qk_ui') !== 'old'; } catch (e) { return true; } }
function qnOpen() {
  _qn = { cur: null, undo: null, saving: false, loading: true, timer: 0 };
  document.getElementById('m-quick').classList.remove('qn-cfg');
  document.getElementById('m-quick').classList.toggle('qn', QN_ON && qnPref());
  document.getElementById('qk-tonew').style.display = QN_ON ? '' : 'none';
  qnRender();
}
function qnSwitch(toNew) {
  try { localStorage.setItem('qk_ui', toNew ? 'new' : 'old'); } catch (e) {}
  _qn.cur = null;
  document.getElementById('m-quick').classList.remove('qn-cfg');
  document.getElementById('m-quick').classList.toggle('qn', !!toNew && QN_ON);
  quickMark();
}
function qnLoading() { _qn.loading = true; _qn.cur = null; _qn.undo = null; qnRender(); }
function qnReady() { _qn.loading = false; qnRender(); }

// ----- الرسم -----
function qnRender() {
  if (!qnActive()) return;
  // أي خطأ غير متوقع في الشاشة الجديدة يعيد الشاشة السابقة فوراً، وما أُدخل باقٍ في حقولها
  try { qnDraw(); } catch (e) { console.error('quick-new', e); document.getElementById('m-quick').classList.remove('qn', 'qn-cfg'); }
}
function qnRange(e) { return `${e.s} ${e.f} – ${e.ts && e.ts !== e.s ? e.ts + ' ' : ''}${e.t}`; }
function qnRow(s) {
  const sid = s.id, st = qnState(sid), h = qnGet(sid, 'hifz'), m = qnGet(sid, 'muraja'), a = qkStatus(sid), id = esc(sid), nm = esc(s.full_name);
  let sub;
  if (st === 'ready' || st === 'need') sub = [['', h], ['مراجعة: ', m]].filter(x => x[1].t).map(([p, e]) =>
    p + esc(qnRange(e)) + ' · ' + (!qnSeg(e) ? 'راجع الآيات' : e.g ? QN_GR.find(g => g[0] === e.g)[1] : 'ينقصه التقدير')).join('<br>');
  else if (st === 'absent') sub = a === 'excused' ? 'غائب بعذر' : 'غائب';
  else if (st === 'leave') sub = 'في إجازة حتى ' + esc(_qk.leave[sid]);
  else if (st === 'done') sub = _qk.done.has(sid) ? '✔ سُجّل اليوم' : 'حاضر بلا تسميع';
  else sub = (st === 'here' ? 'حاضر، ' : '') + (h.s ? `يبدأ من ${esc(h.s)} ${esc(h.f)}` : 'اختر السورة');
  const b = (act, cls, txt) => `<button type="button" class="qn-q ${cls}" data-act="${act}" data-sid="${id}">${txt}</button>`;
  const recited = st === 'ready' || (st === 'done' && _qk.done.has(sid));
  const btns = st === 'leave' ? b('back', '', 'عاد من إجازته')
    : recited ? (h.t && m.t ? '' : b(m.t ? 'hifz' : 'muraja', 'add', m.t ? '+ حفظ' : '+ مراجعة')) + b('present', 'on-p', 'حاضر')
    : b('present', a === 'present' || st === 'need' ? 'on-p' : '', 'حاضر') + b('absent', a === 'absent' && st === 'absent' ? 'on-a' : '', 'غائب') + b('excused', a === 'excused' && st === 'absent' ? 'on-e' : '', 'بعذر');
  return `<div class="qn-row${_qn.cur?.sid === sid ? ' cur' : ''}" data-state="${st}" id="qn-row-${id}"><button type="button" class="qn-who" data-act="hifz" data-sid="${id}"><b>${nm}</b><small>${sub}</small></button>${btns}</div>`;
}
function qnPad() {
  const c = _qn.cur; if (!c) return '';
  const e = qnGet(c.sid, c.kind), seg = qnSeg(e), end = SURAHS.find(x => x.name === (e.ts || e.s));
  let msg = 'اكتب رقم الآية التي وصل إليها', cls = '';
  if (!e.s) msg = 'اضغط «السورة» واختر سورة المراجعة';
  else if (e.t && !seg) { cls = 'bad'; msg = parseInt(e.t) > end.v ? `سورة ${end.name} ${end.v} آية فقط` : 'راجع آية البداية وآية النهاية'; }
  else if (seg) { cls = 'ok'; msg = `${seg.reduce((n, x) => n + x.t - x.f + 1, 0)} آية${seg.length > 1 ? ` في ${seg.length} سور` : ''}. الآن اضغط التقدير`; }
  const k = (d, t, cl = '') => `<button type="button" class="${cl}" data-pad="${d}">${t}</button>`;
  return `<div class="qn-pt"><b>${esc(qnName(c.sid))}</b><div class="qn-kd">${['hifz', 'muraja'].map(x => `<button type="button" data-kind="${x}" aria-pressed="${c.kind === x}">${x === 'hifz' ? 'حفظ' : 'مراجعة'}</button>`).join('')}</div><button type="button" class="qn-x" data-pad="close" aria-label="إغلاق اللوحة">✕</button></div>
  <div class="qn-sg">${k('surah', `<small>السورة</small>${esc(e.s || 'اختر')}${e.ts ? ' ← ' + esc(e.ts) : ''}`)}${k('f', `<small>من</small>${esc(e.f || '—')}`, c.fld === 'f' ? 'act' : '')}${k('t', `<small>إلى</small>${esc(e.t || '—')}`, c.fld === 't' ? 'act' : '')}</div>
  <div class="qn-msg ${cls}" id="qn-msg" aria-live="polite">${esc(msg)}</div>
  <div class="qn-keys">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}${k('del', 'مسح رقم', 't')}${[6, 7, 8, 9, 0].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}${k('end', 'آخر السورة', 't')}</div>
  <div class="qn-gr">${QN_GR.map(g => `<button type="button" class="g-${g[0]}" data-g="${g[0]}" ${seg ? '' : 'disabled'}>${e.g === g[0] ? '✓ ' : ''}${g[1]}</button>`).join('')}</div>
  <div class="qn-lo">${c.more ? k('ts', e.ts ? 'إلغاء السورة الأخرى' : 'انتهى في سورة أخرى') + k('skip', 'حاضر بلا تسميع') + k('clear', 'إلغاء ' + QN_K[c.kind]) : k('more', 'خيارات أخرى')}</div>`;
}
function qnDraw() {
  const root = document.getElementById('qn');
  if (_qn.loading) { root.innerHTML = '<div class="qn-empty">جاري تحميل الطلاب...</div>'; return; }
  if (!_qk.students.length) { root.innerHTML = `<div class="qn-hd"><div class="qn-sum"></div><button type="button" class="qn-sec" data-act="cfg">الحلقة والتاريخ</button></div><div class="qn-empty">لا يوجد طلاب في هذه الحلقة</div>`; return; }
  // بعد حفظ ناجح تُفرَّغ خانة «إلى»، فيسقط معها تقديرها
  _qk.students.forEach(s => ['hifz', 'muraja'].forEach(k => { if (_qk.g?.[s.id]?.[k] && !qnGet(s.id, k).t) delete _qk.g[s.id][k]; }));
  if (_qn.cur && !_qk.students.some(s => s.id === _qn.cur.sid)) _qn.cur = null;
  const c = {}; _qk.students.forEach(s => { const x = qnState(s.id); c[x] = (c[x] || 0) + 1; });
  const left = (c.todo || 0) + (c.here || 0) + (c.need || 0), ok = (c.ready || 0) + (c.done || 0) + (c.absent || 0), n = qnUnsaved();
  const old = root.querySelector('.qn-list'), top = old ? old.scrollTop : 0;
  const sum = left ? `<b class="w">بقي ${left}</b><b>سُجّل ${ok}</b>` : n ? '<b class="w">بقي الحفظ</b>' : '<b>حُفظت الحلقة</b>';
  const save = t => `<button type="button" class="qn-pri" data-act="save" ${_qn.saving ? 'disabled' : ''}>${_qn.saving ? 'جاري الحفظ...' : `${t} (${n})`}</button>`;
  const cs = document.getElementById('qk-circle'), dt = v('qk-date'), past = dt !== today();
  root.innerHTML = `<div class="qn-ctx${past ? ' past' : ''}">${esc(cs.options[cs.selectedIndex]?.text || '')} · ${past ? 'تسجيل بتاريخ ' + esc(dt) : 'اليوم ' + esc(dt)}</div><div class="qn-hd"><div class="qn-sum">${sum}</div>${_qn.cur ? '' : '<button type="button" class="qn-sec" data-act="cfg">الحلقة والتاريخ</button>'}${n && _qn.cur ? save('حفظ') : ''}</div>
  <div class="qn-body"><div class="qn-list">${_qk.students.map(qnRow).join('')}</div>${_qn.cur ? `<div class="qn-pad">${qnPad()}</div>` : ''}</div>
  ${_qn.cur ? '' : n ? `<div class="qn-bar"><span>لم يُحفظ بعد${left ? `. وبقي ${left} بلا تسجيل` : ''}</span>${save('حفظ التسجيل')}</div>`
    : ok ? '<div class="qn-bar done"><button type="button" class="qn-sec" data-act="finish">إنهاء التسجيل</button></div>' : ''}`;
  root.querySelector('.qn-list').scrollTop = top;
}
function qnToast(txt, undo) {
  const t = document.getElementById('qn-toast'); t.innerHTML = `<span>${esc(txt)}</span>${undo ? '<button type="button" data-act="undo">تراجع</button>' : ''}`;
  t.style.display = 'flex'; clearTimeout(_qn.timer); _qn.timer = setTimeout(() => { t.style.display = 'none'; }, undo ? 7000 : 5000);
}

// ----- الأفعال -----
function qnOpenPad(sid, kind) {
  _qn.cur = { sid, kind, fld: 't', fresh: true, stage: 0, more: false }; qnRender();
  document.getElementById('qn-row-' + sid)?.scrollIntoView({ block: 'nearest' });
}
function qnNext(sid) {
  const L = _qk.students, i = L.findIndex(s => s.id === sid);
  for (let j = 1; j < L.length; j++) { const s = L[(i + j) % L.length]; if (['todo', 'here'].includes(qnState(s.id))) return qnOpenPad(s.id, 'hifz'); }
  _qn.cur = null; qnRender();
}
function qnSnapOf(sid) {
  const f = {}; ['hifz', 'muraja'].forEach(k => { const e = qnGet(sid, k); f[k] = { s: e.s, f: e.f, t: e.t, ts: e.ts, g: e.g }; });
  return { sid, f, att: _qk.att[sid], back: _qk.back.has(sid), skip: _qk.skip[sid] };
}
function qnSnap(...sids) { _qn.undo = { all: sids.map(qnSnapOf), cur: _qn.cur && { ..._qn.cur } }; }
function qnUndo() {
  const undo = _qn.undo; if (!undo) return; _qn.undo = null;
  undo.all.forEach(u => {
    ['hifz', 'muraja'].forEach(k => { const { g, ...e } = u.f[k]; qnSet(u.sid, k, e); qnGrade(u.sid, k, g); });
    if (u.att) _qk.att[u.sid] = u.att; else delete _qk.att[u.sid];
    if (!u.back) _qk.back.delete(u.sid);
    if (u.skip) _qk.skip[u.sid] = 1; else delete _qk.skip[u.sid];
  });
  _qn.cur = undo.cur; document.getElementById('qn-toast').style.display = 'none'; quickMark();
}
function qnClear(sid, kind) {
  const nx = qkStart(kind, sid, v('qk-dir') || 'asc');
  qnSet(sid, kind, { s: nx ? nx.surah : '', f: nx ? nx.ayah : '', t: '', ts: '' }); qnGrade(sid, kind, '');
}
function qnAtt(sid, st, skip) {
  if (st === 'present' && quickFilled(sid)) return qnToast(`${qnName(sid)}: حاضر، وله تسميع`);
  qnSnap(sid);
  const off = _qk.att[sid] === st && !skip;
  if (!off) ['hifz', 'muraja'].forEach(k => { if (qnGet(sid, k).t) qnClear(sid, k); });
  delete _qk.skip[sid]; if (skip) _qk.skip[sid] = 1;
  if (off) delete _qk.att[sid]; else _qk.att[sid] = st;
  quickMark();
  qnToast(`${qnName(sid)}: ${off ? 'أُلغي التحديد' : st === 'absent' ? 'غائب' : st === 'excused' ? 'غائب بعذر' : skip ? 'حاضر بلا تسميع' : 'حاضر'}`, true);
  if (_qn.cur?.sid === sid && !off && (st !== 'present' || skip)) qnNext(sid);
}
function qnDigit(d) {
  const c = _qn.cur, e = qnGet(c.sid, c.kind); if (!e.s || _qn.saving) return;
  const val = ((c.fresh ? '' : e[c.fld]) + d).replace(/^0+/, '').slice(0, 3);
  c.fresh = false; c.stage = 0;
  if (_qk.att[c.sid] === 'absent' || _qk.att[c.sid] === 'excused') delete _qk.att[c.sid];
  qnSet(c.sid, c.kind, { [c.fld]: val }); qnGrade(c.sid, c.kind, ''); quickMark();
}
function qnPickGrade(g) {
  const { sid, kind } = _qn.cur, e = qnGet(sid, kind); if (!qnSeg(e) || _qn.saving) return;
  qnSnap(sid); qnGrade(sid, kind, g); delete _qk.skip[sid];
  if (_qk.att[sid] === 'absent' || _qk.att[sid] === 'excused') delete _qk.att[sid];
  quickMark(); qnToast(`${qnName(sid)}: ${kind === 'muraja' ? 'مراجعة ' : ''}${qnRange(e)}، ${QN_GR.find(x => x[0] === g)[1]}`, true); qnNext(sid);
}
// الحلقة كلها سمّعت المقطع نفسه: مقطع واحد وتقدير واحد لكل الحاضرين. يعيد false في الشاشة السابقة فتكمل بطريقتها
function qnApplyAll(list, kind, e, g, left) {
  if (!qnActive()) return false;
  if (_qn.saving) return true;
  if (!g) { alert('اختر التقدير للجميع.'); return true; }
  const had = list.filter(s => qnGet(s.id, kind).t).length;
  if (had && !confirm(`كتبت ${QN_K[kind]} من قبل لعدد ${had} من الطلاب ولم يُحفظ بعد.\nهل تستبدله بهذا المقطع؟`)) return true;
  _qn.cur = null; qnSnap(...list.map(s => s.id));
  list.forEach(s => { qnSet(s.id, kind, e); qnGrade(s.id, kind, g); delete _qk.skip[s.id]; });
  document.getElementById('m-quick').classList.remove('qn-cfg');
  quickMark(); qnToast(`طُبّق على ${list.length} من الطلاب${left ? `، وتُرك ${left} سُجّل لهم من قبل` : ''}. راجعهم ثم احفظ`, true);
  return true;
}
async function qnSave() {
  if (_qn.saving) return;
  for (const s of _qk.students) for (const kind of ['hifz', 'muraja']) {
    const e = qnGet(s.id, kind); if (!e.t) continue;
    if (!qnSeg(e) || !e.g) { alert(`لم يُحفظ شيء بعد.\n\n${s.full_name} (${QN_K[kind]}): ${qnSeg(e) ? 'اختر التقدير' : 'راجع السورة والآيات'}`); qnOpenPad(s.id, kind); return; }
  }
  _qn.saving = true; _qn.cur = null; _qn.undo = null; qnRender();
  const tip = document.getElementById('qk-toast'); tip.textContent = '';
  try { await quickSave(); } finally { _qn.saving = false; quickMark(); }
  if (tip.textContent) qnToast(tip.textContent.replace(' — تابع مع بقية الطلاب', ''));
}
function qnPadAct(p) {
  const c = _qn.cur, e = qnGet(c.sid, c.kind); if (_qn.saving) return;
  if (p === 'close') _qn.cur = null;
  else if (p === 'more') c.more = true;
  else if (p === 'f' || p === 't') { c.fld = p; c.fresh = true; }
  else if (p === 'del') { c.fresh = false; qnSet(c.sid, c.kind, { [c.fld]: e[c.fld].slice(0, -1) }); qnGrade(c.sid, c.kind, ''); }
  else if (p === 'end') { if (!e.s) return; c.fld = 't'; c.fresh = true; qnSet(c.sid, c.kind, { t: SURAHS.find(x => x.name === (e.ts || e.s)).v }); qnGrade(c.sid, c.kind, ''); }
  else if (p === 'skip') { if (quickFilled(c.sid)) return qnToast('أدخلت له تسميعاً، فألغِه أولاً'); return qnAtt(c.sid, 'present', true); }
  else if (p === 'clear') { qnSnap(c.sid); qnClear(c.sid, c.kind); c.fld = 't'; c.fresh = true; qnToast(`${qnName(c.sid)}: أُلغي ما كُتب في ${QN_K[c.kind]}`, true); }
  else if (p === 'surah') return qnSurahs(s => { qnSet(c.sid, c.kind, { s, f: 1, t: '', ts: '' }); qnGrade(c.sid, c.kind, ''); c.fld = 't'; c.fresh = true; quickMark(); });
  else if (p === 'ts') {
    const put = s => { qnSet(c.sid, c.kind, { ts: s, t: '' }); qnGrade(c.sid, c.kind, ''); c.fld = 't'; c.fresh = true; quickMark(); };
    return e.ts ? put('') : qnSurahs(put);
  }
  quickMark();
}
// قائمة السور: ما وصل إليه الطالب أولاً، ثم الكل، مع بحث
function qnSurahs(done) {
  const box = document.getElementById('qn-surahs'), last = _qk.last.hifz[_qn.cur.sid], L = last && SURAHS.find(x => x.name === last.surah_to), desc = (v('qk-dir') || 'asc') === 'desc';
  const mem = L ? (desc ? SURAHS.filter(s => s.n >= L.n).reverse() : SURAHS.filter(s => s.n <= L.n)) : [];
  const norm = s => s.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'), b = s => `<button type="button" data-surah="${s.name}">${s.name}</button>`;
  box.innerHTML = '<div class="qn-sh"><div class="qn-pt"><b>اختر السورة</b><button type="button" class="qn-x" data-surah="" aria-label="إغلاق">✕</button></div><input id="qn-sq" placeholder="اكتب أول الاسم" autocomplete="off"><div class="qn-sl"></div></div>';
  const fill = () => { const q = norm(document.getElementById('qn-sq').value.trim()); box.querySelector('.qn-sl').innerHTML = q ? SURAHS.filter(s => norm(s.name).includes(q)).map(b).join('')
    : (mem.length ? `<span>ضمن ما وصل إليه في الحفظ</span>${mem.map(b).join('')}<span>كل السور</span>` : '') + SURAHS.map(b).join(''); };
  document.getElementById('qn-sq').oninput = fill; fill(); box.style.display = 'flex';
  box.onclick = ev => { const x = ev.target.closest('[data-surah]'); if (!x && ev.target !== box) return; box.style.display = 'none'; if (x && x.dataset.surah) done(x.dataset.surah); };
}

document.addEventListener('click', e => {
  const b = e.target.closest('#qn button, #qn-toast button'); if (!b) return;
  const d = b.dataset;
  if (d.n !== undefined) return qnDigit(d.n);
  if (d.g) return qnPickGrade(d.g);
  if (d.kind) return qnOpenPad(_qn.cur.sid, d.kind);
  if (d.pad) return qnPadAct(d.pad);
  if (_qn.saving) return;
  if (d.act === 'hifz' || d.act === 'muraja') qnOpenPad(d.sid, d.act);
  else if (d.act === 'back') { qnSnap(d.sid); quickBack(d.sid); qnOpenPad(d.sid, 'hifz'); }
  else if (d.act === 'save') qnSave();
  else if (d.act === 'finish') quickFinish();
  else if (d.act === 'undo') qnUndo();
  else if (d.act === 'cfg') document.getElementById('m-quick').classList.toggle('qn-cfg');
  else if (d.act) qnAtt(d.sid, d.act);
});
// لوحة مفاتيح الحاسوب: الآية، ثم Enter، ثم 1 إلى 4 للتقدير
document.addEventListener('keydown', e => {
  const c = _qn.cur;
  if (!c || !qnActive() || !document.getElementById('m-quick').classList.contains('open') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.getElementById('qn-surahs').style.display === 'flex' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9]$/.test(e.key)) { if (c.stage && QN_GR[e.key - 1]) qnPickGrade(QN_GR[e.key - 1][0]); else qnDigit(e.key); }
  else if (e.key === 'Enter' && qnSeg(qnGet(c.sid, c.kind))) { e.preventDefault(); c.stage = 1; document.getElementById('qn-msg').textContent = 'التقدير: 1 ممتاز، 2 جيد جداً، 3 جيد، 4 ضعيف'; }
  else if (e.key === 'Backspace') { e.preventDefault(); qnPadAct('del'); }
  else if (e.key === 'Escape') qnPadAct('close');
});
