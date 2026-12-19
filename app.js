import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG;
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const METHODS = { cash: "كاش", instapay: "إنستا باي", vodafone: "فودافون كاش" };
const $ = (id) => document.getElementById(id);

// قائمة العملاء (أسماء وهمية للتجربة، عدّلها براحتك)
const CLIENTS = [
  "أحمد سمير",
  "منى حسام",
  "كريم عادل",
  "سلمى ياسر",
  "يوسف طارق",
  "نورهان خالد",
  "هاني فوزي",
  "دعاء ماهر",
];
const OTHER = "__other__";

function fillClients() {
  const sel = $("client");
  sel.replaceChildren(new Option("اختر العميل", "", true, true));
  sel.options[0].disabled = true;
  CLIENTS.forEach((n) => sel.add(new Option(n, n)));
  sel.add(new Option("＋ اسم آخر...", OTHER));
}
fillClients();

$("client").addEventListener("change", () => {
  const other = $("client").value === OTHER;
  $("client-other-box").classList.toggle("hidden", !other);
  $("client-other").required = other;
  if (!other) $("client-other").value = "";
});

const getClientName = () =>
  $("client").value === OTHER ? $("client-other").value.trim() : $("client").value;

// ---------- ضغط الصورة قبل الرفع (هدف ~60 ك.ب) ----------
async function compressImage(file, maxBytes = 60 * 1024) {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  let blob;
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of [0.7, 0.55, 0.4]) {
      blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", q));
      if (blob.size <= maxBytes) return blob;
    }
    scale *= 0.8; // صغّر الأبعاد وحاول تاني
  }
  return blob;
}

// ---------- الدخول والخروج ----------
async function refreshView() {
  const { data: { session } } = await supabase.auth.getSession();
  $("login-view").classList.toggle("hidden", !!session);
  $("app-view").classList.toggle("hidden", !session);
  if (session) loadTransactions();
}

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("login-error").textContent = "";
  const { error } = await supabase.auth.signInWithPassword({
    email: $("email").value,
    password: $("password").value,
  });
  if (error) $("login-error").textContent = "بيانات الدخول غير صحيحة";
  else refreshView();
});

$("logout-btn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  refreshView();
});

// ---------- الفورم ----------
$("method").addEventListener("change", () => {
  const needsProof = $("method").value !== "cash";
  $("evidence-box").classList.toggle("hidden", !needsProof);
  $("evidence").required = needsProof;
  if (!needsProof) $("evidence").value = "";
});

$("tx-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("form-msg");
  const btn = $("save-btn");
  msg.textContent = "";
  btn.disabled = true;

  try {
    let evidencePath = null;
    const file = $("evidence").files[0];
    if (file && $("method").value !== "cash") {
      const compressed = await compressImage(file);
      evidencePath = `${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from("evidence")
        .upload(evidencePath, compressed, { contentType: "image/jpeg" });
      if (upErr) throw upErr;
    }

    const { error } = await supabase.from("transactions").insert({
      client_name: getClientName(),
      amount: Number($("amount").value),
      method: $("method").value,
      evidence_path: evidencePath,
      notes: $("notes").value.trim() || null,
    });
    if (error) throw error;

    e.target.reset();
    $("client").dispatchEvent(new Event("change"));
    $("method").dispatchEvent(new Event("change"));
    loadTransactions();
  } catch (err) {
    console.error(err);
    msg.textContent = "حصل خطأ أثناء الحفظ، حاول مرة أخرى";
  } finally {
    btn.disabled = false;
  }
});

// ---------- الجدول ----------
async function loadTransactions() {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) { console.error(error); return; }

  // روابط مؤقتة للصور (الـ bucket خاص)
  const paths = data.map((t) => t.evidence_path).filter(Boolean);
  const urls = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("evidence").createSignedUrls(paths, 3600);
    (signed || []).forEach((s) => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
  }

  const body = $("tx-body");
  body.replaceChildren();
  let total = 0;

  for (const t of data) {
    total += Number(t.amount);
    const tr = document.createElement("tr");
    const cell = (text) => { const td = document.createElement("td"); td.textContent = text; tr.append(td); return td; };

    cell(new Date(t.created_at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }));
    cell(t.client_name);
    const m = cell(""); const badge = document.createElement("span");
    badge.className = "badge"; badge.textContent = METHODS[t.method] || t.method; m.append(badge);
    cell(Number(t.amount).toLocaleString("ar-EG"));

    const ev = cell("—");
    if (urls[t.evidence_path]) {
      ev.textContent = "";
      const a = document.createElement("a");
      a.href = urls[t.evidence_path]; a.target = "_blank"; a.rel = "noopener";
      const img = document.createElement("img");
      img.src = urls[t.evidence_path]; img.alt = "الدليل";
      a.append(img); ev.append(a);
    }

    cell(t.notes || "");

    const act = cell("");
    const del = document.createElement("button");
    del.className = "danger"; del.textContent = "حذف";
    del.onclick = () => deleteTransaction(t);
    act.append(del);

    const labels = ["التاريخ", "العميل", "طريقة الدفع", "المبلغ", "الدليل", "ملاحظات", ""];
    [...tr.children].forEach((td, i) => { td.dataset.label = labels[i]; });

    body.append(tr);
  }

  $("total").textContent = total.toLocaleString("ar-EG");
  $("empty").classList.toggle("hidden", data.length > 0);
}

async function deleteTransaction(t) {
  if (!confirm(`حذف معاملة ${t.client_name}؟ لا يمكن التراجع.`)) return;
  if (t.evidence_path) await supabase.storage.from("evidence").remove([t.evidence_path]);
  const { error } = await supabase.from("transactions").delete().eq("id", t.id);
  if (error) alert("تعذّر الحذف");
  loadTransactions();
}

refreshView();
