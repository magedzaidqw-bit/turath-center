// ===================== إدخال خطط الحفظ المبسّط =====================
// واجهة فوق شاشة الخطط السابقة: تكتب في حقولها نفسها (pl-*) وتحفظ بـplanEntrySave كما هي،
// فالبداية والمحفوظ ومقرر المراجعة والحفظ والإرسال للمشرف منطق واحد للشاشتين.
// للرجوع العام إلى الشاشة السابقة: اجعل PN_ON = false.
const PN_ON = true;
// المقدار اليومي بالأسطر (الصفحة 15 سطراً). أولها هو الحد الأدنى لأي طالب
const PN_AMT = [[3, '3 أسطر'], [5, 'ثلث صفحة'], [7.5, 'نصف صفحة'], [10, 'ثلثا صفحة'], [15, 'صفحة']];
const PN_MORE = [[22.5, 'صفحة ونصف'], [30, 'صفحتان'], [45, '3 صفحات'], [60, '4 صفحات']];
let _pn = null;

const pnF = (k, i) => document.getElementById(`pl-${k}-${i}`);
const pnSurah = n => SURAHS[n - 1];
const pnAt = ([n, a]) => `${pnSurah(n).name} ${a}`;
const pnGoal = ([n, a]) => a === pnSurah(n).v ? `آخر ${pnSurah(n).name}` : pnAt([n, a]);

// تُستدعى من planEntryOpen بعد رسم الشاشة السابقة. أي خطأ هنا يُبقي الشاشة السابقة ظاهرة
function planNewStart(api) {
  if (!PN_ON) return;
  const m = document.getElementById('m-plan-entry'), modal = m.querySelector('.modal'), mb = m.querySelector('.mb');
  _pn = { api, st: api.rows.map((r, i) => pnInit(api, r, i)), saving: false, ...pnDaysLoad(api) };
  modal.insertAdjacentHTML('beforeend', '<div id="pn"></div><div id="pn-sheet"></div>');
  mb.insertAdjacentHTML('afterbegin', '<button type="button" class="btn btn-g pn-tonew" onclick="pnSwitch(true)">الرجوع إلى الشاشة المبسّطة</button>');
  m.querySelector('#pn').onclick = pnClick;
  pnDraw();
  m.classList.add('pn'); // تُفتح دائماً على المبسّطة، ولو خرج منها المحفّظ في المرة السابقة
}
function pnSwitch(toNew) {
  if (toNew) { _pn.st.forEach(s => { s.ask = null; s.edit = false; }); pnDraw(); }
  document.getElementById('m-plan-entry').classList.toggle('pn', toNew);
}

// أيام الدراسة من تقويم البرنامج (دون العطل المسجلة)، وللمحفّظ تعديلها. تُحفظ على جهازه لهذا الفصل
function pnDaysLoad(api) {
  const d = { total: api.days, spare: Math.min(8, Math.floor(api.days / 4)) };
  try { const x = JSON.parse(localStorage.getItem('plan_days_' + api.term.id)); if (x && x.base === api.days) Object.assign(d, { total: x.total, spare: x.spare }); } catch (e) {}
  return d;
}
const pnDays = () => Math.max(1, _pn.total - _pn.spare);

// ----- ما يُستنتج من سجل الطالب -----
function pnInit(api, r, i) {
  const s = { ask: null, edit: false, changed: false, amt: null, pace: 0, now: null };
  const now = api.newest[r.s.id]; if (now && api.NUM[now.surah_to]) s.now = [api.NUM[now.surah_to], now.ayah_to];
  const p = api.read(i); if (!p) return s;
  const pts = api.logs.filter(l => l.student_id === r.s.id && l.date < api.start)
    .sort((x, y) => (x.date + x.created_at).localeCompare(y.date + y.created_at))
    .map(l => ({ at: [api.NUM[l.surah_to], parseInt(l.ayah_to)], date: l.date.slice(0, 10) })).filter(x => api.valid(...x.at));
  if (!pts.length) return s;
  s.last = pts[pts.length - 1].at;
  // الاتجاه من انتقال الطالب الفعلي بين السور: من نزل من الناس حتى بلغ أول المصحف لا يُحسب صاعداً
  if (!r.plan && !pnF('ns', i).disabled && s.last[0] <= 57) {
    let up = 0, down = 0; pts.slice(-30).forEach((x, j, L) => { const d = j ? x.at[0] - L[j - 1].at[0] : 0; if (Math.abs(d) <= 3) { if (d > 0) up++; if (d < 0) down++; } });
    const dir = down > up ? 'desc' : up > down ? 'asc' : p.direction;
    if (dir !== p.direction) { pnPutPoint(api, i, dir, s.last); api.refresh(i); p.direction = dir; }
  }
  const pos = x => api.posAfter(p.direction, ...x.at), age = x => (new Date(pts[pts.length - 1].date) - new Date(x.date)) / 864e5;
  // السرعة: التقدم بين كل تسجيلين (دون القفزات والرجوع) في آخر عشرة أسابيع ÷ الأسابيع التي سمّع فيها
  const recent = pts.filter(x => age(x) <= 70), weeks = new Set(recent.map(x => Math.floor(age(x) / 7))).size;
  let sum = 0; recent.forEach((x, j) => { if (j) { const d = pos(x) - pos(recent[j - 1]); if (d > 0 && d < 4000) sum += d; } });
  s.pace = weeks >= 3 ? sum / weeks : 0;
  // آخر تسجيل قد يكون مراجعة أو خطأ: إن بَعُد عن مسار الطالب سُئل المحفّظ مرة واحدة
  if (!r.plan && pts.length > 1) {
    const last = pts[pts.length - 1], prev = pts[pts.length - 2], far = pts.filter(x => age(x) <= 56).reduce((b, x) => pos(x) > pos(b) ? x : b, last);
    if (pos(far) - pos(last) > 1000) s.ask = [[last.at, 'آخر تسجيل'], [far.at, 'أبعد ما وصل إليه']];
    else if (pos(last) - pos(prev) > 8000) s.ask = [[last.at, 'آخر تسجيل'], [prev.at, 'التسجيل الذي قبله']];
  }
  return s;
}
// الحد الأدنى للهدف: أقل مقدار × الأيام، أو نهاية المصحف في اتجاهه إن كان الباقي أقل من ذلك
function pnBase(i) {
  const p = _pn.api.read(i), pos = x => _pn.api.posAfter(p.direction, ...x), n = p.start_surah, a = p.start_ayah;
  return { pos, base: a > 1 ? pos([n, a - 1]) : pos([n, 1]) - 1, end: p.direction === 'desc' ? [1, pnSurah(1).v] : [114, pnSurah(114).v] };
}
function pnLow(i, x) {
  const { pos, base, end } = pnBase(i);
  return pos(x) - base < PN_AMT[0][0] / 15 * 1000 * pnDays() - 1 && pos(x) < pos(end);
}
// الهدف = المقدار اليومي × الأيام الفعلية. يُقرَّب إلى آخر سورة، وفي السور الطويلة إلى آية مقرّبة إلى عشرة
function pnTarget(i, lines) {
  const p = _pn.api.read(i), { pos, base, end } = pnBase(i), step = p.direction === 'desc' ? -1 : 1;
  const [n0, a0] = [p.start_surah, p.start_ayah], goal = base + lines / 15 * 1000 * pnDays(); let best = null;
  const tryPt = x => { if (pnLow(i, x)) return; const e = Math.abs(pos(x) - goal); if (!best || e < best.e) best = { x, e }; };
  for (let n = n0; pnSurah(n); n += step) {
    tryPt([n, pnSurah(n).v]);
    if (pos([n, pnSurah(n).v]) < goal) continue;
    if (best.e > 0.1 * (goal - base) && best.e > 700) for (let a = 10; a < pnSurah(n).v; a += 10) if (n !== n0 || a > a0) tryPt([n, a]);
    break;
  }
  return best ? best.x : end;
}
// ما يحفظه فعلاً في اليوم بحسب سجله، بالأسطر (أربعة أيام في الأسبوع)
const pnActual = s => s.pace * 15 / 1000 / 4;
// المقدار الأقرب إلى سجله، يُعلَّم بين الأزرار (صفر: لا سجل كافٍ)
function pnNear(s) {
  const x = pnActual(s); if (!x) return 0;
  return [...PN_AMT, ...PN_MORE].reduce((b, [v]) => Math.abs(Math.log(v / x)) < Math.abs(Math.log(b / x)) ? v : b, PN_AMT[0][0]);
}
function pnText(h) {
  h = Math.round(h * 2) / 2; const w = Math.floor(h);
  if (h < 1) return 'نصف سطر';
  if (h === 7.5) return 'نصف صفحة'; if (h === 15) return 'صفحة';
  return (w === 1 ? 'سطر' : w === 2 ? 'سطران' : w <= 10 ? w + ' أسطر' : w + ' سطراً') + (h > w ? ' ونصف' : '');
}
function pnDaily(i, [n, a]) {
  const r = _pn.api.range({ ..._pn.api.read(i), target_surah: n, target_ayah: a });
  return r ? pnText(r.pages * 15 / pnDays()) + ' يومياً' : '';
}

// ----- الرسم -----
function pnState(i) {
  const { api, st } = _pn, p = api.read(i), s = st[i];
  if (!p) return 'lock';
  if (s.ask) return 'ask';
  if (!api.valid(p.start_surah, p.start_ayah)) return 'blank';
  if (!p.target_surah || s.edit) return 'todo';
  return !api.range(p) || api.badMem(p) ? 'bad' : api.rows[i].plan?.status === 'returned' && !s.changed ? 'returned' : 'ok';
}
function pnCard(r, i) {
  const { api, st } = _pn, s = st[i], x = pnState(i), p = api.read(i), nm = `<div class="pn-nm">${esc(r.s.full_name)}</div>`;
  const b = (act, cls, txt, extra = '') => `<button type="button" class="${cls}" data-act="${act}" data-i="${i}" ${extra}>${txt}</button>`;
  const wrap = (cls, h) => `<div class="pn-st ${cls}" id="pn-r-${i}">${h}</div>`;
  if (x === 'lock') return wrap('lock', `${nm}<div class="pn-gl">معتمدة إلى ${esc(pnGoal([r.plan.target_surah, r.plan.target_ayah]))}</div>`);
  if (x === 'ask') return wrap('warn', `${nm}<div class="pn-q">آخر تسجيل بعيد عن مساره. إلى أين وصل فعلاً؟</div><div class="pn-go two">${s.ask.map(([at, t], j) => b('ask', '', `<b>${esc(pnAt(at))}</b><small>${t}</small>`, `data-v="${j}"`)).join('')}</div>`);
  if (x === 'blank') return wrap('', `${nm}<div class="pn-at">لا تسميع مسجّل له</div>${b('fix', 'pn-one', 'اختر إلى أين وصل')}`);
  if (x === 'bad') return wrap('warn', `${nm}<div class="pn-q">خطته تحتاج تصحيحاً، ولن تُحفظ حتى تصحّحها</div>${b('edit', 'pn-one', 'تصحيح')}`);
  const back = r.plan?.status === 'returned' ? `<div class="pn-q">أعادها المشرف: ${esc(r.plan.supervisor_note || 'راجع الهدف')}</div>` : '';
  if (x === 'ok' || x === 'returned') {
    const g = [p.target_surah, p.target_ayah], rt = api.reviewTarget(p, api.term.term_no || 1);
    return wrap(x === 'returned' ? 'warn' : 'ok', `<div class="pn-tp"><div>${nm}<div class="pn-gl">${x === 'ok' ? '✓ ' : ''}إلى ${esc(pnGoal(g))}</div><div class="pn-at">من ${esc(pnAt([p.start_surah, p.start_ayah]))}، ${pnDaily(i, g)}</div></div>${b('edit', 'pn-ed', 'تغيير')}</div>${x === 'returned' ? back : ''}${rt ? `<div class="pn-rv">يراجع: ${esc(api.describe(rt.list))}</div>` : ''}`);
  }
  const from = [p.start_surah, p.start_ayah], real = pnActual(s), near = pnNear(s), tag = '<i>الأقرب لسجله</i>';
  return wrap('', `${nm}<div class="pn-at">يبدأ من <b>${esc(pnAt(from))}</b>${s.now && api.posAfter(p.direction, ...s.now) > api.posAfter(p.direction, ...from) ? `، ووصل الآن إلى ${esc(pnAt(s.now))}` : ''}</div>${s.edit ? '' : back}
    <div class="pn-at">${real ? `سجله الفعلي: نحو <b>${pnText(real).replace('سطران', 'سطرين')}</b> في اليوم` : 'لا سجل كافٍ لحساب سرعته'}</div>
    <div class="pn-go">${PN_AMT.map(([v, t]) => b('amt', v === near ? 'near' : '', `<b>${t}</b><small>إلى ${esc(pnGoal(pnTarget(i, v)))}</small>${v === near ? tag : ''}`, `data-v="${v}"`)).join('')}${b('more', near > 15 ? 'near' : '', `<b>أكثر</b><small>من صفحة</small>${near > 15 ? tag : ''}`)}</div>
    <div class="pn-rw">${b('other', 'pn-ln', 'أختار السورة')}${b('fix', 'pn-ln', 'البداية غير صحيحة؟')}${s.last && (p.direction === 'asc' || from[0] <= 9) ? b('dir', 'pn-ln', p.direction === 'asc' ? 'يحفظ نحو الناس. غيّر الاتجاه' : 'يحفظ نحو البقرة. غيّر الاتجاه') : ''}</div>`);
}
function pnDraw() {
  const { api, st } = _pn, root = document.getElementById('pn'); if (!root) return;
  const all = api.rows.map((_, i) => pnState(i)), ok = all.filter(x => x === 'ok' || x === 'lock').length, left = all.length - ok;
  const n = st.filter((s, i) => s.changed && all[i] === 'ok').length, top = root.querySelector('.pn-list')?.scrollTop || 0;
  root.innerHTML = `<div class="pn-hd"><div class="pn-sum">${left ? `<b class="w">بقي ${left}</b>` : ''}<b>تم ${ok}</b></div></div>
    <div class="pn-ask">كم يحفظ كل طالب في اليوم؟</div>
    <div class="pn-dy"><span><b>أيام الدراسة الفعلية: ${_pn.total} ${_pn.total <= 10 ? 'أيام' : 'يوماً'}</b><br>منها ${_pn.spare} احتياط، فالحساب على ${pnDays()} ${pnDays() <= 10 ? 'أيام' : 'يوماً'}</span><button type="button" class="pn-ln" data-act="days">تعديل</button></div>
    <div class="pn-list">${api.rows.map(pnCard).join('') || '<div class="pn-st">لا يوجد طلاب في حلقتك</div>'}</div>
    ${n ? `<div class="pn-bar">لم يُحفظ بعد${left ? `. وبقي ${left} بلا خطة` : ''}<button type="button" data-act="save" ${_pn.saving ? 'disabled' : ''}>${_pn.saving ? 'جاري الحفظ...' : `حفظ الخطط (${n})`}</button></div>` : ''}`;
  root.querySelector('.pn-list').scrollTop = top;
}

// ----- الأفعال -----
function pnSetGoal(i, [n, a], amt = null) {
  pnF('ts', i).value = n; pnF('ta', i).value = a; planRowChange(i);
  Object.assign(_pn.st[i], { edit: false, changed: true, amt }); pnDraw();
  const L = _pn.api.rows.length;
  for (let j = 1; j < L; j++) { const k = (i + j) % L; if (['todo', 'ask', 'blank', 'bad', 'returned'].includes(pnState(k))) { document.getElementById('pn-r-' + k)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); break; } }
}
// يكتب الاتجاه والبداية، ومعهما المحفوظ إن لم يكن محسوباً من خطة سابقة
function pnPutPoint(api, i, dir, at) {
  const nx = api.nextPoint(dir, ...at), k = dir === 'desc' ? 'n' : 'b';
  pnF('d', i).value = dir; pnF('ss', i).value = nx[0]; pnF('sa', i).value = nx[1];
  if (!pnF(k + 's', i).disabled) { pnF(k + 's', i).value = at[0]; pnF(k + 'a', i).value = at[1]; }
}
function pnSetPoint(i, at, dir = pnF('d', i).value) {
  const s = _pn.st[i];
  pnPutPoint(_pn.api, i, dir, at);
  pnF('ts', i).value = ''; pnF('ta', i).value = ''; planRowChange(i);
  Object.assign(s, { last: at, ask: null, amt: null, edit: false, changed: false }); pnDraw();
}
async function pnSave() {
  if (_pn.saving) return;
  // خطة ناقصة أو خاطئة، أو معادة لم تُعدَّل، تُترك وحدها ولا توقف حفظ بقية الحلقة
  const held = _pn.api.rows.map((_, i) => i).filter(i => ['bad', 'ask', 'todo', 'blank', 'returned'].includes(pnState(i)) && pnF('ts', i)?.value).map(i => [i, pnF('ts', i).value]);
  held.forEach(([i]) => { pnF('ts', i).value = ''; });
  _pn.saving = true; pnDraw();
  try { await planEntrySave(); } finally {
    held.forEach(([i, v]) => { const e = pnF('ts', i); if (e) e.value = v; });
    _pn.saving = false; pnDraw();
  }
}
function pnClick(e) {
  const b = e.target.closest('[data-act]'); if (!b || _pn.saving) return;
  const d = b.dataset, i = +d.i, s = _pn.st[i], name = esc(_pn.api.rows[i]?.s.full_name || '');
  if (d.act === 'save') return pnSave();
  if (d.act === 'days') return pnEditDays();
  if (d.act === 'amt') return pnSetGoal(i, pnTarget(i, +d.v), +d.v);
  if (d.act === 'more') return pnSheet(`كم يحفظ ${name} في اليوم؟`, `<div class="pn-gr">${PN_MORE.map(([v, t]) => `<button type="button" data-v="${v}"><b>${t}</b><small>إلى ${esc(pnGoal(pnTarget(i, v)))}</small></button>`).join('')}</div>`, (b, close) => { if (b.dataset.v) { close(); pnSetGoal(i, pnTarget(i, +b.dataset.v), +b.dataset.v); } });
  if (d.act === 'edit') { s.edit = true; return pnDraw(); }
  if (d.act === 'ask') return pnSetPoint(i, s.ask[d.v][0]);
  if (d.act === 'dir') return pnSetPoint(i, s.last, pnF('d', i).value === 'desc' ? 'asc' : 'desc');
  const p = _pn.api.read(i), desc = p.direction === 'desc', all = desc ? [...SURAHS].reverse() : SURAHS;
  if (d.act === 'fix') return pnPick(`إلى أين وصل ${name}؟`, all, () => 1, at => pnSetPoint(i, at));
  if (d.act === 'other') return pnPick(`إلى أين يصل ${name}؟`, all.filter(x => desc ? x.n <= p.start_surah : x.n >= p.start_surah), n => n === p.start_surah ? p.start_ayah : 1, at => pnSetGoal(i, at), at => pnLow(i, at) ? `الحد الأدنى ${PN_AMT[0][1]} في اليوم، أي إلى ${pnGoal(pnTarget(i, PN_AMT[0][0]))} تقريباً` : '');
}
function pnSheet(title, body, act) {
  const box = document.getElementById('pn-sheet'), close = () => { box.innerHTML = ''; box.style.display = 'none'; };
  box.innerHTML = `<div class="pn-sh"><h4>${title}<button type="button" data-x="1" aria-label="إغلاق">✕</button></h4>${body}</div>`; box.style.display = 'flex';
  box.onclick = e => { const b = e.target.closest('button'); if (e.target === box || b?.dataset.x) return close(); if (b) act(b, close); };
}
// تغيير الأيام يعيد حساب ما اختير بالمقدار ولم يُحفظ بعد، ولا يمس ما حُفظ أو اختيرت سورته
function pnEditDays() {
  pnSheet('أيام الدراسة الفعلية في هذا الفصل', `<label class="pn-or">أيام الدراسة الفعلية<input id="pn-dt" type="number" inputmode="numeric" value="${_pn.total}"></label><label class="pn-or">منها احتياط<input id="pn-ds" type="number" inputmode="numeric" value="${_pn.spare}"></label><div class="pn-q" id="pn-err" role="alert"></div><button type="button" class="pn-pri" data-ok="1">تم</button>`, (b, close) => {
    const t = +document.getElementById('pn-dt').value, s = +document.getElementById('pn-ds').value;
    if (!Number.isInteger(t) || !Number.isInteger(s) || t < 5 || t > 120 || s < 0 || s > t / 2) { document.getElementById('pn-err').textContent = 'اكتب الأيام من 5 إلى 120، والاحتياط لا يزيد على نصفها'; return; }
    _pn.total = t; _pn.spare = s;
    try { localStorage.setItem('plan_days_' + _pn.api.term.id, JSON.stringify({ base: _pn.api.days, total: t, spare: s })); } catch (e) {}
    _pn.st.forEach((x, i) => { if (x.changed && x.amt && pnState(i) === 'ok') { const g = pnTarget(i, x.amt); pnF('ts', i).value = g[0]; pnF('ta', i).value = g[1]; planRowChange(i); } else if (x.changed && pnState(i) === 'ok') { const p = _pn.api.read(i); if (pnLow(i, [p.target_surah, p.target_ayah])) x.edit = true; } });
    close(); pnDraw();
  });
}
// اختيار سورة، ثم «آخرها» أو رقم آية
function pnPick(title, list, from, done, bad = () => '') {
  const box = document.getElementById('pn-sheet'), norm = s => s.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'); let cur = null;
  const close = () => { box.innerHTML = ''; box.style.display = 'none'; };
  const head = t => `<div class="pn-sh"><h4>${t}<button type="button" data-x="1" aria-label="إغلاق">✕</button></h4>`;
  const step1 = () => {
    box.innerHTML = head(title) + '<input id="pn-sq" placeholder="اكتب أول اسم السورة" autocomplete="off"><div class="pn-gr"></div></div>';
    const q = box.querySelector('#pn-sq'), fill = () => { box.querySelector('.pn-gr').innerHTML = list.filter(s => norm(s.name).includes(norm(q.value.trim()))).map(s => `<button type="button" data-n="${s.n}">${s.name}</button>`).join('') || 'لا سورة بهذا الاسم'; };
    q.oninput = fill; fill();
  };
  const step2 = () => {
    const s = pnSurah(cur);
    box.innerHTML = head(`سورة ${s.name}`) + `<button type="button" class="pn-pri" data-end="1">آخر السورة</button><div class="pn-or">أو عند آية (من ${from(cur)} إلى ${s.v})</div><div class="pn-ay"><input id="pn-sa" type="number" inputmode="numeric" min="${from(cur)}" max="${s.v}" placeholder="رقم الآية"><button type="button" class="pn-ed" data-ok="1">اختيار</button></div><div class="pn-q" id="pn-err" role="alert"></div></div>`;
  };
  box.style.display = 'flex'; step1();
  box.oninput = e => { // لا يُقبل رقم أكبر من آيات السورة
    if (e.target.id !== 'pn-sa') return;
    const v = pnSurah(cur).v, over = +e.target.value > v; if (over) e.target.value = v;
    document.getElementById('pn-err').textContent = over ? `سورة ${pnSurah(cur).name} ${v} آية فقط` : '';
  };
  box.onclick = e => {
    const b = e.target.closest('button');
    if (e.target === box || b?.dataset.x) return close();
    if (!b) return;
    if (b.dataset.n) { cur = +b.dataset.n; return step2(); }
    const take = at => { const t = bad(at); if (t) { document.getElementById('pn-err').textContent = t; return; } close(); done(at); };
    if (b.dataset.end) return take([cur, pnSurah(cur).v]);
    const a = +document.getElementById('pn-sa').value;
    if (!Number.isInteger(a) || a < from(cur) || a > pnSurah(cur).v) { document.getElementById('pn-err').textContent = `اكتب رقماً من ${from(cur)} إلى ${pnSurah(cur).v}`; return; }
    take([cur, a]);
  };
}
