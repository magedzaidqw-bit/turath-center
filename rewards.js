// ===================== مكافآت المتفوقين: الآيبان وشهادته =====================
// ولي الأمر يُدخل رقم الآيبان ويرفع الشهادة، والمدير يراجع ويُخرج الكشف ثم يحذف البيانات بعد الصرف.
// كل قراءة وكتابة عبر دوال reward_* في القاعدة (db/2026-12-24-rewards-iban.sql)، والصلاحيات هناك لا هنا.
// لإخفاء الميزة عن الجميع: اجعل RW_ON = false.
const RW_ON = true;
window.RW_READY = RW_ON; // يُظهر تبويب المدير
const RW_BANKS = { NBOK: 'بنك الكويت الوطني', KFHO: 'بيت التمويل الكويتي', BBYN: 'بنك بوبيان', GULB: 'بنك الخليج', CBKU: 'البنك التجاري الكويتي', ABKK: 'البنك الأهلي الكويتي', BRGN: 'بنك برقان', KWIB: 'بنك الكويت الدولي', WRBA: 'بنك وربة' };
const RW_REL = { father: 'ولي الأمر', student: 'الطالب نفسه', other: 'غير ذلك' };
const RW_ST = { none: ['bex', 'لم يرسل'], sent: ['bg', 'للمراجعة'], fix: ['ba', 'يحتاج تصحيحاً'], ok: ['bp', 'معتمد'] };
const RW_UNCLEAR = 'صورة الشهادة غير واضحة';
const RW_REASONS = [RW_UNCLEAR, 'الاسم لا يطابق الشهادة', 'الرقم لا يطابق الشهادة'];
const RW_BUCKET = 'iban-certs';
let _rw = { round: null, students: [], filter: 'all', q: '', sel: null, wa: null, busy: false };
let _rwKids = [], _rwForm = null;

// ---------- الآيبان ----------
function rwClean(s) {
  return String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^IBAN/, '');
}
function rwFmt(s) { return String(s || '').replace(/(.{4})(?=.)/g, '$1 '); }
function rwBank(iban) { return RW_BANKS[String(iban || '').slice(4, 8)] || ''; }
function rwCheck(raw) {
  const s = rwClean(raw);
  if (!s) return {};
  if (/^\d/.test(s)) return { bad: 'ابدأ بالحرفين KW كما في الشهادة' };
  if (s.length > 1 && !s.startsWith('KW')) return { bad: 'هذا ليس آيبان كويتياً. الآيبان الكويتي يبدأ بـ KW' };
  if (s.length < 30) return { wait: `كتبت ${s.length} من 30، باقي ${30 - s.length}` };
  if (s.length > 30) return { bad: `الرقم أطول من المطلوب بـ ${s.length - 30}. راجعه مع الشهادة` };
  let r = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97;
  if (!/^KW\d\d[A-Z]{4}[A-Z0-9]{22}$/.test(s) || r !== 1) return { bad: 'في الرقم خطأ كتابي. راجعه مع الشهادة خانة خانة' };
  return { ok: true, iban: s };
}
function rwNorm(s) { return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/عبد\s+ال/g, 'عبدال').replace(/\s+/g, ' ').trim(); }

// ---------- أدوات مشتركة ----------
function rwCss() {
  if (document.getElementById('rw-css')) return;
  const s = document.createElement('style'); s.id = 'rw-css';
  s.textContent = `#rw-parent{scroll-margin-top:125px}.rw{font-size:15px;line-height:1.7}.rw .btn,.rw .btn-o{min-height:44px;font-size:14px}.rw .btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.rw .full{width:100%;margin-top:10px}.rw .hint{font-size:13px;color:#6b6452}.rw .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.rw .row>.btn{flex:1 1 auto}
.rw .msg{border-radius:10px;padding:8px 12px;font-size:14px;font-weight:600;margin-top:8px}.rw .ok{background:#e3f3e8;color:#1d6b3a}.rw .bad{background:#fbe4e4;color:#a3262b}.rw .wait{background:#fdf1d9;color:#8a5508}.rw .info{background:#e0eefb;color:#14568f}
.rw-win{background:linear-gradient(135deg,#0a1e12,#1a5230);color:#fff;border:1.5px solid var(--gold);border-radius:18px;padding:18px;margin-bottom:14px}.rw-win h3{font-family:Amiri,serif;font-size:22px;color:var(--gold3)}
.rw-box{background:#fff;border-radius:18px;padding:18px;margin-bottom:14px;box-shadow:var(--shadow-sm)}.rw h3{color:var(--gd);font-size:16px}.rw .rw-win h3{color:var(--gold3);font-size:22px}
.rw .lab{display:block;font-weight:700;color:var(--gd);margin:18px 0 6px}.rw input[type=text],.rw input[type=search],.rw textarea{width:100%;min-height:48px;padding:10px 14px;border:1.5px solid var(--gray2);border-radius:12px;background:#fdfbf5;font:16px Cairo,sans-serif}
.rw input.iban{direction:ltr;text-align:left;font-weight:700;font-size:clamp(12.5px,3.7vw,16px);padding:10px}.rw input.good{border-color:#1d6b3a}.rw input.err{border-color:#a3262b}
.rw .opts{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.rw .opts button{border:1.5px solid var(--gray2);background:#fff;border-radius:12px;min-height:48px;font:700 14px Cairo,sans-serif;color:var(--ink);cursor:pointer}.rw .opts button[aria-pressed=true]{background:#e3f3e8;border-color:#1d6b3a;color:#1d6b3a}
.rw .up{display:block;border:2px dashed var(--gold);border-radius:14px;background:#fffaf0;padding:16px;text-align:center;font-weight:700;cursor:pointer;position:relative}.rw .up input{position:absolute;opacity:0;width:1px;height:1px}.rw .up:focus-within{outline:3px solid var(--gold)}
.rw img.cert{width:100%;max-height:380px;object-fit:contain;border:1px solid var(--gray2);border-radius:12px;display:block;background:#fff}
.rw dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:10px 0 0}.rw dt{color:#6b6452}.rw dd{margin:0;font-weight:700;overflow-wrap:anywhere}.rw .ltr{direction:ltr;unicode-bidi:isolate;display:inline-block}
.rw .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}.rw .stats button{background:#fff;border:1.5px solid #efe9d9;border-radius:14px;padding:10px 4px;font-family:Cairo,sans-serif;cursor:pointer;box-shadow:var(--shadow-sm)}.rw .stats button[aria-pressed=true]{border-color:var(--gm);background:#f4faf6}.rw .stats b{display:block;font-size:26px;line-height:1.2}.rw .stats span{font-size:13px;color:#6b6452}
.rw .bar{display:flex;height:12px;border-radius:50px;overflow:hidden;background:var(--gray2);margin:8px 0}.rw .li{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--gray)}.rw .li>div:first-child{flex:1;min-width:0}.rw .li .badge{white-space:nowrap}.rw .li .btn{flex:none}
.rw .pick{display:flex;gap:12px;align-items:center;min-height:46px;border-bottom:1px solid var(--gray);cursor:pointer}.rw .pick input{width:24px;height:24px;accent-color:var(--gm);flex:none}.rw summary{cursor:pointer;min-height:48px;padding:10px 0;font-weight:700;color:var(--gd)}.rw details{border-bottom:1px solid var(--gray2)}
.rw .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.rw .wa{background:#e7f7e1;border-radius:14px;padding:14px;white-space:pre-line}.rw-save{position:sticky;bottom:0;background:var(--cream);padding:10px 0;z-index:2}
@media(max-width:600px){.rw .cols{grid-template-columns:1fr}.rw .stats b{font-size:22px}}`;
  document.head.appendChild(s);
}
function rwModal(title, html) {
  rwCloseModal(); rwCss();
  const o = document.createElement('div'); o.className = 'mo open'; o.id = 'm-rw';
  o.innerHTML = `<div class="modal wide rw" role="dialog" aria-modal="true"><div class="mh"><h3>${esc(title)}</h3><button class="mc" style="width:44px;height:44px" onclick="rwCloseModal()" aria-label="إغلاق">✕</button></div><div class="mb" id="rw-mb">${html}</div></div>`;
  document.body.appendChild(o);
}
function rwCloseModal() { const o = document.getElementById('m-rw'); if (o) { o.remove(); if (_rwForm && _rwForm.proxy) _rwForm = null; } }
async function rwRpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; }
// رسائل القاعدة العربية تُعرض كما هي، وغيرها (انقطاع الشبكة مثلاً) برسالة مفهومة
function rwErr(e) { console.error(e && (e.code || e.name)); const m = String(e && e.message || ''); return /[\u0600-\u06FF]/.test(m) ? m : 'تعذر الاتصال. تأكد من الإنترنت ثم حاول مرة أخرى'; }
// يمنع الضغط المكرر، ويعيد الزر كما كان عند الفشل
async function rwBusy(btn, text, fn) {
  if (_rw.busy) return; _rw.busy = true;
  const old = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = text; }
  try { await fn(t => { if (btn) btn.textContent = t; }); } catch (e) { showGlobalError(rwErr(e)); }
  finally { _rw.busy = false; if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = old; } }
}
function rwDownload(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ===================== ولي الأمر =====================
async function loadMyRewards() {
  const box = document.getElementById('rw-parent'); if (!box || !RW_ON) return;
  if (_rwForm && !_rwForm.proxy && box.querySelector('#rw-iban')) return; // لا يُمسح ما يكتبه
  try { _rwKids = await rwRpc('reward_my') || []; } catch (e) { box.innerHTML = ''; return; } // لا تتعطل صفحة المتابعة
  rwCss(); box.className = 'rw'; box.innerHTML = _rwKids.map(rwKidCard).join('');
}
function rwKidCard(k) {
  const first = esc(k.name.split(' ')[0]);
  if (k.status === 'none') {
    const b = _rwKids.find(x => x.id !== k.id && x.iban && x.relation !== 'student' && x.status === 'sent');
    return `<div class="rw-win"><h3>🏆 مبروك! ${first} من المتفوقين</h3><div>لصرف مكافأته نحتاج رقم الآيبان وصورة الشهادة.</div>
      ${b ? `<button class="btn btn-gold full" onclick="rwSame(this,'${k.id}','${b.id}')">الحساب نفسه المرسل لأخيه ${esc(b.name.split(' ')[0])}</button><button class="btn btn-o full" onclick="rwOpenForm('${k.id}')">حساب آخر</button>`
        : `<button class="btn btn-gold full" onclick="rwOpenForm('${k.id}')">إدخال رقم الآيبان</button>`}</div>`;
  }
  const m = { sent: ['info', 'وصلت البيانات إلى المركز، وستُراجع قريباً. لا يلزمك شيء الآن.'], ok: ['ok', 'تمت المراجعة والاعتماد. لا يلزمك شيء.'], fix: ['bad', 'نحتاج تصحيحاً: ' + esc(k.reason)] }[k.status];
  return `<div class="rw-box"><h3>🏆 مكافأة ${esc(k.name)}</h3><div class="msg ${m[0]}">${m[1]}</div>
    <dl><dt>صاحب الحساب</dt><dd>${esc(k.holder)}</dd>${RW_BANKS[k.bank] ? `<dt>البنك</dt><dd>${RW_BANKS[k.bank]}</dd>` : ''}<dt>الآيبان</dt><dd><span class="ltr">•••• ${esc(k.last4)}</span></dd></dl>
    ${k.status === 'ok' ? '' : `<button class="btn ${k.status === 'fix' ? 'btn-g' : 'btn-o'} full" onclick="rwOpenForm('${k.id}')">${k.status === 'fix' ? 'تصحيح البيانات' : 'تعديل'}</button>`}</div>`;
}
function rwSame(btn, sid, from) {
  return rwBusy(btn, '⏳ جارٍ الإرسال...', async () => { await rwRpc('reward_same', { p_student: sid, p_from: from }); await loadMyRewards(); });
}
function rwOpenForm(sid) {
  const k = _rwKids.find(x => x.id === sid); if (!k) return;
  _rwForm = { id: sid, name: k.name, rel: k.relation || '', relx: k.relation_other || '', holder: k.holder || '', iban: rwFmt(k.iban || ''), fix: k.status === 'fix' ? k.reason : '', path: k.reason === RW_UNCLEAR ? null : k.cert || null, file: null };
  const box = document.getElementById('rw-parent'); box.innerHTML = `<div class="rw-box">${rwFormHtml()}</div>`; rwIbanMsg(); rwFileBox(); box.scrollIntoView({ block: 'start' });
}
function rwOpenProxy(sid) {
  const s = _rw.students.find(x => x.id === sid); if (!s) return;
  const f = { id: sid, name: s.name, proxy: true, rel: s.relation || '', relx: s.relation_other || '', holder: s.holder || '', iban: rwFmt(s.iban || ''), fix: s.reason || '', path: null, file: null };
  rwModal('مكافأة ' + s.name, ''); _rwForm = f; document.getElementById('rw-mb').innerHTML = rwFormHtml(); rwIbanMsg(); rwFileBox();
}
function rwFormHtml() {
  const f = _rwForm;
  return `${f.proxy ? '<div class="hint">إدخال من الإدارة نيابة عن ولي الأمر</div>' : `<h3>مكافأة ${esc(f.name)}</h3><div class="hint">اجعل شهادة الآيبان أمامك. تجدها في تطبيق البنك.</div>`}
    ${f.fix ? `<div class="msg bad">المطلوب تصحيحه: ${esc(f.fix)}</div>` : ''}
    <span class="lab">1. الحساب باسم من؟</span><div class="opts">${Object.entries(RW_REL).map(([k, t]) => `<button type="button" data-rel="${k}" aria-pressed="${f.rel === k}" onclick="rwRel('${k}')">${t}</button>`).join('')}</div>
    <div id="rw-relx-box" style="display:${f.rel === 'other' ? 'block' : 'none'}"><label class="lab" for="rw-relx">صلته بالطالب</label><input type="text" id="rw-relx" maxlength="40" value="${esc(f.relx)}" placeholder="مثال: الأم، الجد" oninput="rwNeed('')"></div>
    <label class="lab" for="rw-holder">2. اسم صاحب الحساب كما في الشهادة</label><input type="text" id="rw-holder" maxlength="120" autocomplete="off" value="${esc(f.holder)}" oninput="rwNeed('')">
    <label class="lab" for="rw-iban">3. رقم الآيبان</label><input type="text" class="iban" id="rw-iban" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="KW00 XXXX 0000 0000 0000 0000 0000 00" value="${esc(f.iban)}" oninput="rwIbanInput(this)"><div id="rw-iban-msg" aria-live="polite"></div>
    <span class="lab">4. شهادة الآيبان</span><div id="rw-file-box"></div>
    <div class="hint" style="margin-top:14px">🔒 تراها إدارة المركز، وتُرسل إلى الإدارة الرئيسية لصرف المكافأة، ثم تُحذف من البرنامج.</div>
    <div id="rw-need" aria-live="polite"></div>
    <button class="btn btn-g full" onclick="rwSubmit(this)">إرسال</button><button class="btn btn-o full" onclick="rwCancelForm()">رجوع</button>`;
}
function rwNeed(t) { const n = document.getElementById('rw-need'); if (n) n.innerHTML = t ? `<div class="msg bad">${esc(t)}</div>` : ''; }
function rwRel(k) {
  _rwForm.rel = k; rwNeed('');
  document.querySelectorAll('[data-rel]').forEach(b => b.setAttribute('aria-pressed', b.dataset.rel === k));
  document.getElementById('rw-relx-box').style.display = k === 'other' ? 'block' : 'none';
  const h = document.getElementById('rw-holder'); if (k === 'student' && !h.value.trim()) h.value = _rwForm.name;
}
function rwIbanInput(el) { rwNeed(''); if (el.selectionStart === el.value.length) el.value = rwFmt(rwClean(el.value)); rwIbanMsg(); }
function rwIbanMsg() {
  const el = document.getElementById('rw-iban'), r = rwCheck(el.value), b = r.ok && rwBank(r.iban);
  el.className = 'iban ' + (r.ok ? 'good' : r.bad ? 'err' : '');
  document.getElementById('rw-iban-msg').innerHTML = r.ok ? `<div class="msg ok">✓ الرقم مكتوب بشكل صحيح${b ? ' · ' + b : ''}</div>` : r.bad ? `<div class="msg bad">${r.bad}</div>` : r.wait ? `<div class="msg wait">${r.wait}</div>` : '';
}
function rwFileBox() {
  const f = _rwForm, b = document.getElementById('rw-file-box'); if (!b) return;
  b.innerHTML = f.file || f.path ? (f.file && f.file.url ? `<img class="cert" alt="الشهادة" src="${f.file.url}">` : '') + `<div class="msg ok">✓ ${f.file ? 'أُرفقت الشهادة' : 'الشهادة المرسلة سابقاً مرفقة'}</div><button type="button" class="btn btn-o full" onclick="rwDropFile()">تغيير الشهادة</button>`
    : `<label class="up">📷 صوّر الشهادة أو اختر ملفها<span class="hint" style="display:block;font-weight:400">صورة أو PDF</span><input type="file" id="rw-file" accept="image/jpeg,image/png,application/pdf" onchange="rwPickFile(this)"></label>`;
}
function rwDropFile() { if (_rwForm.file && _rwForm.file.url) URL.revokeObjectURL(_rwForm.file.url); _rwForm.file = _rwForm.path = null; rwFileBox(); }
async function rwPickFile(el) {
  const file = el.files[0], f = _rwForm; if (!file) return;
  document.getElementById('rw-file-box').innerHTML = '<div class="msg wait">⏳ جارٍ تجهيز الشهادة...</div>';
  try { const r = await rwPrepFile(file); if (_rwForm !== f) return; f.file = r; f.path = null; rwNeed(''); }
  catch (e) { if (_rwForm === f) rwNeed(rwErr(e)); }
  rwFileBox();
}
// الصورة تُصغَّر وتُعاد كتابتها (وتسقط منها بيانات الموقع)، وPDF يُرفع كما هو
async function rwPrepFile(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 10 * 1024 * 1024) throw new Error('الملف أكبر من 10 ميغابايت. أرفق صورة للشهادة بدلاً منه');
    return { blob: file, type: 'application/pdf', ext: 'pdf' };
  }
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src;
    try { await img.decode(); } catch (e) { throw new Error('تعذر فتح الصورة. صوّر الشهادة من جديد أو أرفقها PDF'); }
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); if (!blob) throw new Error('تعذر تجهيز الصورة. حاول مرة أخرى');
    return { blob, type: 'image/jpeg', ext: 'jpg', url: URL.createObjectURL(blob) };
  } finally { URL.revokeObjectURL(src); }
}
function rwSubmit(btn) {
  const f = _rwForm, r = rwCheck(v('rw-iban')), miss = [];
  f.holder = v('rw-holder').trim(); f.relx = v('rw-relx').trim(); f.iban = v('rw-iban');
  if (!f.rel || (f.rel === 'other' && f.relx.length < 2)) miss.push('الحساب باسم من');
  if (f.holder.length < 2) miss.push('اسم صاحب الحساب');
  if (!r.ok) miss.push('رقم الآيبان الصحيح');
  if (!f.file && !f.path) miss.push('شهادة الآيبان');
  if (miss.length) { rwNeed('باقي: ' + miss.join('، ')); return; }
  return rwBusy(btn, '⏳ جارٍ الإرسال...', async () => {
    if (!f.path) { // عند إعادة المحاولة لا تُرفع الشهادة مرتين
      const path = `${CU.id}/${crypto.randomUUID()}.${f.file.ext}`;
      const { error } = await sb.storage.from(RW_BUCKET).upload(path, f.file.blob, { contentType: f.file.type, upsert: false });
      if (error) throw new Error(/row-level|policy|unauthor/i.test(error.message) ? 'تعذر رفع الشهادة. حدّث الصفحة وحاول مرة أخرى' : 'تعذر رفع الشهادة. تأكد من الإنترنت ثم حاول مرة أخرى');
      f.path = path;
    }
    await rwRpc('reward_submit', { p_student: f.id, p_relation: f.rel, p_relation_other: f.rel === 'other' ? f.relx : null, p_holder: f.holder, p_iban: r.iban, p_cert: f.path });
    if (f.file && f.file.url) URL.revokeObjectURL(f.file.url);
    _rwForm = null;
    if (f.proxy) { rwCloseModal(); await loadRewards(); } else { await loadMyRewards(); document.getElementById('rw-parent')?.scrollIntoView({ block: 'start' }); }
  });
}
function rwCancelForm() { const p = _rwForm && _rwForm.proxy; _rwForm = null; if (p) rwCloseModal(); else loadMyRewards(); }

// ===================== المدير =====================
async function loadRewards() {
  const box = document.getElementById('rw-admin'); if (!box) return;
  rwCss(); box.className = 'rw';
  if (_rw.sel) return; // اختيار لم يُحفظ بعد
  if (!_rw.students.length) box.innerHTML = '<div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div>';
  try { const d = await rwRpc('reward_admin_list'); _rw.round = d.round; _rw.students = d.students; rwRender(); }
  catch (e) { box.innerHTML = `<div class="msg bad">${esc(rwErr(e))}</div><button class="btn btn-o full" onclick="loadRewards()">إعادة المحاولة</button>`; }
}
const rwWins = () => _rw.students.filter(s => s.win), rwCnt = k => rwWins().filter(s => s.status === k).length;
function rwDay() { return ymdLocal(new Date()); }
function rwSentLog(id) { // تاريخ آخر تذكير، على هذا الجهاز فقط
  const key = 'rw_wa_' + (_rw.round && _rw.round.id); let m = {}; try { m = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) {}
  if (id) { m[id] = rwDay(); try { localStorage.setItem(key, JSON.stringify(m)); } catch (e) {} }
  return m;
}
const rwToRemind = () => { const m = rwSentLog(); return rwWins().filter(s => (s.status === 'none' || s.status === 'fix') && s.has_account && s.phone && m[s.id] !== rwDay()); };
function rwRender() {
  const box = document.getElementById('rw-admin'); if (!box) return;
  if (!_rw.round) {
    box.innerHTML = `<div class="rw-box"><h3>ابدأ مكافآت جديدة</h3><label class="lab" for="rw-name">الاسم</label><input type="text" id="rw-name" maxlength="80" placeholder="مثال: اختبارات يناير 2027"><button class="btn btn-g full" onclick="rwStart(this)">التالي: اختيار المتفوقين</button></div>`; return;
  }
  const n = rwWins().length, ok = rwCnt('ok'), rem = rwToRemind().length;
  box.innerHTML = `<div class="hint">${esc(_rw.round.name)} · ${n} متفوقاً</div>
    <div class="row" style="margin-top:8px"><button class="btn btn-o" onclick="rwPickOpen()">اختيار المتفوقين</button><button class="btn btn-g" onclick="rwExportOpen()" ${ok ? '' : 'disabled'}>كشف الإدارة الرئيسية (${ok})</button></div>
    <div class="stats">${[['none', '#8a5508'], ['sent', '#14568f'], ['fix', '#a3262b'], ['ok', '#1d6b3a']].map(([k, c]) => `<button onclick="rwFilter('${k}')" aria-pressed="${_rw.filter === k}"><b style="color:${c}">${rwCnt(k)}</b><span>${RW_ST[k][1]}</span></button>`).join('')}</div>
    <div class="rw-box"><h3>اكتمل ${ok} من ${n}</h3><div class="bar">${[['ok', '#1d6b3a'], ['sent', '#14568f'], ['fix', '#a3262b']].map(([k, c]) => `<i style="width:${n ? rwCnt(k) / n * 100 : 0}%;background:${c}"></i>`).join('')}</div>
      <button class="btn btn-gold full" onclick="rwRemindAll()" ${rem ? '' : 'disabled'}>إرسال الطلب أو التذكير بالواتساب (${rem})</button></div>
    <div class="rw-box"><div class="row"><input type="search" id="rw-q" aria-label="بحث بالاسم" placeholder="بحث باسم الطالب" value="${esc(_rw.q)}" oninput="rwSearch(this.value)" style="flex:1;width:auto"><button class="btn btn-o" style="flex:none" onclick="rwFilter('all')" ${_rw.filter === 'all' ? 'disabled' : ''}>عرض الكل</button></div><div id="rw-rows"></div></div>
    <div class="rw-box"><h3>بعد صرف المكافآت</h3><div class="hint">احذف أرقام الحسابات والشهادات من البرنامج.</div><button class="btn btn-r" style="margin-top:10px" onclick="rwWipeOpen()">حذف البيانات بعد الصرف</button></div>`;
  rwRows();
}
function rwRows() {
  const q = rwNorm(_rw.q), m = rwSentLog(), L = rwWins().filter(s => (_rw.filter === 'all' || s.status === _rw.filter) && rwNorm(s.name).includes(q));
  document.getElementById('rw-rows').innerHTML = L.map(s => {
    const note = !s.has_account ? ' · ولي الأمر بلا حساب' : m[s.id] && (s.status === 'none' || s.status === 'fix') ? ` · أُرسل له ${m[s.id].slice(8)}/${m[s.id].slice(5, 7)}` : '';
    const wa = s.has_account && s.phone;
    const b = s.status === 'none' ? (wa ? `<button class="btn btn-o" onclick="rwRemind('${s.id}')">تذكير</button>` : `<button class="btn btn-o" onclick="rwOpenProxy('${s.id}')">إدخال</button>`)
      : `<button class="btn ${s.status === 'sent' ? 'btn-g' : 'btn-o'}" onclick="rwReviewOpen('${s.id}')">${s.status === 'sent' ? 'مراجعة' : 'عرض'}</button>`;
    return `<div class="li"><div><b>${esc(s.name)}</b><div class="hint">${esc(s.circle)}${note}</div></div><span class="badge ${RW_ST[s.status][0]}">${RW_ST[s.status][1]}</span>${b}</div>`;
  }).join('') || '<div class="hint" style="padding:16px 0">لا يوجد طلاب هنا.</div>';
}
function rwFilter(k) { _rw.filter = _rw.filter === k ? 'all' : k; rwRender(); }
function rwSearch(q) { _rw.q = q; rwRows(); }
function rwStart(btn) {
  const name = v('rw-name').trim(); if (name.length < 2) { showGlobalError('اكتب اسم المكافآت أولاً'); return; }
  return rwBusy(btn, '⏳ لحظة...', async () => { await rwRpc('reward_start', { p_name: name }); await loadRewards(); rwPickOpen(); });
}

// ---------- اختيار المتفوقين ----------
function rwPickOpen() { _rw.sel = new Set(rwWins().map(s => s.id)); rwPickRender(); window.scrollTo(0, 0); }
function rwPickRender() {
  const by = {}; _rw.students.forEach(s => (by[s.circle] = by[s.circle] || []).push(s));
  document.getElementById('rw-admin').innerHTML = `<div class="rw-box"><h3>الأسرع: الصق قائمة الأسماء</h3><div class="hint">سطر لكل طالب، كما وصلتك من الإدارة.</div><textarea id="rw-names" rows="5" aria-label="أسماء المتفوقين" style="margin-top:8px"></textarea><button class="btn btn-o full" onclick="rwPaste()">تحديد هذه الأسماء</button><div id="rw-paste-msg" aria-live="polite"></div></div>
    <div class="rw-box"><h3>أو حدّد من الحلقات</h3>${Object.keys(by).map((c, i) => `<details><summary data-ci="${i}"></summary>${by[c].map(s => { const lock = s.win && s.status !== 'none'; return `<label class="pick"><input type="checkbox" data-sid="${s.id}" ${lock ? 'disabled' : ''} onchange="rwPickSet('${s.id}',this.checked)"><span>${esc(s.name)}</span>${lock ? '<span class="hint">أُرسلت بياناته</span>' : ''}</label>`; }).join('')}</details>`).join('')}</div>
    <div class="rw-save row"><button class="btn btn-g" id="rw-pick-save" onclick="rwPickSave(this)"></button><button class="btn btn-o" onclick="rwPickCancel()">رجوع دون حفظ</button></div>`;
  _rw.circles = Object.entries(by); rwPickSync();
}
function rwPickSync() {
  document.querySelectorAll('#rw-admin [data-sid]').forEach(c => { c.checked = _rw.sel.has(c.dataset.sid); });
  document.querySelectorAll('#rw-admin [data-ci]').forEach(e => { const [c, L] = _rw.circles[e.dataset.ci]; e.textContent = `${c} · ${L.filter(s => _rw.sel.has(s.id)).length} من ${L.length}`; });
  document.getElementById('rw-pick-save').textContent = `حفظ المتفوقين (${_rw.sel.size})`;
}
function rwPickSet(id, on) { _rw.sel[on ? 'add' : 'delete'](id); rwPickSync(); }
// المطابقة بالاسم الكامل فقط. القريب يُعرض ليختاره المدير، لأن الخطأ هنا يذهب بمكافأة إلى غير صاحبها
function rwMatchNames(text, students) {
  const hit = [], miss = [];
  for (const raw of String(text || '').split('\n').map(x => x.replace(/^[\s\d٠-٩.\-–)(ـ]+/, '').trim()).filter(Boolean)) {
    const n = rwNorm(raw), same = students.filter(s => rwNorm(s.name) === n);
    if (same.length === 1) { hit.push(same[0].id); continue; }
    const t = n.split(' '), near = same.length ? same : students.map(s => { const w = rwNorm(s.name).split(' '); return { s, k: w[0] === t[0] ? t.filter(x => w.includes(x)).length : 0 }; }).filter(x => x.k >= 2).sort((a, b) => b.k - a.k).slice(0, 4).map(x => x.s);
    miss.push({ raw, near });
  }
  return { hit, miss };
}
function rwPaste() {
  const { hit, miss } = rwMatchNames(v('rw-names'), _rw.students), box = document.getElementById('rw-paste-msg');
  hit.forEach(id => _rw.sel.add(id)); rwPickSync();
  if (!hit.length && !miss.length) { box.innerHTML = '<div class="msg wait">الصق الأسماء أولاً</div>'; return; }
  box.innerHTML = `<div class="msg ok">تم تحديد ${new Set(hit).size}</div>` + (miss.length ? `<div class="msg bad">${miss.length} لم يطابق اسماً واحداً في البرنامج. اضغط الاسم الصحيح:</div>` + miss.map(m => `<div style="padding:8px 0;border-bottom:1px solid var(--gray)"><b>${esc(m.raw)}</b>${m.near.length ? `<div class="row" style="margin-top:4px">${m.near.map(s => `<button class="btn btn-o" onclick="rwPickNear(this,'${s.id}')">${esc(s.name)} · ${esc(s.circle)}</button>`).join('')}</div>` : '<div class="hint">لا يوجد اسم قريب. ابحث عنه في الحلقات بالأسفل.</div>'}</div>`).join('') : '');
}
function rwPickNear(btn, id) { _rw.sel.add(id); rwPickSync(); btn.parentElement.innerHTML = `<div class="msg ok">✓ ${esc(_rw.students.find(s => s.id === id).name)}</div>`; }
function rwPickSave(btn) {
  const had = new Set(rwWins().map(s => s.id)), add = [..._rw.sel].filter(x => !had.has(x)), rem = [...had].filter(x => !_rw.sel.has(x));
  return rwBusy(btn, '⏳ جارٍ الحفظ...', async () => { if (add.length || rem.length) await rwRpc('reward_set_winners', { p_add: add, p_remove: rem }); _rw.sel = null; _rw.filter = 'all'; await loadRewards(); window.scrollTo(0, 0); });
}
function rwPickCancel() { _rw.sel = null; loadRewards(); }

// ---------- المراجعة ----------
async function rwReviewOpen(id) {
  const s = _rw.students.find(x => x.id === id); if (!s) return;
  rwModal(s.name, `<div class="cols"><div><h3>الشهادة</h3><div id="rw-cert" class="hint">⏳ جارٍ فتح الشهادة...</div></div><div><h3>المكتوب</h3>
    <dl><dt>صاحب الحساب</dt><dd>${esc(s.holder)}</dd><dt>صلته</dt><dd>${esc(rwRelText(s))}</dd><dt>البنك</dt><dd>${esc(rwBank(s.iban) || s.iban.slice(4, 8))}</dd><dt>الآيبان</dt><dd><span class="ltr">${esc(rwFmt(s.iban))}</span></dd></dl>
    ${s.status === 'fix' ? `<div class="msg bad">أُعيد لولي الأمر: ${esc(s.reason)}</div>${s.has_account && s.phone ? `<button class="btn btn-gold full" onclick="rwRemind('${s.id}')">تذكيره بالواتساب</button>` : ''}<button class="btn btn-o full" onclick="rwOpenProxy('${s.id}')">إدخال من الإدارة</button>`
      : `${s.status === 'ok' ? '<div class="msg ok">معتمد وجاهز للكشف</div>' : `<p style="margin-top:12px">قارن الاسم والرقم بالشهادة.</p><button class="btn btn-g full" id="rw-ok" disabled onclick="rwReview(this,'${s.id}',true)">مطابق، اعتماد</button>`}
      <span class="lab">${s.status === 'ok' ? 'اكتشفت خطأ؟ أعده' : 'أو أعده'} لولي الأمر بسبب:</span><div class="row">${RW_REASONS.map((r, i) => `<button class="btn btn-o" style="border-color:#a3262b;color:#a3262b" onclick="rwReview(this,'${s.id}',false,${i})">${r}</button>`).join('')}</div>`}</div></div>`);
  const { data, error } = await sb.storage.from(RW_BUCKET).createSignedUrl(s.cert, 300), box = document.getElementById('rw-cert'); if (!box) return;
  if (error || !data) { box.innerHTML = `<div class="msg bad">تعذر فتح الشهادة</div><button class="btn btn-o full" onclick="rwReviewOpen('${s.id}')">إعادة المحاولة</button>`; return; }
  const u = esc(data.signedUrl), ready = () => { const b = document.getElementById('rw-ok'); if (b) b.disabled = false; }; // لا اعتماد قبل ظهور الشهادة
  if (/\.pdf$/.test(s.cert)) { box.innerHTML = `<a class="btn btn-o" style="display:inline-block;text-decoration:none" target="_blank" rel="noopener" href="${u}">📄 فتح الشهادة (PDF)</a>`; box.firstChild.addEventListener('click', ready); }
  else { box.innerHTML = `<a target="_blank" rel="noopener" href="${u}"><img class="cert" alt="شهادة الآيبان"></a><div class="hint">اضغط الصورة لتكبيرها</div>`; const im = box.querySelector('img'); im.onload = ready; im.onerror = () => { box.innerHTML = '<div class="msg bad">تعذر عرض الشهادة</div>'; }; im.src = data.signedUrl; }
}
function rwRelText(s) { return s.relation === 'other' ? s.relation_other : RW_REL[s.relation]; }
function rwReview(btn, id, ok, i) {
  const s = _rw.students.find(x => x.id === id);
  return rwBusy(btn, '⏳ لحظة...', async () => { try { await rwRpc('reward_review', { p_student: id, p_ok: ok, p_reason: ok ? null : RW_REASONS[i], p_seen: s.at }); } finally { rwCloseModal(); await loadRewards(); } });
}

// ---------- الواتساب ----------
function rwWaText(s) {
  return s.status === 'fix' ? `السلام عليكم ورحمة الله وبركاته\nولي أمر الطالب ${s.name}\n\nبيانات الآيبان تحتاج تصحيحاً: ${s.reason}.\nافتح برنامج تراث واضغط «تصحيح البيانات»:\n${APP_WEB_URL}\n\nمركز التراث لتحفيظ القرآن الكريم`
    : `السلام عليكم ورحمة الله وبركاته\nمبروك! ${s.name} من المتفوقين 🏆\n\nلصرف مكافأته، افتح برنامج تراث واضغط «إدخال رقم الآيبان»:\n${APP_WEB_URL}\n\nفضلاً لا ترسل رقم الآيبان في الواتساب.\nمركز التراث لتحفيظ القرآن الكريم`;
}
function rwRemindAll() { _rw.wa = { L: rwToRemind(), i: 0 }; rwWaShow(); }
function rwRemind(id) { _rw.wa = { L: _rw.students.filter(s => s.id === id), i: 0 }; rwWaShow(); }
function rwWaShow() {
  const w = _rw.wa, s = w.L[w.i]; if (!s) { rwCloseModal(); rwRender(); return; }
  rwModal('رسالة واتساب', `<div class="hint">${w.i + 1} من ${w.L.length} · ${esc(s.name)}</div><div class="wa" style="margin-top:8px">${esc(rwWaText(s))}</div>
    <button class="btn btn-g full" onclick="rwWaSend()">فتح الواتساب${w.i + 1 < w.L.length ? ' ثم التالي' : ''}</button>${w.i + 1 < w.L.length ? '<button class="btn btn-o full" onclick="rwWaSkip()">تخطي</button>' : ''}
    ${w.L.length === 1 && s.status === 'none' ? `<button class="btn btn-o full" onclick="rwOpenProxy('${s.id}')">إدخال من الإدارة بدلاً منه</button>` : ''}`);
}
function rwWaSend() { const w = _rw.wa, s = w.L[w.i]; window.open(`https://wa.me/${waNum(s.phone)}?text=${encodeURIComponent(rwWaText(s))}`, '_blank'); rwSentLog(s.id); w.i++; rwWaShow(); }
function rwWaSkip() { _rw.wa.i++; rwWaShow(); }

// ---------- الكشف ----------
const RW_HEAD = ['م', 'اسم الطالب', 'الحلقة', 'اسم صاحب الحساب', 'صلته بالطالب', 'البنك', 'رقم الآيبان', 'ملف الشهادة'];
const rwOkList = () => rwWins().filter(s => s.status === 'ok');
function rwCertName(s, i) { return `${String(i + 1).padStart(2, '0')}-${s.name.replace(/[\\/:*?"<>|]/g, '')}.${/\.pdf$/.test(s.cert) ? 'pdf' : 'jpg'}`; }
function rwSheetRows() { return rwOkList().map((s, i) => [i + 1, s.name, s.circle, s.holder, rwRelText(s), rwBank(s.iban) || s.iban.slice(4, 8), s.iban, rwCertName(s, i)]); }
function rwExportOpen() {
  const n = rwOkList().length, all = rwWins().length;
  rwModal('كشف الإدارة الرئيسية', `${n < all ? `<div class="msg wait">الكشف للمعتمدين فقط: ${n} من ${all}</div>` : `<div class="msg ok">اكتمل الجميع: ${n}</div>`}
    <button class="btn btn-g full" onclick="rwExcel()">1. تنزيل كشف Excel</button><button class="btn btn-g full" onclick="rwCerts(this)">2. تنزيل الشهادات في ملف واحد</button>
    <div class="hint" style="margin-top:10px">رقم كل شهادة هو رقم الطالب نفسه في الكشف. الملفان فيهما بيانات بنكية، فاحذفهما من جهازك بعد إرسالهما.</div>`);
}
function rwExcel() { rwDownload(new Blob([rwXlsx(_rw.round.name, RW_HEAD, rwSheetRows())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `كشف-مكافآت-المتفوقين-${rwDay()}.xlsx`); }
function rwCerts(btn) {
  return rwBusy(btn, '⏳ جارٍ التجهيز...', async say => {
    const L = rwOkList(), files = [];
    for (let i = 0; i < L.length; i++) {
      say(`⏳ ${i + 1} من ${L.length}`);
      const { data, error } = await sb.storage.from(RW_BUCKET).download(L[i].cert); if (error || !data) throw new Error('تعذر تنزيل شهادة ' + L[i].name + '. حاول مرة أخرى');
      files.push([rwCertName(L[i], i), new Uint8Array(await data.arrayBuffer())]);
    }
    rwDownload(new Blob([rwZip(files)], { type: 'application/zip' }), `شهادات-الآيبان-${rwDay()}.zip`);
  });
}
// ملف ZIP بلا ضغط (الصور مضغوطة أصلاً)، ويكفي لإنشاء Excel دون مكتبة خارجية
function rwZip(files) {
  const T = rwZip.t || (rwZip.t = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }));
  const enc = new TextEncoder(), parts = [], dir = [], d = new Date(); let off = 0;
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  for (const [name, body] of files) {
    const data = typeof body === 'string' ? enc.encode(body) : body, nm = enc.encode(name); let c = ~0;
    for (let i = 0; i < data.length; i++) c = T[(c ^ data[i]) & 255] ^ (c >>> 8);
    c = ~c >>> 0;
    const h = new DataView(new ArrayBuffer(26)); // الحقول المشتركة بين الترويسة المحلية والفهرس
    [[0, 20], [2, 0x800], [4, 0], [6, time], [8, date]].forEach(([p, x]) => h.setUint16(p, x, true)); h.setUint32(10, c, true); h.setUint32(14, data.length, true); h.setUint32(18, data.length, true); h.setUint16(22, nm.length, true);
    const com = new Uint8Array(h.buffer);
    parts.push(new Uint8Array([80, 75, 3, 4]), com, nm, data);
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, off, true);
    dir.push(new Uint8Array([80, 75, 1, 2, 20, 0]), com, new Uint8Array(tail.buffer), nm); off += 30 + nm.length + data.length;
  }
  const dl = dir.reduce((n, x) => n + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dl, true); e.setUint32(16, off, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(off + dl + 22); let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}
function rwXlsx(title, head, rows) {
  const X = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), col = i => String.fromCharCode(65 + i);
  const cell = (x, r, i, st) => typeof x === 'number' ? `<c r="${col(i)}${r}" s="${st}"><v>${x}</v></c>` : `<c r="${col(i)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${X(x)}</t></is></c>`;
  const row = (L, r, st) => `<row r="${r}">${L.map((x, i) => cell(x, r, i, st)).join('')}</row>`, H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/', S = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const w = [5, 30, 24, 30, 14, 24, 36, 34];
  return rwZip([
    ['[Content_Types].xml', `${H}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${S}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${S}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${S}styles+xml"/></Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="الكشف" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${H}<styleSheet xmlns="${M}"><fonts count="3"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1A5230"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="49" xfId="0" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="0" xfId="0" fontId="2" fillId="0" borderId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${H}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${row(['مكافآت المتفوقين — ' + title], 1, 3)}${row(head, 2, 1)}${rows.map((r, i) => row(r, i + 3, 2)).join('')}</sheetData><mergeCells count="1"><mergeCell ref="A1:H1"/></mergeCells><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`]
  ]);
}

// ---------- الحذف بعد الصرف ----------
function rwWipeOpen() {
  const left = rwWins().length - rwCnt('ok');
  rwModal('حذف البيانات بعد الصرف', `<div>تُحذف أرقام الآيبان والشهادات كلها من البرنامج نهائياً، وتُغلق «${esc(_rw.round.name)}».</div>${left ? `<div class="msg bad">تنبيه: ${left} لم تُعتمد بياناتهم بعد.</div>` : ''}<div class="msg wait">نزّل الكشف والشهادات قبل الحذف.</div>
    <label class="lab" for="rw-del">اكتب كلمة «حذف» للتأكيد</label><input type="text" id="rw-del" autocomplete="off"><button class="btn btn-r full" onclick="rwWipe(this)">احذف نهائياً</button><button class="btn btn-o full" onclick="rwCloseModal()">إلغاء</button>`);
}
function rwWipe(btn) {
  if (v('rw-del').trim() !== 'حذف') { showGlobalError('اكتب كلمة «حذف» للتأكيد'); return; }
  return rwBusy(btn, '⏳ جارٍ الحذف...', async () => {
    const st = sb.storage.from(RW_BUCKET), ls = async p => { const { data, error } = await st.list(p, { limit: 1000 }); if (error) throw error; return data || []; };
    for (const dir of await ls('')) {
      const names = (await ls(dir.name)).map(f => dir.name + '/' + f.name);
      if (names.length) { const { error } = await st.remove(names); if (error) throw error; }
    }
    await rwRpc('reward_close'); // ترفض إن بقيت شهادة واحدة
    _rw.students = []; _rw.filter = 'all'; rwCloseModal(); await loadRewards();
  });
}
