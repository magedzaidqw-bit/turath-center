// مرشح (SOFTWARE-20261216-13): نسخة الإنتاج (الإصدار 2، قُرئت 2026-12-16) مع شرط واحد مضاف:
// لا يحذف الحساب إلا صاحبه المفعّل. قبل ذلك كان يكفي أن يدخل أحد بالكلمة الافتراضية ليحذف حساب غيره.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const must = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };

// حماية الحسابات: الدالة تعمل بمفتاح الخدمة فتتجاوز RLS، فتتحقق بنفسها أن المستدعي مفعّل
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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "").trim();
    if (!token) return json({ error: "غير مصرح — يرجى تسجيل الدخول" }, 401);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: caller, error: callerErr } = await admin.auth.getUser(token);
    if (callerErr || !caller?.user) return json({ error: "جلسة الدخول غير صالحة أو منتهية" }, 401);
    const uid = caller.user.id;
    if (!(await callerActive(admin, uid, token))) return json({ error: "حسابك غير مفعّل. فعّله بالكود أولاً" }, 403);

    const body = await req.json().catch(() => ({}));
    if (body.confirm !== "حذف") return json({ error: "يجب كتابة كلمة «حذف» للتأكيد" }, 400);

    const { data: p, error: pe } = await admin.from("profiles").select("*").eq("id", uid).single();
    if (pe || !p) return json({ error: "الحساب غير موجود" }, 404);
    if (p.role === "admin") return json({ error: "لا يمكن حذف حساب المدير من التطبيق" }, 403);

    // ===== نسخة احتياطية مؤقتة (30 يوماً) قبل أي تعديل — فشلها يوقف الحذف =====
    await admin.from("account_deletion_archive").delete().lt("deleted_at", new Date(Date.now() - 30 * 86400000).toISOString());
    const snap: Record<string, unknown> = { profile: p };
    if (p.role === "parent") {
      const r = await admin.from("students").select("id,parent_id,parent_name,parent_civil_id,parent_phone").eq("parent_id", uid);
      must(r); snap.students = r.data;
    } else {
      const c = await admin.from("circles").select("id,teacher_id,teacher_profile_id,co_teacher_id,teacher_name")
        .or(`teacher_id.eq.${uid},teacher_profile_id.eq.${uid},co_teacher_id.eq.${uid}`);
      must(c); snap.circles = c.data;
      const e1 = await admin.from("teacher_evaluations").select("id,teacher_id,teacher_name").eq("teacher_id", uid);
      must(e1); snap.evaluations_as_teacher = e1.data;
      const e2 = await admin.from("teacher_evaluations").select("id,evaluator_id,supervisor_name").eq("evaluator_id", uid);
      must(e2); snap.evaluations_as_evaluator = e2.data;
      const sc = await admin.from("supervisor_circles").select("*").eq("supervisor_id", uid);
      must(sc); snap.supervisor_circles = sc.data;
    }
    must(await admin.from("account_deletion_archive").insert({
      user_id: uid, role: p.role, email: caller.user.email ?? null, data: snap,
    }));

    must(await admin.from("notifications").delete().eq("to_user_id", uid));
    must(await admin.from("notifications").update({ from_user_id: null }).eq("from_user_id", uid));

    if (p.role === "parent") {
      must(await admin.from("students").update(
        { parent_id: null, parent_name: null, parent_civil_id: null, parent_phone: null }).eq("parent_id", uid));
      const { error } = await admin.auth.admin.deleteUser(uid);
      if (error) throw new Error(error.message);
    } else {
      const GONE = "حساب محذوف";
      must(await admin.from("profiles").update({ full_name: GONE, phone: null, civil_id: null, civil_id_photo: null }).eq("id", uid));
      must(await admin.from("circles").update({ teacher_name: GONE }).or(`teacher_id.eq.${uid},teacher_profile_id.eq.${uid}`));
      must(await admin.from("circles").update({ co_teacher_id: null }).eq("co_teacher_id", uid));
      must(await admin.from("teacher_evaluations").update({ teacher_name: GONE }).eq("teacher_id", uid));
      must(await admin.from("teacher_evaluations").update({ supervisor_name: GONE }).eq("evaluator_id", uid));
      must(await admin.from("supervisor_circles").delete().eq("supervisor_id", uid));
      const { error } = await admin.auth.admin.updateUserById(uid, {
        email: `deleted-${uid}@deleted.invalid`, email_confirm: true,
        password: crypto.randomUUID() + crypto.randomUUID(),
        ban_duration: "876000h", user_metadata: {},
      });
      if (error) throw new Error(error.message);
    }
    return json({ success: true });
  } catch (e) { return json({ error: String((e as Error)?.message || e) }, 500); }
});
