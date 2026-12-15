// مرشح (SOFTWARE-20261216-13): أُوقفت إعادة كلمة المرور إلى قيمة يحددها المدير (كانت تعيدها إلى الرقم المدني أو Tr+الجوال).
// البديل: المدير يصدر كود تفعيل من «🔑 أكواد التفعيل»، وصاحب الحساب يختار كلمته بنفسه، وتُبطل جلساته القديمة.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return new Response(JSON.stringify({ error: "استُبدلت إعادة كلمة المرور بكود التفعيل: أصدره من «🔑 أكواد التفعيل»" }),
    { status: 410, headers: { ...cors, "Content-Type": "application/json" } });
});
