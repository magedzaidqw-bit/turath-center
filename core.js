// ===================== STATE & HELPERS =====================
let attData = {};
const today = () => ymdLocal(new Date());
function v(id){ return document.getElementById(id)?.value || ''; }
// للنص المعروض داخل HTML
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
// لقيمة تمرَّر بين علامتي ' ' داخل onclick="..."
function escJs(s){ return String(s ?? '').replace(/[\\'"&<>\r\n\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4,'0')); }

// ===== مؤشر التحميل =====
function showLoading(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const box = '<div style="text-align:center;padding:30px;color:var(--mid)"><div style="font-size:28px;margin-bottom:8px">⏳</div><div style="font-size:13px">جارٍ التحميل...</div></div>';
  // داخل جسم جدول لا يصح div مباشرة: يحشره المتصفح في أول عمود
  el.innerHTML = el.tagName === 'TBODY' ? '<tr><td colspan="99" style="white-space:normal">' + box + '</td></tr>' : box;
}

// ===== بطاقات الجوال =====
function isMobile() { return window.innerWidth <= 600; }

function hideTableShowCards(tableWrapperId) {
  if (!isMobile()) return;
  const tw = document.querySelector('#' + tableWrapperId)?.closest('.tw');
  if (tw) tw.classList.add('hide-on-mobile');
}
function showTableHideCards(tableWrapperId) {
  const tw = document.querySelector('#' + tableWrapperId)?.closest('.tw');
  if (tw) tw.classList.remove('hide-on-mobile');
}

function renderMobileCards(containerId, data, fields, actions) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!data?.length) { el.innerHTML = '<div class="empty"><div class="ei">📭</div><p>لا توجد بيانات</p></div>'; return; }
  el.innerHTML = '<div class="mobile-card-list">' + data.map(row => `
    <div class="mobile-card">
      <div class="mobile-card-name">${esc(row._name)||'—'}</div>
      ${fields.map(f=>`<div class="mobile-card-row"><span>${f.label}</span><span>${f.val(row)||'—'}</span></div>`).join('')}
      <div class="mobile-card-actions">${actions(row)}</div>
    </div>`).join('') + '</div>';
}

function addScrollHint(wrapperId) {
  const el = document.getElementById(wrapperId);
  if (!el || !isMobile()) return;
  const hint = document.createElement('span');
  hint.className = 'tw-hint';
  hint.textContent = '← مرر للعرض الكامل →';
  el.parentNode.insertBefore(hint, el.nextSibling);
}

// ===== كاش البيانات الثابتة =====
const _cache = {};
async function cachedFetch(key, fetchFn, ttlMs = 60000) {
  const now = Date.now();
  if (_cache[key] && (now - _cache[key].ts) < ttlMs) return _cache[key].data;
  const data = await fetchFn();
  _cache[key] = { data, ts: now };
  return data;
}
function clearCache(key) { if (key) delete _cache[key]; else Object.keys(_cache).forEach(k=>delete _cache[k]); }

function mb(m) {
  const map = { excellent:['be','ممتاز'], very_good:['bg','جيد جداً'], good:['br','جيد'], needs_review:['br','يحتاج مراجعة'], weak:['bw','ضعيف'] };
  const r = map[m] || ['','—'];
  return `<span class="badge ${r[0]}">${r[1]}</span>`;
}
function ab(s) {
  const map = { present:['bp','حاضر'], absent:['ba','غائب'], excused:['bex','بعذر'] };
  const r = map[s] || ['','—'];
  return `<span class="badge ${r[0]}">${r[1]}</span>`;
}
function ss(n){ return '★'.repeat(n||0) + '☆'.repeat(5-(n||0)); }
function openM(id){ document.getElementById(id).classList.add('open'); populateModals(id); }
function closeM(id){ document.getElementById(id).classList.remove('open'); }
function gradeFromMastery(m){ const map={excellent:5,very_good:4.5,good:4,needs_review:2,weak:1}; return map[m]||3; }

// ===================== APP INIT =====================
function initApp() {
  // جلسة محفوظة: شاشة البداية تغطي التطبيق (z-index 1000) فيظن المستخدم أنه خرج ويدخل من جديد
  { const _s = document.getElementById('splash'); if (_s) _s.style.display = 'none'; }
  document.getElementById('auth').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  document.getElementById('uname').textContent = CP.full_name;
  const rl = { admin:'مدير', supervisor:'مشرف', teacher:'محفظ', parent:'ولي أمر' };
  document.getElementById('urole').textContent = rl[CP.role] || CP.role;
  { const _d = document.getElementById('delete-account-btn'); if (_d) _d.style.display = (CP.role === 'admin') ? 'none' : ''; }
  buildNav();
  buildPages();
  goFirstPage();
  // عرض اقتراح تسجيل البصمة للمحفظين والمشرفين
  if (['teacher','supervisor','admin'].includes(CP.role)) {
    setTimeout(() => checkBiometricOffer(), 1500);
    if (hasSavedBiometric()) {
      const rb = document.getElementById('biometric-remove-btn');
      if (rb) rb.style.display = 'inline-block';
    }
  }
  // تحميل الإشعارات للمشرف والمدير
  if (['admin','supervisor'].includes(CP.role)) {
    setTimeout(() => {
      loadNotifications();
      notifInterval = setInterval(loadNotifications, 60000);
    }, 1000);
  }
  // أيقونة رسائل أولياء الأمور المنفصلة — للمدير فقط
  if (CP.role === 'admin') {
    setTimeout(() => {
      loadParentMessageBadge();
      setInterval(loadParentMessageBadge, 60000);
    }, 1000);
  }
  // تنبيه التقرير الشهري للمحفظ فقط
  if (CP.role === 'teacher') {
    setTimeout(() => {
      if (CP.role === 'teacher') checkMonthlyReportReminder();
    }, 1500);
  }
  // تذكير المشرف بتقييم المحفظين كلما دخل البرنامج
  if (CP.role === 'supervisor') setTimeout(() => checkSupervisorEvalReminder(), 1500);
}

// ===== تذكير المشرف بتقييم المحفظين كلما دخل البرنامج =====
async function checkSupervisorEvalReminder() {
  if (!CP || CP.role !== 'supervisor') return;
  document.getElementById('sup-eval-banner')?.remove();
  const now = new Date();
  const day = now.getDate();
  if (day < 25) return; // يبدأ التذكير من يوم 25، والتقييم نفسه يُفتح يوم 28
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remaining = daysInMonth - day;
  const monthStart = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-01';
  const monthName = EV_MONTHS_AR[now.getMonth()];
  let pendingNames = [], total = 0;
  try {
    const { data: links } = await sb.from('supervisor_circles').select('circle_id').eq('supervisor_id', CU.id);
    const cids = (links || []).map(l => l.circle_id);
    if (!cids.length) return;
    const [{ data: circs }, { data: evs }] = await Promise.all([
      sb.from('circles').select('teacher_id,teacher_name').in('id', cids),
      sb.from('teacher_evaluations').select('teacher_id').eq('evaluator_id', CU.id).gte('eval_date', monthStart)
    ]);
    const done = new Set((evs || []).map(e => e.teacher_id));
    const seen = {};
    (circs || []).forEach(c => { if (c.teacher_id && !seen[c.teacher_id]) seen[c.teacher_id] = c.teacher_name || 'محفظ'; });
    total = Object.keys(seen).length;
    pendingNames = Object.keys(seen).filter(id => !done.has(id)).map(id => seen[id]);
  } catch (e) { return; }
  if (!pendingNames.length) return; // قيّم كل محفظيه
  const open = day >= 28;
  const urgent = open && remaining <= 2;
  const grad = urgent ? 'linear-gradient(135deg,#7f1d1d,#dc2626)' : open ? 'linear-gradient(135deg,#744210,#c05621)' : 'linear-gradient(135deg,#14415f,#2b6cb0)';
  const dark = urgent ? '#7f1d1d' : open ? '#744210' : '#14415f';
  const title = !open ? 'تذكير: تقييم المحفظين يبدأ يوم 28' : urgent ? 'تنبيه عاجل: لم تُكمل تقييم المحفظين!' : 'حان موعد تقييم المحفظين';
  const names = pendingNames.slice(0, 3).map(esc).join('، ') + (pendingNames.length > 3 ? ' و' + (pendingNames.length - 3) + ' آخرين' : '');
  const sub = !open
    ? `يُفتح التقييم يوم 28 ويُغلق نهاية ${monthName} — عدد محفظيك: ${total}`
    : `لم تقيّم ${pendingNames.length} من ${total} محفظ لشهر ${monthName}: ${names}`;
  const banner = document.createElement('div');
  banner.id = 'sup-eval-banner';
  banner.style.cssText = `position:fixed; bottom:20px; right:20px; left:20px; max-width:500px; margin:0 auto; background:${grad}; color:white; border-radius:16px; padding:16px 20px; box-shadow:0 8px 30px rgba(0,0,0,0.25); z-index:400; display:flex; align-items:center; gap:14px; flex-wrap:wrap; animation:fadeIn 0.4s ease;`;
  banner.innerHTML = `
    <div style="font-size:28px">⭐</div>
    <div style="flex:1;min-width:180px">
      <div style="font-weight:800;font-size:14px;margin-bottom:4px">${title}</div>
      <div style="font-size:12px;opacity:0.9">${sub}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button onclick="goPage('evaluations');document.getElementById('sup-eval-banner')?.remove()" style="background:white;color:${dark};border:none;border-radius:10px;padding:8px 16px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:800;cursor:pointer">⭐ ${open ? 'ابدأ التقييم' : 'فتح صفحة التقييم'}</button>
      <button onclick="document.getElementById('sup-eval-banner')?.remove()" style="background:rgba(255,255,255,0.15);color:white;border:none;border-radius:10px;padding:8px 12px;font-family:'Cairo',sans-serif;font-size:12px;cursor:pointer">لاحقاً</button>
    </div>`;
  document.body.appendChild(banner);
  // جرس الإشعارات
  const bell = document.getElementById('notif-bell-btn');
  if (bell && open) {
    bell.style.display = 'block';
    bell.style.background = urgent ? 'rgba(220,38,38,0.85)' : 'rgba(192,86,33,0.8)';
    const badge = document.getElementById('notif-badge');
    if (badge) { badge.textContent = '!'; badge.classList.remove('hidden'); }
  }
}

async function checkMonthlyReportReminder() {
  // تأكد أن المستخدم محفظ فقط
  if (!CP || CP.role !== 'teacher') return;

  // إزالة أي بانر سابق
  document.getElementById('report-reminder-banner')?.remove();
  const now = new Date();
  const day = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
  const remainingDays = daysInMonth - day;

  // برتقالي من يوم 25 (تذكير)، وأحمر من يوم 27 حتى نهاية الشهر (عاجل)، أو حتى يرفع المحفظ تقريره
  if (day < 25) return;
  const urgent = day >= 27;
  const rpGrad = urgent ? 'linear-gradient(135deg,#7f1d1d,#dc2626)' : 'linear-gradient(135deg,#744210,#c05621)';
  const rpMain = urgent ? '#dc2626' : '#c05621';
  const rpDark = urgent ? '#7f1d1d' : '#744210';
  const rpTitle = urgent ? 'تنبيه عاجل: لم تُرسل تقريرك الشهري!' : 'تذكير: اقترب موعد تقريرك الشهري';

  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  // هل أرسل التقرير هذا الشهر؟
  const { data: report } = await sb.from('monthly_reports')
    .select('id,status')
    .eq('teacher_id', CU.id)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle();

  if (report?.status === 'submitted') return; // أرسل بالفعل

  // --- تنبيه داخل النظام (بانر) ---
  const banner = document.createElement('div');
  banner.id = 'report-reminder-banner';
  banner.style.cssText = `
    position:fixed; bottom:20px; right:20px; left:20px; max-width:500px; margin:0 auto;
    background:${rpGrad};
    color:white; border-radius:16px; padding:16px 20px;
    box-shadow:0 8px 30px rgba(0,0,0,0.25); z-index:400;
    display:flex; align-items:center; gap:14px; flex-wrap:wrap;
    animation:fadeIn 0.4s ease;
  `;
  banner.innerHTML = `
    <div style="font-size:28px">📋</div>
    <div style="flex:1;min-width:180px">
      <div style="font-weight:800;font-size:14px;margin-bottom:4px">${rpTitle}</div>
      <div style="font-size:12px;opacity:0.85">تبقّى ${remainingDays} ${remainingDays===1?'يوم':'أيام'} على نهاية شهر ${MONTHS_AR[month]} — أرسل تقريرك قبل انتهاء الشهر</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button onclick="goPage('monthly-report');document.getElementById('report-reminder-banner')?.remove()"
        style="background:white;color:${rpDark};border:none;border-radius:10px;padding:8px 16px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:800;cursor:pointer">
        📤 رفع التقرير
      </button>
      <button onclick="document.getElementById('report-reminder-banner')?.remove()"
        style="background:rgba(255,255,255,0.15);color:white;border:none;border-radius:10px;padding:8px 12px;font-family:'Cairo',sans-serif;font-size:12px;cursor:pointer">
        لاحقاً
      </button>
    </div>
  `;
  document.body.appendChild(banner);

  // --- إشعار يومي في جرس المحفظ ---
  // أضف زر الجرس للمحفظ أيضاً
  const bell = document.getElementById('notif-bell-btn');
  if (bell) {
    bell.style.display = 'block';
    bell.style.background = urgent ? 'rgba(220,38,38,0.85)' : 'rgba(192,86,33,0.8)';
    const badge = document.getElementById('notif-badge');
    if (badge) { badge.textContent = '!'; badge.classList.remove('hidden'); }
  }

  // أضف إشعاراً في لوحة الإشعارات
  const list = document.getElementById('notif-list');
  if (list) {
    const item = document.createElement('div');
    item.className = 'notif-item unread';
    item.style.borderRight = '3px solid ' + rpMain;
    item.innerHTML = `
      <div class="notif-icon">📋</div>
      <div class="notif-text">
        <div class="notif-title">${urgent ? 'تقريرك الشهري لم يُرسل بعد' : 'اقترب موعد تقريرك الشهري'}</div>
        <div class="notif-body-text">تبقّى ${remainingDays} ${remainingDays===1?'يوم':'أيام'} على نهاية ${MONTHS_AR[month]} ${year}</div>
        <div class="notif-time" style="color:${rpMain};font-weight:700">اضغط هنا لرفع التقرير الآن</div>
      </div>`;
    item.onclick = () => { goPage('monthly-report'); document.getElementById('notif-panel')?.classList.remove('open'); };
    if (list.querySelector('.empty')) list.innerHTML = '';
    list.prepend(item);
  }
}

function buildNav() {
  const nav = document.getElementById('nav');
  let tabs = [];
  if (CP.role === 'admin') {
    tabs = [
      {id:'dashboard',l:'📊 الرئيسية'},{id:'sup-home',l:'🔔 متابعة الحلقات والنشاط'},{id:'circles',l:'🕌 الحلقات'},
      {id:'teachers',l:'👨‍🏫 المحفظون'},{id:'supervisors',l:'🧑‍💼 المشرفون'},{id:'students',l:'🎓 الطلاب'},
      {id:'memorization',l:'📖 الحضور والحفظ'},{id:'attendance',l:'📅 تعديل الحضور'},{id:'behavior',l:'🌟 السلوك'},
      {id:'evaluations',l:'⭐ تقييم المحفظين'},{id:'reports-view',l:'📊 التقارير الشهرية'},{id:'ideal',l:'🌟 المحفظ المثالي'},{id:'top3',l:'🏆 الفرسان'},
      {id:'parent-messages',l:'✉️ رسائل أولياء الأمور'},{id:'donors',l:'💚 المتبرعون'}
    ];
  } else if (CP.role === 'supervisor') {
    tabs = [{id:'sup-home',l:'🔔 متابعة حلقاتي والنشاط'},{id:'sup-compare',l:'📊 مقارنة الحلقات'},{id:'evaluations',l:'⭐ تقييم المحفظين'},{id:'reports-view',l:'📊 التقارير الشهرية'},{id:'ideal',l:'🌟 المحفظ المثالي'},{id:'top3',l:'🏆 الفرسان'}];
  } else if (CP.role === 'teacher') {
    tabs = [
      {id:'teacher-home',l:'🏠 حلقتي'},{id:'students',l:'🎓 طلابي'},
      {id:'memorization',l:'📖 الحضور والحفظ'},{id:'attendance',l:'📅 تعديل الحضور'},
      {id:'behavior',l:'🌟 السلوك'},{id:'weekly-report',l:'📨 التقرير الأسبوعي'},{id:'monthly-report',l:'📋 التقرير الشهري'},{id:'top3',l:'🏆 الفرسان'}
    ];
  } else {
    tabs = [{id:'parent',l:'👨‍👦 متابعة ابني'}];
  }
  tabs.push({id:'weekly-value',l:'🌟 قيمة الأسبوع'});
  nav.innerHTML = tabs.map(t => `<button class="nb" id="nb-${t.id}" onclick="goPage('${t.id}')">${t.l}</button>`).join('');
}

function goFirstPage() {
  const fp = CP.role==='admin' ? 'dashboard' : CP.role==='supervisor' ? 'sup-home' : CP.role==='teacher' ? 'teacher-home' : 'parent';
  let lp = null;
  try { lp = localStorage.getItem('turath_lastpage_' + CU.id); } catch(e) {}
  goPage(lp && document.getElementById('nb-' + lp) ? lp : fp);
  // إن وُجدت مسودة تسجيل سريع غير محفوظة (أُغلق التطبيق فجأة) نعيد فتحها
  if ((CP.role === 'teacher' || CP.role === 'admin') && qkDraftGet()) setTimeout(() => { openQuick(); }, 600);
}

function goPage(id) {
  // المشرف لا يدخل على صفحات الطلاب والحضور والسلوك
  if (CP?.role === 'supervisor' && ['students','attendance','behavior','memorization'].includes(id)) {
    goPage('sup-home'); return;
  }
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(b => b.classList.remove('active'));
  const pg = document.getElementById('p-'+id), nb = document.getElementById('nb-'+id);
  if (pg) pg.classList.add('active');
  if (nb) nb.classList.add('active');
  navReveal(nb);
  try { if (CU && nb) localStorage.setItem('turath_lastpage_' + CU.id, id); } catch(e) {}
  loadPage(id);
}

// يحرّك شريط التبويبات أفقياً فقط حتى يظهر التبويب المفتوح (لا يحرّك الصفحة)
function navReveal(nb) {
  try {
    const nav = document.getElementById('nav');
    if (!nav || !nb || !nav.scrollTo) return;
    const n = nav.getBoundingClientRect(), b = nb.getBoundingClientRect();
    if (b.left >= n.left && b.right <= n.right) return;
    nav.scrollTo({ left: nav.scrollLeft + (b.left + b.width / 2) - (n.left + n.width / 2), behavior: 'auto' });
  } catch (e) {}
}

function loadPage(id) {
  const loaders = {
    dashboard: loadDash, circles: loadCircles, teachers: loadTeachers,
    supervisors: loadSupervisors, students: loadStudents, attendance: initAtt,
    memorization: () => { loadMemo(); populateMemoStudents(); populateMemoCircleFilter(); },
    behavior: () => { loadBehavior(); populateStudentsForRole('beh-student'); populateSel('beh-circle', CP.role==='teacher'?null:'circles').then(()=>{ if(CP.role==='teacher') sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id).then(({data})=>{ const s=document.getElementById('beh-circle'); if(s&&data) { s.innerHTML='<option value="">اختر الحلقة</option>'+data.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join(''); if(data.length===1){s.value=data[0].id;loadBehStudents();} } }); }); },
    evaluations: loadEvals, top3: loadTop3, ideal: loadIdeal, parent: loadParent,
    'teacher-home': loadTeacherHome, 'sup-home': loadActivity, 'sup-compare': loadSupCompare,
    'weekly-report': initWeeklyReport, 'monthly-report': initMonthlyReport, 'reports-view': initReportsView,
    'donors': loadDonors,
    'parent-messages': loadParentMessages,
    'weekly-value': loadWeeklyValue
  };
  if (loaders[id]) loaders[id]();
}

// ===================== BUILD PAGES (HTML INJECTION) =====================
function buildPages() {
  const root = document.getElementById('content-root');
  root.innerHTML = `

  <div class="page" id="p-dashboard">
    <div class="stitle">📊 لوحة التحكم</div>
    <div class="sgrid">
      <div class="sc"><div class="si">👨‍🏫</div><div><div class="sn" id="st1">—</div><div class="sl">محفظ</div></div></div>
      <div class="sc" style="border-color:var(--gold)"><div class="si" style="background:#fdf1d9">🎓</div><div><div class="sn" id="st2">—</div><div class="sl">طالب</div></div></div>
      <div class="sc" style="border-color:#14568f"><div class="si" style="background:#e0eefb">🕌</div><div><div class="sn" id="st3">—</div><div class="sl">حلقة</div></div></div>
      <div class="sc" style="border-color:#a3262b"><div class="si" style="background:#fbe4e4">📅</div><div><div class="sn" id="st4">—</div><div class="sl">حضور اليوم</div></div></div>
    </div>
    <div id="dash-extra" style="margin-bottom:16px"></div>
    <div class="card"><div class="ch"><h3>📋 آخر سجلات الحفظ</h3></div>
      <div class="cb"><div class="tw"><table><thead><tr><th>الطالب</th><th>من</th><th>إلى</th><th>الإتقان</th><th>التاريخ</th></tr></thead><tbody id="dash-memo"></tbody></table></div></div>
    </div>
  </div>

  <div class="page" id="p-parent-messages">
    <div class="stitle">✉️ رسائل أولياء الأمور <span id="pm-unread-count" style="font-size:13px;color:var(--gold);font-weight:normal;margin-right:8px"></span></div>
    <div style="margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button class="btn btn-o btn-sm" onclick="filterParentMessages('all')" id="pmf-all">الكل</button>
      <button class="btn btn-o btn-sm" onclick="filterParentMessages('unread')" id="pmf-unread">غير المقروءة فقط</button>
      <button class="btn btn-o btn-sm" onclick="loadParentMessages()">🔄 تحديث</button>
    </div>
    <div id="parent-messages-list"></div>
  </div>

  <div class="page" id="p-circles">
    <div class="stitle">🕌 إدارة الحلقات</div>
    <div style="margin-bottom:14px"><button class="btn btn-g" onclick="resetCircleForm()">+ إضافة حلقة</button></div>
    <div class="card"><div class="ch"><h3>قائمة الحلقات</h3><button class="btn btn-o btn-sm" onclick="printTable('قائمة الحلقات','circles-body-table')">🖨️ طباعة</button></div><div class="cb"><div class="tw"><table id="circles-body-table"><thead><tr><th>#</th><th>الحلقة</th><th>المحفظ</th><th>الموعد (من الأحد إلى الأربعاء)</th><th>الموقع</th><th>الطلاب</th><th>إجراءات</th></tr></thead><tbody id="circles-body"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-teachers">
    <div class="stitle">👨‍🏫 إدارة المحفظين</div>
    <div style="margin-bottom:14px"><button class="btn btn-g" onclick="openM('m-teacher')">+ إضافة محفظ</button></div>
    <div class="card"><div class="ch"><h3>قائمة المحفظين</h3><button class="btn btn-o btn-sm" onclick="printTable('قائمة المحفظين','teachers-body-table')">🖨️ طباعة</button></div><div class="cb">
      <div id="teachers-mobile-cards" style="display:none"></div>
      <div class="tw"><table id="teachers-body-table"><thead><tr><th>#</th><th>الصورة</th><th>الاسم</th><th>الرقم المدني</th><th>الهاتف</th><th>الحساب</th><th>متوسط التقييم</th><th>إجراءات</th></tr></thead><tbody id="teachers-body"></tbody></table></div>
    </div></div>
  </div>

  <div class="page" id="p-supervisors">
    <div class="stitle">🧑‍💼 إدارة المشرفين</div>
    <div style="margin-bottom:14px"><button class="btn btn-g" onclick="openM('m-supervisor')">+ إضافة مشرف</button></div>
    <div class="card"><div class="ch"><h3>قائمة المشرفين</h3><button class="btn btn-o btn-sm" onclick="printTable('قائمة المشرفين','supervisors-body-table')">🖨️ طباعة</button></div><div class="cb"><div class="tw"><table id="supervisors-body-table"><thead><tr><th>#</th><th>الاسم</th><th>الرقم المدني</th><th>الهاتف</th><th>الحلقات المُشرف عليها</th><th>إجراءات</th></tr></thead><tbody id="supervisors-body"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-students">
    <div class="stitle">🎓 إدارة الطلاب</div>
    <div style="margin-bottom:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center">
      <button class="btn btn-g" onclick="resetStudentForm()">+ إضافة طالب</button>
      <button class="btn btn-o" id="btn-bulk-parents" style="display:none" onclick="bulkCreateParentAccounts()">👨‍👦 إنشاء حسابات أولياء الأمور</button>
      <select id="filter-circle" class="btn-o" onchange="loadStudents()"><option value="">جميع الحلقات</option></select>
      <input type="text" id="search-students" placeholder="🔍 ابحث باسم الطالب أو رقمه المدني أو المحفظ..." 
        oninput="filterStudentsLocal()" 
        style="flex:1; min-width:200px; padding:8px 14px; border:1.5px solid var(--gray2); border-radius:8px; font-family:'Cairo',sans-serif; font-size:13px; color:var(--ink); background:white; outline:none;">
    </div>
    <div class="card"><div class="ch"><h3>قائمة الطلاب <span id="search-counter" style="font-size:12px;color:var(--gold);font-weight:normal;margin-right:8px"></span></h3><button class="btn btn-o btn-sm" onclick="const fc=document.getElementById('filter-circle');const fcText=fc&&fc.value?fc.options[fc.selectedIndex].text:'جميع الحلقات';printTable('قائمة الطلاب — '+fcText,'students-body-table')">🖨️ طباعة</button></div><div class="cb">
      <div id="students-mobile-cards" style="display:none"></div>
      <div class="tw"><table id="students-body-table"><thead><tr><th>#</th><th>الطالب</th><th>الحلقة</th><th>المحفظ</th><th>الرقم المدني</th><th>النقاط</th><th>إجراءات</th></tr></thead><tbody id="students-body"></tbody></table></div>
    </div></div>
  </div>

  <div class="page" id="p-attendance">
    <div class="stitle">📅 تعديل الحضور (يوم سابق أو حلقة كاملة)</div>
    <div class="card"><div class="cb">
      <div class="fgrid" style="margin-bottom:16px">
        <div class="fg"><label>الحلقة</label><select id="att-circle" onchange="loadAttStudents()"><option value="">اختر الحلقة</option></select></div>
        <div class="fg"><label>التاريخ</label><input type="date" id="att-date" onchange="loadAttStudents()"></div>
      </div>
      <div id="att-list"><div class="empty"><div class="ei">👆</div><p>اختر الحلقة أولاً</p></div></div>
      <div id="att-save" style="display:none;margin-top:16px"><button class="btn btn-g" onclick="saveAtt()">💾 حفظ الحضور</button></div>
    </div></div>
    <div class="card"><div class="ch"><h3>📊 سجل الحضور</h3><button class="btn btn-o btn-sm" onclick="printAttHistory()">🖨️ طباعة</button></div><div class="cb"><div class="tw"><table id="att-hist-table"><thead><tr><th>الطالب</th><th>الحلقة</th><th>التاريخ</th><th>الحالة</th><th>تعديل</th></tr></thead><tbody id="att-hist"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-memorization">
    <div class="stitle">📖 الحضور والحفظ والمراجعة</div>
    <div style="margin-bottom:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center">
      <button class="btn" onclick="openQuick()" style="background:linear-gradient(135deg,#C9A961,#1a5230);color:white;border:none;padding:14px 26px;border-radius:12px;font-family:'Cairo',sans-serif;font-size:16px;font-weight:900;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.25)">📖 تسجيل الحفظ والمراجعة والحضور</button>
      <details style="display:inline-block"><summary style="cursor:pointer;font-size:12px;color:var(--mid);padding:8px 6px;font-weight:700">طرق أخرى للتسجيل ▾</summary><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
      <!-- مجموعة الحفظ -->
      <div style="display:inline-flex;gap:4px;background:#e8f5e9;border:1.5px solid #1a5230;border-radius:12px;padding:4px">
        <button class="btn" onclick="openMemoM('hifz')" style="background:#1a5230;color:white;border:none;padding:8px 14px;border-radius:8px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;cursor:pointer">📖 حفظ فردي</button>
        <button class="btn" onclick="openBulkHifz()" style="background:#2d7a45;color:white;border:none;padding:8px 14px;border-radius:8px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;cursor:pointer">📚 حفظ جماعي</button>
      </div>
      <!-- مجموعة المراجعة -->
      <div style="display:inline-flex;gap:4px;background:#e3eefb;border:1.5px solid #14568f;border-radius:12px;padding:4px">
        <button class="btn" onclick="openMemoM('muraja')" style="background:#14568f;color:white;border:none;padding:8px 14px;border-radius:8px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;cursor:pointer">🔄 مراجعة فردية</button>
        <button class="btn" onclick="openBulkReview()" style="background:#1a6bab;color:white;border:none;padding:8px 14px;border-radius:8px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;cursor:pointer">🔁 مراجعة جماعية</button>
      </div>
      </div></details>
      <select id="memo-circle" class="btn-o" onchange="loadMemo()" style="min-width:140px"><option value="">جميع الحلقات</option></select>
    </div>
    <div class="card"><div class="ch"><h3>سجل الحفظ والمراجعة</h3><button class="btn btn-o btn-sm" onclick="printMemoHistory()">🖨️ طباعة كشف الحلقة</button></div><div class="cb"><div class="tw"><table id="memo-body-table"><thead><tr><th>الطالب</th><th>النوع</th><th>من</th><th>إلى</th><th>الآيات</th><th>الإتقان</th><th>التاريخ</th><th>إجراءات</th></tr></thead><tbody id="memo-body"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-behavior">
    <div class="stitle">🌟 تقييم السلوك الأسبوعي</div>
    <div class="card"><div class="cb">
      <div style="background:#e3f3e8;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:#1d6b3a">
        💡 قيّم سلوك كل طالب <strong>مرة واحدة في الأسبوع</strong> — اضغط "حفظ الكل" عند الانتهاء
      </div>
      <div class="fgrid" style="margin-bottom:14px">
        <div class="fg"><label>الحلقة</label>
          <select id="beh-circle" onchange="loadBehStudents()"><option value="">اختر الحلقة</option></select>
        </div>
        <div class="fg"><label>الأسبوع</label>
          <input type="date" id="beh-week-date" value="${ymdLocal(new Date())}">
        </div>
      </div>
      <div id="beh-students-list"></div>
      <div id="beh-save-area" style="display:none;margin-top:14px">
        <button class="btn-pri" onclick="saveAllBehavior()" style="width:100%;padding:14px;font-size:15px">💾 حفظ تقييمات الأسبوع</button>
      </div>
    </div></div>
    <div class="card" style="margin-top:14px"><div class="ch"><h3>سجل تقييم السلوك</h3><button class="btn btn-o btn-sm" onclick="printBehHistory()">🖨️ طباعة</button></div><div class="cb"><div class="tw"><table id="behavior-body-table"><thead><tr><th>الطالب</th><th>الدرجة</th><th>ملاحظات</th><th>التاريخ</th><th>إجراءات</th></tr></thead><tbody id="behavior-body"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-evaluations">
    <div class="stitle">⭐ تقييم المحفظين</div>
    <div id="eval-notice"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <button class="btn btn-g" onclick="openEvalFor('')">+ تقييم محفظ</button>
      <button class="btn btn-o" onclick="printAllEvalCards()">🏆 التقرير الإجمالي للجروب</button>
    </div>
    <div class="card"><div class="ch"><h3>سجل تقييمات المحفظين</h3></div><div class="cb"><div class="tw"><table id="eval-body-table"><thead><tr><th>المحفظ</th><th>الشهر</th><th>الزيارات</th><th>خطة الحفظ</th><th>توصيات المشرف</th><th>أداء الطالب</th><th>التقرير الأسبوعي</th><th>المواعيد</th><th>إدارة الحلقة</th><th>التفاعل مع القيمة</th><th>تحفيز الفرسان</th><th>المجموع</th><th>إجراءات</th></tr></thead><tbody id="eval-body"></tbody></table></div></div></div>
  </div>

  <div class="page" id="p-ideal">
    <div class="stitle">🌟 المحفظ المثالي</div>
    <div id="ideal-content"></div>
  </div>
  <div class="page" id="p-top3">
    <div class="stitle">🏆 فرسان الحلقات (أفضل 3 طلاب)</div>
    <div style="margin-bottom:18px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <select id="top3-circle" class="btn-o" onchange="loadTop3()"><option value="">اختر حلقة لعرض فرسانها</option></select>
      <select id="top3-period" class="btn-o" onchange="loadTop3()" style="min-width:160px">
        <option value="7" selected>آخر 7 أيام (أسبوع)</option>
        <option value="14">آخر 14 يوماً</option>
        <option value="30">آخر 30 يوماً</option>
        <option value="60">آخر 60 يوماً</option>
        <option value="90">آخر 3 أشهر</option>
        <option value="180">آخر 6 أشهر</option>
        <option value="0">كل الوقت</option>
      </select>
    </div>
    <div id="top3-content"><div class="empty"><div class="ei">🏆</div><p>اختر حلقة لعرض الترتيب</p></div></div>
  </div>

  <!-- صفحة المتبرعين -->
  <div class="page" id="p-donors">
    <div class="stitle">💚 المتبرعون</div>
    <div style="margin-bottom:14px"><button class="btn btn-g" onclick="openAddDonor()">+ إضافة متبرع</button></div>
    <div class="card"><div class="ch"><h3>قائمة المتبرعين</h3></div>
      <div class="cb"><div class="tw"><table><thead><tr><th>#</th><th>اسم المتبرع</th><th>الهاتف</th><th>الحلقات المكفولة</th><th>إجراءات</th></tr></thead>
      <tbody id="donors-body"></tbody></table></div></div>
    </div>
  </div>

  <!-- صفحة تقرير متبرع -->
  <div class="page" id="p-donor-report">
    <div class="stitle">📋 تقرير المتبرع</div>
    <div style="margin-bottom:14px">
      <button class="btn btn-o" onclick="goPage('donors')">← رجوع</button>
    </div>
    <div id="donor-report-content"></div>
  </div>
  <!-- صفحة التقرير الأسبوعي -->
  <div class="page" id="p-weekly-report">
    <div class="card"><div class="cb">
      <div class="fgrid" style="margin-bottom:16px">
        <div class="fg"><label>من تاريخ</label><input type="date" id="weekly-from"></div>
        <div class="fg"><label>إلى تاريخ</label><input type="date" id="weekly-to"></div>
        <div class="fg" id="weekly-circle-wrap"><label>الحلقة</label>
          <select id="weekly-circle"><option value="">اختر الحلقة</option></select>
        </div>
      </div>
      <button class="btn btn-g" onclick="generateWeeklyReport()">🔄 توليد التقرير الأسبوعي</button>
    </div></div>
    <div id="weekly-preview"></div>
  </div>

  <div class="page" id="p-monthly-report">
    <div class="stitle">📋 التقرير الشهري</div>
    <div id="report-teacher-content">
      <div class="card"><div class="cb">
        <div class="fgrid" style="margin-bottom:16px">
          <div class="fg"><label>الشهر</label>
            <select id="report-month">
              <option value="1">يناير</option><option value="2">فبراير</option><option value="3">مارس</option>
              <option value="4">أبريل</option><option value="5">مايو</option><option value="6">يونيو</option>
              <option value="7">يوليو</option><option value="8">أغسطس</option><option value="9">سبتمبر</option>
              <option value="10">أكتوبر</option><option value="11">نوفمبر</option><option value="12">ديسمبر</option>
            </select>
          </div>
          <div class="fg"><label>السنة</label><input type="number" id="report-year" value="2026" min="2024" max="2030"></div>
          <div class="fg" id="report-circle-wrap"><label>الحلقة</label>
            <select id="report-circle"><option value="">اختر الحلقة</option></select>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn btn-g" onclick="generateMonthlyReport()">🔄 توليد التقرير</button>
        </div>
      </div></div>
      <div id="report-preview"></div>
    </div>
  </div>

  <!-- صفحة التقارير - المشرف والمدير -->
  <div class="page" id="p-reports-view">
    <div class="stitle">📊 التقارير الشهرية</div>
    <div class="card"><div class="cb">
      <div class="fgrid" style="margin-bottom:16px">
        <div class="fg"><label>الشهر</label>
          <select id="view-report-month">
            <option value="1">يناير</option><option value="2">فبراير</option><option value="3">مارس</option>
            <option value="4">أبريل</option><option value="5">مايو</option><option value="6">يونيو</option>
            <option value="7">يوليو</option><option value="8">أغسطس</option><option value="9">سبتمبر</option>
            <option value="10">أكتوبر</option><option value="11">نوفمبر</option><option value="12">ديسمبر</option>
          </select>
        </div>
        <div class="fg"><label>السنة</label><input type="number" id="view-report-year" value="2026" min="2024" max="2030"></div>
      </div>
      <button class="btn btn-g" onclick="loadReportsView()">🔍 عرض التقارير</button>
    </div></div>
    <div id="reports-list"></div>
  </div>

  <div class="page" id="p-weekly-value">
    <div class="stitle">🌟 قيمة الأسبوع</div>
    <div id="wv-current"></div>
    <div id="wv-editor"></div>
    <div id="wv-history"></div>
  </div>

  <div class="page" id="p-parent">
    <div class="stitle">👨‍👦 متابعة ابني</div>
    <div id="wv-strip-parent"></div>
    <div id="parent-content"><div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div></div>
  </div>

  <div class="page" id="p-teacher-home">
    <div class="stitle">🏠 حلقتي</div>
    <div id="wv-strip-teacher"></div>
    <div id="teacher-content"><div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div></div>
  </div>

  <div class="page" id="p-sup-home">
    <div id="activity-content"><div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div></div>
  </div>

  <div class="page" id="p-sup-compare">
    <div class="stitle">📊 مقارنة الحلقات</div>
    <div id="sup-compare-content"><div class="empty"><div class="ei">⏳</div><p>جارٍ التحميل...</p></div></div>
  </div>

  `;

  buildModals();
}

// ===================== MODALS =====================
function buildModals() {
  const wrap = document.createElement('div');
  wrap.innerHTML = `

  <div class="mo" id="m-circle"><div class="modal"><div class="mh"><h3>إضافة حلقة</h3><button class="mc" onclick="closeM('m-circle')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>اسم الحلقة</label><input type="text" id="c-name" placeholder="مثل: حلقة الفجر"></div>
    <div class="fg"><label>المحفظ</label><select id="c-teacher"><option value="">اختر محفظاً</option></select></div>
    <div class="fg"><label>محفظ مشارك (اختياري — يرى طلاب الحلقة ويسجّل لهم كالمحفظ)</label><select id="c-coteacher"><option value="">— لا يوجد —</option></select></div>
    <div class="fg"><label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="c-official" checked style="width:auto"> حلقة رسمية (يُحسب نشاطها في متابعة نشاط المحفظ)</label></div>
    <div class="fg"><label>الموعد</label>
      <div style="display:flex;align-items:center;gap:8px;background:var(--gray);border-radius:12px;padding:10px 14px;border:1.5px solid var(--gray2)">
        <span style="color:var(--mid);font-size:13px;white-space:nowrap">من الأحد إلى الأربعاء —</span>
        <select id="c-schedule" style="border:none;background:transparent;font-family:'Cairo',sans-serif;font-size:13px;color:var(--ink);flex:1;outline:none">
          <option value="">اختر الوقت</option>
          <option value="بعد العصر">بعد العصر</option>
          <option value="بعد المغرب">بعد المغرب</option>
          <option value="بعد العشاء">بعد العشاء</option>
        </select>
      </div>
    </div>
    <div class="fg"><label>الموقع (اسم المسجد)</label><input type="text" id="c-location" placeholder="مثال: مسجد زيد بن الأرقم"></div>
    <button class="btn-pri" onclick="saveCircle()">حفظ</button>
  </div></div></div>

  <div class="mo" id="m-teacher"><div class="modal"><div class="mh"><h3>إضافة محفظ</h3><button class="mc" onclick="closeM('m-teacher')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>الاسم الكامل</label><input type="text" id="t-name"></div>
    <div class="fg"><label>الرقم المدني (يُستخدم للدخول)</label><input type="text" id="t-civilid" inputmode="numeric" placeholder="290010112345"></div>
    <div class="fg"><label>كلمة المرور</label><input type="password" id="t-pass" placeholder="كلمة مرور للمحفظ"></div>
    <div class="fg"><label>الهاتف</label><input type="text" id="t-phone"></div>
    <button class="btn-pri" onclick="saveTeacher()">إنشاء حساب المحفظ</button>
  </div></div></div>

  <div class="mo" id="m-supervisor"><div class="modal"><div class="mh"><h3>إضافة مشرف</h3><button class="mc" onclick="closeM('m-supervisor')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>الاسم الكامل</label><input type="text" id="sv-name"></div>
    <div class="fg"><label>الرقم المدني (يُستخدم للدخول)</label><input type="text" id="sv-civilid" inputmode="numeric"></div>
    <div class="fg"><label>كلمة المرور</label><input type="password" id="sv-pass"></div>
    <div class="fg"><label>الهاتف</label><input type="text" id="sv-phone"></div>
    <div class="fg"><label>الحلقات تحت إشرافه</label><select id="sv-circles" multiple style="height:120px"></select></div>
    <button class="btn-pri" onclick="saveSupervisor()">إنشاء حساب المشرف</button>
  </div></div></div>

  <div class="mo" id="m-sup-circles"><div class="modal"><div class="mh"><h3 id="sup-circles-title">تعديل حلقات المشرف</h3><button class="mc" onclick="closeM('m-sup-circles')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>اختر الحلقات</label><div id="sup-circles-checks" style="max-height:280px;overflow-y:auto;border:1px solid #e0d9c8;border-radius:8px;padding:8px;"></div></div>
    <div style="display:flex;gap:8px;margin-top:8px">
    <button class="btn-pri" id="sup-circles-save-btn" style="flex:1">حفظ الحلقات</button>
    <button class="btn btn-o" onclick="Array.from(document.querySelectorAll('#sup-circles-checks input')).forEach(i=>i.checked=false)" style="white-space:nowrap">مسح الكل</button>
    </div>
  </div></div></div>

  <div class="mo" id="m-student"><div class="modal"><div class="mh"><h3>إضافة طالب</h3><button class="mc" onclick="closeM('m-student')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>اسم الطالب</label><input type="text" id="s-name"></div>
    <div class="fg"><label>الحلقة</label><select id="s-circle"><option value="">اختر</option></select></div>
    <div class="fgrid">
      <div class="fg"><label>الرقم المدني للطالب</label><input type="text" id="s-civilid" inputmode="numeric" placeholder="290010112345"></div>
      <div class="fg"><label>تاريخ الميلاد</label><input type="date" id="s-birth"></div>
    </div>
    <div class="fg"><label>العنوان</label><input type="text" id="s-area" placeholder="مثال: الجهراء، حي النعيم، قطعة 5"></div>
    <div class="section-sub">👨‍👦 بيانات ولي الأمر</div>
    <div class="fg"><label>اسم ولي الأمر</label><input type="text" id="s-parent-name" placeholder="الاسم الكامل"></div>
    <div class="fgrid">
      <div class="fg"><label>رقم جوال ولي الأمر (واتساب)</label><input type="tel" id="s-parent-phone" oninput="syncParentPassField()" inputmode="numeric" placeholder="99887766"></div>
      <div class="fg"><label>الرقم المدني لولي الأمر</label><input type="text" id="s-parent-civilid" inputmode="numeric" placeholder="290010112345"></div>
    </div>
    <div class="fg"><label>صلة القرابة</label>
      <select id="s-parent-relation">
        <option value="أب">أب</option>
        <option value="أم">أم</option>
        <option value="أخ">أخ</option>
        <option value="عم">عم</option>
        <option value="خال">خال</option>
        <option value="جد">جد</option>
        <option value="أخرى">أخرى</option>
      </select>
    </div>
    <div class="fg" id="s-parent-pass-wrap"><label>كلمة مرور ولي الأمر <span style="font-size:11px;color:var(--gold)">(اتركه فارغاً للاستخدام التلقائي)</span></label><input type="password" id="s-parent-pass" placeholder="اختياري — تلقائي"></div>
    <div style="background:#e3f3e8;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#1d6b3a">
      💡 أدخل رقم جوال ولي الأمر لإنشاء حسابه تلقائياً — سيدخل برقم جواله وكلمة المرور
    </div>
    <button class="btn-pri" onclick="saveStudent()">حفظ</button>
    <button type="button" class="btn btn-o btn-sm" id="s-parent-reset" onclick="resetParentPass()" style="display:none;margin-top:10px;width:100%">🔑 إعادة كلمة مرور ولي الأمر إلى الافتراضية</button>
  </div></div></div>

  <div class="mo" id="m-quick"><div class="modal" style="max-width:760px"><div class="mh"><h3>تسجيل الحفظ والمراجعة والحضور</h3><button class="mc" onclick="quickClose()">✕</button></div>
  <div class="mb">
    <div class="fgrid qn-keep">
      <div class="fg"><label>الحلقة</label><select id="qk-circle" onchange="quickLoad()"></select></div>
      <div class="fg"><label>التاريخ</label><input type="date" id="qk-date" onchange="quickStatus()"></div>
    </div>
    <div class="fg qn-keep"><label>اتجاه الحفظ (يحدّد السورة التالية تلقائياً)</label>
      <select id="qk-dir" onchange="quickDirChange()"><option value="desc">تنازلي — نظام المركز: من الناس نحو البقرة (الفلق بعد الناس…)</option><option value="asc">تصاعدي — من الفاتحة (البقرة بعد الفاتحة…)</option></select></div>
    <div style="background:#e3f3e8;border-radius:10px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#1d6b3a">
      السورة وآية البداية معبّأتان تلقائياً من آخر نقطة لكل طالب. اكتب فقط آية <strong>"إلى"</strong> لمن حفظ أو راجع، ثم اضغط <strong>حفظ</strong>. يمكنك تسجيل الطلاب على دفعات أثناء الحلقة؛ تبقى الشاشة مفتوحة ويُنزَل من سُجّل له لأسفل القائمة.
    </div>
    <details class="qn-keep" style="margin-bottom:10px;border:1.5px dashed var(--gold);border-radius:10px;padding:8px 12px">
      <summary style="cursor:pointer;font-weight:800;font-size:13px">📚 تطبيق نفس المقطع على كل طلاب الحلقة</summary>
      <div style="margin-top:8px">
        <div class="fgrid">
          <div class="fg"><label>النوع</label><select id="qk-ap-kind"><option value="hifz">📖 حفظ</option><option value="muraja">🔄 مراجعة</option></select></div>
          <div class="fg"><label>من سورة</label><select id="qk-ap-s"></select></div>
        </div>
        <div class="fgrid">
          <div class="fg"><label>من آية</label><input type="number" id="qk-ap-f" min="1" value="1"></div>
          <div class="fg"><label>إلى سورة (اتركها فارغة إن كانت نفسها)</label><select id="qk-ap-ts"></select></div>
        </div>
        <div class="fg"><label>إلى آية</label><input type="number" id="qk-ap-t" min="1"></div>
        <button class="btn btn-o" onclick="quickApplyAll()">تطبيق على الجميع</button>
        <small style="display:block;margin-top:6px;color:var(--mid)">يملأ الحقول لكل الطلاب، وبعدها يمكنك تعديل أي طالب أو مسح آية "إلى" لمن لم يحضر.</small>
      </div>
    </details>
    <div id="qk-summary" style="position:sticky;top:0;z-index:2;background:#fff;padding:8px 4px;border-bottom:1px solid var(--gray2);font-size:13px;font-weight:700;margin-bottom:8px"></div>
    <div id="qk-rows"></div>
    <div style="position:sticky;bottom:0;background:#fff;padding:10px 0;margin-top:10px;border-top:1px solid var(--gray2)">
      <div id="qk-toast" style="display:none;background:#e3f3e8;color:#1d6b3a;border-radius:10px;padding:8px 12px;margin-bottom:8px;font-size:13px;font-weight:700"></div>
      <div style="display:flex;gap:8px">
        <button class="btn-pri" id="qk-save" onclick="quickSave()" style="flex:2">💾 حفظ ما أُدخل (والاستمرار)</button>
        <button class="btn btn-o" onclick="quickFinish()" style="flex:1">✅ إنهاء التسجيل</button>
      </div>
      <button type="button" id="qk-tonew" onclick="qnSwitch(true)" style="display:none;width:100%;margin-top:8px;background:none;border:none;color:var(--gm);font-family:'Cairo',sans-serif;font-weight:700;font-size:13px;text-decoration:underline;cursor:pointer;min-height:40px">الانتقال إلى الشاشة الجديدة</button>
    </div>
    <button type="button" class="qn-keep qn-only btn btn-o" onclick="qnSwitch(false)">الرجوع إلى الشاشة السابقة</button>
    <div id="qn" class="qn-part"></div><div id="qn-toast" class="qn-part" role="status"></div><div id="qn-surahs" class="qn-part"></div>
  </div></div></div>
  <div class="mo" id="m-memo"><div class="modal"><div class="mh"><h3 id="memo-title">تسجيل حفظ</h3><button class="mc" onclick="closeM('m-memo')">✕</button></div>
  <div class="mb">
    <input type="hidden" id="memo-type">
    <div class="fg"><label>الطالب</label><select id="memo-student" onchange="onMemoStudentChange()"><option value="">اختر</option></select></div>
    <div id="memo-last-info"></div>
    <div class="fg"><label>التاريخ</label><input type="date" id="memo-date"></div>
    <div class="fgrid">
      <div class="fg"><label>من سورة</label><select id="memo-sf" onchange="populateVerseSelect('memo-af','memo-sf')"><option value="">اختر</option></select></div>
      <div class="fg"><label>من آية</label><select id="memo-af" onchange="calcTotalVerses()"><option value="">اختر</option></select></div>
    </div>
    <div class="fgrid">
      <div class="fg"><label>إلى سورة</label><select id="memo-st" onchange="populateVerseSelect('memo-at','memo-st')"><option value="">اختر</option></select></div>
      <div class="fg"><label>إلى آية</label><select id="memo-at" onchange="calcTotalVerses()"><option value="">اختر</option></select></div>
    </div>
    <div class="fg"><label>عدد الآيات</label><input type="number" id="memo-v" placeholder="0" readonly style="background:#f5f5f5"></div>
    <div class="fg"><label>درجة الإتقان</label>
      <select id="memo-m"><option value="excellent">⭐ ممتاز</option><option value="very_good">👍 جيد جداً</option><option value="good">✅ جيد</option><option value="weak">⚠️ ضعيف</option></select>
    </div>
    <div class="fg"><label>ملاحظات</label><textarea id="memo-n" rows="2"></textarea></div>
    <button class="btn-pri" onclick="saveMemo()">حفظ</button>
  </div></div></div>

  <div class="mo" id="m-bulk-hifz"><div class="modal" style="max-width:520px"><div class="mh"><h3>تسجيل حفظ جماعي</h3><button class="mc" onclick="closeM('m-bulk-hifz')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>التاريخ</label><input type="date" id="bulk-date"></div>
    <div class="fgrid">
      <div class="fg"><label>من سورة</label><select id="bulk-sf" onchange="populateVerseSelect('bulk-af','bulk-sf')"><option value="">اختر</option></select></div>
      <div class="fg"><label>من آية</label><select id="bulk-af" onchange="calcBulkVerses()"><option value="">اختر</option></select></div>
    </div>
    <div class="fgrid">
      <div class="fg"><label>إلى سورة</label><select id="bulk-st" onchange="populateVerseSelect('bulk-at','bulk-st')"><option value="">اختر</option></select></div>
      <div class="fg"><label>إلى آية</label><select id="bulk-at" onchange="calcBulkVerses()"><option value="">اختر</option></select></div>
    </div>
    <div class="fg"><label>عدد الآيات</label><input type="number" id="bulk-v" readonly style="background:#f5f5f5"></div>
    <div class="fg"><label>درجة الإتقان</label>
      <select id="bulk-m"><option value="excellent">⭐ ممتاز</option><option value="very_good">👍 جيد جداً</option><option value="good">✅ جيد</option><option value="weak">⚠️ ضعيف</option></select>
    </div>
    <div class="fg"><label>الطلاب الحاضرون</label>
      <div id="bulk-students" style="max-height:200px;overflow-y:auto;border:1px solid #ddd;border-radius:8px;padding:8px"></div>
    </div>
    <div style="display:flex;gap:8px;margin-top:4px">
      <button class="btn btn-g" style="flex:1" onclick="saveBulkHifz()">💾 حفظ للجميع</button>
      <button class="btn-o" style="flex:0 0 auto" onclick="toggleAllBulk()">تحديد الكل</button>
    </div>
  </div></div></div>

  <!-- نافذة المراجعة الجماعية -->
  <div class="mo" id="m-bulk-review"><div class="modal" style="max-width:520px"><div class="mh"><h3>تسجيل مراجعة جماعية</h3><button class="mc" onclick="closeM('m-bulk-review')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>التاريخ</label><input type="date" id="bulk-rev-date"></div>
    <div class="fgrid">
      <div class="fg"><label>من سورة</label><select id="bulk-rev-sf" onchange="populateVerseSelect('bulk-rev-af','bulk-rev-sf')"><option value="">اختر</option></select></div>
      <div class="fg"><label>من آية</label><select id="bulk-rev-af"><option value="">اختر</option></select></div>
    </div>
    <div class="fgrid">
      <div class="fg"><label>إلى سورة</label><select id="bulk-rev-st" onchange="populateVerseSelect('bulk-rev-at','bulk-rev-st')"><option value="">اختر</option></select></div>
      <div class="fg"><label>إلى آية</label><select id="bulk-rev-at"><option value="">اختر</option></select></div>
    </div>
    <div class="fg"><label>درجة الإتقان</label>
      <select id="bulk-rev-m"><option value="excellent">⭐ ممتاز</option><option value="very_good">👍 جيد جداً</option><option value="good">✅ جيد</option><option value="weak">⚠️ ضعيف</option></select>
    </div>
    <div class="fg"><label>الطلاب</label>
      <div id="bulk-rev-students" style="max-height:200px;overflow-y:auto;border:1px solid #ddd;border-radius:8px;padding:8px"></div>
    </div>
    <div style="display:flex;gap:8px;margin-top:4px">
      <button class="btn btn-g" style="flex:1;background:#14568f" onclick="saveBulkReview()">💾 تسجيل للجميع</button>
      <button class="btn-o" style="flex:0 0 auto" onclick="toggleAllBulkReview()">تحديد الكل</button>
    </div>
  </div></div></div>

  <!-- نافذة الإجازة -->
  <div class="mo" id="m-leave"><div class="modal" style="max-width:400px"><div class="mh"><h3>✈ تسجيل إجازة/سفر</h3><button class="mc" onclick="closeM('m-leave')">✕</button></div>
  <div class="mb">
    <div id="leave-student-name" style="font-weight:700;font-size:15px;margin-bottom:14px;color:var(--gd)"></div>
    <div class="fgrid">
      <div class="fg"><label>من تاريخ</label><input type="date" id="leave-from"></div>
      <div class="fg"><label>إلى تاريخ</label><input type="date" id="leave-to"></div>
    </div>
    <div class="fg"><label>السبب</label>
      <select id="leave-reason">
        <option value="سفر">✈ سفر</option>
        <option value="مرض">🏥 مرض</option>
        <option value="ظرف عائلي">👨‍👩‍👧 ظرف عائلي</option>
        <option value="أخرى">📝 أخرى</option>
      </select>
    </div>
    <div class="fg"><label>ملاحظات</label><input type="text" id="leave-notes" placeholder="اختياري"></div>
    <button class="btn btn-g" style="width:100%;margin-top:8px" onclick="saveLeave()">💾 حفظ الإجازة</button>
  </div></div></div>

  <div class="mo" id="m-behavior"><div class="modal"><div class="mh"><h3>تسجيل تقييم سلوك</h3><button class="mc" onclick="closeM('m-behavior')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>الطالب</label><select id="beh-student"><option value="">اختر</option></select></div>
    <div class="fg"><label>التاريخ</label><input type="date" id="beh-date"></div>
    <div class="fg"><label>تقييم السلوك</label>
      <div class="stars">
        <input type="radio" name="beh-s" id="beh-5" value="5" checked><label for="beh-5">★</label>
        <input type="radio" name="beh-s" id="beh-4" value="4"><label for="beh-4">★</label>
        <input type="radio" name="beh-s" id="beh-3" value="3"><label for="beh-3">★</label>
        <input type="radio" name="beh-s" id="beh-2" value="2"><label for="beh-2">★</label>
        <input type="radio" name="beh-s" id="beh-1" value="1"><label for="beh-1">★</label>
      </div>
    </div>
    <div class="fg"><label>ملاحظات</label><textarea id="beh-notes" rows="2" placeholder="أدب، تعاون، التزام بالهدوء..."></textarea></div>
    <button class="btn-pri" onclick="saveBehavior()">حفظ</button>
  </div></div></div>

  <div class="mo" id="m-eval"><div class="modal"><div class="mh"><h3>تقييم محفظ</h3><button class="mc" onclick="closeM('m-eval')">✕</button></div>
  <div class="mb">
    <div class="fg"><label>المحفظ</label><select id="ev-teacher" onchange="loadEvWeeklyLog()"><option value="">اختر</option></select></div>
    <div class="fgrid">
      <div class="fg"><label>شهر التقييم</label>
        <select id="ev-month" onchange="onEvPeriodChange()">${['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'].map((n,i)=>`<option value="${i+1}">${n}</option>`).join('')}</select>
      </div>
      <div class="fg"><label>السنة</label>
        <select id="ev-year" onchange="onEvPeriodChange()">${[2024,2025,2026,2027,2028,2029,2030].map(y=>`<option value="${y}">${y}</option>`).join('')}</select>
      </div>
    </div>

    <!-- عدد الزيارات (بدون درجة) -->
    <div class="fg"><label>عدد الزيارات الإشرافية</label>
      <div style="display:flex;gap:10px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;padding:8px 16px;border-radius:10px;border:2px solid var(--gray2);font-size:13px">
          <input type="radio" name="ev-visits" value="1" style="accent-color:var(--gd)"> زيارة واحدة
        </label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;padding:8px 16px;border-radius:10px;border:2px solid var(--gray2);font-size:13px">
          <input type="radio" name="ev-visits" value="2" checked style="accent-color:var(--gd)"> زيارتان
        </label>
      </div>
    </div>

    <!-- البنود الستة من 10 -->
    <div style="background:var(--gray);border-radius:12px;padding:14px;margin-bottom:12px">
      <div style="font-size:12px;color:var(--mid);margin-bottom:10px">التقييم من 10 درجات لكل بند — المجموع الكلي: <strong id="eval-total-display">30/60</strong></div>
      ${[
        ['s1','الالتزام بخطة الحفظ والمراجعة'],
        ['s2','الالتزام بتوصيات المشرف'],
        ['s3','التركيز مع أداء الطالب وتصحيح الأخطاء'],
        ['s4','إرسال التقرير الأسبوعي للطلبة'],
        ['s5','الالتزام بمواعيد الحلقة'],
        ['s6','إدارة وتنظيم الحلقة'],
        ['s7','التفاعل مع القيمة التربوية الشهرية'],
        ['s8','تحفيز الطلبة من خلال تفعيل فرسان الحلقة']
      ].map(([name, label]) => `
        <div id="ev-${name}-wrap" style="margin-bottom:12px${(name==='s7'||name==='s8')?';display:none':''}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <label style="font-size:13px;font-weight:600">${label}</label>
            <span id="${name}-val" style="font-size:14px;font-weight:800;color:var(--gd);min-width:30px;text-align:center">5</span>
          </div>
          <input type="range" name="${name}" id="${name}" min="1" max="10" value="5" step="1"
            style="width:100%;accent-color:var(--gd)"
            oninput="document.getElementById('${name}-val').textContent=this.value;updateEvalTotal()">
          <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--mid);margin-top:2px">
            <span>1 ضعيف</span><span>5 متوسط</span><span>10 ممتاز</span>
          </div>
        </div>`).join('')}
    </div>

    <div id="ev-new-note" style="font-size:12px;color:#8a6d12;background:#fff8e1;border:1px dashed #e3c36a;border-radius:10px;padding:8px 12px;margin-bottom:12px">🆕 ابتداءً من تقييم شهر نوفمبر 2026 يُضاف بندان: «التفاعل مع القيمة التربوية الشهرية» و«تحفيز الطلبة من خلال تفعيل فرسان الحلقة» (المجموع من 80).</div>
    <div class="fg"><label>ملاحظات وتوصيات</label><textarea id="ev-notes" rows="3" placeholder="أدخل ملاحظاتك وتوصياتك للمحفظ..."></textarea></div>
    <button class="btn-pri" onclick="saveEval()">حفظ التقييم</button>
  </div></div></div>

  <div class="mo" id="m-change-pass"><div class="modal"><div class="mh"><h3>🔑 تغيير كلمة المرور</h3><button class="mc" onclick="closeM('m-change-pass')">✕</button></div>
  <div class="mb">
    <div id="pass-alert"></div>
    <div class="fg"><label>كلمة المرور الجديدة</label><input type="password" id="new-pass" placeholder="أدخل كلمة مرور جديدة"></div>
    <div class="fg"><label>تأكيد كلمة المرور</label><input type="password" id="new-pass2" placeholder="أعد كتابة كلمة المرور"></div>
    <button class="btn-pri" onclick="changePassword()">حفظ كلمة المرور</button>
  </div></div></div>

  <div class="mo" id="m-delete-account"><div class="modal"><div class="mh"><h3>🗑️ حذف الحساب</h3><button class="mc" onclick="closeM('m-delete-account')">✕</button></div>
  <div class="mb">
    <div id="del-alert"></div>
    <p style="line-height:1.9;font-size:14px;margin-bottom:10px">سيتم حذف حسابك وبياناتك الشخصية نهائياً ولا يمكن التراجع عن ذلك، ولن تتمكن من الدخول بهذا الحساب بعد الآن.<br><b>اكتب كلمة «حذف» للتأكيد</b></p>
    <div class="fg"><input type="text" id="del-confirm" placeholder="حذف" autocomplete="off"></div>
    <button class="btn-pri" id="del-btn" style="background:#b3261e" onclick="deleteMyAccount()">حذف حسابي نهائياً</button>
  </div></div></div>

  <div class="mo" id="m-points"><div class="modal"><div class="mh"><h3>منح النقاط</h3><button class="mc" onclick="closeM('m-points')">✕</button></div>
  <div class="mb">
    <input type="hidden" id="pts-sid">
    <div class="fg"><label>الطالب</label><input type="text" id="pts-sname" readonly></div>
    <div class="fg"><label>النقاط</label><input type="number" id="pts-amt" value="10" min="1" max="100"></div>
    <div class="fg"><label>السبب</label><select id="pts-reason"><option>حفظ ممتاز</option><option>مراجعة متقنة</option><option>حضور منتظم</option><option>تميز في الحلقة</option><option>ختم جزء</option><option>سلوك متميز</option></select></div>
    <button class="btn-pri" onclick="savePts()">منح النقاط</button>
  </div></div></div>

  <!-- MODAL: إضافة متبرع -->
  <div class="mo" id="m-donor"><div class="modal"><div class="mh"><h3 id="donor-modal-title">إضافة متبرع</h3><button class="mc" onclick="closeM('m-donor')">✕</button></div>
  <div class="mb">
    <div id="donor-alert"></div>
    <div class="fg"><label>اسم المتبرع</label><input type="text" id="donor-name" placeholder="الاسم الكامل"></div>
    <div class="fg"><label>رقم الهاتف (واتساب)</label><input type="tel" id="donor-phone" placeholder="99887766" inputmode="numeric"></div>
    <div class="fg"><label>ملاحظات</label><textarea id="donor-notes" rows="2" placeholder="أي ملاحظات إضافية..."></textarea></div>
    <div class="fg"><label>الحلقات المكفولة</label>
      <div id="donor-circles-checks" style="max-height:200px;overflow-y:auto;border:1px solid var(--gray2);border-radius:10px;padding:10px;"></div>
    </div>
    <button class="btn-pri" onclick="saveDonor()">حفظ</button>
  </div></div></div>

  <!-- MODAL: تقرير متبرع مفصّل -->
  <div class="mo" id="m-donor-report"><div class="modal wide"><div class="mh">
    <div>
      <h3 id="donor-report-title">تقرير المتبرع</h3>
      <div style="display:flex;gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
        <select id="donor-report-month" style="padding:6px 10px;border:1.5px solid var(--gray2);border-radius:8px;font-family:'Cairo',sans-serif;font-size:12px" onchange="refreshDonorReport()">
          <option value="1">يناير</option><option value="2">فبراير</option><option value="3">مارس</option>
          <option value="4">أبريل</option><option value="5">مايو</option><option value="6">يونيو</option>
          <option value="7">يوليو</option><option value="8">أغسطس</option><option value="9">سبتمبر</option>
          <option value="10">أكتوبر</option><option value="11">نوفمبر</option><option value="12">ديسمبر</option>
        </select>
        <input type="number" id="donor-report-year" value="2026" min="2024" max="2030"
          style="padding:6px 10px;border:1.5px solid var(--gray2);border-radius:8px;font-family:'Cairo',sans-serif;font-size:12px;width:80px"
          onchange="refreshDonorReport()">
        <span style="font-size:11px;color:var(--mid)">اختر الشهر ثم اضغط تحديث</span>
        <button class="btn btn-g btn-sm" onclick="refreshDonorReport()">🔄 تحديث</button>
      </div>
    </div>
    <button class="mc" onclick="closeM('m-donor-report')">✕</button>
  </div>
  <div class="mb" id="donor-report-body"></div>
  </div></div>
  <!-- MODAL: ملاحظة ولي الأمر -->
  <div class="mo" id="m-parent-note"><div class="modal"><div class="mh">
    <h3>✍️ ملاحظة للمركز</h3>
    <button class="mc" onclick="closeM('m-parent-note')">✕</button>
  </div>
  <div class="mb">
    <p style="font-size:13px;color:var(--mid);margin-bottom:14px">يمكنك مشاركة أي ملاحظة أو شكر أو اقتراح مع إدارة المركز</p>
    <div class="fg"><label>نوع الرسالة</label>
      <select id="parent-note-type">
        <option value="ملاحظة">📝 ملاحظة</option>
        <option value="شكر">🌹 شكر وتقدير</option>
        <option value="اقتراح">💡 اقتراح</option>
        <option value="استفسار">❓ استفسار</option>
      </select>
    </div>
    <div class="fg"><label>الرسالة</label>
      <textarea id="parent-note-text" rows="5" maxlength="1000" placeholder="اكتب رسالتك هنا..." style="width:100%;padding:12px;border:1.5px solid var(--gray2);border-radius:12px;font-family:'Cairo',sans-serif;font-size:14px;resize:vertical"></textarea>
    </div>
    <button class="btn-pri" onclick="sendParentNote()">📤 إرسال للمركز</button>
  </div></div></div>

  <!-- MODAL: بطاقة الإنجاز -->
  <div class="mo" id="m-achievement-card"><div class="modal wide"><div class="mh">
    <h3>🏅 بطاقة الإنجاز</h3>
    <button class="mc" onclick="closeM('m-achievement-card')">✕</button>
  </div>
  <div class="mb">
    <!-- فلتر الفترة -->
    <div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;align-items:flex-end">
      <div class="fg" style="flex:1;min-width:120px;margin:0">
        <label>الفترة</label>
        <select id="ach-period" onchange="onAchPeriodChange()">
          <option value="month">شهر محدد</option>
          <option value="all">إجمالي كل الأشهر</option>
          <option value="custom" id="ach-custom-option" style="display:none">فترة مخصصة</option>
        </select>
      </div>
      <div id="ach-month-wrap" class="fg" style="flex:1;min-width:120px;margin:0">
        <label>الشهر</label>
        <select id="ach-month">
          <option value="1">يناير</option><option value="2">فبراير</option>
          <option value="3">مارس</option><option value="4">أبريل</option>
          <option value="5">مايو</option><option value="6">يونيو</option>
          <option value="7">يوليو</option><option value="8">أغسطس</option>
          <option value="9">سبتمبر</option><option value="10">أكتوبر</option>
          <option value="11">نوفمبر</option><option value="12">ديسمبر</option>
        </select>
      </div>
      <div id="ach-year-wrap" class="fg" style="flex:1;min-width:100px;margin:0">
        <label>السنة</label>
        <select id="ach-year">
          <option value="2026">2026</option>
          <option value="2025">2025</option>
          <option value="2024">2024</option>
        </select>
      </div>
      <div id="ach-custom-from-wrap" class="fg" style="flex:1;min-width:130px;margin:0;display:none">
        <label>من تاريخ</label>
        <input type="date" id="ach-custom-from">
      </div>
      <div id="ach-custom-to-wrap" class="fg" style="flex:1;min-width:130px;margin:0;display:none">
        <label>إلى تاريخ</label>
        <input type="date" id="ach-custom-to">
      </div>
      <button class="btn-g" onclick="generateAchievementCard()" style="white-space:nowrap">🔄 توليد</button>
    </div>
    <div id="achievement-card-content"><div class="empty"><div class="ei">🏅</div><p>اضغط "توليد" لعرض البطاقة</p></div></div>
    <div id="ach-action-btns" style="display:none;display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
      <button class="btn-pri" onclick="saveCardAsImage()" style="flex:1">📸 حفظ كصورة</button>
      <button class="btn-pri" onclick="shareAchievementPdf()" style="flex:1;background:linear-gradient(135deg,#25D366,#128C7E)">📤 مشاركة واتساب</button>
    </div>
  </div></div></div>

  <div class="mo" id="m-report-view"><div class="modal wide"><div class="mh"><h3 id="report-view-title">التقرير الشهري</h3><button class="mc" onclick="closeM('m-report-view')">✕</button></div>
  <div class="mb" id="report-view-body"></div>
  </div></div>

  <!-- MODAL: تعديل سجل الحفظ/المراجعة -->
  <div class="mo" id="m-edit-memo"><div class="modal"><div class="mh">
    <h3 id="edit-memo-title">تعديل سجل الحفظ</h3>
    <button class="mc" onclick="closeM('m-edit-memo')">✕</button>
  </div>
  <div class="mb">
    <div id="edit-memo-student" style="font-weight:800;color:var(--gd);margin-bottom:10px"></div>
    <div class="fg"><label>التاريخ</label><input type="date" id="edit-memo-date"></div>
    <div class="fgrid">
      <div class="fg"><label>من سورة</label><select id="edit-memo-sf" onchange="editMemoFillVerses('edit-memo-af','edit-memo-sf')"></select></div>
      <div class="fg"><label>من آية</label><select id="edit-memo-af" onchange="editMemoCalc()"></select></div>
    </div>
    <div class="fgrid">
      <div class="fg"><label>إلى سورة</label><select id="edit-memo-st" onchange="editMemoFillVerses('edit-memo-at','edit-memo-st')"></select></div>
      <div class="fg"><label>إلى آية</label><select id="edit-memo-at" onchange="editMemoCalc()"></select></div>
    </div>
    <div class="fg" id="edit-memo-v-wrap"><label>عدد الآيات</label><input type="number" id="edit-memo-v" readonly style="background:#f5f5f5"></div>
    <div class="fg">
      <label>درجة الإتقان</label>
      <select id="edit-memo-mastery"><option value="excellent">ممتاز</option><option value="very_good">جيد جداً</option><option value="good">جيد</option><option value="weak">ضعيف</option></select>
    </div>
    <div class="fg">
      <label>الملاحظات</label>
      <textarea id="edit-memo-notes" rows="3" placeholder="ملاحظات اختيارية..." style="width:100%;padding:12px;border:1.5px solid var(--gray2);border-radius:12px;font-family:'Cairo',sans-serif;font-size:14px;resize:vertical"></textarea>
    </div>
    <button class="btn-pri" onclick="saveEditMemo()">💾 حفظ التعديل</button>
  </div></div></div>

  `;
  document.body.appendChild(wrap);
}

function previewPhoto(inputId, holderId) {
  const input = document.getElementById(inputId);
  const holder = document.getElementById(holderId);
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = e => { holder.innerHTML = `<img src="${e.target.result}">`; holder.appendChild(input); };
    reader.readAsDataURL(input.files[0]);
  }
}

// ===== صور خاصة: تحويل روابط التخزين العامة إلى روابط موقّعة مؤقتة (تعمل سواء كان المجلد عاماً أو خاصاً) =====
const _signCache = {};
function parseStorageUrl(u) {
  const m = /\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/([^?]+)/.exec(u || '');
  return m ? { bucket: m[1], path: decodeURIComponent(m[2]) } : null;
}
async function signedPhotoUrl(url) {
  const p = parseStorageUrl(url);
  if (!p) return url;
  const c = _signCache[url];
  if (c && c.exp > Date.now()) return c.url;
  try {
    const { data, error } = await sb.storage.from(p.bucket).createSignedUrl(p.path, 3600);
    if (error || !data || !data.signedUrl) return url;
    _signCache[url] = { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 };
    return data.signedUrl;
  } catch (e) { return url; }
}
async function openPrivatePhoto(url) {
  const w = window.open('', '_blank');
  const u = await signedPhotoUrl(url);
  if (w) w.location.href = u; else window.location.href = u;
}
function signOneImg(img) {
  const src = img.getAttribute('src') || '';
  if (!/\/storage\/v1\/object\/public\//.test(src)) return;
  signedPhotoUrl(src).then(u => { if (u && u !== src && img.getAttribute('src') === src) img.setAttribute('src', u); });
}
try {
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'IMG') signOneImg(n); else if (n.querySelectorAll) n.querySelectorAll('img').forEach(signOneImg);
  }))).observe(document.documentElement, { childList: true, subtree: true });
} catch (e) {}
async function populateModals(id) {
  if (id==='m-circle') { await populateSel('c-teacher','teachers'); const ct = document.getElementById('c-coteacher'); if (ct) ct.innerHTML = '<option value="">— لا يوجد —</option>' + document.getElementById('c-teacher').innerHTML.replace('<option value="">اختر محفظاً</option>',''); }
  if (id==='m-student') {
    if (CP.role === 'teacher') {
      // المحفظ يرى حلقاته فقط
      const { data } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id).order('name');
      const sel = document.getElementById('s-circle');
      if (sel) {
        sel.innerHTML = '<option value="">اختر الحلقة</option>' + (data?.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')||'');
        // إن كان للمحفظ حلقة واحدة فقط نختارها تلقائياً
        if (data && data.length === 1) sel.value = data[0].id;
      }
    } else {
      await populateSel('s-circle','circles');
    }
  }
  if (id==='m-memo') { populateSurahSelects(); }
  if (id==='m-eval') {
    if (CP.role === 'supervisor') {
      // المشرف يرى فقط محفظي حلقاته
      const { data: links } = await sb.from('supervisor_circles').select('circle_id').eq('supervisor_id', CU.id);
      const circleIds = links?.map(l => l.circle_id) || [];
      const { data: teachers } = await sb.from('circles').select('teacher_id,teacher_name').in('id', circleIds);
      const unique = []; const seen = new Set();
      teachers?.forEach(t => { if (t.teacher_id && !seen.has(t.teacher_id)) { seen.add(t.teacher_id); unique.push(t); } });
      const sel = document.getElementById('ev-teacher');
      sel.innerHTML = '<option value="">اختر المحفظ</option>' + unique.map(t => `<option value="${t.teacher_id}">${esc(t.teacher_name)||t.teacher_id}</option>`).join('');
    } else {
      await populateSel('ev-teacher','teachers');
    }
  }
  if (id==='m-supervisor') await populateMultiSel('sv-circles');
}

async function populateSel(selId, type) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  if (type === 'circles') {
    const data = await cachedFetch('circles_list', async () => {
      const { data } = await sb.from('circles').select('id,name').order('name');
      return data;
    }, 120000);
    const isFilter = selId.includes('filter') || selId === 'att-circle' || selId === 'top3-circle';
    sel.innerHTML = (isFilter ? '<option value="">الكل</option>' : '<option value="">اختر الحلقة</option>') + (data?.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')||'');
  } else if (type === 'teachers') {
    const data = await cachedFetch('teachers_list', async () => {
      const { data } = await sb.from('profiles').select('id,full_name,activity_excluded').eq('role','teacher').order('full_name');
      return data;
    }, 120000);
    const tList = selId === 'ev-teacher' ? (data||[]).filter(t=>!t.activity_excluded) : (data||[]); // الحسابات المستبعدة (التجريبية) لا تدخل في التقييم
    sel.innerHTML = '<option value="">اختر المحفظ</option>' + tList.map(t=>`<option value="${t.id}">${esc(t.full_name)}</option>`).join('');
  } else if (type === 'students-full') {
    const { data } = await sb.from('students').select('id,full_name,circles(name,teacher_name)').order('full_name');
    sel.innerHTML = '<option value="">اختر الطالب</option>' + (data?.map(s=>`<option value="${s.id}">${esc(s.full_name)} — ${esc(s.circles?.name)||'—'}</option>`).join('')||'');
  }
}

async function populateMultiSel(selId) {
  const { data } = await sb.from('circles').select('id,name').order('name');
  const sel = document.getElementById(selId);
  if (sel && data) sel.innerHTML = data.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

// ===================== معالج الأخطاء العالمي =====================
function showGlobalError(msg) {
  const existing = document.getElementById('global-err-banner');
  if (existing) existing.remove();
  const banner = document.createElement('div');
  banner.id = 'global-err-banner';
  banner.style.cssText = 'position:fixed;top:70px;right:16px;left:16px;max-width:500px;margin:0 auto;background:#fbe4e4;border:1.5px solid #a3262b;color:#a3262b;border-radius:12px;padding:12px 16px;font-size:13px;z-index:600;display:flex;align-items:center;justify-content:space-between;gap:10px;box-shadow:0 4px 16px rgba(163,38,43,0.15)';
  banner.innerHTML = `<span>⚠️ ${esc(msg)}</span><button onclick="document.getElementById('global-err-banner')?.remove()" style="background:none;border:none;cursor:pointer;font-size:16px;color:#a3262b">✕</button>`;
  document.body.appendChild(banner);
  setTimeout(() => banner.remove(), 6000);
}

