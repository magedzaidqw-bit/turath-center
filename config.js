const SB_URL = 'https://xldkuzyoalbjcufenzvu.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhsZGt1enlvYWxiamN1ZmVuenZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc2NDAsImV4cCI6MjA5NzM2MzY0MH0.kxGsYH9OIfmT8ilHPuDxULwAF5gu9m5TEyGAAgOSjd8';
const sb = window.supabase.createClient(SB_URL, SB_KEY);
const CIVIL_DOMAIN = 'test.com';
const PHONE_DOMAIN = 'parent.test.com';
const PARENT_PREFIX = 'Tr'; // كلمة مرور حسابات أولياء الأمور الجديدة = Tr + رقم الجوال
const PARENT_DOMAIN = 'parent.turath.local';

let CU = null, CP = null, authMode = null; // لا بوابة قبل أن يختار المستخدم صفته
let mustChangePass = false; // دخل بكلمة المرور الافتراضية
// حسابا مراجع متجر آبل (ولي أمر ومحفظ): لا نلزمهما بالتغيير حتى لا يتعطل دخوله
const REVIEW_IDS = ['46e8aa45-8807-4087-a0bb-9f0a3d33e0b3', '03e96744-49e4-4915-ba21-ab5113d2977f'];

// هل هذه الكلمة هي الافتراضية لحساب ولي أمر (رقم الجوال، أو Tr + الرقم)؟
function isDefaultParentPass(email, pass) {
  const [phone, domain] = String(email || '').split('@');
  return domain === PHONE_DOMAIN && (pass === phone || String(pass).toLowerCase() === (PARENT_PREFIX + phone).toLowerCase());
}

// الموظف: هل كلمة المرور هي رقمه المدني؟
function isDefaultStaffPass(email, pass) {
  const [civil, domain] = String(email || '').split('@');
  return domain === CIVIL_DOMAIN && pass === civil;
}
function isDefaultPass(email, pass) { return isDefaultParentPass(email, pass) || isDefaultStaffPass(email, pass); }
function isParentEmail(email) { return String(email || '').endsWith('@' + PHONE_DOMAIN); }

// شاشة إلزامية: لا يدخل المستخدم البرنامج قبل اختيار كلمة مرور جديدة
function showForcePass() {
  document.getElementById('force-pass')?.remove();
  const ov = document.createElement('div');
  ov.id = 'force-pass';
  ov.style.cssText = 'position:fixed;inset:0;background:#0d2818;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;direction:rtl';
  ov.innerHTML = `<div class="modal" style="margin:auto"><div class="mh"><h3>🔑 اختر كلمة مرور جديدة</h3></div><div class="mb">
    <p style="font-size:13px;line-height:1.8;margin-bottom:12px">${isParentEmail(CU?.email)
      ? 'حفاظاً على بيانات ابنكم، غيّروا كلمة المرور الأولى قبل الدخول. احفظوها، وستدخلون بها مع رقم الجوال في المرات القادمة.'
      : 'الشيخ الفاضل، حفاظاً على بيانات الطلاب غيّر كلمة المرور قبل الدخول، فالرقم المدني لا يصلح كلمة مرور. احفظ الكلمة الجديدة، وستدخل بها مع رقمك المدني في المرات القادمة.'}</p>
    <div id="fp-alert"></div>
    <div class="fg"><label>كلمة المرور الجديدة (6 خانات على الأقل)</label><input type="password" id="fp-pass" autocomplete="new-password"></div>
    <div class="fg"><label>تأكيد كلمة المرور</label><input type="password" id="fp-pass2" autocomplete="new-password"></div>
    <label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:12px"><input type="checkbox" id="fp-show" style="width:auto"> إظهار كلمة المرور</label>
    <button class="btn-pri" id="fp-save">حفظ والدخول</button>
    <button class="btn btn-o btn-sm" id="fp-out" style="margin-top:10px;width:100%">تسجيل الخروج</button>
  </div></div>`;
  document.body.appendChild(ov);
  document.getElementById('fp-show').onchange = e => ['fp-pass','fp-pass2'].forEach(id => document.getElementById(id).type = e.target.checked ? 'text' : 'password');
  document.getElementById('fp-save').onclick = saveForcedPass;
  document.getElementById('fp-out').onclick = async () => { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} location.reload(); };
}

// رسالة سبب رفض كلمة المرور الجديدة، أو '' إن كانت مقبولة
function passProblem(p) {
  const id = String(CU?.email || '').split('@')[0]; // رقم الجوال لولي الأمر، والرقم المدني للموظف
  const western = p.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660));
  if (p.length < 6) return 'كلمة المرور 6 خانات على الأقل';
  if (/^\d{6,}$/.test(id) && western.includes(id)) return isParentEmail(CU?.email) ? 'لا تستخدم رقم الجوال في كلمة المرور' : 'لا تستخدم الرقم المدني في كلمة المرور';
  if (isDefaultPass(CU?.email, p)) return 'اختر كلمة مرور مختلفة عن الأولى';
  return '';
}

function passErrorText(error) {
  if (error.code === 'weak_password' || /weak|easy to guess/i.test(error.message || '')) return 'كلمة المرور سهلة التخمين. اختر كلمة أقوى تجمع حروفاً وأرقاماً';
  if (error.code === 'same_password' || /different from the old/i.test(error.message || '')) return 'اختر كلمة مختلفة عن الحالية';
  return 'تعذر حفظ كلمة المرور: ' + error.message;
}

async function saveForcedPass() {
  const p1 = document.getElementById('fp-pass').value, p2 = document.getElementById('fp-pass2').value;
  const bad = passProblem(p1) || (p1 !== p2 ? 'كلمتا المرور غير متطابقتين' : '');
  if (bad) { showAlert('fp-alert', bad, 'err'); return; }
  const btn = document.getElementById('fp-save'); btn.disabled = true;
  try {
    const { data, error } = await sb.auth.updateUser({ password: p1, data: { must_change_pass: false } });
    if (error) { showAlert('fp-alert', passErrorText(error), 'err'); btn.disabled = false; return; }
    if (data?.user) CU = data.user;
    mustChangePass = false;
    document.getElementById('force-pass').remove();
    initApp();
  } catch (e) { showAlert('fp-alert', 'خطأ في الاتصال. حاول مرة أخرى', 'err'); btn.disabled = false; }
}

document.getElementById('enter-btn').addEventListener('click', function() {
  document.getElementById('splash').style.display = 'none';
  document.getElementById('auth').style.display = 'flex';
  // إذا كانت البصمة محفوظة، افتح التبويب المناسب تلقائياً
  if (hasSavedBiometric()) {
    const saved = getSavedBiometric();
    const role = saved?.role;
    setTimeout(() => {
      if (role === 'admin') {
        switchAuthTab('admin');
      } else {
        switchAuthTab('teacher');
        document.getElementById('tab-teacher').click();
      }
    }, 200);
  }
});

// آخر بوابة دخل منها هذا الجهاز بنجاح (اسم البوابة فقط، بلا رقم ولا كلمة مرور)
const PORTAL_KEY = 'last_portal';
function lastPortal() { try { return localStorage.getItem(PORTAL_KEY); } catch (e) { return null; } }
function rememberPortal(mode) { try { localStorage.setItem(PORTAL_KEY, mode); } catch (e) {} }
function westernDigits(v) { return String(v || '').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)); }

// رقم كُتب في خانة بريد المدير: ننقله إلى بوابته بحسب شكله وحده، دون سؤال الخادم، فلا يُكشف وجود حساب
function rerouteFromAdmin() {
  if (authMode !== 'admin') return;
  const v = westernDigits(document.getElementById('lemail').value).replace(/[\s-]/g, '');
  const to = /^\d{12}$/.test(v) ? ['teacher', 'lcivilid', 'lpass2'] : /^(00965|965)?\d{8}$/.test(v) ? ['parent', 'lphone', 'lpass3'] : null;
  if (!to) return;
  document.getElementById(to[1]).value = to[0] === 'parent' ? v.slice(-8) : v;
  document.getElementById(to[2]).value = document.getElementById('lpass').value;
  document.getElementById('lemail').value = ''; document.getElementById('lpass').value = '';
  switchAuthTab(to[0]);
}

function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById('auth-choose').style.display = 'none';
  document.querySelector('.auth-tabs').classList.remove('choosing');
  document.getElementById('lbtn').style.display = '';
  document.getElementById('tab-admin').classList.toggle('active', mode === 'admin');
  document.getElementById('tab-teacher').classList.toggle('active', mode === 'teacher');
  document.getElementById('tab-parent').classList.toggle('active', mode === 'parent');
  document.getElementById('login-email-form').style.display = mode === 'admin' ? 'block' : 'none';
  document.getElementById('login-civilid-form').style.display = mode === 'teacher' ? 'block' : 'none';
  document.getElementById('login-phone-form').style.display = mode === 'parent' ? 'block' : 'none';
  checkBiometricOnLoad();
}

document.getElementById('lbtn').addEventListener('click', doLogin);
if (['admin','teacher','parent'].includes(lastPortal())) setTimeout(() => switchAuthTab(lastPortal()), 0); // بعد اكتمال تحميل السكربت

async function doLogin() {
  rerouteFromAdmin();
  const btn = document.getElementById('lbtn');
  btn.disabled = true; btn.textContent = 'جارٍ الدخول...';

  let email, pass, parentCandidates = null;
  if (authMode === 'admin') {
    email = document.getElementById('lemail').value.trim();
    pass = document.getElementById('lpass').value;
  } else if (authMode === 'teacher') {
    const civilId = westernDigits(document.getElementById('lcivilid').value).replace(/\s/g, '');
    pass = document.getElementById('lpass2').value;
    if (!civilId) { showAlert('auth-alert','أدخل الرقم المدني','err'); btn.disabled=false; btn.textContent='دخول'; return; }
    email = civilId + '@' + CIVIL_DOMAIN;
    // إذا لم تُدخل كلمة مرور، استخدم الرقم المدني افتراضياً
    if (!pass) pass = civilId;
  } else {
    let phone = document.getElementById('lphone').value.trim().replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g,'');
    if (phone.startsWith('00965')) phone = phone.slice(5); else if (phone.startsWith('965') && phone.length === 11) phone = phone.slice(3);
    pass = document.getElementById('lpass3').value;
    if (!phone) { showAlert('auth-alert','أدخل رقم الجوال','err'); btn.disabled=false; btn.textContent='دخول'; return; }
    email = phone + '@' + PHONE_DOMAIN;
    // كلمة المرور اختيارية: الافتراضية هي الرقم، أو Tr + الرقم للحسابات الجديدة
    parentCandidates = pass ? (pass === phone ? [phone, PARENT_PREFIX + phone] : [pass]) : [phone, PARENT_PREFIX + phone];
  }

  if (!email) { showAlert('auth-alert','أكمل جميع الحقول','err'); btn.disabled=false; btn.textContent='دخول'; return; }

  try {
    let usedPass = parentCandidates ? parentCandidates[0] : pass;
    let { data, error } = await sb.auth.signInWithPassword({ email, password: usedPass });
    if (error && parentCandidates) {
      for (const cand of parentCandidates.slice(1)) {
        const r = await sb.auth.signInWithPassword({ email, password: cand });
        if (!r.error) { data = r.data; error = null; usedPass = cand; break; }
      }
    }
    if (error) {
      const msgMap = { admin:'البريد أو كلمة المرور غير صحيحة. تأكد من لغة لوحة المفاتيح.\nلست مديراً؟ اختر صفتك من الأعلى.', teacher:'الرقم المدني أو كلمة المرور غير صحيحة. إن نسيتها فتواصل مع المدير', parent:'رقم الجوال أو كلمة المرور غير صحيحة' };
      showAlert('auth-alert', msgMap[authMode] || ('خطأ: ' + error.message), 'err');
      btn.disabled = false; btn.textContent = 'دخول';
      return;
    }
    CU = data.user;
    rememberPortal(authMode);
    mustChangePass = isDefaultPass(CU.email, usedPass);
    if (mustChangePass && !REVIEW_IDS.includes(CU.id)) {
      // نحفظ العلامة في الحساب حتى لا يتجاوز الشاشة بتحديث الصفحة
      try { const r = await sb.auth.updateUser({ data: { must_change_pass: true } }); if (r.data?.user) CU = r.data.user; } catch (e) {}
    }
    await loadProfile();
  } catch(e) {
    showAlert('auth-alert','خطأ في الاتصال','err');
    btn.disabled = false; btn.textContent = 'دخول';
  }
}

async function loadProfile() {
  const { data, error } = await sb.from('profiles').select('*').eq('id', CU.id).maybeSingle();
  if (error || !data) {
    // لا ننشئ ملفاً من المتصفح أبداً. إن كان الحساب بلا ملف نخرجه برسالة واضحة
    if (!error) { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} CU = null; }
    showAlert('auth-alert', error ? 'تعذر تحميل بيانات حسابك. تحقق من الاتصال وحاول مرة أخرى' : 'هذا الحساب غير مكتمل. تواصل مع إدارة المركز', 'err');
    const b = document.getElementById('lbtn'); if (b) { b.disabled = false; b.textContent = 'دخول'; }
    ['biometric-login-btn','biometric-admin-login-btn'].forEach(id => { const x = document.getElementById(id); if (x && x.disabled) { x.disabled = false; x.innerHTML = '<span style="font-size:22px">👆</span> دخول بالبصمة'; } });
    return;
  }
  CP = data;
  if (!REVIEW_IDS.includes(CU.id) && (mustChangePass || CU.user_metadata?.must_change_pass)) { showForcePass(); return; }
  initApp();
}

document.getElementById('logoutbtn').addEventListener('click', async () => {
  // مع البصمة: نخرج محلياً فقط دون إلغاء الجلسة في الخادم، حتى تبقى البصمة صالحة
  if (hasSavedBiometric()) {
    try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch(e) {}
  } else {
    try { await sb.auth.signOut(); } catch(e) {}
  }
  location.reload();
});

function showAlert(id, msg, type) {
  const el = document.getElementById(id);
  el.innerHTML = `<div class="alert ${type==='err'?'aerr':'aok'}" style="white-space:pre-line">${esc(msg)}</div>`;
  setTimeout(() => el.innerHTML = '', 5000);
}

//@@BOOT@@

// ===================== نظام البصمة (WebAuthn) =====================
const BIOMETRIC_KEY = 'turath_biometric_cred_' + (location.hostname);

function biometricSupported() {
  return window.PublicKeyCredential !== undefined && 
         typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function';
}

async function biometricAvailable() {
  if (!biometricSupported()) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch(e) { return false; }
}

function hasSavedBiometric() {
  return !!localStorage.getItem(BIOMETRIC_KEY);
}

function getSavedBiometric() {
  try {
    const v = JSON.parse(localStorage.getItem(BIOMETRIC_KEY));
    // نسخ قديمة كانت تحفظ كلمة المرور نصاً: نحذفها فوراً ويُعاد التفعيل
    if (v && v.pass) { localStorage.removeItem(BIOMETRIC_KEY); return null; }
    return v;
  } catch(e) { return null; }
}

// نحدّث رمز التجديد المحفوظ كلما جدّده Supabase حتى تبقى البصمة صالحة
function syncBiometricToken(session) {
  try {
    const v = getSavedBiometric();
    if (v && session && session.refresh_token && session.user && session.user.email === v.email) {
      v.rt = session.refresh_token;
      localStorage.setItem(BIOMETRIC_KEY, JSON.stringify(v));
    }
  } catch(e) {}
}
sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') syncBiometricToken(session);
});

// عرض زر البصمة إذا كانت محفوظة
async function checkBiometricOnLoad() {
  if (!hasSavedBiometric()) return;
  if (!await biometricAvailable()) return;
  if (authMode === 'teacher') {
    document.getElementById('biometric-btn-wrap').style.display = 'block';
  } else if (authMode === 'admin') {
    document.getElementById('biometric-admin-btn-wrap').style.display = 'block';
  }
}

// عرض اقتراح تسجيل البصمة بعد الدخول الأول
async function checkBiometricOffer() {
  if (hasSavedBiometric()) return;
  if (!await biometricAvailable()) return;
  // إظهار بانر اقتراح
  const banner = document.createElement('div');
  banner.id = 'biometric-offer-banner';
  banner.style.cssText = `position:fixed;bottom:20px;right:16px;left:16px;max-width:460px;margin:0 auto;
    background:linear-gradient(135deg,#0e2818,#1a5230);color:white;border-radius:16px;
    padding:16px 18px;box-shadow:0 8px 30px rgba(0,0,0,0.25);z-index:400;
    display:flex;align-items:center;gap:12px;flex-wrap:wrap;animation:fadeIn 0.4s ease`;
  banner.innerHTML = `
    <span style="font-size:28px">👆</span>
    <div style="flex:1;min-width:160px">
      <div style="font-weight:800;font-size:14px;margin-bottom:3px">فعّل الدخول بالبصمة</div>
      <div style="font-size:12px;opacity:0.85">ادخل المرة القادمة بلمسة واحدة بدون كتابة</div>
    </div>
    <div style="display:flex;gap:8px">
      <button onclick="registerBiometric()" 
        style="background:linear-gradient(135deg,var(--gold3),var(--gold));color:var(--gd);border:none;border-radius:10px;padding:9px 16px;font-family:'Cairo',sans-serif;font-size:13px;font-weight:800;cursor:pointer">
        تفعيل ✓
      </button>
      <button onclick="document.getElementById('biometric-offer-banner')?.remove()"
        style="background:rgba(255,255,255,0.12);color:white;border:none;border-radius:10px;padding:9px 12px;font-family:'Cairo',sans-serif;font-size:12px;cursor:pointer">
        لاحقاً
      </button>
    </div>`;
  document.body.appendChild(banner);
}

// تسجيل البصمة
async function registerBiometric() {
  document.getElementById('biometric-offer-banner')?.remove();
  if (!CU || !CP) return;
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new TextEncoder().encode(CU.id.replace(/-/g,'').substring(0,16));
    
    const credential = await navigator.credentials.create({ publicKey: {
      challenge,
      rp: { name: 'مركز التراث', id: location.hostname },
      user: { id: userId, name: CP.full_name, displayName: CP.full_name },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000
    }});

    // نحفظ رمز تجديد الجلسة بدل كلمة المرور
    const { data: sess } = await sb.auth.getSession();
    const rt = sess && sess.session && sess.session.refresh_token;
    if (!rt) throw new Error('تعذر قراءة الجلسة، أعد الدخول ثم حاول مجدداً');
    const saved = {
      credId: Array.from(new Uint8Array(credential.rawId)),
      email: CU.email,
      name: CP.full_name,
      role: CP.role,
      rt
    };
    localStorage.setItem(BIOMETRIC_KEY, JSON.stringify(saved));

    showGlobalError('✅ تم تفعيل البصمة — ستظهر عند الدخول القادم');
    setTimeout(() => document.getElementById('global-err-banner')?.remove(), 3000);
    document.getElementById('global-err-banner').style.background = '#e3f3e8';
    document.getElementById('global-err-banner').style.color = '#1d6b3a';
    document.getElementById('global-err-banner').style.borderColor = '#1d6b3a';
  } catch(e) {
    if (e.name !== 'NotAllowedError') {
      showGlobalError('تعذر تفعيل البصمة: ' + e.message);
    }
  }
}

// الدخول بالبصمة
async function doBiometricLogin() {
  const saved = getSavedBiometric();
  if (!saved) return;
  const btn = document.getElementById(authMode === 'admin' ? 'biometric-admin-login-btn' : 'biometric-login-btn') || document.createElement('button');
  const btnHtml = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span style="font-size:22px">⏳</span> جارٍ التحقق...';
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credId = new Uint8Array(saved.credId);

    await navigator.credentials.get({ publicKey: {
      challenge,
      rpId: location.hostname,
      allowCredentials: [{ id: credId, type: 'public-key' }],
      userVerification: 'required',
      timeout: 60000
    }});

    // البصمة صحيحة — الآن نسجل الدخول تلقائياً
    const { data, error } = await sb.auth.refreshSession({ refresh_token: saved.rt });
    if (error || !data || !data.user) {
      showAlert('auth-alert', 'انتهت جلسة البصمة. ادخل يدوياً مرة واحدة وستعمل البصمة بعدها تلقائياً.', 'err');
      btn.disabled = false; btn.innerHTML = '<span style="font-size:22px">👆</span> دخول بالبصمة';
      return;
    }
    syncBiometricToken(data.session);
    CU = data.user;
    await loadProfile();
  } catch(e) {
    btn.disabled = false; btn.innerHTML = '<span style="font-size:22px">👆</span> دخول بالبصمة';
    if (e.name !== 'NotAllowedError') showAlert('auth-alert','فشل التحقق بالبصمة','err');
  }
}

// حذف البصمة من الإعدادات
function removeBiometric() {
  localStorage.removeItem(BIOMETRIC_KEY);
  alert('تم حذف البصمة. ستحتاج للدخول بالرقم المدني في المرة القادمة.');
}

// ── قائمة الهيدر على الجوال ──
function toggleTurathMenu() {
  const menu = document.getElementById('turath-header-actions');
  if (menu) menu.classList.toggle('open');
}
document.addEventListener('click', function(e) {
  const menu = document.getElementById('turath-header-actions');
  const btn = document.getElementById('turath-menu-btn');
  if (!menu || !menu.classList.contains('open')) return;
  if (menu.contains(e.target) || (btn && btn.contains(e.target))) return;
  menu.classList.remove('open');
});

// خدمة عمل خفيفة بلا تخزين (شرط ظهور زر "تثبيت التطبيق") — لا تسبب نسخاً قديمة
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('pwa-sw.js').catch(() => {});
  });
}
