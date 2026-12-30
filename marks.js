// بوابة درجات مؤقتة: يكتب كل محفظ درجات حلقته (حفظ 40، تجويد 40، حضور 20)، وتفتحها الإدارة وتغلقها من صفحة «مكافآت المتفوقين».
// القاعدة: db/2026-12-30-exam-marks.sql. تستعمل أدوات rewards.js (rwRpc وrwBusy وrwModal وrwXlsx).
// لإيقافها: MK_ON = false
const MK_ON = true;
let _mk = null, _mkA = null;
const _mkWait = new Set(); // حفظ جارٍ لم يصل ردّه

// ---------- الدرجة: ثلاث خانات ومجموعها من 100 ----------
const MK_PARTS = [['hifz', 'الحفظ', 40], ['tajweed', 'التجويد', 40], ['attend', 'الحضور', 20]];
// فارغ = null، وخطأ = NaN. يقبل الأرقام العربية والفاصلة
function mkNum(raw, top) {
  const t = String(raw ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,،]/g, '.').trim();
  if (!t) return null;
  return /^\d{1,3}(\.\d)?$/.test(t) && +t <= top ? +t : NaN;
}
const mkLeft = s => MK_PARTS.filter(([k]) => s[k] == null);
const mkTotal = s => s.absent || mkLeft(s).length ? null : Math.round(MK_PARTS.reduce((n, [k]) => n + +s[k], 0) * 10) / 10;
const mkDone = s => !!s.absent || mkTotal(s) !== null;
const mkRow = s => ({ id: s.id, ...Object.fromEntries(MK_PARTS.map(([k]) => [k, s.absent ? null : s[k] ?? null])), absent: !!s.absent });
const mkCount = c => c.students.filter(mkDone).length;
const mkSplit = s => MK_PARTS.map(([k, n]) => `${n} ${s[k] ?? '—'}`).join(' · ');
const mkLine = s => `<div class="li"><div><b>${esc(s.name)}</b>${s.absent ? '' : `<div class="hint">${mkSplit(s)}</div>`}</div><b>${s.absent ? 'غائب' : mkTotal(s) ?? '—'}</b></div>`;

// ===================== المحفظ =====================
async function mkTeacher() {
  if (!MK_ON || CP.role !== 'teacher') return;
  const at = document.getElementById('teacher-content'); if (!at) return;
  let box = document.getElementById('mk-teacher');
  if (!box) { box = document.createElement('div'); box.id = 'mk-teacher'; box.className = 'rw'; at.parentNode.insertBefore(box, at); }
  if (box.querySelector('[data-mk-bad]') || _mkWait.size) return; // كتابة لم تُحفظ بعد
  try { _mk = await rwRpc('marks_my'); mkTeacherRender(); } catch (e) { rwErr(e); if (!_mk) box.innerHTML = ''; }
}
function mkTeacherRender() {
  const box = document.getElementById('mk-teacher'); rwCss();
  box.innerHTML = !_mk ? '' : _mk.circles.filter(c => c.students.length).map((c, ci) => {
    const n = c.students.length;
    if (c.sent_at) return `<div class="rw-box"><h3>📝 ${esc(_mk.name)}</h3><div class="msg ok">أُرسلت درجات «${esc(c.name)}». شكراً لك.</div><details><summary>عرض الدرجات (${n})</summary>${c.students.map(mkLine).join('')}</details><div class="hint">وجدت خطأ؟ اطلب من الإدارة إعادة فتحها لك.</div></div>`;
    return `<div class="rw-box" data-mk-c="${ci}"><h3>📝 ${esc(_mk.name)}</h3><div class="hint">اكتب درجات كل طالب، والمجموع يُحسب وحده. من لم يحضر الاختبار اضغط له «غائب». تُحفظ تلقائياً، ويمكنك أن تكمل لاحقاً.</div>
      ${c.students.map((s, i) => `<div id="mk-r-${ci}-${i}" style="border-bottom:1px solid var(--border,#e4dcc6);padding:12px 0"><div style="display:flex;align-items:center;gap:10px"><b style="flex:1">${esc(s.name)}</b><b id="mk-t-${ci}-${i}" style="color:#1d6b3a">${mkSum(s)}</b><button class="btn ${s.absent ? 'btn-g' : 'btn-o'}" style="flex:none" id="mk-a-${ci}-${i}" aria-pressed="${!!s.absent}" onclick="mkAbsent(${ci},${i})">غائب</button></div>
        <div style="display:${s.absent ? 'none' : 'grid'};grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px" id="mk-p-${ci}-${i}">${MK_PARTS.map(([k, n, top]) => `<label style="font-size:13px;text-align:center">${n} <span class="hint">من ${top}</span><input type="text" inputmode="decimal" maxlength="5" autocomplete="off" aria-label="${n}: ${esc(s.name)}" id="mk-${k}-${ci}-${i}" style="width:100%;margin-top:4px;text-align:center;font-weight:700" value="${s[k] ?? ''}" onchange="mkSet(${ci},${i})"></label>`).join('')}</div>
        <div class="hint" id="mk-m-${ci}-${i}" role="status" style="margin-top:4px"></div></div>`).join('')}
      <div id="mk-f-${ci}"></div></div>`;
  }).join('');
  if (_mk) _mk.circles.forEach((c, ci) => { if (!c.sent_at && c.students.length) mkFoot(ci); });
}
function mkFoot(ci) {
  const c = _mk.circles[ci], n = c.students.length, k = mkCount(c), f = document.getElementById('mk-f-' + ci);
  f.innerHTML = `<div class="bar"><i style="width:${k / n * 100}%;background:#1d6b3a"></i></div><button class="btn btn-g full" onclick="mkSendAsk(${ci})" ${k === n ? '' : 'disabled'}>${k === n ? 'إرسال الدرجات للإدارة' : `أُدخل ${k} من ${n}`}</button>`;
}
function mkMsg(ci, i, t, bad) {
  const m = document.getElementById(`mk-m-${ci}-${i}`); if (!m) return;
  m.textContent = t; m.style.color = bad ? '#a3262b' : '#1d6b3a'; m[bad ? 'setAttribute' : 'removeAttribute']('data-mk-bad', '1');
}
const mkSum = s => mkTotal(s) === null ? '' : mkTotal(s) + ' من 100';
function mkShow(ci, i) { document.getElementById(`mk-t-${ci}-${i}`).textContent = mkSum(_mk.circles[ci].students[i]); mkFoot(ci); }
function mkSet(ci, i) {
  const s = _mk.circles[ci].students[i], bad = [];
  MK_PARTS.forEach(([k, n, top]) => { const x = mkNum(v(`mk-${k}-${ci}-${i}`), top); if (Number.isNaN(x)) bad.push(`${n} من 0 إلى ${top}`); s[k] = Number.isNaN(x) ? null : x; });
  if (bad.length) { mkShow(ci, i); mkMsg(ci, i, bad.join('، '), true); return; }
  return mkSaveOne(ci, i);
}
function mkAbsent(ci, i) {
  const s = _mk.circles[ci].students[i], b = document.getElementById(`mk-a-${ci}-${i}`);
  s.absent = !s.absent; MK_PARTS.forEach(([k]) => { s[k] = null; document.getElementById(`mk-${k}-${ci}-${i}`).value = ''; });
  document.getElementById(`mk-p-${ci}-${i}`).style.display = s.absent ? 'none' : 'grid'; b.className = 'btn ' + (s.absent ? 'btn-g' : 'btn-o'); b.setAttribute('aria-pressed', s.absent);
  return mkSaveOne(ci, i);
}
async function mkSaveOne(ci, i) {
  const c = _mk.circles[ci], s = c.students[i], sent = mkRow(s), job = {}; mkShow(ci, i); mkMsg(ci, i, '⏳'); _mkWait.add(job);
  try {
    await rwRpc('marks_save', { p_exam: _mk.id, p_circle: c.id, p_rows: [sent], p_send: false });
    if (JSON.stringify(mkRow(s)) === JSON.stringify(sent)) mkMsg(ci, i, mkDone(s) ? '✓ حُفظت' : mkLeft(s).length < 3 ? 'بقي: ' + mkLeft(s).map(x => x[1]).join('، ') : '');
    else { _mkWait.delete(job); return mkSaveOne(ci, i); } // تغيّرت أثناء الحفظ
  } catch (e) { mkMsg(ci, i, 'لم تُحفظ: ' + rwErr(e), true); }
  finally { _mkWait.delete(job); }
}
function mkSendAsk(ci) {
  const c = _mk.circles[ci], a = c.students.filter(s => s.absent).length;
  rwModal('إرسال الدرجات', `<div><b>${esc(c.name)}</b>: ${c.students.length - a} اختبروا، و${a} غائب.</div><div class="hint">راجع الدرجات قبل الإرسال، فبعده لا تتغير إلا عن طريق الإدارة.</div>
    <div style="max-height:45vh;overflow:auto">${c.students.map(mkLine).join('')}</div>
    <button class="btn btn-g full" onclick="mkSend(this,${ci})">نعم، إرسال</button><button class="btn btn-o full" onclick="rwCloseModal()">رجوع</button>`);
}
function mkSend(btn, ci) {
  const c = _mk.circles[ci];
  // تُرسل كل الدرجات معاً، فيصل ما تعذر حفظه من قبل
  return rwBusy(btn, '⏳ جارٍ الإرسال...', async () => {
    await rwRpc('marks_save', { p_exam: _mk.id, p_circle: c.id, p_rows: c.students.map(mkRow), p_send: true });
    c.sent_at = new Date().toISOString(); rwCloseModal(); mkTeacherRender();
  });
}

// ===================== الإدارة =====================
async function mkAdmin() {
  if (!MK_ON || CP.role !== 'admin') return;
  const at = document.getElementById('rw-admin'); if (!at) return;
  let box = document.getElementById('mk-admin');
  if (!box) { box = document.createElement('div'); box.id = 'mk-admin'; box.className = 'rw'; at.parentNode.insertBefore(box, at); }
  rwCss();
  try { _mkA = await rwRpc('marks_admin'); mkAdminRender(); }
  catch (e) { box.innerHTML = `<div class="msg bad">${esc(rwErr(e))}</div>`; }
}
const mkOfficial = () => _mkA.circles.filter(c => c.official);
function mkAdminRender() {
  const box = document.getElementById('mk-admin');
  if (!_mkA || !_mkA.open) {
    const last = _mkA ? `<div class="hint" style="margin-top:14px">آخر اختبار: ${esc(_mkA.name)} (مغلق)</div><div class="row"><button class="btn btn-o" onclick="mkExcel()">كشف الدرجات (Excel)</button><button class="btn btn-o" onclick="mkClose(this,false)">إعادة فتحه</button></div>` : '';
    box.innerHTML = `<div class="rw-box"><h3>📝 درجات الاختبار</h3><div class="hint">افتح البوابة، فيكتب كل محفظ درجات حلقته في صفحته.</div><label class="lab" for="mk-name">اسم الاختبار</label><input type="text" id="mk-name" maxlength="80" placeholder="مثال: اختبار يناير 2027"><button class="btn btn-g full" onclick="mkOpen(this)">فتح البوابة للمحفظين</button>${last}</div>`; return;
  }
  const L = mkOfficial(), sent = L.filter(c => c.sent_at).length, all = L.reduce((n, c) => n + c.students.length, 0), got = L.reduce((n, c) => n + mkCount(c), 0);
  box.innerHTML = `<div class="rw-box"><h3>📝 ${esc(_mkA.name)}</h3><div>أرسلت <b>${sent}</b> من ${L.length} حلقة · أُدخل ${got} من ${all} طالباً</div><div class="bar"><i style="width:${L.length ? sent / L.length * 100 : 0}%;background:#1d6b3a"></i></div>
    <details ${sent < L.length ? 'open' : ''}><summary>الحلقات</summary>${_mkA.circles.map((c, i) => { const k = mkCount(c), n = c.students.length; return `<div class="li"><div><b>${esc(c.name)}</b><div class="hint">${esc(c.teacher || 'بلا محفظ')}${c.official ? '' : ' · تجريبية، لا تدخل الكشف'}</div></div><span class="badge ${c.sent_at ? 'bp' : k ? 'bg' : 'bex'}">${c.sent_at ? 'أُرسلت' : `${k} من ${n}`}</span><button class="btn btn-o" onclick="mkView(${i})">عرض</button></div>`; }).join('')}</details>
    <div class="row" style="margin-top:10px"><button class="btn btn-g" onclick="mkExcel()" ${got ? '' : 'disabled'}>كشف الدرجات (Excel)</button><button class="btn btn-o" onclick="mkCloseAsk()">إغلاق البوابة</button></div></div>`;
}
function mkOpen(btn) {
  const name = v('mk-name').trim(); if (name.length < 2) { showGlobalError('اكتب اسم الاختبار أولاً'); return; }
  return rwBusy(btn, '⏳ لحظة...', async () => { await rwRpc('marks_open', { p_name: name }); await mkAdmin(); });
}
function mkCloseAsk() {
  const late = mkOfficial().filter(c => !c.sent_at);
  rwModal('إغلاق البوابة', `${late.length ? `<div class="msg wait">${late.length} حلقة لم ترسل: ${late.map(c => esc(c.name)).join('، ')}</div>` : ''}<div>تختفي البوابة من عند المحفظين، وتبقى الدرجات محفوظة. ويمكنك إعادة فتحها.</div><button class="btn btn-g full" onclick="mkClose(this,true)">إغلاق البوابة</button><button class="btn btn-o full" onclick="rwCloseModal()">رجوع</button>`);
}
function mkClose(btn, yes) { return rwBusy(btn, '⏳ لحظة...', async () => { await rwRpc('marks_close', { p_exam: _mkA.id, p_close: yes }); rwCloseModal(); await mkAdmin(); }); }
function mkView(i) {
  const c = _mkA.circles[i];
  rwModal(c.name, `${c.students.map(mkLine).join('')}${c.sent_at ? `<button class="btn btn-o full" onclick="mkReturn(this,${i})">إعادة فتحها للمحفظ ليصحح</button>` : ''}`);
}
function mkReturn(btn, i) { return rwBusy(btn, '⏳ لحظة...', async () => { await rwRpc('marks_return', { p_exam: _mkA.id, p_circle: _mkA.circles[i].id }); rwCloseModal(); await mkAdmin(); }); }
const MK_HEAD = ['م', 'الاسم', 'الحلقة', 'المحفظ', 'الحفظ (40)', 'التجويد (40)', 'الحضور (20)', 'المجموع (100)', 'التقدير'];
function mkSheetRows(circles, bands) { // الأعلى درجة أولاً، ثم الغائب، ثم من لم تُدخل درجته
  const key = s => s.absent ? -1 : mkTotal(s) ?? -2;
  return circles.flatMap(c => c.students.map(s => ({ s, c }))).sort((a, b) => key(b.s) - key(a.s) || a.s.name.localeCompare(b.s.name, 'ar'))
    .map(({ s, c }, i) => [i + 1, s.name, c.name, c.teacher || '', ...MK_PARTS.map(([k]) => s[k] ?? ''), s.absent ? 'غائب' : mkTotal(s) ?? 'لم تكتمل', mkTotal(s) === null ? '' : (rwBandOf(mkTotal(s), bands) || { name: '' }).name]);
}
function mkExcel() {
  const bands = RW_BANDS.map(([name, min]) => ({ name, min }));
  rwDownload(new Blob([rwXlsx('درجات ' + _mkA.name, MK_HEAD, mkSheetRows(mkOfficial(), bands), [6, 32, 20, 24, 11, 12, 12, 14, 12])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `درجات-الاختبار-${rwDay()}.xlsx`);
}
// اختيار المتفوقين من درجات البوابة مباشرة، دون نسخ ولصق
function mkPickButton() {
  const box = document.getElementById('rw-exam'), L = MK_ON && _mkA ? mkOfficial().flatMap(c => c.students).filter(s => mkTotal(s) !== null) : [];
  if (!box || !L.length || document.getElementById('mk-use')) return;
  box.insertAdjacentHTML('beforebegin', `<button class="btn btn-gold full" id="mk-use" style="margin:0 0 16px" onclick="mkUse(this)">استعمال درجات «${esc(_mkA.name)}» (${L.length})</button>`);
}
function mkUse(btn) { mkOfficial().flatMap(c => c.students).forEach(s => { if (mkTotal(s) !== null) _rw.score.set(s.id, mkTotal(s)); }); rwBandApply(); rwBandRender(); btn.textContent = '✓ قُرئت الدرجات. اختر التقديرات بالأسفل'; btn.disabled = true; }
