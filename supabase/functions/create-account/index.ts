// إنشاء حسابات المحفظين والمشرفين وأولياء الأمور من الخادم.
// الهدف: إغلاق التسجيل المفتوح (Allow new users to sign up) دون أن يتعطل البرنامج.
// المحفظ والمشرف: للمدير فقط. ولي الأمر: للمدير والمشرف والمحفظ.
import { createClient } from "npm:@supabase/supabase-js@2";

const STAFF_DOMAIN = "test.com";
const PARENT_DOMAIN = "parent.test.com";
const PARENT_PREFIX = "Tr";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
const fail = (status: number, error: string) => reply(status, { error });
const digits = (v: unknown) =>
  String(v ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, "");

// حماية الحسابات (SOFTWARE-20261216-13): الدالة تعمل بمفتاح الخدمة فتتجاوز RLS، فتتحقق بنفسها أن المستدعي مفعّل
// وأن رمزه صدر بعد التفعيل لجلسة قائمة. إن لم تكن حزمة القاعدة منشورة بعد، يبقى السلوك كما كان.
function claimsOf(token: string): Record<string, unknown> {
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return {}; }
}
async function callerActive(db: any, uid: string, token: string): Promise<boolean> {
  const c = claimsOf(token);  // الرمز تحقق منه getUser قبلها
  const { data, error } = await db.rpc("account_is_active", { p_user: uid, p_session: c.session_id ?? null, p_iat: Number(c.iat ?? 0) });
  if (error) return /account_is_active/.test(error.message || "");
  return data === true;
}

// البحث عن حساب دخول بالبريد (لا توجد دالة مباشرة في واجهة الإدارة)
async function findUserByEmail(db: any, email: string) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const hit = data.users.find((u: any) => (u.email || "").toLowerCase() === email.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 1000) return null;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return fail(405, "طريقة غير مسموحة");
  try {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "").trim();
    if (!token) return fail(401, "غير مصرح — يرجى تسجيل الدخول");

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: caller, error: callerErr } = await db.auth.getUser(token);
    if (callerErr || !caller?.user) return fail(401, "جلسة الدخول غير صالحة أو منتهية");
    if (!(await callerActive(db, caller.user.id, token))) return fail(403, "حسابك غير مفعّل");
    const { data: me } = await db.from("profiles").select("role").eq("id", caller.user.id).maybeSingle();
    const myRole = me?.role;

    const body = await req.json().catch(() => ({}));
    const role = body.role;
    const allowed: Record<string, string[]> = {
      teacher: ["admin"],
      supervisor: ["admin"],
      parent: ["admin", "supervisor", "teacher"],
    };
    if (typeof role !== "string" || !Object.hasOwn(allowed, role)) return fail(400, "نوع الحساب غير صحيح");
    if (!myRole || !allowed[role].includes(myRole)) return fail(403, "ليست لديك صلاحية إنشاء هذا الحساب");

    const fullName = String(body.full_name ?? "").trim();
    if (!fullName) return fail(400, "الاسم مطلوب");

    let email: string, password: string;
    const profile: Record<string, unknown> = { full_name: fullName, role };

    if (role === "parent") {
      const phone = digits(body.phone);
      if (phone.length !== 8) return fail(400, "رقم جوال ولي الأمر يجب أن يكون 8 أرقام");
      email = `${phone}@${PARENT_DOMAIN}`;
      // لا كلمة افتراضية: كلمة عشوائية لا يعرفها أحد، ويُفعَّل الحساب بكود يُسلَّم لصاحبه
      profile.phone = phone;
    } else {
      const civilId = digits(body.civil_id);
      if (!civilId) return fail(400, "الرقم المدني مطلوب");
      email = `${civilId}@${STAFF_DOMAIN}`;

      profile.civil_id = civilId;
      profile.phone = String(body.phone ?? "").trim();
    }
    password = crypto.randomUUID() + crypto.randomUUID();

    const existing = await findUserByEmail(db, email);
    if (existing) {
      const { data: p, error: pErr } = await db.from("profiles").select("role").eq("id", existing.id).maybeSingle();
      if (pErr) throw pErr;
      if (p) {
        // ولي أمر موجود: نعيد معرّفه للربط، دون أي تغيير على حسابه أو كلمة مروره
        if (role === "parent" && p.role === "parent") return reply(200, { id: existing.id, existed: true });
        return fail(409, "يوجد حساب مسجّل بهذا الرقم من قبل");
      }
      // حساب دخول بلا ملف (محذوف سابقاً أو غير مكتمل): لا نتبناه، بل نحذفه وننشئ حساباً جديداً
      // حتى لا يحتفظ من أنشأه بجلسة تعمل بعد إعطائه صلاحية
      const { error: delErr } = await db.auth.admin.deleteUser(existing.id);
      if (delErr) return fail(409, "يوجد حساب قديم بهذا الرقم تعذر استبداله. تواصل مع المدير.");
    }

    const { data: created, error: cErr } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { provisioned_by: "staff" } });
    if (cErr && ((cErr as any).code === "weak_password" || /weak|easy to guess/i.test(cErr.message || ""))) {
      return fail(400, role === "parent" && !body.password
        ? "كلمة المرور التلقائية مرفوضة لأنها ضعيفة. اكتب كلمة مرور خاصة لولي الأمر ثم احفظ."
        : "كلمة المرور ضعيفة وسهلة التخمين. اكتب كلمة مرور أقوى.");
    }
    if (cErr || !created?.user) return fail(400, cErr?.message || "تعذر إنشاء الحساب");

    const { error: insErr } = await db.from("profiles").insert({ id: created.user.id, ...profile });
    if (insErr) {
      await db.auth.admin.deleteUser(created.user.id);
      return fail(400, "تعذر إنشاء ملف الحساب: " + insErr.message);
    }
    return reply(200, { id: created.user.id, existed: false });
  } catch (e) {
    console.error(e);
    return fail(500, "خطأ في الخادم");
  }
});
