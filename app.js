import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { parseSentence } from "./parse.js";
import { initAccount } from "./account.js";
import { canRecord, startRecording } from "./recorder.js";
import { initTransfer } from "./transfer.js";
import { initImageImport } from "./vision.js";
import { splitDuplicates } from "./dedupe.js";
import { initStats, renderStats } from "./stats.js";

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG;
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
initAccount(supabase);

const METHODS = { cash: "كاش", instapay: "إنستا باي", vodafone: "فودافون كاش" };
const $ = (id) => document.getElementById(id);

// داخل = فلوس استلمتها، خارج = فلوس دفعتها (المعاملات القديمة كلها داخل)
const DIRECTIONS = { in: "داخل", out: "خارج" };
const dirOf = (t) => (t.direction === "out" ? "out" : "in");
const formDirection = () => document.querySelector('input[name="direction"]:checked').value;
const updateNameLabel = () => {
  $("client-label").textContent = formDirection() === "out" ? "دفعت لمين؟" : "استلمت من مين؟";
};
document.querySelectorAll('input[name="direction"]').forEach((r) => r.addEventListener("change", updateNameLabel));

// ---------- قائمة العملاء (محفوظة في جدول clients في Supabase) ----------
// أي اسم جديد بيتكتب بيتسجّل في الجدول، وبيظهر في القائمة تلقائياً بعد كده.
let clientNames = [];
const clientInput = $("client");
const clientList = $("client-list");
let activeIdx = -1;

const getClientName = () => clientInput.value.trim();

// لو الاسم المكتوب موجود بنفس المعنى (أحمد / احمد) نستخدم الشكل المحفوظ عشان ما يتكررش
function resolveClientName(typed) {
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
    li.textContent = `＋ إضافة «${typed}» كاسم جديد`;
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
async function compressImage(file, maxBytes = 60 * 1024, maxSide = 1000) {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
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
  if (error) $("login-error").textContent = "الإيميل أو كلمة المرور غلط. لو ما عندكش حساب، تواصل مع المسؤول.";
  else refreshView();
});

$("logout-btn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  refreshView();
});

// ---------- حفظ معاملة (من الفورم أو من الصوت) ----------
async function uploadEvidence(file) {
  const compressed = await compressImage(file);
  const path = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from("evidence")
    .upload(path, compressed, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

// عميل جديد؟ نسجّله في جدول العملاء (لو موجود قبل كده نتجاهل التكرار)
async function rememberClient(name) {
  if (clientNames.some((n) => norm(n) === norm(name))) return;
  const { error } = await supabase.from("clients").insert({ name });
  if (error && error.code !== "23505") console.warn("تعذّر حفظ العميل في جدول العملاء:", error);
}

// نفس المعاملة في نفس الدقيقة ممنوعة. نفس اليوم بنسأل الأول
async function checkRepeat(row) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const { data, error } = await supabase.from("transactions").select("*")
    .eq("direction", row.direction).eq("method", row.method).eq("amount", row.amount)
    .gte("created_at", start.toISOString());
  if (error) throw error;
  const same = data.filter((t) => norm(t.client_name) === norm(row.client_name));
  if (same.some((t) => Date.now() - new Date(t.created_at) < 60000)) throw new Error("المعاملة دي لسه متسجّلة دلوقتي، ما اتكررتش.");
  if (same.length && !confirm(`فيه معاملة بنفس الاسم والمبلغ متسجّلة النهارده (${row.client_name}). تسجّلها تاني؟`)) {
    throw new Error("ما اتسجّلتش عشان متسجّلة النهارده.");
  }
}

async function saveTransaction({ typed, amount, direction, method, file, notes }) {
  await checkRepeat({ client_name: resolveClientName(typed), amount, direction, method });
  const evidencePath = file ? await uploadEvidence(file) : null;
  const name = resolveClientName(typed);
  await rememberClient(name);

  const { error } = await supabase.from("transactions").insert({
    client_name: name,
    amount,
    direction,
    method,
    evidence_path: evidencePath,
    notes,
  });
  if (error) throw error;

  loadTransactions();
  return name;
}

// ---------- الفورم ----------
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
    msg.textContent = "اختر الاسم أو اكتبه";
    clientInput.focus();
    return;
  }
  btn.disabled = true;

  try {
    const method = $("method").value;
    await saveTransaction({
      typed: getClientName(),
      amount,
      direction: formDirection(),
      method,
      file: $("evidence").files[0],
      notes: $("notes").value.trim() || null,
    });
    e.target.reset();
    updateNameLabel();
  } catch (err) {
    console.error(err);
    msg.textContent = "حصل خطأ أثناء الحفظ: " + (err?.message || err?.error_description || "غير معروف");
  } finally {
    btn.disabled = false;
  }
});

// ---------- التسجيل بالصوت ----------
let recording = null;
let busy = false;

const voiceStatus = (text) => { $("voice-status").textContent = text; };

function closeConfirm() {
  $("voice-confirm").reset();
  $("voice-confirm").classList.add("hidden");
}

function updateConfirmState() {
  const typed = $("v-client").value.trim();
  const known = clientNames.some((n) => norm(n) === norm(typed));
  $("v-client-state").textContent = !typed ? "" : known ? "اسم مسجّل" : "اسم جديد، هيتضاف";
}

// يفهم الجملة ويعرضها للمراجعة قبل الحفظ
function understand(sentence) {
  if (!sentence.trim()) return;
  const r = parseSentence(sentence, clientNames);
  closeConfirm();
  $("voice-done").classList.add("hidden");
  $("v-msg").textContent = "";
  $("v-client").value = r.client;
  $("v-amount").value = r.amount ?? "";
  $("v-notes").value = r.notes || "";
  $("v-method").value = r.method ?? "";
  $("v-direction").value = r.direction;

  const notes = [];
  if (r.unsureDirection) notes.push("اتأكد من النوع: داخل ولا خارج؟");
  const missing = [!r.client && "الاسم", !r.amount && "المبلغ", !r.method && "طريقة الدفع"].filter(Boolean);
  if (missing.length) notes.push("ناقص: " + missing.join("، ") + ". اكتبه هنا.");
  $("voice-warning").textContent = notes.join(" ");
  $("voice-warning").classList.toggle("hidden", !notes.length);

  updateConfirmState();
  $("voice-confirm").classList.remove("hidden");
  voiceStatus("راجع البيانات واضغط تأكيد");
}

// يسجّل الصوت، يبعته للسيرفر يتحوّل لنص، وبعدين يفهم الجملة
function setListening(on) {
  $("mic-btn").classList.toggle("listening", on);
  $("mic-btn").setAttribute("aria-pressed", String(on));
}

// كام معلومة الجملة دي طلّعتها؟ (الاسم، المبلغ، طريقة الدفع)
function filled(text) {
  if (!text) return 0;
  const r = parseSentence(text, clientNames);
  return [r.client, r.amount, r.method].filter(Boolean).length;
}

async function transcribeBest(blob) {
  const first = await sendAudio(blob);
  if (filled(first) === 3) return first;
  voiceStatus("بسمعها تاني بموديل تاني...");
  const second = await sendAudio(blob, "nova").catch((err) => { console.warn(err); return ""; });
  return filled(second) > filled(first) ? second : first || second;
}

async function sendAudio(blob, engine = "") {
  const { data: { session } } = await supabase.auth.getSession();
  const body = new FormData();
  body.append("audio", blob, "voice");
  body.append("engine", engine);
  body.append("names", clientNames.slice(0, 40).join("، "));
  const res = await fetch("/api/transcribe", {
    method: "POST",
    headers: { authorization: `Bearer ${session?.access_token}` },
    body,
    signal: AbortSignal.timeout?.(20000),
  });
  if (!res.ok) throw new Error(`transcribe ${res.status}`);
  return (await res.json()).text;
}

// تعرّف الصوت بتاع المتصفح (Chrome وSafari على الآيفون): أدق في المصري وما بيستهلكش من Cloudflare.
// جوه الأبلكيشن المثبّت ما بيشتغلش كويس، فهناك (أو لو طلع خطأ) بنسجّل ونبعت للسيرفر
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let browserSpeech = !!Recognition
  && !matchMedia("(display-mode: standalone)").matches && !navigator.standalone;

function recognize() {
  return new Promise((resolve, reject) => {
    const engine = new Recognition();
    engine.lang = "ar-EG";
    engine.interimResults = true;
    engine.continuous = true; // المتصفح لوحده بيقفل مع أقل سكتة، فإحنا اللي بنقرر
    let heard = "";
    let failure = null;
    const timer = setTimeout(() => engine.stop(), 30000);
    // بيقفل بعد ثانيتين سكوت، أو 8 ثواني لو ما اتقالش حاجة خالص
    let quiet = setTimeout(() => engine.stop(), 8000);
    engine.onresult = (e) => {
      clearTimeout(quiet);
      quiet = setTimeout(() => engine.stop(), 2000);
      // أندرويد ساعات بيرجّع كل نتيجة شاملة اللي قبلها، فما نكررش الكلام
      heard = [...e.results].map((r) => r[0].transcript.trim())
        .reduce((all, part) => (part.startsWith(all) ? part : `${all} ${part}`), "").trim();
      $("voice-text").value = heard;
    };
    engine.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") failure = e.error; };
    engine.onend = () => {
      clearTimeout(timer);
      clearTimeout(quiet);
      recording = null;
      if (failure) reject(Object.assign(new Error(failure), { name: failure === "not-allowed" ? "NotAllowedError" : "Speech" }));
      else resolve(heard);
    };
    engine.start();
    recording = { stop: () => engine.stop() };
    setListening(true);
    voiceStatus("بسمعك... اتكلم، واضغط المايك لما تخلص");
  });
}

async function recordAndTranscribe() {
  recording = await startRecording();
  setListening(true);
  voiceStatus("بسمعك... اتكلم، واضغط المايك لما تخلص");
  const blob = await recording.done;
  recording = null;
  setListening(false);

  $("mic-btn").disabled = true;
  voiceStatus("بحوّل الصوت لكلام...");
  return transcribeBest(blob);
}

async function listen() {
  busy = true;
  closeConfirm();
  $("voice-text").value = "";
  $("voice-done").classList.add("hidden");
  try {
    voiceStatus("لحظة...");
    let text;
    if (browserSpeech) {
      try { text = await recognize(); }
      catch (err) {
        if (err.name === "NotAllowedError") throw err;
        // الخدمة مش متاحة هنا (نت أو متصفح): نرجع للتسجيل والسيرفر
        console.warn(err);
        browserSpeech = false;
        setListening(false);
        voiceStatus("اتكلم تاني من فضلك...");
        text = await recordAndTranscribe();
      }
    } else {
      text = await recordAndTranscribe();
    }
    setListening(false);
    if (!text) { voiceStatus("ما سمعتش حاجة، جرّب تاني."); return; }
    $("voice-text").value = text;
    understand(text);
  } catch (err) {
    console.error(err);
    voiceStatus(err?.name === "NotAllowedError"
      ? "المايك ممنوع. اسمح بيه من إعدادات الموبايل للموقع أو التطبيق."
      : "الصوت ما اشتغلش. جرّب تاني، أو اكتب الجملة في الخانة.");
  } finally {
    recording = null;
    busy = false;
    setListening(false);
    $("mic-btn").disabled = false;
  }
}

if (browserSpeech || canRecord()) {
  $("mic-btn").addEventListener("click", () => {
    if (recording) recording.stop();
    else if (!busy) listen();
  });
} else {
  $("mic-btn").classList.add("hidden");
  voiceStatus("اكتب الجملة في الخانة، أو استخدم مايك الكيبورد.");
}

$("voice-text-form").addEventListener("submit", (e) => {
  e.preventDefault();
  understand($("voice-text").value);
});
["v-client", "v-method"].forEach((id) => $(id).addEventListener("input", updateConfirmState));
$("v-amount").addEventListener("input", (e) => {
  const cleaned = cleanAmount(e.target.value);
  if (cleaned !== e.target.value) e.target.value = cleaned;
});
$("v-cancel").addEventListener("click", () => {
  closeConfirm();
  voiceStatus("اتلغى. اضغط المايك وجرّب تاني.");
});

$("voice-confirm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("v-msg");
  const typed = $("v-client").value.trim();
  const amount = Number(cleanAmount($("v-amount").value));
  const method = $("v-method").value;
  const direction = $("v-direction").value;
  msg.textContent = "";
  if (!typed) { msg.textContent = "اكتب الاسم"; return; }
  if (!Number.isFinite(amount) || amount <= 0) { msg.textContent = "اكتب مبلغ صحيح أكبر من صفر"; return; }
  if (!method) { msg.textContent = "اختر طريقة الدفع"; return; }

  $("v-save").disabled = true;
  try {
    const file = $("v-evidence").files[0];
    const name = await saveTransaction({ typed, amount, direction, method, file, notes: $("v-notes").value.trim() || null });
    closeConfirm();
    $("voice-text").value = "";
    $("voice-done").textContent = `اتسجّلت (${DIRECTIONS[direction]}): ${name}، ${amount.toLocaleString("ar-EG")} جنيه، ${METHODS[method]}`;
    $("voice-done").classList.remove("hidden");
    voiceStatus("اضغط المايك لتسجيل معاملة تانية");
  } catch (err) {
    console.error(err);
    msg.textContent = "حصل خطأ أثناء الحفظ: " + (err?.message || "غير معروف");
  } finally {
    $("v-save").disabled = false;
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
    const hay = norm(`${t.client_name} ${t.notes || ""} ${t.amount} ${METHODS[t.method] || ""} ${DIRECTIONS[dirOf(t)]}`);
    if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  const direction = $("f-direction").value;
  if (direction && dirOf(t) !== direction) return false;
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
  $("f-search").value || $("f-direction").value || $("f-method").value || $("f-from").value || $("f-to").value;

["f-search", "f-direction", "f-method", "f-from", "f-to"].forEach((id) =>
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
  ["f-search", "f-direction", "f-method", "f-from", "f-to"].forEach((id) => { $(id).value = ""; });
  renderTable();
});

// ---------- الجدول ----------
let allTx = [];
let urls = {};

async function fetchAll() {
  const rows = [];
  for (;;) {
    const { data, error } = await supabase
      .from("transactions")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function loadTransactions() {
  let data;
  try { data = await fetchAll(); } catch (error) { console.error(error); return; }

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
  // البيان المستورد ("مصروف سولار (1400)") مش اسم عميل: ما يدخلش القائمة ولا يتبعت للصوت
  const looksLikeName = (n) => !/[0-9٠-٩()]/.test(n) && String(n).trim().split(/\s+/).length <= 4;
  [...data.map((t) => t.client_name).filter(looksLikeName), ...saved].forEach((n) => {
    const key = norm(n);
    if (key && !seen.has(key)) seen.set(key, n);
  });
  clientNames = [...seen.values()];

  renderTable();
  renderStats(allTx);
}

function renderTable() {
  const data = allTx.filter(matchesFilters);
  const body = $("tx-body");
  body.replaceChildren();
  const totals = { in: 0, out: 0 };

  for (const t of data) {
    const direction = dirOf(t);
    totals[direction] += Math.round(Number(t.amount) * 100); // بالقروش عشان الكسور
    const tr = document.createElement("tr");
    const cell = (text) => { const td = document.createElement("td"); td.textContent = text; tr.append(td); return td; };

    cell(new Date(t.created_at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }));
    cell(t.client_name);
    const d = cell(""); const kind = document.createElement("span");
    kind.className = `badge ${direction}`; kind.textContent = DIRECTIONS[direction]; d.append(kind);
    const m = cell(""); const badge = document.createElement("span");
    badge.className = "badge"; badge.textContent = METHODS[t.method] || t.method; m.append(badge);
    cell(Number(t.amount).toLocaleString("ar-EG")).className = `amount ${direction}`;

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
    const box = document.createElement("div");
    box.className = "row-actions";
    act.append(box);
    const edit = document.createElement("button");
    edit.className = "edit"; edit.title = "تعديل"; edit.setAttribute("aria-label", "تعديل");
    edit.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-edit"/></svg>';
    edit.onclick = () => openEdit(t);
    const del = document.createElement("button");
    del.className = "danger"; del.title = "حذف"; del.setAttribute("aria-label", "حذف");
    del.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>';
    del.onclick = () => deleteTransaction(t);
    box.append(edit, del);

    const labels = ["التاريخ", "الاسم", "النوع", "طريقة الدفع", "المبلغ", "الدليل", "ملاحظات", ""];
    [...tr.children].forEach((td, i) => { td.dataset.label = labels[i]; });

    body.append(tr);
  }

  const money = (piasters) => (piasters / 100).toLocaleString("ar-EG");
  $("total-in").textContent = money(totals.in);
  $("total-out").textContent = money(totals.out);
  $("total-net").textContent = money(totals.in + totals.out);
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

// ---------- تعديل معاملة ----------
let editing = null;
const localInput = (iso) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function openEdit(t) {
  editing = t;
  $("edit-form").reset();
  $("e-direction").value = dirOf(t);
  $("e-client").value = t.client_name;
  $("e-amount").value = String(Number(t.amount));
  $("e-method").value = t.method;
  $("e-date").value = localInput(t.created_at);
  $("e-notes").value = t.notes || "";
  $("e-evidence-label").textContent = t.evidence_path ? "غيّر صورة الدليل (اختياري)" : "صورة الدليل (اختياري)";
  $("e-remove-box").classList.toggle("hidden", !t.evidence_path);
  $("e-msg").textContent = "";
  $("edit-dialog").showModal();
}

$("e-cancel").addEventListener("click", () => $("edit-dialog").close());
$("e-amount").addEventListener("input", (e) => {
  const cleaned = cleanAmount(e.target.value);
  if (cleaned !== e.target.value) e.target.value = cleaned;
});

$("edit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const t = editing;
  const msg = $("e-msg");
  const typed = $("e-client").value.trim();
  const amount = Number(cleanAmount($("e-amount").value));
  const date = $("e-date").value;
  msg.textContent = "";
  if (!typed) { msg.textContent = "اكتب الاسم"; return; }
  if (!Number.isFinite(amount) || amount <= 0) { msg.textContent = "اكتب مبلغ صحيح أكبر من صفر"; return; }
  if (!date) { msg.textContent = "اختر التاريخ والوقت"; return; }

  $("e-save").disabled = true;
  let uploaded = null;
  try {
    const changes = {
      direction: $("e-direction").value,
      client_name: typed === t.client_name ? typed : resolveClientName(typed),
      amount,
      method: $("e-method").value,
      notes: $("e-notes").value.trim() || null,
    };
    // ما نلمسش التاريخ لو ما اتغيّرش، عشان الثواني ما تضيعش
    if (date !== localInput(t.created_at)) changes.created_at = new Date(date).toISOString();

    const file = $("e-evidence").files[0];
    if (file) changes.evidence_path = uploaded = await uploadEvidence(file);
    else if ($("e-remove").checked) changes.evidence_path = null;

    // select بيرجّع الصف المتعدّل: لو رجع فاضي يبقى مفيش صلاحية تعديل
    const { data, error } = await supabase.from("transactions").update(changes).eq("id", t.id).select("id");
    if (error) throw error;
    if (!data.length) throw new Error("permission denied");

    if (changes.client_name !== t.client_name) await rememberClient(changes.client_name);
    if ("evidence_path" in changes && t.evidence_path) await supabase.storage.from("evidence").remove([t.evidence_path]);
    $("edit-dialog").close();
    await loadTransactions();
  } catch (err) {
    console.error(err);
    if (uploaded) await supabase.storage.from("evidence").remove([uploaded]);
    msg.textContent = /permission denied/i.test(err?.message || "")
      ? "التعديل لسه مش مفعّل في قاعدة البيانات (شغّل ملف supabase-edit.sql)."
      : "التعديل ما اتحفظش: " + (err?.message || "غير معروف");
  } finally {
    $("e-save").disabled = false;
  }
});

// ---------- التبويبات ----------
const tabs = [...document.querySelectorAll(".tabs button")];
tabs.forEach((tab) => tab.addEventListener("click", () => {
  tabs.forEach((b) => b.setAttribute("aria-selected", String(b === tab)));
  document.querySelectorAll("[data-panel]").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== tab.dataset.tab));
  window.scrollTo(0, 0);
}));

// قائمة الحساب تتقفل بعد أي اختيار أو ضغطة برّه
document.addEventListener("click", (e) => {
  const menu = $("account-menu");
  if (menu.open && (!menu.contains(e.target) || e.target.closest("button"))) menu.open = false;
});

// ---------- التصدير والاستيراد ----------
async function insertRows(rows, { addClients = true } = {}) {
  // بنقارن بأحدث نسخة من قاعدة البيانات (ممكن جهاز تاني ضاف حاجة)
  rows = splitDuplicates(rows, await fetchAll()).fresh;
  // كل الصفوف في طلب واحد: يا كلها تتسجّل يا ولا حاجة
  if (rows.length) {
    const { error } = await supabase.from("transactions").insert(rows);
    if (error) throw error;
  }
  const fresh = [...new Set(addClients ? rows.map((r) => r.client_name) : [])]
    .filter((n) => !clientNames.some((c) => norm(c) === norm(n)));
  for (const name of fresh) {
    const { error: cErr } = await supabase.from("clients").insert({ name });
    if (cErr && cErr.code !== "23505") console.warn("تعذّر حفظ الاسم:", cErr);
  }
  await loadTransactions();
  return rows.length;
}
initStats();
initTransfer({
  getRows: () => allTx,
  insertRows,
  getToken: async () => (await supabase.auth.getSession()).data.session?.access_token,
});
initImageImport({ supabase, compressImage, getNames: () => clientNames, insertRows });

refreshView();
