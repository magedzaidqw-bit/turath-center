// ===================== ATTENDANCE =====================
async function initAtt() {
  document.getElementById('att-date').value = today();
  const sel = document.getElementById('att-circle');
  if (CP.role === 'teacher') {
    const { data: circles } = await sb.from('circles').select('id,name').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
    if (circles?.length) {
      sel.innerHTML = '<option value="">اختر الحلقة</option>' + circles.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
      if (circles.length === 1) { sel.value = circles[0].id; loadAttStudents(); }
    }
  } else if (CP.role === 'supervisor') {
    const { data: links } = await sb.from('supervisor_circles').select('circle_id').eq('supervisor_id', CU.id);
    if (links?.length) {
      const ids = links.map(l => l.circle_id);
      const { data: circles } = await sb.from('circles').select('id,name').in('id', ids);
      sel.innerHTML = '<option value="">اختر الحلقة</option>' + (circles||[]).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    }
  } else {
    await populateSel('att-circle','circles');
  }
  loadAttHist();
}
let currentLeaveStudentId = null;

function openLeaveModal(sid, name) {
  currentLeaveStudentId = sid;
  document.getElementById('leave-student-name').textContent = name;
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('leave-from').value = today;
  document.getElementById('leave-to').value = today;
  openM('m-leave');
}

async function saveLeave() {
  const from = document.getElementById('leave-from').value;
  const to = document.getElementById('leave-to').value;
  const reason = document.getElementById('leave-reason').value;
  const notes = document.getElementById('leave-notes').value;
  if (!from || !to) { alert('يرجى تحديد التاريخ'); return; }
  if (to < from) { alert('تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية'); return; }
  
  const { error } = await sb.from('student_leave').insert({
    student_id: currentLeaveStudentId,
    from_date: from,
    to_date: to,
    reason,
    notes,
    recorded_by: CU.id
  });
  
  if (error) { alert('خطأ: ' + error.message); return; }
  
  // تعيين حالة الطالب كبعذر في الحضور
  attData[currentLeaveStudentId] = 'excused';
  setAttQuick(currentLeaveStudentId, 'e');
  
  alert('✅ تم تسجيل الإجازة');
  closeM('m-leave');
}

async function checkStudentLeaves(studentIds) {
  const today = new Date().toISOString().split('T')[0];
  const { data } = await sb.from('student_leave')
    .select('student_id')
    .lte('from_date', today)
    .gte('to_date', today)
    .in('student_id', studentIds);
  return new Set((data||[]).map(r => r.student_id));
}

async function loadAttStudents() {
  const cid = v('att-circle'), list = document.getElementById('att-list'), sv = document.getElementById('att-save');
  attData = {};
  if (!cid) { list.innerHTML = emptyDiv('👆','اختر الحلقة'); sv.style.display='none'; return; }

  const { data } = await sb.from('students').select('id,full_name').eq('circle_id',cid).order('full_name');
  if (!data?.length) { list.innerHTML = emptyDiv('👥','لا يوجد طلاب'); return; }

  // تحقق من الإجازات النشطة
  const onLeave = await checkStudentLeaves(data.map(s=>s.id));
  
  // تعيين الكل حاضرين افتراضياً، من في إجازة = بعذر
  data.forEach(s => { attData[s.id] = onLeave.has(s.id) ? 'excused' : 'present'; });

  // رسالة توضيحية
  const tip = `<div style="background:#e3f3e8;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:#1d6b3a;border-right:3px solid #1d6b3a">
    ✅ كل الطلاب <strong>حاضرون</strong> افتراضياً — اضغط على الغائب لتغيير حالته
  </div>`;

  list.innerHTML = tip + data.map(s => `
    <div class="arow" id="arow-${s.id}" style="padding:10px 14px;border-bottom:1px solid var(--gray);display:flex;align-items:center;justify-content:space-between;gap:10px">
      <span style="font-weight:600;font-size:14px;flex:1">${esc(s.full_name)}</span>
      <div style="display:flex;gap:6px">
        <button class="att-quick-btn att-p sel" id="abtn-p-${s.id}" onclick="setAttQuick('${s.id}','p')" 
          style="padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;background:#1d6b3a;color:white">✓</button>
        <button class="att-quick-btn att-a" id="abtn-a-${s.id}" onclick="setAttQuick('${s.id}','a')"
          style="padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;background:var(--gray);color:var(--mid)">✗</button>
        <button class="att-quick-btn att-e" id="abtn-e-${s.id}" onclick="setAttQuick('${s.id}','e')"
          style="padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;background:var(--gray);color:var(--mid)">~</button>
        <button class="att-quick-btn att-v" id="abtn-v-${s.id}" onclick="openLeaveModal('${s.id}','${escJs(s.full_name)}')"
          style="padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;background:var(--gray);color:var(--mid)">✈</button>
      </div>
    </div>`).join('');

  // إحصائيات مباشرة
  updateAttStats(data.length);
  sv.style.display = 'block';
  // تحميل ما سُجّل سابقاً لهذا اليوم (حتى لا يمحو محفظٌ ثانٍ في الحلقة حضورَ زميله)
  try {
    const dt = v('att-date');
    if (dt) {
      const { data: ex } = await sb.from('attendance').select('student_id,status').eq('circle_id', cid).eq('date', dt);
      const rev = { present:'p', absent:'a', excused:'e' };
      let n = 0;
      (ex||[]).forEach(r => { if (rev[r.status] && attData[r.student_id] !== undefined) { setAttQuick(r.student_id, rev[r.status]); n++; } });
      if (n) list.insertAdjacentHTML('afterbegin', `<div style="background:#e8f1fb;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:#14568f;border-right:3px solid #14568f">ℹ️ تم تحميل الحضور المسجّل سابقاً لهذا اليوم (${n} طالب). عدّل ما تريد ثم احفظ.</div>`);
    }
  } catch(e) {}
}

function setAttQuick(sid, st) {
  const map = {p:'present', a:'absent', e:'excused'};
  attData[sid] = map[st];

  // تحديث الأزرار
  ['p','a','e'].forEach(x => {
    const btn = document.getElementById(`abtn-${x}-${sid}`);
    if (!btn) return;
    const colors = { p:'#1d6b3a', a:'#a3262b', e:'#a66a0c' };
    if (x === st) {
      btn.style.background = colors[x];
      btn.style.color = 'white';
    } else {
      btn.style.background = 'var(--gray)';
      btn.style.color = 'var(--mid)';
    }
  });

  // تحديث الصف
  const row = document.getElementById(`arow-${sid}`);
  if (row) {
    row.style.background = st==='p' ? '' : st==='a' ? '#fbe4e4' : '#fdf1d9';
  }

  // تحديث الإحصائيات
  const total = Object.keys(attData).length;
  updateAttStats(total);
}

function updateAttStats(total) {
  const present = Object.values(attData).filter(v=>v==='present').length;
  const absent  = Object.values(attData).filter(v=>v==='absent').length;
  const excused = Object.values(attData).filter(v=>v==='excused').length;

  let statsEl = document.getElementById('att-stats');
  if (!statsEl) {
    statsEl = document.createElement('div');
    statsEl.id = 'att-stats';
    statsEl.style.cssText = 'display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap';
    document.getElementById('att-list').before(statsEl);
  }
  statsEl.innerHTML = `
    <span class="badge be">✓ حاضر: ${present}</span>
    <span class="badge ba">✗ غائب: ${absent}</span>
    <span class="badge bex">~ بعذر: ${excused}</span>
    <span class="badge bg">المجموع: ${total}</span>`;
}
function emptyDiv(icon,msg){ return `<div class="empty"><div class="ei">${icon}</div><p>${esc(msg)}</p></div>`; }

// ===================== PRINT / EXPORT =====================
function printAttHistory() {
  const sel = document.getElementById('att-circle');
  const cn = sel && sel.value ? sel.options[sel.selectedIndex].text : 'جميع الحلقات';
  printTable('سجل الحضور — ' + cn, 'att-hist-table');
}
function printBehHistory() {
  const sel = document.getElementById('beh-circle');
  const cn = sel && sel.value ? sel.options[sel.selectedIndex].text : 'جميع الحلقات';
  printTable('سجل تقييم السلوك — ' + cn, 'behavior-body-table');
}
async function printMemoHistory() {
  const sel = document.getElementById('memo-circle');
  const cn = sel && sel.value ? sel.options[sel.selectedIndex].text : 'جميع الحلقات';
  const circleId = sel?.value || null;

  let sids = [];
  if (circleId) {
    const { data: cs } = await sb.from('students').select('id').eq('circle_id', circleId);
    sids = cs?.map(s=>s.id) || [];
  } else if (CP.role === 'teacher') {
    const { data: mc } = await sb.from('circles').select('id').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
    const cids = mc?.map(c=>c.id) || [];
    if (cids.length) {
      const { data: cs } = await sb.from('students').select('id').in('circle_id', cids);
      sids = cs?.map(s=>s.id) || [];
    }
  }

  let hQ = sb.from('memorization_log')
    .select('student_id,surah_from,ayah_from,surah_to,ayah_to,verses_count,mastery,date,students(id,full_name)')
    .order('date',{ascending:false}).limit(1000);
  let mQ = sb.from('review_log')
    .select('student_id,surah_from,ayah_from,surah_to,ayah_to,mastery,date,students(id,full_name)')
    .order('date',{ascending:false}).limit(1000);

  if (sids.length) { hQ = hQ.in('student_id', sids); mQ = mQ.in('student_id', sids); }

  const [{ data: hData }, { data: mData }] = await Promise.all([hQ, mQ]);

  const map = {};
  (hData||[]).forEach(h => {
    const id = h.student_id;
    if (!map[id]) map[id] = { name: h.students?.full_name||'—', h: null, m: null };
    if (!map[id].h) map[id].h = h;
  });
  (mData||[]).forEach(m => {
    const id = m.student_id;
    if (!map[id]) map[id] = { name: m.students?.full_name||'—', h: null, m: null };
    if (!map[id].m) map[id].m = m;
  });

  const list = Object.values(map).sort((a,b) => a.name.localeCompare(b.name,'ar'));
  if (!list.length) { alert('لا توجد سجلات'); return; }

  const mAr = {excellent:'ممتاز', very_good:'جيد جداً', good:'جيد', needs_review:'يراجع', weak:'ضعيف'};

  const rows = list.map((s, i) => {
    const h = s.h, m = s.m;
    const bg = i%2===0 ? '#fff' : '#f5f2ea';

    const hCell = h
      ? `${esc(h.surah_from)} (${h.ayah_from}) — ${esc(h.surah_to)} (${h.ayah_to})<br><small style="color:#999">${h.verses_count||0} آية | ${h.date}</small>`
      : '—';
    const hGrade = h ? (mAr[h.mastery] || '—') : '—';

    const mCell = m
      ? `${esc(m.surah_from)} (${m.ayah_from}) — ${esc(m.surah_to)} (${m.ayah_to})<br><small style="color:#888;font-size:8px">${m.date}</small>`
      : '—';
    const mGrade = m ? (mAr[m.mastery] || '—') : '—';

    return `<tr style="background:${bg}">
      <td style="border:1px solid #ccc;padding:3px 2px;text-align:center;font-size:9px">${i+1}</td>
      <td style="border:1px solid #ccc;padding:3px 4px;font-size:9px;font-weight:700">${esc(s.name)}</td>
      <td style="border:1px solid #ccc;padding:3px 4px;font-size:9px">${hCell}</td>
      <td style="border:1px solid #ccc;padding:3px 2px;text-align:center;font-size:9px;font-weight:700">${hGrade}</td>
      <td style="border:1px solid #ccc;padding:3px 4px;font-size:9px">${mCell}</td>
      <td style="border:1px solid #ccc;padding:3px 2px;text-align:center;font-size:9px;font-weight:700">${mGrade}</td>
    </tr>`;
  }).join('');

  document.getElementById('print-title').textContent = 'كشف الحفظ والمراجعة — ' + cn + ' — مركز التراث لتحفيظ القرآن الكريم — فرع الجهراء';
  document.getElementById('print-date').textContent = 'تاريخ الطباعة: ' + new Date().toLocaleDateString('ar-KW') + ' | عدد الطلاب: ' + list.length;
  document.getElementById('print-table').innerHTML = `
    <table id="kashf-table" style="width:100%;border-collapse:collapse;direction:rtl;font-family:Arial,sans-serif;table-layout:fixed;font-size:9px">
      <colgroup>
        <col style="width:4%"><col style="width:18%"><col style="width:22%"><col style="width:10%"><col style="width:22%"><col style="width:24%">
      </colgroup>
      <thead>
        <tr style="background:#0a1e12;color:white">
          <th style="border:1px solid #333;padding:4px 2px;font-size:9px;text-align:center">#</th>
          <th style="border:1px solid #333;padding:4px;font-size:9px;text-align:right">الطالب</th>
          <th style="border:1px solid #333;padding:4px;font-size:9px;text-align:right">الحفظ الجديد</th>
          <th style="border:1px solid #333;padding:4px;font-size:9px;text-align:center">تقدير الحفظ</th>
          <th style="border:1px solid #333;padding:4px;font-size:9px;text-align:right">المراجعة</th>
          <th style="border:1px solid #333;padding:4px;font-size:9px;text-align:center">تقدير المراجعة</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
  openPrintWindow();
}


// شريط أدوات نوافذ الطباعة: رجوع للبرنامج + طباعة + مشاركة (يختفي عند الطباعة)
function withPrintToolbar(html, shareText, docTitle) {
  const sh = JSON.stringify(shareText || '').replace(/</g, '\\u003c');
  const bar = '<style>.pt-bar{position:sticky;top:0;z-index:9999;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:10px;background:#0a1e12;direction:rtl;font-family:Cairo,Arial,sans-serif}'
    + '.pt-b{display:inline-block!important;cursor:pointer;padding:9px 18px;border-radius:12px;font-weight:800;font-size:14px;color:#fff;background:#1a5230;border:1.5px solid #c9a227;user-select:none;-webkit-user-select:none}'
    + '.pt-b.g{background:#25D366;border-color:#25D366}.pt-b.b{background:#c9a227;color:#0a1e12}'
    + '@media print{.pt-bar{display:none!important}}</style>'
    + '<div class="pt-bar"><div class="pt-b b" onclick="ptBack()">↩️ رجوع للبرنامج</div><div class="pt-b" onclick="window.print()">🖨️ طباعة</div><div class="pt-b g" onclick="ptShare()">📱 مشاركة</div></div>'
    + '<script>var PT_SHARE=' + sh + ';var PT_TITLE=' + JSON.stringify(docTitle || '').replace(/</g, '\\u003c') + ';'
    + 'document.addEventListener("DOMContentLoaded",function(){try{var t=PT_TITLE;if(!t){var h=document.querySelector("h2,h3");t=h?h.innerText.trim():"";}t=t.replace(/[\\/:*?\"<>|]+/g," ").replace(/\\s+/g," ").trim();document.title=t||"تقرير";}catch(e){}});'
    + '(function(){try{if(!window.opener||window.opener.closed)return;var armed=false;function arm(){if(armed)return;armed=true;try{history.pushState({pt:2},"");}catch(e){}}history.pushState({pt:1},"");window.addEventListener("popstate",function(){window.close();});["pointerdown","keydown","touchstart","wheel"].forEach(function(ev){window.addEventListener(ev,arm,{once:true,passive:true});});}catch(e){}})();'
    + 'function ptBack(){try{if(window.opener&&!window.opener.closed){window.close();return;}}catch(e){}if(history.length>1){history.back();}else{window.close();}}'
    + 'function ptGeneric(){var t=[];document.querySelectorAll("h2,h3").forEach(function(h,i){if(i<2)t.push("*"+h.innerText.trim()+"*");});var d=document.querySelector(".print-date");if(d)t.push(d.innerText.trim());document.querySelectorAll("table tr").forEach(function(tr,i){var c=[].map.call(tr.children,function(x){return x.innerText.replace(/\\s+/g," ").trim()}).filter(Boolean);if(c.length&&i>0)t.push(c.join(" | "));});return t.join("\\n");}'
    + 'function ptShare(){var t=PT_SHARE||ptGeneric();if(navigator.share){navigator.share({text:t}).catch(function(){});}else{window.open("https://wa.me/?text="+encodeURIComponent(t),"_blank");}}'
    + '<\/script>';
  return /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, m => m + bar) : bar + html;
}

function buildPrintHtml(bodyHtml, shareText, docTitle) {
  const css =
      '*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}'
    + 'body{font-family:"Cairo",Arial,sans-serif;direction:rtl;margin:0;padding:0;color:#111;font-size:13px;background:white;line-height:1.7}'
    + 'table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px;border:2px solid #0a1e12}'
    + 'th{background-color:#0a1e12!important;color:white!important;padding:10px 12px;text-align:right;border:1px solid #1a5230;font-weight:700;font-size:12px}'
    + 'td{padding:9px 12px;border:1px solid #ccc;text-align:right;vertical-align:middle;font-size:12px}'
    + 'tr:nth-child(even) td{background-color:#f0f7f0!important}'
    + '.print-header{text-align:center;margin-bottom:20px;padding-bottom:14px;border-bottom:3px solid #0a1e12}'
    + '.print-header img{width:90px;height:90px;object-fit:contain;display:block;margin:0 auto 10px}'
    + 'h2{text-align:center;color:#0a1e12;font-size:17px;font-weight:900;margin:6px 0 4px}'
    + '.print-subtitle{text-align:center;color:#1a5230;font-size:13px;margin-bottom:4px;font-weight:600}'
    + '.print-date{text-align:center;font-size:12px;color:#666;margin-top:4px}'
    + '.print-footer{text-align:center!important;width:100%;display:block;font-size:13px;color:#1a5230;margin-top:20px;padding-top:12px;border-top:2px solid #0a1e12;font-weight:700;font-style:italic}'
    /* تقرير المتبرع */
    + '.donor-stat-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin:16px 0}'
    + '.donor-stat-box{border:2px solid #0a1e12;border-radius:10px;padding:12px;text-align:center}'
    + '.donor-stat-num{font-size:26px;font-weight:900;color:#0a1e12}'
    + '.donor-stat-lbl{font-size:12px;color:#555;margin-top:4px}'
    + '.circle-section{border:2px solid #1a5230;border-radius:10px;padding:14px;margin-bottom:14px}'
    + '.circle-title{font-size:14px;font-weight:800;color:#0a1e12;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #ccc}'
    /* الشارات */
    + '.badge{display:inline-block;padding:2px 8px;border-radius:50px;font-size:11px;font-weight:700}'
    + '.be,.badge-green{background-color:#e3f3e8!important;color:#1d6b3a!important}'
    + '.ba,.badge-red{background-color:#fbe4e4!important;color:#a3262b!important}'
    + '.bex,.badge-yellow{background-color:#fdf1d9!important;color:#a66a0c!important}'
    + '.bg{background-color:#e8f0fe!important;color:#14568f!important}'
    /* إخفاء الأزرار */
    + 'button,.btn,a[onclick]{display:none!important}'
    + '@page{size:A4;margin:15mm 18mm}'
    + '@media print{body{padding:0}}';
  return withPrintToolbar('<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">'
    + '<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">'
    + '<style>' + css + '</style></head><body>' + bodyHtml + '</body></html>', shareText, docTitle);
}

function openPrintWindow() {
  const printArea = document.getElementById('print-area');
  if (!printArea) return;
  const _sh = window._printShare, _tt = window._printTitle; window._printShare = null; window._printTitle = null;
  const html = buildPrintHtml(printArea.innerHTML, _sh, _tt);

  // المحاولة الأولى: نافذة منفصلة (تعمل بشكل جيد على الحاسوب)
  const printWin = window.open('', '_blank');
  if (printWin) {
    printWin.document.write(html);
    printWin.document.close();
    setTimeout(function(){ printWin.focus(); printWin.print(); }, 900);
    return;
  }

  // البديل: إطار مخفي (iframe) — أكثر ثباتًا داخل تطبيق الجوال (TWA)
  // حيث تُحجب النوافذ المنبثقة غالبًا أو لا تُعرض بشكل صحيح
  let iframe = document.getElementById('hidden-print-frame');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'hidden-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
  }
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(function(){
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (e) {
      alert('تعذرت الطباعة تلقائيًا على هذا الجهاز. يرجى فتح التطبيق من متصفح Chrome مباشرة بدلاً من التطبيق المثبّت والمحاولة مرة أخرى.');
    }
  }, 900);
}

function printTable(title, tableId) {
  const table = document.getElementById(tableId);
  if (!table) return;
  const clone = table.cloneNode(true);
  // لا نطبع الصفوف التي أخفاها البحث
  clone.querySelectorAll('tbody tr').forEach(tr => { if (tr.style.display === 'none') tr.remove(); });
  // remove action columns and photo columns
  const headRow = clone.querySelector('thead tr');
  if (headRow) {
    const headers = Array.from(headRow.children);
    const removeIdx = [];
    headers.forEach((h,i) => {
      if (['إجراءات','حذف','واتساب','الصورة'].includes(h.textContent.trim())) removeIdx.push(i);
    });
    removeIdx.reverse().forEach(i => {
      headRow.children[i]?.remove();
      clone.querySelectorAll('tbody tr').forEach(tr => tr.children[i]?.remove());
    });
  }
  // strip buttons and images leftover in any remaining cells
  clone.querySelectorAll('button').forEach(b=>b.remove());
  clone.querySelectorAll('img').forEach(img=>img.remove());
  clone.querySelectorAll('.avatar-placeholder').forEach(a=>a.remove());

  document.getElementById('print-title').textContent = title + ' — مركز التراث لتحفيظ القرآن الكريم — فرع الجهراء';
  document.getElementById('print-date').textContent = 'تاريخ الطباعة: ' + new Date().toLocaleDateString('ar-KW');
  document.getElementById('print-table').innerHTML = '';
  document.getElementById('print-table').appendChild(clone);
  openPrintWindow();
}
function setAtt(sid,st,btn) {
  const map={p:'present',a:'absent',e:'excused'};
  attData[sid]=map[st];
  btn.closest('.aopts').querySelectorAll('.abtn').forEach(b=>b.classList.remove('sel'));
  btn.classList.add('sel');
}
async function saveAtt() {
  const cid=v('att-circle'), date=v('att-date');
  if (!cid||!date) { alert('اختر الحلقة والتاريخ'); return; }
  const btn = document.querySelector('#att-save button');
  if (btn.disabled) return; // منع الضغط المزدوج
  btn.disabled = true; btn.textContent = 'جاري الحفظ...';
  try {
    const recs = Object.entries(attData).map(([student_id,status])=>({student_id,circle_id:cid,date,status,created_by:CU.id}));
    // تحديث الموجود وإضافة الناقص فقط (بدل المسح وإعادة الكتابة) لحماية تسجيل المحفظ الآخر في الحلقة المشتركة
    const { data: ex, error: exErr } = await sb.from('attendance').select('id,student_id,status').eq('circle_id',cid).eq('date',date);
    if (exErr) throw exErr;
    const byStudent = {};
    (ex||[]).forEach(r => { (byStudent[r.student_id] = byStudent[r.student_id] || []).push(r); });
    const toInsert = [];
    for (const r of recs) {
      const cur = byStudent[r.student_id];
      if (!cur || !cur.length) { toInsert.push(r); continue; }
      if (cur[0].status !== r.status) {
        const { error: upErr } = await sb.from('attendance').update({ status: r.status, created_by: CU.id }).eq('id', cur[0].id);
        if (upErr) throw upErr;
      }
      // حذف أي تكرار قديم لنفس الطالب في نفس اليوم
      for (const dup of cur.slice(1)) await sb.from('attendance').delete().eq('id', dup.id);
    }
    if (toInsert.length) { const { error: insErr } = await sb.from('attendance').upsert(toInsert, { onConflict: 'student_id,date' }); if (insErr) throw insErr; }
    alert('✅ تم حفظ الحضور');
    loadAttHist();
  } catch(e) { showGlobalError('تعذر حفظ الحضور: ' + (e.message||'خطأ غير معروف')); }
  finally { btn.disabled = false; btn.textContent = '💾 حفظ الحضور'; }
}
async function loadAttHist() {
  let q = sb.from('attendance').select('*,students(full_name),circles(name)').order('date',{ascending:false}).limit(50);
  if (CP.role === 'teacher') {
    const { data: myCircles } = await sb.from('circles').select('id').or('teacher_id.eq.'+CU.id+',co_teacher_id.eq.'+CU.id);
    if (myCircles?.length) q = q.in('circle_id', myCircles.map(c => c.id));
  }
  const { data } = await q;
  const b = document.getElementById('att-hist');
  b.innerHTML = data?.length ? data.map(a=>`<tr>
    <td><strong>${esc(a.students?.full_name)||'—'}</strong></td>
    <td>${esc(a.circles?.name)||'—'}</td>
    <td>${a.date}</td>
    <td>${ab(a.status)}</td>
    <td>
      <select onchange="updateAttStatus('${a.id}',this.value)" style="padding:4px 8px;border-radius:8px;border:1.5px solid var(--gray2);font-family:'Cairo',sans-serif;font-size:12px">
        <option value="present" ${a.status==='present'?'selected':''}>✓ حاضر</option>
        <option value="absent" ${a.status==='absent'?'selected':''}>✗ غائب</option>
        <option value="excused" ${a.status==='excused'?'selected':''}>~ بعذر</option>
      </select>
    </td>
  </tr>`).join('') : emptyRow(5,'لا توجد سجلات');
}

async function updateAttStatus(id, status) {
  await sb.from('attendance').update({ status }).eq('id', id);
}

