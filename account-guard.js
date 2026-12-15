// حماية الحسابات (واجهة مشتركة لتراث وآيات) — SOFTWARE-20261216-13.
// الحماية الفعلية في الخادم؛ هذا الملف يعرض فقط: شاشة التفعيل للحساب المعلّق، وتنبيه المهلة، ولوحة إصدار الأكواد.
// إن لم تكن حزمة القاعدة منشورة بعد (الدالة غير موجودة) يعمل البرنامج كما كان دون أي تغيير.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REASONS = {
    invalid: 'الكود غير صحيح أو انتهت صلاحيته أو استُعمل. اطلب كوداً جديداً من المحفظ أو الإدارة.',
    busy: 'محاولات كثيرة الآن. انتظر عشر دقائق ثم حاول.',
    short: 'كلمة المرور يجب ألا تقل عن 8 خانات.',
    weak: 'اختر كلمة مرور أقوى (لا تكرر حرفاً واحداً).',
    contains_id: 'كلمة المرور يجب ألا تحتوي رقمك المدني أو رقم جوالك.',
  };
  const fmtDate = d => { try { return new Date(d).toLocaleDateString('ar-KW', { day: 'numeric', month: 'long' }); } catch (e) { return ''; } };
  const loginOf = user => String(user?.email || '').split('@')[0];
  const box = html => {
    const o = document.createElement('div');
    o.className = 'acct-overlay';
    o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(10,30,20,.55);display:flex;align-items:center;justify-content:center;padding:16px;direction:rtl';
    o.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:420px;width:100%;padding:22px;box-shadow:0 10px 40px rgba(0,0,0,.25);font-family:inherit;max-height:90vh;overflow:auto">${html}</div>`;
    document.body.appendChild(o);
    return o;
  };
  const field = (id, label, type = 'text', extra = '') =>
    `<label style="display:block;font-size:13px;margin:10px 0 4px;color:#333">${label}</label><input id="${id}" type="${type}" ${extra} style="width:100%;padding:10px;border:1px solid #ccc;border-radius:10px;font-size:15px;box-sizing:border-box">`;

  // نموذج التفعيل: يُستعمل داخل البرنامج (حساب معلّق) وفي صفحة activate.html (بلا دخول)
  function activationForm({ title, intro, login, onSuccess, onLogout }) {
    const o = box(`<h3 style="margin:0 0 6px;color:#1d6b3a">${esc(title)}</h3>
      <p style="font-size:13px;color:#555;line-height:1.8;margin:0 0 6px">${intro}</p>
      ${login ? '' : field('acct-login', 'الرقم المدني أو رقم الجوال', 'text', 'inputmode="numeric" autocomplete="username"')}
      ${field('acct-code', 'كود التفعيل (8 أرقام)', 'text', 'inputmode="numeric" maxlength="8" autocomplete="one-time-code"')}
      ${field('acct-p1', 'كلمة مرور جديدة (8 خانات على الأقل)', 'password', 'autocomplete="new-password"')}
      ${field('acct-p2', 'أعد كتابة كلمة المرور', 'password', 'autocomplete="new-password"')}
      <div id="acct-msg" style="font-size:13px;margin:10px 0;min-height:18px"></div>
      <button id="acct-go" style="width:100%;padding:12px;border:0;border-radius:10px;background:#1d6b3a;color:#fff;font-size:15px;font-weight:700">تفعيل الحساب</button>
      ${onLogout ? '<button id="acct-out" style="width:100%;padding:10px;margin-top:8px;border:1px solid #ccc;border-radius:10px;background:#fff">خروج</button>' : ''}`);
    const msg = (t, ok) => { const m = o.querySelector('#acct-msg'); m.textContent = t; m.style.color = ok ? '#1d6b3a' : '#b00020'; };
    o.querySelector('#acct-go').onclick = async () => {
      const L = login || o.querySelector('#acct-login').value.trim();
      const code = o.querySelector('#acct-code').value.replace(/\D/g, '');
      const p1 = o.querySelector('#acct-p1').value, p2 = o.querySelector('#acct-p2').value;
      if (!L) return msg('أدخل الرقم المدني أو رقم الجوال');
      if (code.length !== 8) return msg('الكود 8 أرقام');
      if (p1 !== p2) return msg('كلمتا المرور غير متطابقتين');
      const b = o.querySelector('#acct-go'); b.disabled = true; b.textContent = 'جارٍ التفعيل...';
      try {
        const { data, error } = await (window.AcctGuard._client).rpc('activate_account', { p_login: L, p_code: code, p_new: p1 });
        if (error) throw error;
        if (!data?.ok) { msg(REASONS[data?.reason] || 'تعذر التفعيل'); b.disabled = false; b.textContent = 'تفعيل الحساب'; return; }
        msg('✅ فُعّل حسابك. ادخل الآن بكلمة المرور الجديدة.', true);
        setTimeout(() => onSuccess && onSuccess(), 1500);
      } catch (e) { msg('تعذر الاتصال. حاول مرة أخرى.'); b.disabled = false; b.textContent = 'تفعيل الحساب'; }
    };
    if (onLogout) o.querySelector('#acct-out').onclick = onLogout;
    return o;
  }

  window.AcctGuard = {
    _client: null,
    // يُستدعى قبل تحميل أي بيانات بعد الدخول أو استعادة الجلسة. يرجع true إن كان الحساب يعمل.
    async gate(sb, user) {
      this._client = sb;
      let st;
      try {
        const { data, error } = await sb.rpc('my_account_state');
        if (error) return true;           // الحزمة غير منشورة بعد: لا تغيير في السلوك
        st = data;
      } catch (e) { return true; }
      if (!st || st.active) {
        if (st && st.state === 'grace' && st.grace_until) this.graceBanner(st.grace_until);
        return true;
      }
      activationForm({
        title: 'فعّل حسابك',
        intro: 'لحماية بياناتك وبيانات الطلاب، يحتاج حسابك تفعيلاً مرة واحدة: أدخل كود التفعيل الذي يسلّمه لك المحفظ أو الإدارة يداً بيد، واختر كلمة مرور جديدة.',
        login: loginOf(user),
        onSuccess: async () => { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} location.reload(); },
        onLogout: async () => { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} location.reload(); },
      });
      return false;
    },
    graceBanner(until) {
      if (document.getElementById('acct-grace')) return;
      const d = document.createElement('div');
      d.id = 'acct-grace';
      d.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:9999;background:#fff8e1;border:1px solid #f0c36d;border-radius:12px;padding:10px 14px;font-size:13px;direction:rtl;box-shadow:0 4px 16px rgba(0,0,0,.12)';
      d.innerHTML = `🔐 فعّل حسابك قبل <b>${esc(fmtDate(until))}</b>: اطلب كود التفعيل من المحفظ أو الإدارة. بعد هذا التاريخ لن يفتح الحساب إلا بالكود.
        <a href="activate.html" style="margin-inline-start:8px;color:#1d6b3a;font-weight:700">لدي كود</a>
        <button onclick="this.parentElement.remove()" style="float:left;border:0;background:none;font-size:16px">✕</button>`;
      document.body.appendChild(d);
    },
    // صفحة activate.html: تفعيل بلا دخول (حساب جديد كلمته عشوائية، أو استعادة حساب)
    standalone(sb) {
      this._client = sb;
      activationForm({
        title: 'تفعيل الحساب',
        intro: 'أدخل رقمك المدني (أو رقم جوالك لولي الأمر) وكود التفعيل الذي سلّمه لك المحفظ أو الإدارة، ثم اختر كلمة مرور جديدة.',
        onSuccess: () => { location.href = './'; },
      });
    },
    // زر «أكواد التفعيل» للمدير والمحفظ، يوضع بجانب زر الخروج
    mount(sb, profile, anchorId) {
      if (!profile || !['admin', 'teacher'].includes(profile.role)) return;
      this._client = sb;
      const a = document.getElementById(anchorId);
      if (!a || document.getElementById('acct-issue-btn')) return;
      const b = document.createElement('button');
      b.id = 'acct-issue-btn'; b.className = a.className; b.textContent = '🔑 أكواد التفعيل';
      b.onclick = () => this.issuePanel(sb, profile);
      a.parentNode.insertBefore(b, a);
    },
    async issuePanel(sb, profile) {
      const o = box(`<h3 style="margin:0 0 6px;color:#1d6b3a">🔑 أكواد التفعيل</h3>
        <p style="font-size:12px;color:#555;line-height:1.8;margin:0">أصدر الكود <b>عند تسليمه</b> لصاحبه يداً بيد، أو برسالة خاصة إليه وحده بعد التأكد من هويته. صالح 72 ساعة، ولا يُرسل في مجموعات.</p>
        <div id="acct-sum" style="font-size:12px;color:#333;margin:8px 0"></div>
        <input id="acct-q" placeholder="ابحث بالاسم" style="width:100%;padding:9px;border:1px solid #ccc;border-radius:10px;box-sizing:border-box">
        <div id="acct-list" style="margin-top:8px;max-height:45vh;overflow:auto;font-size:14px">جارٍ التحميل...</div>
        <button id="acct-close" style="width:100%;padding:10px;margin-top:10px;border:1px solid #ccc;border-radius:10px;background:#fff">إغلاق</button>`);
      o.querySelector('#acct-close').onclick = () => o.remove();
      const ROLE = { teacher: 'محفظ', supervisor: 'مشرف', parent: 'ولي أمر', student: 'طالب', examiner: 'مختبِر' };
      if (profile.role === 'admin') {
        const { data } = await sb.rpc('account_security_summary');
        if (data) {
          const agg = {}; Object.entries(data).forEach(([k, n]) => { const [r, s] = k.split(':'); (agg[r] ||= {})[s] = n; });
          o.querySelector('#acct-sum').innerHTML = Object.entries(agg).map(([r, s]) =>
            `${esc(ROLE[r] || r)}: مفعّل ${s.active || 0}، مهلة ${s.grace || 0}، معلّق ${s.pending || 0}`).join('<br>');
        }
      }
      // قائمة الحسابات: المدير يرى الملفات كلها، والمحفظ يرى طلاب حلقاته وأولياء أمورهم فقط (بحسب صلاحيات القاعدة)
      let rows = [];
      if (profile.role === 'admin') {
        const { data } = await sb.from('profiles').select('id,full_name,role').neq('role', 'admin').order('full_name');
        rows = (data || []).map(p => ({ id: p.id, name: p.full_name, role: ROLE[p.role] || p.role }));
      } else {
        const { data } = await sb.from('students').select('*').order('full_name');
        (data || []).forEach(s => {
          if (s.parent_id) rows.push({ id: s.parent_id, name: 'ولي أمر ' + s.full_name, role: 'ولي أمر' });
          if (s.user_id) rows.push({ id: s.user_id, name: s.full_name, role: 'طالب' });
        });
        const seen = new Set(); rows = rows.filter(r => !seen.has(r.id) && seen.add(r.id));
      }
      const list = o.querySelector('#acct-list');
      const draw = q => {
        const f = rows.filter(r => !q || String(r.name).includes(q)).slice(0, 200);
        list.innerHTML = f.length ? f.map(r => `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 2px;border-bottom:1px solid #eee">
          <span>${esc(r.name)} <small style="color:#888">${esc(r.role)}</small></span>
          <button data-id="${esc(r.id)}" style="padding:6px 10px;border:0;border-radius:8px;background:#e8f5e9;color:#1d6b3a;font-weight:700">إصدار كود</button></div>`).join('')
          : '<div style="color:#888">لا نتائج</div>';
        list.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => this.issue(sb, b.dataset.id, b.parentElement.querySelector('span').textContent));
      };
      o.querySelector('#acct-q').oninput = e => draw(e.target.value.trim());
      draw('');
    },
    async issue(sb, uid, label) {
      if (!confirm('إصدار كود تفعيل لـ «' + label + '»؟\nأي كود سابق له يُلغى.')) return;
      const { data, error } = await sb.rpc('issue_activation_code', { p_user: uid });
      if (error) { alert('⚠️ تعذر الإصدار: ' + (/غير مصرح/.test(error.message) ? 'ليس من صلاحيتك' : error.message)); return; }
      const o = box(`<h3 style="margin:0 0 8px;color:#1d6b3a">كود التفعيل</h3>
        <p style="font-size:13px;margin:0">${esc(label)}</p>
        <div style="font-size:34px;letter-spacing:6px;text-align:center;font-weight:800;margin:14px 0;direction:ltr">${esc(String(data).replace(/(\d{4})(\d{4})/, '$1 $2'))}</div>
        <p style="font-size:12px;color:#555;line-height:1.8">صالح 72 ساعة ولمرة واحدة. يدخل صاحبه من «لدي كود تفعيل» برقمه المدني أو جواله ويختار كلمة مرور. لن يظهر هذا الكود مرة أخرى.</p>
        <button style="width:100%;padding:10px;border:0;border-radius:10px;background:#1d6b3a;color:#fff">تم التسليم</button>`);
      o.querySelector('button').onclick = () => o.remove();
    },
    // كلمة مرور عشوائية لحساب ينشئه موظف: لا يعرفها أحد، والتفعيل بالكود يستبدلها
    randomPassword() {
      const a = new Uint8Array(18); crypto.getRandomValues(a);
      return Array.from(a, x => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[x % 56]).join('');
    },
  };
})();
