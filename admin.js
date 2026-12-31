// ===================== DASHBOARD =====================
async function loadDash() {
  try {
  const [t,s,c,a,mRes] = await Promise.all([
    sb.from('profiles').select('id',{count:'exact'}).eq('role','teacher'),
    sb.from('students').select('id',{count:'exact'}),
    sb.from('circles').select('id',{count:'exact'}),
    sb.from('attendance').select('id',{count:'exact'}).eq('date',today()).eq('status','present'),
    sb.from('memorization_log').select('date,surah_from,surah_to,mastery,students(full_name)').order('created_at',{ascending:false}).limit(10)
  ]);
  document.getElementById('st1').textContent = t.count||0;
  document.getElementById('st2').textContent = s.count||0;
  document.getElementById('st3').textContent = c.count||0;
  document.getElementById('st4').textContent = a.count||0;
  const b = document.getElementById('dash-memo');
  const m = mRes.data;
  b.innerHTML = m?.length ? m.map(r=>`<tr><td>${esc(r.students?.full_name)||'—'}</td><td>${esc(r.surah_from)}</td><td>${esc(r.surah_to)}</td><td>${mb(r.mastery)}</td><td>${r.date}</td></tr>`).join('') : emptyRow(5,'لا توجد سجلات');
  } catch(e) { showGlobalError('تعذر تحميل لوحة التحكم — تحقق من الاتصال بالإنترنت'); }
  loadDashExtra();
}
// ===== لوحة المدير: ما يحتاج انتباهك + حضور آخر يوم دوام + حلقاتي =====
async function loadDashExtra() {
  const box = document.getElementById('dash-extra'); if (!box) return;
  box.innerHTML = '<div class="empty"><div class="ei">⏳</div><p>جارٍ تحليل البيانات...</p></div>';
  try {
    const now = new Date(), todayS = ymdLocal(now);
    const d14 = new Date(); d14.setDate(d14.getDate() - 14); const from14 = ymdLocal(d14);
    const [cRes, studs, att, mrRes, pmRes] = await Promise.all([
      sb.from('circles').select('id,name,teacher_name,is_official,max_students'),
      fetchAllRows(() => sb.from('students').select('id,circle_id')),
      fetchAllRows(() => sb.from('attendance').select('student_id,date,status').gte('date', from14).lte('date', todayS)),
      sb.from('monthly_reports').select('circle_id,status').eq('month', now.getMonth() + 1).eq('year', now.getFullYear()),
      sb.from('notifications').select('id', { count: 'exact', head: true }).eq('to_user_id', CU.id).eq('type', 'parent_note').eq('is_read', false)
    ]);
    const circles = (cRes.data || []).filter(c => c.is_official !== false);
    const stuCircle = {}, n = {};
    studs.forEach(x => { stuCircle[x.id] = x.circle_id; n[x.circle_id] = (n[x.circle_id] || 0) + 1; });
    // الحضور لكل حلقة
    const last = {}, w = {};
    const from7 = ymdLocal(new Date(Date.now() - 7 * 86400000));
    let lastDay = '';
    att.forEach(a => {
      const cid = stuCircle[a.student_id]; if (!cid) return;
      if (!last[cid] || a.date > last[cid]) last[cid] = a.date;
      if (a.date > lastDay) lastDay = a.date;
      if (a.date >= from7) { const o = (w[cid] = w[cid] || { p: 0, t: 0 }); if (['present','absent'].includes(a.status)) { o.t++; if (a.status === 'present') o.p++; } }
    });
    // آخر يوم دوام
    let ld = { p: 0, a: 0, e: 0 };
    att.forEach(a => { if (a.date !== lastDay || !stuCircle[a.student_id]) return; if (a.status === 'present') ld.p++; else if (a.status === 'absent') ld.a++; else if (a.status === 'excused') ld.e++; });
    const ldT = ld.p + ld.a + ld.e, ldPct = attRateOf(ld.p, ld.a);
    // ما يحتاج انتباه
    const items = [];
    const cap = c => c.max_students || 15;
    const over = circles.filter(c => (n[c.id] || 0) > cap(c)).sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0));
    if (over.length) items.push({ ic: '🚨', col: '#a3262b', t: `${over.length} حلقة تجاوزت الحد الأقصى للطلاب`, d: over.map(c => `${escapeHtml(c.name.replace(/^حلقة\s*/, ''))} (${n[c.id]})`).join(' · '), go: 'circles' });
    const noAtt = circles.filter(c => (n[c.id] || 0) > 0 && (!last[c.id] || relDays(last[c.id]) >= 5));
    if (noAtt.length) items.push({ ic: '📅', col: '#c46a00', t: `${noAtt.length} حلقة لم تسجّل حضورًا منذ 5 أيام أو أكثر`, d: noAtt.map(c => escapeHtml(c.name.replace(/^حلقة\s*/, '')) + (c.teacher_name ? ' — ' + escapeHtml(c.teacher_name) : '')).join(' · '), go: 'sup-home' });
    if (now.getDate() >= 25) {
      const done = new Set((mrRes.data || []).filter(r => r.status === 'submitted').map(r => r.circle_id));
      const miss = circles.filter(c => (n[c.id] || 0) > 0 && !done.has(c.id));
      if (miss.length) items.push({ ic: '📝', col: '#14568f', t: `${miss.length} حلقة لم ترفع التقرير الشهري بعد`, d: miss.map(c => escapeHtml(c.name.replace(/^حلقة\s*/, ''))).join(' · '), go: 'sup-home' });
    }
    const unread = pmRes.count || 0;
    if (unread) items.push({ ic: '✉️', col: '#6a3d9a', t: `${unread} رسالة من أولياء الأمور غير مقروءة`, d: '', go: 'parent-messages' });
    const attnHtml = items.length ? items.map(i => `<div onclick="goPage('${i.go}')" style="cursor:pointer;display:flex;gap:10px;align-items:flex-start;background:#fff;border:1px solid #eee;border-right:5px solid ${i.col};border-radius:12px;padding:10px 12px;margin-bottom:8px">
        <div style="font-size:22px">${i.ic}</div><div style="flex:1;min-width:0"><div style="font-weight:800;color:${i.col};font-size:14px">${i.t}</div>${i.d ? `<div style="font-size:12px;color:#666;margin-top:3px;line-height:1.7">${i.d}</div>` : ''}</div><div style="color:#999;font-size:18px">‹</div></div>`).join('')
      : '<div style="background:#eaf6ee;border:1px solid #bfe3c9;border-radius:12px;padding:14px;color:#1d6b3a;font-weight:700">✅ لا شيء يحتاج انتباهك الآن</div>';
    // بطاقات الحلقات
    const cards = circles.filter(c => (n[c.id] || 0) > 0).sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0)).map(c => {
      const cnt = n[c.id] || 0, mx = cap(c), pct = Math.min(100, Math.round(cnt / mx * 100));
      const col = cnt > mx ? '#a3262b' : cnt === mx ? '#c46a00' : cnt >= mx - 3 ? '#b8932f' : '#1d6b3a';
      const ap = w[c.id] && w[c.id].t ? Math.round(w[c.id].p / w[c.id].t * 100) : null;
      const apCol = ap === null ? '#999' : ap >= 85 ? '#1d6b3a' : ap >= 70 ? '#b8932f' : '#a3262b';
      return `<div style="background:#fff;border:1px solid #eee;border-radius:12px;padding:10px 12px">
        <div style="font-weight:800;font-size:13px;color:var(--gd)">${escapeHtml(c.name)}</div>
        <div style="font-size:11px;color:#777;margin-bottom:6px">${escapeHtml(c.teacher_name || '—')}</div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px"><span>الطلاب</span><strong style="color:${col}">${cnt} / ${mx}</strong></div>
        <div style="height:7px;background:#eee;border-radius:5px;overflow:hidden;margin-bottom:6px"><div style="height:100%;width:${pct}%;background:${col}"></div></div>
        <div style="display:flex;justify-content:space-between;font-size:12px"><span>الحضور (7 أيام)</span><strong style="color:${apCol}">${ap === null ? '—' : ap + '%'}</strong></div></div>`;
    }).join('');
    const dayLbl = lastDay ? (lastDay === todayS ? 'اليوم' : lastDay) : '—';
    box.innerHTML = `
      <div class="card" style="margin-bottom:14px"><div class="ch"><h3>⚠️ يحتاج انتباهك الآن</h3></div><div class="cb">${attnHtml}</div></div>
      <div class="card" style="margin-bottom:14px"><div class="ch"><h3>📅 الحضور في آخر يوم دوام (${dayLbl})</h3></div><div class="cb">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <div style="font-size:34px;font-weight:900;color:${ldPct >= 85 ? '#1d6b3a' : ldPct >= 70 ? '#b8932f' : '#a3262b'}">${attPct(ldPct)}</div>
          <div style="font-size:13px;line-height:2">✔ حاضر: <b>${ld.p}</b> &nbsp; ✖ غائب: <b>${ld.a}</b> &nbsp; ◐ بعذر: <b>${ld.e}</b></div></div></div></div>
      <div class="card" style="margin-bottom:14px"><div class="ch"><h3>🕌 الحلقات: العدد والحضور</h3></div><div class="cb">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px">${cards || '<div class="empty"><p>لا توجد بيانات</p></div>'}</div></div></div>`;
  } catch (e) {
    box.innerHTML = '<div class="empty"><p>تعذر تحميل ملخص الانتباه: ' + escapeHtml(e.message || '') + '</p></div>';
  }
}
function emptyRow(cols,msg){ return `<tr><td colspan="${cols}"><div class="empty"><div class="ei">📭</div><p>${esc(msg)}</p></div></td></tr>`; }

// ===================== CIRCLES =====================
async function loadCircles() {
  showLoading('circles-body');
  const { data } = await sb.from('circles').select('*').order('name');
  const { data: st } = await sb.from('students').select('circle_id');
  const cnt = {}; st?.forEach(s=>cnt[s.circle_id]=(cnt[s.circle_id]||0)+1);
  const coNames = {};
  const coIds = [...new Set((data||[]).map(c => c.co_teacher_id).filter(Boolean))];
  if (coIds.length) { const { data: cp } = await sb.from('profiles').select('id,full_name').in('id', coIds); (cp||[]).forEach(x => coNames[x.id] = x.full_name); }
  const b = document.getElementById('circles-body');
  const acts = c => `<button class="btn btn-o btn-sm" onclick="editCircle('${c.id}','${escJs(c.name)}','${c.teacher_id||''}','${escJs(c.schedule||'')}','${escJs(c.location||'')}','${c.co_teacher_id||''}','${c.is_official === false ? '0' : '1'}')">✏️</button>
      <button class="btn btn-r btn-sm" onclick="delCircle('${c.id}')">حذف</button>`;
  const co = c => c.co_teacher_id && coNames[c.co_teacher_id] ? '<br><small style="color:#14568f">+ مشارك: ' + escapeHtml(coNames[c.co_teacher_id]) + '</small>' : '';
  // على الجوال بطاقات بدل الجدول العريض، ويبقى الجدول مملوءاً (مخفياً) لزر الطباعة
  if (isMobile()) {
    hideTableShowCards('circles-body-table');
    renderMobileCards('circles-mobile-cards', (data||[]).map(c => ({ ...c, _name: c.name + (c.is_official === false ? ' (غير رسمية)' : '') })), [
      { label:'المحفظ', val: c => (esc(c.teacher_name) || '—') + co(c) },
      { label:'الموعد', val: c => esc(c.schedule) },
      { label:'المكان', val: c => esc(c.location) },
      { label:'الطلاب', val: c => (cnt[c.id]||0) + ' طالب' }
    ], acts);
  } else {
    showTableHideCards('circles-body-table');
    document.getElementById('circles-mobile-cards').innerHTML = '';
  }
  b.innerHTML = data?.length ? data.map((c,i)=>`<tr>
    <td style="color:var(--mid);font-weight:700">${i+1}</td>
    <td><strong>${esc(c.name)}</strong>${c.is_official === false ? ' <span class="badge badge-yellow" style="font-size:10px">غير رسمية</span>' : ''}</td>
    <td>${esc(c.teacher_name) || '—'}${co(c)}</td>
    <td>${esc(c.schedule)||'—'}</td>
    <td>${esc(c.location)||'—'}</td>
    <td><span class="badge be">${cnt[c.id]||0} طالب</span></td>
    <td>
      ${acts(c)}
    </td></tr>`).join('') : emptyRow(7,'لا توجد حلقات — تأكد من الاتصال بقاعدة البيانات');
}
let editingCircleId = null;
function resetCircleForm() {
  editingCircleId = null;
  document.querySelector('#m-circle .mh h3').textContent = 'إضافة حلقة';
  document.querySelector('#m-circle .btn-pri').textContent = 'حفظ';
  document.getElementById('c-name').value = '';
  document.getElementById('c-official').checked = true;
  document.getElementById('c-schedule').value = '';
  document.getElementById('c-location').value = '';
  openM('m-circle');
}
function editCircle(id,name,teacherId,schedule,location,coTeacherId,isOfficial) {
  editingCircleId = id;
  document.getElementById('c-official').checked = isOfficial !== '0';
  document.getElementById('c-name').value = name;
  // استخراج الوقت فقط (للتوافق مع البيانات القديمة)
  const timeOnly = schedule.includes('—') ? schedule.split('—')[1].trim() : schedule;
  document.getElementById('c-schedule').value = timeOnly;
  document.getElementById('c-location').value = location;
  openM('m-circle');
  setTimeout(()=>{ document.getElementById('c-teacher').value = teacherId || ''; const ct = document.getElementById('c-coteacher'); if (ct) ct.value = coTeacherId || ''; }, 400);
  document.querySelector('#m-circle .mh h3').textContent = 'تعديل حلقة';
  document.querySelector('#m-circle .btn-pri').textContent = 'حفظ التعديل';
}
async function saveCircle() {
  const name=v('c-name'),teacher=v('c-teacher'),scheduleTime=v('c-schedule'),location=v('c-location');
  if(!name){alert('أدخل اسم الحلقة');return;}
  if(!scheduleTime){alert('اختر وقت الحلقة');return;}
  if(!teacher && !confirm('لم تختر محفظاً لهذه الحلقة، وستصبح بلا محفظ ولن تظهر في متابعة النشاط. هل تريد المتابعة؟')) return;
  const schedule = scheduleTime; // نحفظ الوقت فقط
  if (editingCircleId) {
    await sb.from('circles').update({name,teacher_id:teacher||null,teacher_profile_id:teacher||null,co_teacher_id:v('c-coteacher')||null,schedule,location,is_official:document.getElementById('c-official').checked}).eq('id', editingCircleId);
    editingCircleId = null;
    document.querySelector('#m-circle .mh h3').textContent = 'إضافة حلقة';
    document.querySelector('#m-circle .btn-pri').textContent = 'حفظ';
  } else {
    await sb.from('circles').insert({name,teacher_id:teacher||null,teacher_profile_id:teacher||null,co_teacher_id:v('c-coteacher')||null,schedule,location,is_official:document.getElementById('c-official').checked});
  }
  closeM('m-circle'); loadCircles();
}
async function delCircle(id){ if(!confirm('حذف هذه الحلقة؟'))return; await sb.from('circles').delete().eq('id',id); loadCircles(); }

// ===================== TEACHERS =====================
async function loadTeachers() {
  const [{ data: circleTeachers }, { data: profileTeachers }, { data: evs }] = await Promise.all([
    sb.from('circles').select('teacher_name').order('teacher_name'),
    sb.from('profiles').select('*').eq('role','teacher'),
    sb.from('teacher_evaluations').select('teacher_id,total_score,eval_date')
  ]);
  const avgs = {}; evs?.forEach(e=>{ if(!avgs[e.teacher_id]) avgs[e.teacher_id]=[]; avgs[e.teacher_id].push(Math.round((e.total_score||0)*60/evMax(e.eval_date))); });

  // Unique teacher names from circles
  const circleNames = [...new Set((circleTeachers||[]).map(c=>c.teacher_name).filter(Boolean))];
  // Profile teachers (have accounts)
  const profileIds = new Set((profileTeachers||[]).map(t=>t.full_name));

  const b = document.getElementById('teachers-body');
  let rows = '';
  let rowNum = 1;

  // First: teachers with accounts (profiles)
  (profileTeachers||[]).forEach(t=>{
    const sc = avgs[t.id]||[], avg = sc.length?Math.round(sc.reduce((a,b)=>a+b,0)/sc.length):null;
    const photo = `<div class="avatar-placeholder">${svgAvatar(24)}</div>`;
    rows += `<tr><td style="color:var(--mid);font-weight:700">${rowNum++}</td><td>${photo}</td><td><strong>${esc(t.full_name)}</strong></td><td>${esc(t.civil_id)||'—'}</td><td>${esc(t.phone)||'—'}</td><td><span class="badge be">حساب نشط</span></td>
      <td>${avg!==null?`<div style="display:flex;align-items:center;gap:6px"><strong style="min-width:45px;font-size:12px">${avg}/60</strong><div style="flex:1;background:#eee;border-radius:4px;height:6px;max-width:80px"><div style="background:#1d6b3a;border-radius:4px;height:6px;width:${Math.round(avg/60*100)}%"></div></div></div>`:'لم يُقيَّم'}</td>
      <td><button class="btn btn-gold btn-sm" onclick="openEvalFor('${t.id}')">تقييم</button> <button class="btn btn-o btn-sm" onclick="editProfile('${t.id}','${escJs(t.full_name)}','${escJs(t.phone||'')}','teacher')">✏️</button> ${staffResetBtn(t.id)} <button class="btn btn-r btn-sm" onclick="delTeacher('${t.id}')">حذف</button></td></tr>`;
  });

  // Second: teachers from circles who don't have profiles yet
  circleNames.filter(n=>!profileIds.has(n)).forEach(name=>{
    rows += `<tr><td style="color:var(--mid);font-weight:700">${rowNum++}</td><td><div class="avatar-placeholder">${svgAvatar(24)}</div></td><td><strong>${esc(name)}</strong></td><td>—</td><td>—</td><td><span class="badge br">بدون حساب</span></td><td>لم يُقيَّم</td>
      <td><small style="color:var(--mid)">أضف حساباً له</small></td></tr>`;
  });

  b.innerHTML = rows || emptyRow(8,'لا يوجد محفظون');

  // بطاقات الجوال للمحفظين
  if (isMobile()) {
    const mobileData = (profileTeachers||[]).map(t => {
      const sc = avgs[t.id]||[], avg = sc.length?Math.round(sc.reduce((a,b)=>a+b,0)/sc.length):null;
      return { ...t, _name: t.full_name, _avg: avg };
    });
    // إخفاء الجدول وإظهار البطاقات
    const tw = document.querySelector('#teachers-body-table')?.closest('.tw');
    if (tw) tw.style.display = 'none';
    const cardsEl = document.getElementById('teachers-mobile-cards');
    if (cardsEl) {
      cardsEl.style.display = 'block';
      cardsEl.innerHTML = '<div class="mobile-card-list">' + mobileData.map(r => `
        <div class="mobile-card">
          <div class="mobile-card-name">${esc(r.full_name)}</div>
          <div class="mobile-card-row"><span>الرقم المدني</span><span>${esc(r.civil_id)||'—'}</span></div>
          <div class="mobile-card-row"><span>الهاتف</span><span>${esc(r.phone)||'—'}</span></div>
          <div class="mobile-card-row"><span>متوسط التقييم</span><span>${r._avg!==null?r._avg+'/60':'لم يُقيَّم'}</span></div>
          <div class="mobile-card-actions">
            <button class="btn btn-gold btn-sm" onclick="openEvalFor('${r.id}')">تقييم</button>
            <button class="btn btn-o btn-sm" onclick="editProfile('${r.id}','${escJs(r.full_name)}','${escJs(r.phone||'')}','teacher')">✏️</button>
            ${staffResetBtn(r.id)} <button class="btn btn-r btn-sm" onclick="delTeacher('${r.id}')">حذف</button>
          </div>
        </div>`).join('') + circleNames.filter(n=>!profileIds.has(n)).map(name => `
        <div class="mobile-card">
          <div class="mobile-card-name">${esc(name)}</div>
          <div class="mobile-card-row"><span>الحساب</span><span style="color:var(--mid)">لا يوجد حساب — أضف حساباً له</span></div>
        </div>`).join('') + '</div>';
    }
  } else {
    const tw = document.querySelector('#teachers-body-table')?.closest('.tw');
    if (tw) tw.style.display = '';
    const cardsEl = document.getElementById('teachers-mobile-cards');
    if (cardsEl) cardsEl.style.display = 'none';
  }
}
// إنشاء الحسابات يتم في الخادم (دالة create-account) ولا يمس جلسة المستخدم الحالي
async function createAccount(body) {
  const { data, error } = await sb.functions.invoke('create-account', { body });
  if (!error) return data;
  let msg = 'تعذر الاتصال بالخادم، حاول مرة أخرى';
  const status = error.context?.status;
  try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch (e) {}
  return { error: msg, rateLimited: status === 429 };
}
async function saveTeacher() {
  const name=v('t-name'), civilId=v('t-civilid'), pass=v('t-pass'), phone=v('t-phone');
  if(!name||!civilId||!pass){ alert('أكمل البيانات المطلوبة (الاسم، الرقم المدني، كلمة المرور)'); return; }
  const r = await createAccount({ role: 'teacher', full_name: name, civil_id: civilId, password: pass, phone });
  if (r.error) { alert('خطأ: ' + r.error); return; }
  closeM('m-teacher');
  alert('✅ تم إنشاء حساب المحفظ. يمكنه الدخول الآن بالرقم المدني وكلمة المرور.');
  setTimeout(loadTeachers, 500);
}
async function delTeacher(id) { if(!confirm('حذف هذا المحفظ؟'))return; await sb.from('profiles').delete().eq('id',id); loadTeachers(); }

// ===================== QUICK EDIT PROFILE (name/phone) — used for teachers & supervisors =====================
function editProfile(id, name, phone, role) {
  const newName = prompt('تعديل الاسم:', name);
  if (newName === null) return;
  const newPhone = prompt('تعديل رقم الهاتف:', phone);
  if (newPhone === null) return;
  sb.from('profiles').update({ full_name: newName, phone: newPhone }).eq('id', id).then(()=>{
    alert('✅ تم التحديث');
    if (role === 'teacher') loadTeachers(); else loadSupervisors();
  });
}

// ===================== SUPERVISORS =====================
async function loadSupervisors() {
  const { data } = await sb.from('profiles').select('*').eq('role','supervisor');
  const { data: links } = await sb.from('supervisor_circles').select('supervisor_id,circles(name)');
  const circlesBySup = {}; links?.forEach(l=>{ if(!circlesBySup[l.supervisor_id]) circlesBySup[l.supervisor_id]=[]; circlesBySup[l.supervisor_id].push(l.circles?.name); });
  const b = document.getElementById('supervisors-body');
  b.innerHTML = data?.length ? data.map((s,i)=>`<tr><td style="color:var(--mid);font-weight:700">${i+1}</td><td><strong>${esc(s.full_name)}</strong></td><td>${esc(s.civil_id)||'—'}</td><td>${esc(s.phone)||'—'}</td><td>${(circlesBySup[s.id]||[]).length ? (circlesBySup[s.id]||[]).map(esc).join('<br>') : '—'}</td><td><button class="btn btn-o btn-sm" onclick="editProfile('${s.id}','${escJs(s.full_name)}','${escJs(s.phone||'')}','supervisor')">✏️</button> <button class="btn btn-g btn-sm" onclick="editSupCircles('${s.id}','${escJs(s.full_name)}')">🔗 حلقاته</button> ${staffResetBtn(s.id)} <button class="btn btn-r btn-sm" onclick="delSupervisor('${s.id}')">حذف</button></td></tr>`).join('') : emptyRow(6,'لا يوجد مشرفون بعد');
}
async function saveSupervisor() {
  const name=v('sv-name'), civilId=v('sv-civilid'), pass=v('sv-pass'), phone=v('sv-phone');
  const circleIds = Array.from(document.getElementById('sv-circles').selectedOptions).map(o=>o.value);
  if(!name||!civilId||!pass){ alert('أكمل البيانات المطلوبة'); return; }
  const r = await createAccount({ role: 'supervisor', full_name: name, civil_id: civilId, password: pass, phone });
  if (r.error) { alert('خطأ: ' + r.error); return; }
  if (circleIds.length) {
    const { error: cErr } = await sb.from('supervisor_circles').insert(circleIds.map(cid=>({ supervisor_id: r.id, circle_id: cid })));
    if (cErr) alert('⚠️ أُنشئ الحساب لكن تعذر ربط الحلقات: ' + cErr.message);
  }
  closeM('m-supervisor');
  alert('✅ تم إنشاء حساب المشرف.');
  setTimeout(loadSupervisors, 500);
}
// للمدير: محفظ أو مشرف نسي كلمة مروره. تعود إلى الرقم المدني، ويُلزم بتغييرها عند دخوله
function staffResetBtn(id) {
  return CP.role === 'admin' && !REVIEW_IDS.includes(id) ? `<button class="btn btn-o btn-sm" title="إعادة كلمة المرور" onclick="resetStaffPass('${id}', this)">🔑</button>` : '';
}
async function resetStaffPass(id, btn) {
  if (CP.role !== 'admin') return;
  const { data: p, error: pErr } = await sb.from('profiles').select('full_name,civil_id,role').eq('id', id).maybeSingle();
  if (pErr || !p || !['teacher','supervisor'].includes(p.role)) { alert('⚠️ تعذر قراءة بيانات الحساب'); return; }
  const civil = String(p.civil_id || '').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
  if (civil.length < 6) { alert('⚠️ الرقم المدني غير مسجّل لهذا الحساب'); return; }
  if (!confirm(`إعادة كلمة مرور «${p.full_name}» إلى رقمه المدني؟\nسيُطلب منه اختيار كلمة جديدة عند دخوله.`)) return;
  btn.disabled = true;
  try {
    const { data, error } = await sb.functions.invoke('admin-reset-password', { body: { user_id: id, new_password: civil } });
    let msg = data?.error || error?.message || '';
    if (error) { try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch (e) {} }
    if (msg) alert('❌ لم تتم الإعادة: ' + (/weak|easy to guess/i.test(msg) ? 'النظام يرفض هذه الكلمة لأنها سهلة التخمين' : msg));
    else alert('✅ تمت الإعادة. يدخل برقمه المدني، ثم يختار كلمة جديدة.');
  } catch (e) { alert('❌ خطأ في الاتصال'); }
  btn.disabled = false;
}
async function delSupervisor(id) { if(!confirm('حذف هذا المشرف؟'))return; await sb.from('profiles').delete().eq('id',id); loadSupervisors(); }

async function editSupCircles(supId, supName) {
  const { data: allCircles } = await sb.from('circles').select('id,name').order('name');
  const { data: myLinks } = await sb.from('supervisor_circles').select('circle_id').eq('supervisor_id', supId);
  const myCircleIds = myLinks?.map(l => l.circle_id) || [];
  const container = document.getElementById('sup-circles-checks');
  container.innerHTML = allCircles?.map(c => `
    <label style="display:flex;align-items:center;gap:8px;padding:6px;cursor:pointer;border-radius:6px;margin-bottom:4px;background:${myCircleIds.includes(c.id)?'#e8f5e9':'#f9f9f9'}">
      <input type="checkbox" value="${c.id}" ${myCircleIds.includes(c.id)?'checked':''} onchange="this.closest('label').style.background=this.checked?'#e8f5e9':'#f9f9f9'">
      <span>${esc(c.name)}</span>
    </label>`).join('') || '';
  document.getElementById('sup-circles-title').textContent = 'حلقات: ' + supName;
  const saveBtn = document.getElementById('sup-circles-save-btn');
  saveBtn.onclick = () => saveSupCircles(supId);
  openM('m-sup-circles');
}

async function saveSupCircles(supId) {
  const circleIds = Array.from(document.querySelectorAll('#sup-circles-checks input:checked')).map(o => o.value);
  await sb.from('supervisor_circles').delete().eq('supervisor_id', supId);
  if (circleIds.length) await sb.from('supervisor_circles').insert(circleIds.map(cid => ({ supervisor_id: supId, circle_id: cid })));
  closeM('m-sup-circles');
  alert('✅ تم تحديث الحلقات');
  loadSupervisors();
}

// ===================== MEMO STUDENTS =====================
// circleFilterSelId: معرّف عنصر <select> اختياري لفلتر الحلقة (مثل memo-circle)
// إن كانت له قيمة محددة، نقتصر على طلاب تلك الحلقة فقط بدل كل حلقات المستخدم
async function populateStudentsForRole(selId, circleFilterSelId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const filterEl = circleFilterSelId ? document.getElementById(circleFilterSelId) : null;
  const filterCircleId = filterEl && filterEl.value ? filterEl.value : null;

  let students = [];
  if (CP.role === 'teacher') {
    let ids;
    if (filterCircleId) {
      ids = [filterCircleId];
    } else {
      const { data: circles } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
      ids = circles?.map(c => c.id) || [];
    }
    if (ids.length) {
      const { data } = await sb.from('students').select('id,full_name,circles(name)').in('circle_id', ids).order('full_name');
      students = data || [];
    }
  } else if (CP.role === 'supervisor') {
    let ids;
    if (filterCircleId) {
      ids = [filterCircleId];
    } else {
      const { data: links } = await sb.from('supervisor_circles').select('circle_id').eq('supervisor_id', CU.id);
      ids = links?.map(l => l.circle_id) || [];
    }
    if (ids.length) {
      const { data } = await sb.from('students').select('id,full_name,circles(name)').in('circle_id', ids).order('full_name');
      students = data || [];
    }
  } else {
    let q = sb.from('students').select('id,full_name,circles(name)').order('full_name');
    if (filterCircleId) q = q.eq('circle_id', filterCircleId);
    const { data } = await q;
    students = data || [];
  }
  sel.innerHTML = '<option value="">اختر الطالب</option>' + 
    students.map(s => `<option value="${s.id}">${esc(s.full_name)} — ${esc(s.circles?.name)||'—'}</option>`).join('');
}

// نجلب معرّفات الطلاب الذين لديهم سجل اليوم بالفعل، لاستبعادهم من قائمة "حفظ/مراجعة فردية"
// ونمنع تكرار تسجيل نفس الطالب مرتين في نفس اليوم بالخطأ
async function getTodayLoggedStudentIds(type) {
  const tbl = type === 'hifz' ? 'memorization_log' : 'review_log';
  const { data } = await sb.from(tbl).select('student_id').eq('date', today());
  return new Set((data || []).map(r => r.student_id));
}

async function populateMemoStudents(type) {
  await populateStudentsForRole('memo-student', 'memo-circle');
  if (!type) return;
  const sel = document.getElementById('memo-student');
  if (!sel) return;
  const loggedIds = await getTodayLoggedStudentIds(type);
  if (!loggedIds.size) return;
  Array.from(sel.options).forEach(opt => {
    if (opt.value && loggedIds.has(opt.value) && !opt.textContent.includes('✔')) opt.textContent += '  ✔ سُجّل اليوم';
  });
}

async function populateMemoCircleFilter() {
  const sel = document.getElementById('memo-circle');
  if (!sel) return;
  if (CP.role === 'teacher') {
    const { data } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
    sel.innerHTML = '<option value="">جميع الحلقات</option>' + (data||[]).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    if (data?.length === 1) sel.value = data[0].id;
  } else {
    const { data } = await sb.from('circles').select('id,name').order('name');
    sel.innerHTML = '<option value="">جميع الحلقات</option>' + (data||[]).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  }
}

// ===================== سور القرآن الكريم =====================
const SURAHS = [
  {n:1,name:'الفاتحة',v:7},{n:2,name:'البقرة',v:286},{n:3,name:'آل عمران',v:200},
  {n:4,name:'النساء',v:176},{n:5,name:'المائدة',v:120},{n:6,name:'الأنعام',v:165},
  {n:7,name:'الأعراف',v:206},{n:8,name:'الأنفال',v:75},{n:9,name:'التوبة',v:129},
  {n:10,name:'يونس',v:109},{n:11,name:'هود',v:123},{n:12,name:'يوسف',v:111},
  {n:13,name:'الرعد',v:43},{n:14,name:'إبراهيم',v:52},{n:15,name:'الحجر',v:99},
  {n:16,name:'النحل',v:128},{n:17,name:'الإسراء',v:111},{n:18,name:'الكهف',v:110},
  {n:19,name:'مريم',v:98},{n:20,name:'طه',v:135},{n:21,name:'الأنبياء',v:112},
  {n:22,name:'الحج',v:78},{n:23,name:'المؤمنون',v:118},{n:24,name:'النور',v:64},
  {n:25,name:'الفرقان',v:77},{n:26,name:'الشعراء',v:227},{n:27,name:'النمل',v:93},
  {n:28,name:'القصص',v:88},{n:29,name:'العنكبوت',v:69},{n:30,name:'الروم',v:60},
  {n:31,name:'لقمان',v:34},{n:32,name:'السجدة',v:30},{n:33,name:'الأحزاب',v:73},
  {n:34,name:'سبأ',v:54},{n:35,name:'فاطر',v:45},{n:36,name:'يس',v:83},
  {n:37,name:'الصافات',v:182},{n:38,name:'ص',v:88},{n:39,name:'الزمر',v:75},
  {n:40,name:'غافر',v:85},{n:41,name:'فصلت',v:54},{n:42,name:'الشورى',v:53},
  {n:43,name:'الزخرف',v:89},{n:44,name:'الدخان',v:59},{n:45,name:'الجاثية',v:37},
  {n:46,name:'الأحقاف',v:35},{n:47,name:'محمد',v:38},{n:48,name:'الفتح',v:29},
  {n:49,name:'الحجرات',v:18},{n:50,name:'ق',v:45},{n:51,name:'الذاريات',v:60},
  {n:52,name:'الطور',v:49},{n:53,name:'النجم',v:62},{n:54,name:'القمر',v:55},
  {n:55,name:'الرحمن',v:78},{n:56,name:'الواقعة',v:96},{n:57,name:'الحديد',v:29},
  {n:58,name:'المجادلة',v:22},{n:59,name:'الحشر',v:24},{n:60,name:'الممتحنة',v:13},
  {n:61,name:'الصف',v:14},{n:62,name:'الجمعة',v:11},{n:63,name:'المنافقون',v:11},
  {n:64,name:'التغابن',v:18},{n:65,name:'الطلاق',v:12},{n:66,name:'التحريم',v:12},
  {n:67,name:'الملك',v:30},{n:68,name:'القلم',v:52},{n:69,name:'الحاقة',v:52},
  {n:70,name:'المعارج',v:44},{n:71,name:'نوح',v:28},{n:72,name:'الجن',v:28},
  {n:73,name:'المزمل',v:20},{n:74,name:'المدثر',v:56},{n:75,name:'القيامة',v:40},
  {n:76,name:'الإنسان',v:31},{n:77,name:'المرسلات',v:50},{n:78,name:'النبأ',v:40},
  {n:79,name:'النازعات',v:46},{n:80,name:'عبس',v:42},{n:81,name:'التكوير',v:29},
  {n:82,name:'الانفطار',v:19},{n:83,name:'المطففين',v:36},{n:84,name:'الانشقاق',v:25},
  {n:85,name:'البروج',v:22},{n:86,name:'الطارق',v:17},{n:87,name:'الأعلى',v:19},
  {n:88,name:'الغاشية',v:26},{n:89,name:'الفجر',v:30},{n:90,name:'البلد',v:20},
  {n:91,name:'الشمس',v:15},{n:92,name:'الليل',v:21},{n:93,name:'الضحى',v:11},
  {n:94,name:'الشرح',v:8},{n:95,name:'التين',v:8},{n:96,name:'العلق',v:19},
  {n:97,name:'القدر',v:5},{n:98,name:'البينة',v:8},{n:99,name:'الزلزلة',v:8},
  {n:100,name:'العاديات',v:11},{n:101,name:'القارعة',v:11},{n:102,name:'التكاثر',v:8},
  {n:103,name:'العصر',v:3},{n:104,name:'الهمزة',v:9},{n:105,name:'الفيل',v:5},
  {n:106,name:'قريش',v:4},{n:107,name:'الماعون',v:7},{n:108,name:'الكوثر',v:3},
  {n:109,name:'الكافرون',v:6},{n:110,name:'النصر',v:3},{n:111,name:'المسد',v:5},
  {n:112,name:'الإخلاص',v:4},{n:113,name:'الفلق',v:5},{n:114,name:'الناس',v:6}
];

function populateSurahSelects() {
  const opts = '<option value="">اختر السورة</option>' + 
    SURAHS.map(s => `<option value="${s.name}" data-verses="${s.v}">${s.n}. ${s.name} (${s.v} آية)</option>`).join('');
  ['memo-sf','memo-st'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}

function populateVerseSelect(verseId, surahId) {
  const surahSel = document.getElementById(surahId);
  const verseSel = document.getElementById(verseId);
  if (!surahSel || !verseSel) return;
  const selected = surahSel.options[surahSel.selectedIndex];
  const maxVerses = parseInt(selected?.dataset?.verses) || 0;
  if (maxVerses) {
    verseSel.innerHTML = '<option value="">اختر الآية</option>' + 
      Array.from({length: maxVerses}, (_, i) => `<option value="${i+1}">الآية ${i+1}</option>`).join('');
  } else {
    verseSel.innerHTML = '<option value="">اختر السورة أولاً</option>';
  }
  calcTotalVerses();
}

function calcTotalVerses() {
  const sf = document.getElementById('memo-sf')?.value;
  const af = parseInt(document.getElementById('memo-af')?.value) || 0;
  const st = document.getElementById('memo-st')?.value;
  const at = parseInt(document.getElementById('memo-at')?.value) || 0;
  if (!sf || !st || !af || !at) return;
  
  const fromSurah = SURAHS.find(s => s.name === sf);
  const toSurah = SURAHS.find(s => s.name === st);
  if (!fromSurah || !toSurah) return;
  
  const total = countVerses(sf, af, st, at);
  const el = document.getElementById('memo-v');
  if (el && total > 0) el.value = total;
}

// ===================== متابعة آخر نقطة حفظ/مراجعة للطالب =====================
// عند اختيار الطالب في نافذة "تسجيل حفظ/مراجعة"، نجلب آخر سجل له من الجدول
// المناسب (حفظ أو مراجعة) ونعبّئ "من سورة/من آية" تلقائياً بنقطة الاستكمال،
// حتى لا يضطر المحفظ لتذكّر أين توقّف الطالب في اليوم السابق.
function nextVersePoint(surahName, ayahTo) {
  const s = SURAHS.find(x => x.name === surahName);
  if (!s) return null;
  if (ayahTo < s.v) return { surah: s.name, ayah: ayahTo + 1 };
  const next = SURAHS.find(x => x.n === s.n + 1);
  return next ? { surah: next.name, ayah: 1 } : { surah: s.name, ayah: s.v };
}

async function onMemoStudentChange() {
  const sid = v('memo-student');
  const type = v('memo-type');
  const infoBox = document.getElementById('memo-last-info');
  if (!infoBox) return;
  infoBox.innerHTML = '';
  // نعيد ضبط حقول النطاق كي لا يبقى اختيار الطالب السابق ظاهراً
  ['memo-sf','memo-af','memo-st','memo-at'].forEach(id => { const e=document.getElementById(id); if (e) e.value=''; });
  document.getElementById('memo-v').value = '';
  if (!sid) return;

  const tbl = type === 'muraja' ? 'review_log' : 'memorization_log';
  const { data } = await sb.from(tbl).select('surah_from,ayah_from,surah_to,ayah_to,date,mastery,created_at')
    .eq('student_id', sid).lte('date', today()).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(20);
  const last = data && data[0];
  // الحفظ الضعيف لا يُبنى عليه: نقترح إعادة المقطع نفسه
  const weakFrom = (type !== 'muraja' && last && last.mastery === 'weak')
    ? weakStart(data.filter(x => x.date === last.date && x.created_at === last.created_at && x.mastery === 'weak'), qkDir()) : null;

  if (!last) {
    infoBox.innerHTML = `<div style="background:#fdf1d9;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#7a4e07">
      ℹ️ لا يوجد ${type==='muraja'?'مراجعة سابقة':'حفظ سابق'} مسجّل لهذا الطالب — هذا أول تسجيل له.
    </div>`;
    return;
  }

  infoBox.innerHTML = `<div style="background:#e3f3e8;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#1d6b3a">
    📌 آخر ${type==='muraja'?'مراجعة':'حفظ'} مسجّل لهذا الطالب: <strong>سورة ${esc(last.surah_to)} — آية ${last.ayah_to}</strong> بتاريخ ${last.date}.
    ${weakFrom ? `<br>⚠️ تقديره <strong>ضعيف</strong>، فعُبّئت نقطة البداية من أول المقطع نفسه ليُعاد — يمكنك تعديلها إن لزم.` : 'تم تعبئة نقطة البداية تلقائياً ليكمل من حيث توقّف — يمكنك تعديلها إن لزم.'}
  </div>`;

  const next = weakFrom || nextVersePoint(last.surah_to, last.ayah_to);
  if (next) {
    const sfSel = document.getElementById('memo-sf');
    if (sfSel) {
      sfSel.value = next.surah;
      populateVerseSelect('memo-af','memo-sf');
      const afSel = document.getElementById('memo-af');
      if (afSel) afSel.value = String(next.ayah);
    }
  }
}

// ===================== SEARCH =====================
function normAr(t) {
  return String(t || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F]/g, '')   // التشكيل والتطويل
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, '');
}
function filterStudentsLocal() {
  const raw = document.getElementById('search-students')?.value?.trim() || '';
  // كل كلمة تُقارن بعد توحيد الهمزات والتشكيل وإزالة المسافات (فيطابق «عبدالله» اسم «عبد الله»)
  const tokens = raw.split(/\s+/).map(normAr).filter(Boolean);
  const match = el => { const t = normAr(el.textContent); return tokens.every(k => t.includes(k)); };
  let count = 0, countCards = 0, hasCards = false;
  // الجوال: بطاقات الطلاب
  document.querySelectorAll('#students-mobile-cards .mobile-card').forEach(card => {
    const ok = !tokens.length || match(card);
    card.style.display = ok ? '' : 'none';
    hasCards = true; if (ok) countCards++;
  });
  // الكمبيوتر: صفوف الجدول
  document.querySelectorAll('#students-body tr').forEach(row => {
    if (row.querySelector('td[colspan]')) return; // تجاهل صف "لا يوجد طلاب"
    const ok = !tokens.length || match(row);
    row.style.display = ok ? '' : 'none';
    if (ok) count++;
  });
  const counter = document.getElementById('search-counter');
  if (counter) counter.textContent = tokens.length ? `${hasCards && isMobile() ? countCards : count} نتيجة` : '';
}

// ===================== STUDENTS =====================
async function loadStudents() {
  showLoading('students-body');
  const cf = document.getElementById('filter-circle')?.value;
  // ملء فلتر الحلقات للمدير إذا كان فارغاً
  const bpb = document.getElementById('btn-bulk-parents'); if (bpb) bpb.style.display = CP.role === 'admin' ? '' : 'none';
  if (CP.role === 'admin') {
    const filterSel = document.getElementById('filter-circle');
    if (filterSel && filterSel.options.length <= 1) {
      const { data: circles } = await sb.from('circles').select('id,name').order('name');
      circles?.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id; opt.textContent = c.name;
        filterSel.appendChild(opt);
      });
    }
  }
  let q = sb.from('students').select('*,circles(name,teacher_name)').order('full_name');
  
  if (CP.role === 'teacher' || CP.role === 'supervisor') {
    // المحفظ والمشرف يريان طلاب حلقاتهم فقط
    let myCircles;
    if (CP.role === 'teacher') {
      const { data } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
      myCircles = data;
    } else {
      const { data } = await sb.from('supervisor_circles').select('circle_id,circles(id,name)').eq('supervisor_id', CU.id);
      myCircles = data?.map(l => l.circles) || [];
    }
    if (myCircles && myCircles.length > 0) {
      // ملء فلتر الحلقات لأول مرة فقط
      const filterSel = document.getElementById('filter-circle');
      if (filterSel && filterSel.options.length <= 1) {
        myCircles.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.id; opt.textContent = c.name;
          filterSel.appendChild(opt);
        });
      }
      // تطبيق الفلتر
      if (cf) {
        q = q.eq('circle_id', cf);
      } else {
        const circleIds = myCircles.map(c => c.id);
        q = q.in('circle_id', circleIds);
      }
    } else {
      const b = document.getElementById('students-body');
      if (b) b.innerHTML = emptyRow(7,'لم يتم تعيينك في أي حلقة بعد. تواصل مع المدير.');
      return;
    }
  } else if (cf) {
    q = q.eq('circle_id', cf);
  }
  
  const { data } = await q;
  const b = document.getElementById('students-body');
  if (!b) return;
  window._studentsCache = data || [];
  if (isMobile()) {
    // إخفاء الجدول وإظهار البطاقات
    const tw = document.querySelector('#students-body-table')?.closest('.tw');
    if (tw) tw.style.display = 'none';
    const cardsEl = document.getElementById('students-mobile-cards');
    if (cardsEl) {
      cardsEl.style.display = 'block';
      cardsEl.innerHTML = '<div class="mobile-card-list">' + (data||[]).map(s => `
        <div class="mobile-card">
          <div class="mobile-card-name">${esc(s.full_name)}</div>
          <div class="mobile-card-row"><span>الحلقة</span><span>${esc(s.circles?.name)||'—'}</span></div>
          <div class="mobile-card-row"><span>المحفظ</span><span>${esc(s.circles?.teacher_name)||'—'}</span></div>
          <div class="mobile-card-row"><span>النقاط</span><span>⭐ ${s.total_points||0}</span></div>
          <div class="mobile-card-actions">
            <button class="btn btn-sm" style="background:linear-gradient(135deg,#C9A961,#1f5c38);color:white;border:none;font-weight:700" onclick="openAchievementModal('${s.id}','${escJs(s.full_name)}',${s.total_points||0})">🏅 بطاقة الإنجاز</button>
            <button class="btn btn-gold btn-sm" onclick="openPts('${s.id}','${escJs(s.full_name)}')">+نقاط</button>
            <button class="btn btn-o btn-sm" onclick="editStudent('${s.id}')">✏️</button>
            <button class="btn btn-r btn-sm" onclick="delStudent('${s.id}')">حذف</button>
          </div>
        </div>`).join('') + '</div>';
    }
  }
  {
    if (!isMobile()) {
      const tw = document.querySelector('#students-body-table')?.closest('.tw');
      if (tw) tw.style.display = '';
      const cardsEl = document.getElementById('students-mobile-cards');
      if (cardsEl) cardsEl.style.display = 'none';
    }
    // الجدول يُملأ دائماً (مخفياً على الجوال) ليعمل زر الطباعة والبحث على كل الأجهزة
    b.innerHTML = data?.length ? data.map((s,i)=>{
      const parentBadge = s.parent_id ? `<span title="مرتبط بولي أمر" style="color:#1d6b3a;font-size:16px">👨‍👦</span>` : `<span title="لا يوجد حساب ولي أمر" style="color:var(--gray2);font-size:16px">👤</span>`;
      return `<tr><td style="color:var(--mid);font-weight:700">${i+1}</td><td><strong>${esc(s.full_name)}</strong></td><td>${esc(s.circles?.name)||'—'}</td><td>${esc(s.circles?.teacher_name)||'—'}</td><td>${esc(s.civil_id)||'—'}</td><td><span class="pts">⭐ ${s.total_points||0}</span></td>
        <td style="white-space:nowrap"><button class="btn btn-sm" style="background:linear-gradient(135deg,#C9A961,#1f5c38);color:white;border:none;font-weight:700" onclick="openAchievementModal('${s.id}','${escJs(s.full_name)}',${s.total_points||0})" title="بطاقة الإنجاز">🏅</button> <button class="btn btn-gold btn-sm" onclick="openPts('${s.id}','${escJs(s.full_name)}')">+نقاط</button> <button class="btn btn-o btn-sm" onclick="editStudent('${s.id}')">✏️</button> ${parentBadge} <button class="btn btn-r btn-sm" onclick="delStudent('${s.id}')">حذف</button></td></tr>`;
    }).join('') : emptyRow(7,'لا يوجد طلاب بعد');
  }
}
