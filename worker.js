// Cloudflare Worker: بيحوّل تسجيل الصوت لنص (Whisper) لمستخدم مسجّل دخول بس.
// باقي الطلبات بترجّع ملفات الموقع العادية.
const MAX_BYTES = 2 * 1024 * 1024; // تسجيل 20 ثانية أصغر من كده بكتير

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function isSignedIn(request, env) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return false;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization },
  });
  return res.ok;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function transcribe(request, env) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return json({ error: "too_large" }, 413);
  if (!(await isSignedIn(request, env))) return json({ error: "unauthorized" }, 401);

  const form = await request.formData();
  const audio = form.get("audio");
  if (!audio || typeof audio === "string" || !audio.size) return json({ error: "no_audio" }, 400);
  if (audio.size > MAX_BYTES) return json({ error: "too_large" }, 413);

  // أسماء العملاء بتساعد الموديل يكتبها صح
  const names = String(form.get("names") || "").slice(0, 600);
  try {
    const result = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
      audio: toBase64(await audio.arrayBuffer()),
      language: "ar",
      vad_filter: true,
      condition_on_previous_text: false,
      initial_prompt: `تسجيل معاملة مالية بالعربي المصري: العميل دفعلي مبلغ، أو دفعت لحد مبلغ، كاش أو انستا باي أو فودافون كاش. ${names}`,
    });
    return json({ text: (result.text || "").trim() });
  } catch (err) {
    console.error(err);
    return json({ error: "ai_failed" }, 502);
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/api/transcribe") return transcribe(request, env);
    return env.ASSETS.fetch(request);
  },
};
