import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG;
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const METHODS = { cash: "كاش", instapay: "إنستا باي", vodafone: "فودافون كاش" };
const $ = (id) => document.getElementById(id);

// ---------- قائمة العملاء (محفوظة في جدول clients في Supabase) ----------
// أي اسم جديد بيتكتب بيتسجّل في الجدول، وبيظهر في القائمة تلقائياً بعد كده.
let clientNames = [];
const clientInput = $("client");
const clientList = $("client-list");
let activeIdx = -1;

const getClientName = () => clientInput.value.trim();

// لو الاسم المكتوب موجود بنفس المعنى (أحمد / احمد) نستخدم الشكل المحفوظ عشان ما يتكررش
function resolveClientName() {
  const typed = getClientName();
  const existing = clientNames.find((n) => norm(n) === norm(typed));
  return existing || typed;
}

// ---------- المبلغ: يقبل الأرقام العربي والإنجليزي ----------
const toLatinDigits = (s) => String(s)
  .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));

function cleanAmount(s) {
  let v = toLatinDigits(s).replace(/٫/g, ".").replace(/[٬,،\s]/g, "").replace(/[^0-9.]/g, "");
  const i = v.indexOf(".");
  if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, ""); // نقطة عشرية واحدة بس
  return v;
}

$("amount").addEventListener("input", (e) => {
  const cleaned = cleanAmount(e.target.value);
  if (cleaned !== e.target.value) e.target.value = cleaned;
});

function closeClientList() {
  clientList.classList.add("hidden");
  clientInput.setAttribute("aria-expanded", "false");
  activeIdx = -1;
}

function pickClient(name) {
  clientInput.value = name;
  closeClientList();
}

function setActive(i) {
  const items = [...clientList.children];
  items.forEach((li, n) => li.classList.toggle("active", n === i));
  activeIdx = i;
  items[i]?.scrollIntoView({ block: "nearest" });
}

function renderClientList() {
  const typed = getClientName();
  const q = norm(typed);
  clientList.replaceChildren();

  clientNames.filter((n) => norm(n).includes(q)).forEach((name) => {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = name.charAt(0);
    const label = document.createElement("span");
    label.textContent = name;
    li.append(avatar, label);
    li.addEventListener("mousedown", (e) => { e.preventDefault(); pickClient(name); });
    clientList.append(li);
  });

  // اسم جديد مش في القائمة
  if (typed && !clientNames.some((n) => norm(n) === q)) {
    const li = document.createElement("li");
    li.className = "new-item";
    li.setAttribute("role", "option");
    li.textContent = `＋ إضافة «${typed}» كعميل جديد`;
    li.addEventListener("mousedown", (e) => { e.preventDefault(); closeClientList(); });
    clientList.append(li);
  }

  activeIdx = -1;
  const hasItems = clientList.children.length > 0;
  clientList.classList.toggle("hidden", !hasItems);
  clientInput.setAttribute("aria-expanded", String(hasItems));
}

clientInput.addEventListener("focus", renderClientList);
clientInput.addEventListener("input", renderClientList);
clientInput.addEventListener("blur", closeClientList);
clientInput.addEventListener("keydown", (e) => {
  const open = !clientList.classList.contains("hidden");
  const count = clientList.children.length;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (!open) renderClientList();
    else setActive((activeIdx + 1) % count);
  } else if (e.key === "ArrowUp" && open) {
    e.preventDefault();
    setActive((activeIdx - 1 + count) % count);
  } else if (e.key === "Enter" && open && activeIdx >= 0) {
    e.preventDefault();
    clientList.children[activeIdx].dispatchEvent(new MouseEvent("mousedown", { cancelable: true }));
  } else if (e.key === "Escape") {
    closeClientList();
  }
});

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

  const amount = Number(cleanAmount($("amount").value));
  if (!Number.isFinite(amount) || amount <= 0) {
    msg.textContent = "اكتب مبلغ صحيح أكبر من صفر";
    $("amount").focus();
    return;
  }
  if (!getClientName()) {
    msg.textContent = "اختر العميل أو اكتب اسمه";
    clientInput.focus();
    return;
  }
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

    // عميل جديد؟ نسجّله في جدول العملاء (لو موجود قبل كده نتجاهل التكرار)
    const name = resolveClientName();
    if (!clientNames.some((n) => norm(n) === norm(name))) {
      const { error: cErr } = await supabase.from("clients").insert({ name });
      if (cErr && cErr.code !== "23505") console.warn("تعذّر حفظ العميل في جدول العملاء:", cErr);
    }

    const { error } = await supabase.from("transactions").insert({
      client_name: name,
      amount,
      method: $("method").value,
      evidence_path: evidencePath,
      notes: $("notes").value.trim() || null,
    });
    if (error) throw error;

    e.target.reset();
    $("method").dispatchEvent(new Event("change"));
    loadTransactions();
  } catch (err) {
    console.error(err);
    msg.textContent = "حصل خطأ أثناء الحفظ: " + (err?.message || err?.error_description || "غير معروف");
  } finally {
    btn.disabled = false;
  }
});

// ---------- البحث والفلاتر ----------
// توحيد النص: أرقام عربية → إنجليزية، وتوحيد الألف والياء والتاء المربوطة
const norm = (s) => String(s ?? "")
  .toLowerCase()
  .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/[أإآ]/g, "ا")
  .replace(/ى/g, "ي")
  .replace(/ة/g, "ه")
  .trim();

const localDate = (d) => new Date(d).toLocaleDateString("en-CA"); // YYYY-MM-DD بتوقيت الجهاز

function matchesFilters(t) {
  const q = norm($("f-search").value);
  if (q) {
    const hay = norm(`${t.client_name} ${t.notes || ""} ${t.amount} ${METHODS[t.method] || ""}`);
    if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  const method = $("f-method").value;
  if (method && t.method !== method) return false;
  const day = localDate(t.created_at);
  const from = $("f-from").value;
  const to = $("f-to").value;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

const filtersActive = () =>
  $("f-search").value || $("f-method").value || $("f-from").value || $("f-to").value;

["f-search", "f-method", "f-from", "f-to"].forEach((id) =>
  $(id).addEventListener("input", () => renderTable())
);

$("chip-today").addEventListener("click", () => {
  const today = localDate(new Date());
  $("f-from").value = today;
  $("f-to").value = today;
  renderTable();
});

$("chip-month").addEventListener("click", () => {
  const now = new Date();
  $("f-from").value = localDate(new Date(now.getFullYear(), now.getMonth(), 1));
  $("f-to").value = localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  renderTable();
});

$("f-reset").addEventListener("click", () => {
  ["f-search", "f-method", "f-from", "f-to"].forEach((id) => { $(id).value = ""; });
  renderTable();
});

// ---------- الجدول ----------
let allTx = [];
let urls = {};

async function loadTransactions() {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) { console.error(error); return; }

  // روابط مؤقتة للصور (الـ bucket خاص)
  const paths = data.map((t) => t.evidence_path).filter(Boolean);
  urls = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("evidence").createSignedUrls(paths, 3600);
    (signed || []).forEach((s) => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
  }

  allTx = data;

  // العملاء من جدول clients، والأحدث استخداماً في المعاملات يظهروا الأول
  const { data: clientRows, error: clientsErr } = await supabase.from("clients").select("name");
  if (clientsErr) console.warn("تعذّر قراءة جدول العملاء (هل شغّلت supabase-clients.sql؟):", clientsErr);
  const saved = (clientRows || []).map((c) => c.name).sort((a, b) => a.localeCompare(b, "ar"));

  const seen = new Map();
  [...data.map((t) => t.client_name), ...saved].forEach((n) => {
    const key = norm(n);
    if (key && !seen.has(key)) seen.set(key, n);
  });
  clientNames = [...seen.values()];

  renderTable();
}

function renderTable() {
  const data = allTx.filter(matchesFilters);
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
  $("result-count").textContent = data.length.toLocaleString("ar-EG");
  $("empty").textContent = filtersActive() ? "لا توجد نتائج مطابقة للبحث." : "لا توجد معاملات بعد.";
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
