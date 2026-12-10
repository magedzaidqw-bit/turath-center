// ===================== القيمة الأسبوعية =====================
async function getCurrentWeeklyValue() {
  const { data } = await sb.from('weekly_values').select('*').lte('week_start', ymdLocal(new Date())).order('week_start', { ascending: false }).order('created_at', { ascending: false }).limit(1);
  return data && data[0] ? data[0] : null;
}
// لون هادئ يتبدل كل أسبوع (يبدأ الأحد) حتى لا تُألف البطاقة
const WV_COLORS = [['#0a1e12','#1a5230'],['#0b2236','#1d5578'],['#22123a','#4b3278'],['#33101c','#7a2b45'],['#2e1a0c','#734a26'],['#142227','#3a5b66']];
const wvWeek = ymd => Math.floor((Date.parse(ymd + 'T00:00:00Z') - Date.parse('2026-01-04T00:00:00Z')) / 6048e5);
function weeklyValueCardHtml(w, big) {
  if (!w) return `<div style="background:white;border-radius:18px;padding:22px;text-align:center;color:var(--mid);box-shadow:var(--shadow-sm)"><div style="font-size:32px;opacity:.4">🌟</div><div style="font-size:13px;margin-top:6px">لم تُحدَّد قيمة هذا الأسبوع بعد</div></div>`;
  const d = new Date(w.week_start + 'T00:00:00').toLocaleDateString('ar-KW', { day: 'numeric', month: 'long', year: 'numeric' });
  const today = ymdLocal(new Date()), [c1, c2] = WV_COLORS[((wvWeek(today) % 6) + 6) % 6];
  const fresh = (Date.parse(today) - Date.parse(w.week_start)) / 864e5 < 3;
  return `<div style="background:linear-gradient(135deg,${c1},${c2});border-radius:20px;padding:${big?'24px':'16px 18px'};color:white;margin-bottom:14px;position:relative;overflow:hidden;box-shadow:var(--shadow-sm)">
    <div style="position:absolute;top:-25px;left:-25px;width:110px;height:110px;border-radius:50%;background:rgba(168,150,85,0.10)"></div>
    <div style="position:relative">
      <div style="font-size:12px;color:var(--gold3);opacity:.9;margin-bottom:6px">🌟 القيمة التربوية لهذا الأسبوع${fresh ? ' <span style="background:#d4a017;color:#1a1200;border-radius:20px;padding:1px 10px;font-weight:800;margin-right:6px">جديد</span>' : ''}</div>
      <div style="font-family:'Amiri',serif;font-size:${big?'30px':'22px'};font-weight:700;color:var(--gold3);margin-bottom:8px">${escapeHtml(w.title)}</div>
      <div style="font-size:${big?'15px':'13px'};line-height:2;white-space:pre-wrap;opacity:.95">${escapeHtml(w.body)}</div>
      <div style="font-size:11px;opacity:.55;margin-top:10px">منذ ${d}</div>
    </div></div>`;
}
async function renderWeeklyStrip(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  try {
    const w = await getCurrentWeeklyValue();
    el.innerHTML = w ? weeklyValueCardHtml(w, false) : '';
  } catch (e) { el.innerHTML = ''; }
}
async function loadWeeklyValue() {
  const cur = document.getElementById('wv-current'), ed = document.getElementById('wv-editor'), hi = document.getElementById('wv-history');
  cur.innerHTML = '<div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div>';
  const { data: all } = await sb.from('weekly_values').select('*').order('week_start', { ascending: false }).order('created_at', { ascending: false }).limit(80);
  const todayK = ymdLocal(new Date());
  const list = (all || []).filter(x => x.week_start <= todayK);
  const upcoming = (all || []).filter(x => x.week_start > todayK).sort((a, b) => a.week_start.localeCompare(b.week_start));
  const w = list && list[0];
  window._wvCurrent = w || null;
  cur.innerHTML = weeklyValueCardHtml(w, true);
  const canEdit = ['admin','supervisor'].includes(CP.role);
  if (canEdit && w) cur.innerHTML += `<div style="margin:-6px 0 14px"><button class="btn btn-o btn-sm" onclick="shareWeeklyValueWA()">📱 إرسال القيمة لمجموعة المحفظين</button></div>`;
  ed.innerHTML = canEdit ? `<div class="card" style="margin-bottom:14px"><div class="ch"><h3>✍️ تحديد قيمة جديدة للأسبوع</h3></div><div class="cb">
      <div class="fg"><label>القيمة</label><input type="text" id="wv-title" maxlength="120" placeholder="مثال: الصدق"></div>
      <div class="fg"><label>تاريخ ظهورها (اتركه اليوم لتظهر فورًا، أو اختر تاريخًا قادمًا لتظهر تلقائيًا فيه)</label><input type="date" id="wv-date" value="${todayK}"></div>
      <div class="fg"><label>شرح مختصر وما ينبغي أن يهتم به المحفظ ويطبّقه مع الطلاب</label><textarea id="wv-body" rows="5" maxlength="1200" placeholder="اكتب نقاطاً مختصرة..."></textarea></div>
      <button class="btn btn-g" onclick="saveWeeklyValue()">📌 نشر القيمة للجميع</button>
      <div class="note" style="font-size:12px;color:var(--mid);margin-top:8px">تظهر لجميع المحفظين والطلاب وأولياء الأمور في تاريخ ظهورها، وتبقى حتى تظهر القيمة التي بعدها.</div>
    </div></div>` : '';
  const upHtml = canEdit && upcoming.length ? `<div class="card" style="margin-bottom:14px"><div class="ch"><h3>🗓️ القيم المجدولة (تظهر تلقائيًا في موعدها) — ${upcoming.length}</h3></div><div class="cb">` + upcoming.map(x => `
      <details style="padding:8px 0;border-bottom:1px solid #e5e0d0"><summary style="cursor:pointer;display:flex;gap:10px;justify-content:space-between;align-items:center"><span><strong style="color:var(--gd)">${escapeHtml(x.title)}</strong> <span style="font-size:11px;color:var(--mid)">— تظهر ${x.week_start}</span></span><button class="btn btn-r btn-sm" onclick="event.preventDefault();delWeeklyValue('${x.id}')">حذف</button></summary>
      <div style="font-size:12px;color:var(--mid);line-height:1.9;white-space:pre-wrap;margin-top:6px">${escapeHtml(x.body)}</div></details>`).join('') + `</div></div>` : '';
  hi.innerHTML = upHtml + (list && list.length > 1 ? `<div class="card"><div class="ch"><h3>📚 القيم السابقة</h3></div><div class="cb">` + list.slice(1).map(x => `
      <div style="padding:10px 0;border-bottom:1px solid #e5e0d0;display:flex;gap:10px;align-items:flex-start;justify-content:space-between">
        <div><strong style="color:var(--gd)">${escapeHtml(x.title)}</strong><div style="font-size:12px;color:var(--mid);line-height:1.8;white-space:pre-wrap">${escapeHtml(x.body)}</div><div style="font-size:11px;color:#e5e0d0">${x.week_start}</div></div>
        ${canEdit ? `<button class="btn btn-r btn-sm" onclick="delWeeklyValue('${x.id}')">حذف</button>` : ''}
      </div>`).join('') + `</div></div>` : '');
}
function shareWeeklyValueWA() {
  const w = window._wvCurrent; if (!w) return;
  const msg = `السلام عليكم ورحمة الله وبركاته 🌿\n\n🌟 القيمة التربوية لهذه الفترة\n*${w.title}*\n\n${w.body}\n\nنرجو من الإخوة المحفظين تخصيص 5 دقائق من كل حلقة لهذه القيمة، وتقييم المشرف يشمل التفاعل معها.\nجزاكم الله خيرًا 🌹\nإدارة مركز التراث`;
  window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
}
async function saveWeeklyValue() {
  const title = (document.getElementById('wv-title').value || '').trim();
  const body = (document.getElementById('wv-body').value || '').trim();
  if (!title || !body) { alert('اكتب القيمة وشرحها'); return; }
  const wkDate = document.getElementById('wv-date')?.value || ymdLocal(new Date());
  const { error } = await sb.from('weekly_values').insert({ title, body, week_start: wkDate });
  if (error) { alert('تعذر الحفظ: ' + error.message); return; }
  loadWeeklyValue();
}
async function delWeeklyValue(id) {
  if (!confirm('حذف هذه القيمة؟')) return;
  await sb.from('weekly_values').delete().eq('id', id);
  loadWeeklyValue();
}

let editingStudentId = null;
async function editStudent(id) {
  const s = (window._studentsCache||[]).find(x=>x.id===id);
  if (!s) return;
  editingStudentId = id;
  document.getElementById('s-name').value = s.full_name || '';
  document.getElementById('s-civilid').value = s.civil_id || '';
  document.getElementById('s-birth').value = s.birth_date || '';
  document.getElementById('s-parent-name').value = s.parent_name || '';
  document.getElementById('s-parent-phone').value = s.parent_phone || '';
  document.getElementById('s-parent-civilid').value = s.parent_civil_id || '';
  document.getElementById('s-parent-pass').value = '';
  const relEl = document.getElementById('s-parent-relation');
  if (relEl && s.parent_relation) relEl.value = s.parent_relation;
  const areaEl = document.getElementById('s-area');
  if (areaEl) areaEl.value = s.area || '';
  document.querySelector('#m-student .mh h3').textContent = 'تعديل بيانات الطالب';
  document.querySelector('#m-student .btn-pri').textContent = 'حفظ التعديل';

  // مهم: ننتظر تحميل واختيار الحلقة الصحيحة قبل فتح النافذة، لتفادي أي احتمال
  // لحفظ الطالب بدون حلقة (circle_id فارغ) إذا كانت الشبكة بطيئة أو المستخدم سريعًا في الحفظ
  if (CP.role === 'teacher') {
    const { data } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id).order('name');
    const sel = document.getElementById('s-circle');
    if (sel) {
      sel.innerHTML = '<option value="">اختر الحلقة</option>' + (data?.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')||'');
      sel.value = s.circle_id || '';
      // تحذير احترازي: إن لم تُطابق قيمة الحلقة أي خيار متاح للمحفظ (حالة نادرة وغير متوقعة)
      if (s.circle_id && sel.value !== s.circle_id) {
        showGlobalError('⚠️ تنبيه: حلقة هذا الطالب الحالية غير ظاهرة في قائمتك. يرجى اختيار الحلقة الصحيحة يدويًا قبل الحفظ لتفادي إزالته من حلقته.');
      }
    }
  } else {
    await populateSel('s-circle','circles');
    document.getElementById('s-circle').value = s.circle_id || '';
  }

  document.getElementById('s-parent-reset').style.display = (CP.role === 'admin' && s.parent_id) ? '' : 'none';
  syncParentPassField();
  openM('m-student');
}
// خانة كلمة المرور تنفع عند إنشاء حساب جديد فقط، فنخفيها إن كان الطالب مربوطاً ولم يتغير الرقم
function syncParentPassField() {
  const s = editingStudentId ? (window._studentsCache||[]).find(x => x.id === editingStudentId) : null;
  const linked = !!s?.parent_id && normParentPhone(s.parent_phone) === normParentPhone(v('s-parent-phone'));
  if (linked) document.getElementById('s-parent-pass').value = '';
  document.getElementById('s-parent-pass-wrap').style.display = linked ? 'none' : '';
}

// للمدير: ولي أمر نسي كلمة مروره. تعود إلى Tr + الرقم، ويُلزم بتغييرها عند دخوله
async function resetParentPass() {
  const s = (window._studentsCache||[]).find(x => x.id === editingStudentId);
  if (CP.role !== 'admin' || !s?.parent_id) return;
  const phone = normParentPhone(s.parent_phone);
  if (phone.length !== 8) { alert('⚠️ رقم جوال ولي الأمر المحفوظ غير صالح'); return; }
  if (!confirm(`إعادة كلمة مرور ولي أمر «${s.full_name}» إلى: ${PARENT_PREFIX} + رقم الجوال ${phone}؟\nينطبق ذلك على كل أبنائه المرتبطين بالحساب.`)) return;
  const btn = document.getElementById('s-parent-reset'); btn.disabled = true;
  try {
    const { data, error } = await sb.functions.invoke('admin-reset-password', { body: { user_id: s.parent_id, new_password: PARENT_PREFIX + phone } });
    let msg = data?.error || error?.message || '';
    if (error) { try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch (e) {} }
    if (msg) alert('❌ لم تتم الإعادة: ' + (/weak|easy to guess/i.test(msg) ? 'النظام يرفض هذه الكلمة لأنها سهلة التخمين' : msg));
    else alert(`✅ تمت الإعادة. يدخل ولي الأمر برقم الجوال ${phone}، ثم يختار كلمة جديدة.`);
  } catch (e) { alert('❌ خطأ في الاتصال'); }
  btn.disabled = false;
}
function resetStudentForm() {
  editingStudentId = null;
  document.querySelector('#m-student .mh h3').textContent = 'إضافة طالب';
  document.querySelector('#m-student .btn-pri').textContent = 'حفظ';
  document.getElementById('s-name').value = '';
  document.getElementById('s-civilid').value = '';
  document.getElementById('s-birth').value = '';
  document.getElementById('s-parent-phone').value = '';
  document.getElementById('s-parent-pass').value = '';
  document.getElementById('s-parent-reset').style.display = 'none';
  ['s-parent-name','s-parent-civilid','s-area','s-parent-relation'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
  syncParentPassField();
  openM('m-student');
}
// ===== حساب ولي الأمر =====
async function ensureParentAccount(phone, pass, name, studentName) {
  return await createAccount({ role: 'parent', phone, password: pass || '', full_name: name || ('ولي أمر ' + studentName) });
}

// ===== إنشاء حسابات أولياء الأمور دفعة واحدة (للمدير) =====
function normParentPhone(raw) {
  let p = String(raw || '').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
  if (p.startsWith('00965')) p = p.slice(5); else if (p.startsWith('965') && p.length === 11) p = p.slice(3);
  return p;
}
async function bulkCreateParentAccounts() {
  if (CP.role !== 'admin') return;
  const btn = document.getElementById('btn-bulk-parents');
  const { data: studs, error } = await sb.from('students').select('id,full_name,parent_phone,parent_id').is('parent_id', null).not('parent_phone', 'is', null).neq('parent_phone', '');
  if (error) { alert('تعذر جلب الطلاب: ' + error.message); return; }
  const valid = [], bad = [];
  studs.forEach(s => { const p = normParentPhone(s.parent_phone); (p.length === 8 ? valid : bad).push({ ...s, phone: p }); });
  const phones = new Set(valid.map(s => s.phone));
  if (!valid.length && !bad.length) { alert('✅ كل الطلاب الذين لديهم رقم ولي أمر مرتبطون بحسابات.'); return; }
  if (!confirm(`سيتم إنشاء/ربط حسابات لـ ${valid.length} طالب (${phones.size} رقم مختلف).\nكلمة المرور الافتراضية: ${PARENT_PREFIX} + الرقم، ويستطيع ولي الأمر الدخول بالرقم فقط.\n` + (bad.length ? `\n⚠️ ${bad.length} طالب أرقامهم غير صالحة وسيظهرون في تقرير لتصحيحهم يدوياً.\n` : '') + '\nمتابعة؟')) return;
  const cache = {}, okList = [], failList = []; let rateStop = false;
  if (btn) btn.disabled = true;
  let i = 0;
  for (const s of valid) {
    i++;
    if (btn) btn.textContent = `⏳ ${i} / ${valid.length}`;
    try {
      if (!cache[s.phone]) cache[s.phone] = await ensureParentAccount(s.phone, '', '', s.full_name);
      const r = cache[s.phone];
      if (r && r.id) {
        const upd = { parent_id: r.id }; if (s.parent_phone !== s.phone) upd.parent_phone = s.phone;
        const { error: ue } = await sb.from('students').update(upd).eq('id', s.id);
        if (ue) failList.push({ s, why: ue.message }); else okList.push(s);
      } else if (r && r.rateLimited) { delete cache[s.phone]; rateStop = true; break; }
      else failList.push({ s, why: (r && r.error) || 'فشل غير معروف' });
    } catch (e) { failList.push({ s, why: e.message || String(e) }); }
    await new Promise(r => setTimeout(r, 250));
  }
  if (btn) { btn.disabled = false; btn.textContent = '👨‍👦 إنشاء حسابات أولياء الأمور'; }
  let rep = `✅ تم ربط ${okList.length} طالب\n`;
  if (rateStop) rep += `\n⏸️ توقفت العملية لأن النظام بلغ الحد المؤقت للطلبات. بقي عدد من الطلاب بلا حساب. انتظر 10 دقائق ثم اضغط الزر مرة أخرى، وسيكمل من حيث توقف.\n`;
  if (failList.length) rep += `\n❌ فشل ${failList.length}:\n` + failList.map(f => `• ${f.s.full_name} (${f.s.phone}) — ${f.why}`).join('\n') + '\n';
  if (bad.length) rep += `\n⚠️ أرقام غير صالحة (${bad.length}) — صحّحها من بطاقة الطالب:\n` + bad.map(s => `• ${s.full_name} — «${s.parent_phone}»`).join('\n');
  window._bulkReport = rep;
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML = '<div style="background:#fff;border-radius:12px;max-width:560px;width:100%;max-height:85vh;display:flex;flex-direction:column;padding:16px;direction:rtl"><h3 style="margin:0 0 10px;font-family:Cairo,sans-serif">تقرير إنشاء الحسابات</h3><textarea readonly style="flex:1;min-height:260px;font-family:Cairo,sans-serif;font-size:13px;padding:8px;border:1px solid #ccc;border-radius:8px;direction:rtl"></textarea><div style="margin-top:10px;display:flex;gap:8px"><button class="btn btn-g" id="bulk-copy">📋 نسخ</button><button class="btn btn-o" id="bulk-close">إغلاق</button></div></div>';
  document.body.appendChild(ov);
  ov.querySelector('textarea').value = rep;
  ov.querySelector('#bulk-copy').onclick = () => { navigator.clipboard?.writeText(rep); };
  ov.querySelector('#bulk-close').onclick = () => { ov.remove(); loadStudents(); };
}

let savingStudent = false;
async function saveStudent() {
  // منع الضغط المكرر على «حفظ» حتى لا يُضاف الطالب مرتين
  if (savingStudent) return;
  savingStudent = true;
  const btn = document.querySelector('#m-student .btn-pri'); if (btn) btn.disabled = true;
  try { await doSaveStudent(); }
  catch (e) { alert('❌ تعذر الحفظ: تحقق من الاتصال وحاول مرة أخرى'); console.error(e); }
  finally { savingStudent = false; if (btn) btn.disabled = false; }
}
async function doSaveStudent() {
  let circle=v('s-circle'); const name=v('s-name'), civilId=v('s-civilid'), birth=v('s-birth');
  // توحيد رقم ولي الأمر إلى 8 أرقام (يزيل +965 والمسافات)، لأن حساب الدخول يُبنى منه
  let parentPhone=v('s-parent-phone').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g,'');
  if (parentPhone.startsWith('00965')) parentPhone = parentPhone.slice(5); else if (parentPhone.startsWith('965') && parentPhone.length === 11) parentPhone = parentPhone.slice(3);
  const parentPass=v('s-parent-pass');
  if (parentPhone && parentPhone.length !== 8) { alert('⚠️ رقم جوال ولي الأمر يجب أن يكون 8 أرقام (مثال: 97930088)'); return; }
  const parentName=v('s-parent-name'), parentCivilId=v('s-parent-civilid'), parentRelation=v('s-parent-relation');
  const schoolLevel=v('s-school-level'), schoolType=v('s-school-type'), area=v('s-area');
  const currentLevel=v('s-current-level');
  if (!name) { alert('أدخل اسم الطالب'); return; }

  if (editingStudentId) {
    // حماية إضافية: نمنع الحفظ إذا صارت الحلقة فارغة بالخطأ أثناء تعديل طالب كان له حلقة أصلاً
    const currentStudent = (window._studentsCache||[]).find(x=>x.id===editingStudentId);
    // إن كانت خانة الحلقة فارغة نأخذ الحلقة الحالية من القاعدة مباشرة حتى لا تُمسح بالخطأ
    if (!circle) {
      const { data: cur } = await sb.from('students').select('circle_id').eq('id', editingStudentId).single();
      if (cur && cur.circle_id) { circle = cur.circle_id; }
    }
    if (currentStudent && currentStudent.circle_id && !circle) {
      const confirmClear = confirm('⚠️ لم يتم تحديد أي حلقة لهذا الطالب! سيؤدي المتابعة إلى إزالته من حلقته الحالية بالكامل.\n\nهل تريد إزالة الطالب من حلقته فعلًا؟ (اضغط "إلغاء" ثم اختر الحلقة الصحيحة إذا كان هذا غير مقصود)');
      if (!confirmClear) return;
    }
    const updates = { 
      full_name:name, circle_id: circle||null, civil_id: civilId, birth_date: birth||null, birth_year: birth ? parseInt(birth.slice(0,4)) : null,
      school_level: schoolLevel||null, school_type: schoolType||null, area: area||null,
      current_level: currentLevel||null, parent_name: parentName||null,
      parent_civil_id: parentCivilId||null, parent_relation: parentRelation||null,
      parent_phone: parentPhone||null
    };

    // ربط ولي الأمر: فقط إذا تغيّر الرقم أو لم يكن مرتبطاً (ولا نمسّ جلسة المستخدم الحالي)
    let parentWarn = '';
    const phoneChanged = !currentStudent || (currentStudent.parent_phone || '') !== (parentPhone || '');
    if (parentPhone && (phoneChanged || !currentStudent.parent_id)) {
      const r = await ensureParentAccount(parentPhone, parentPass, parentName, name);
      if (r.id) updates.parent_id = r.id; else if (r.error) parentWarn = '\n\n⚠️ ' + r.error;
    } else if (!parentPhone && currentStudent && currentStudent.parent_id) {
      updates.parent_id = null;
    }

    const { error: upErr } = await sb.from('students').update(updates).eq('id', editingStudentId);
    if (upErr) { alert('❌ لم تُحفظ التعديلات: ' + (upErr.message || 'خطأ غير معروف')); return; }
    editingStudentId = null;
    document.querySelector('#m-student .mh h3').textContent = 'إضافة طالب';
    document.querySelector('#m-student .btn-pri').textContent = 'حفظ';
    closeM('m-student');
    alert((updates.parent_id ? '✅ تم تحديث بيانات الطالب وربطه بولي الأمر' : '✅ تم تحديث بيانات الطالب') + parentWarn);
    loadStudents();
    return;
  }

  let targetCircle = circle;
  if (CP.role === 'teacher' && !targetCircle) {
    // .single() كان يفشل إذا كان للمحفظ أكثر من حلقة، فيُحفظ الطالب بلا حلقة ويُرفض من الصلاحيات
    const { data: myCircles } = await sb.from('circles').select('id').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
    if (myCircles && myCircles.length === 1) targetCircle = myCircles[0].id;
  }
  if (CP.role === 'teacher' && !targetCircle) {
    alert('⚠️ اختر الحلقة التي سيُضاف إليها الطالب أولاً');
    return;
  }

  // حد الحلقة: 15 طالبًا افتراضيًا، ويمكن رفعه لحلقة معينة من عمود max_students (الفحص النهائي في قاعدة البيانات، وهذا لإظهار رسالة واضحة قبل إنشاء حساب ولي الأمر)
  if (targetCircle) {
    const [{ count: _cn }, { data: _cr }] = await Promise.all([
      sb.from('students').select('id', { count: 'exact', head: true }).eq('circle_id', targetCircle),
      sb.from('circles').select('max_students').eq('id', targetCircle).maybeSingle()
    ]);
    const _mx = (_cr && _cr.max_students) || 15;
    if ((_cn || 0) >= _mx) { alert('⛔ هذه الحلقة مكتملة (' + _cn + ' طالبًا). الحد الأقصى ' + _mx + ' طالبًا في هذه الحلقة، اختر حلقة أخرى.'); return; }
  }

  let parentId = null, parentWarn = '';
  if (parentPhone) {
    const r = await ensureParentAccount(parentPhone, parentPass, parentName, name);
    if (r.id) parentId = r.id; else if (r.error) parentWarn = '\n\n⚠️ ' + r.error;
  }

  const { error: insErr } = await sb.from('students').insert({
    full_name:name, circle_id: targetCircle||null, civil_id: civilId, birth_date: birth||null, birth_year: birth ? parseInt(birth.slice(0,4)) : null,
    parent_id: parentId,
    school_level: schoolLevel||null, school_type: schoolType||null, area: area||null,
    current_level: currentLevel||null, parent_name: parentName||null,
    parent_civil_id: parentCivilId||null, parent_relation: parentRelation||null,
    parent_phone: parentPhone||null
  });
  if (insErr) {
    alert('❌ لم يُحفظ الطالب: ' + (insErr.message || 'خطأ غير معروف'));
    return;
  }
  closeM('m-student');
  alert((parentId ? '✅ تم حفظ الطالب وربطه بحساب ولي الأمر.' : '✅ تم حفظ الطالب.') + parentWarn);
  loadStudents();
}
async function delStudent(id) {
  if (!confirm('حذف هذا الطالب؟ سيتم حذف جميع سجلاته (الحفظ، المراجعة، الحضور، السلوك، النقاط، الإجازات) نهائيًا. لا يمكن التراجع عن هذا الإجراء.')) return;
  try {
    // دالة في القاعدة تحذف الطالب وسجلاته في عملية واحدة
    const { error } = await sb.rpc('delete_student', { p_student: id });
    if (error) throw error;
    alert('✅ تم حذف الطالب وجميع سجلاته بنجاح.');
    loadStudents();
  } catch (e) {
    showGlobalError('تعذر حذف الطالب: ' + (e.message || 'خطأ غير معروف'));
  }
}

