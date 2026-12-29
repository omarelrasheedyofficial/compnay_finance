// التصدير (Excel / PDF / HTML) والاستيراد من Excel أو CSV.
import { normalizeArabic } from "./parse.js";

// مكتبة SheetJS من موقعها الرسمي بإصدار ثابت، وبتتحمّل وقت الحاجة بس
const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
let xlsxLib = null;
const loadXlsx = async () => (xlsxLib ??= await import(XLSX_URL));

const TITLE = "المتحدة للثلج";
const HEADERS = ["التاريخ", "الاسم", "النوع", "طريقة الدفع", "المبلغ", "ملاحظات"];
const DIRECTIONS = { in: "داخل", out: "خارج" };
const METHODS = { cash: "كاش", instapay: "إنستا باي", vodafone: "فودافون كاش" };
const MAX_ROWS = 2000;
const MAX_FILE = 5 * 1024 * 1024;

const pad = (n) => String(n).padStart(2, "0");
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = (d) => `${dayOf(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dirOf = (t) => (t.direction === "out" ? "out" : "in");
const nameKey = (s) => normalizeArabic(s).replace(/\s+/g, " ");

export function selectRows(all, { direction, from, to }) {
  return all
    .filter((t) => {
      const day = dayOf(new Date(t.created_at));
      return (!direction || dirOf(t) === direction) && (!from || day >= from) && (!to || day <= to);
    })
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export function totalsOf(rows) {
  const sum = { in: 0, out: 0 };
  for (const t of rows) sum[dirOf(t)] += Math.round(Number(t.amount) * 100); // بالقروش
  return { in: sum.in / 100, out: sum.out / 100, net: (sum.in - sum.out) / 100 };
}

// رقم التاريخ بتاع Excel (بتوقيت الجهاز)
const excelSerial = (d) =>
  (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) - Date.UTC(1899, 11, 30)) / 86400000;

function workbook(XLSX, rows) {
  const sheet = XLSX.utils.aoa_to_sheet([HEADERS]);
  rows.forEach((t, i) => {
    XLSX.utils.sheet_add_aoa(sheet, [[
      null, t.client_name, DIRECTIONS[dirOf(t)], METHODS[t.method] || t.method, Number(t.amount), t.notes || "",
    ]], { origin: i + 1 });
    sheet[XLSX.utils.encode_cell({ r: i + 1, c: 0 })] = { t: "n", v: excelSerial(new Date(t.created_at)), z: "yyyy-mm-dd hh:mm" };
  });
  sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: HEADERS.length - 1 } });
  sheet["!cols"] = [18, 24, 8, 14, 12, 30].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "المعاملات");
  book.Workbook = { Views: [{ RTL: true }] };
  return book;
}

export async function excelBytes(rows, XLSX) {
  XLSX ??= await loadXlsx();
  return XLSX.write(workbook(XLSX, rows), { type: "array", bookType: "xlsx" });
}

const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n) => Number(n).toLocaleString("ar-EG");

export function reportBody(rows, period) {
  const t = totalsOf(rows);
  const lines = rows.map((r) => `<tr><td>${escapeHtml(stamp(new Date(r.created_at)))}</td><td>${escapeHtml(r.client_name)}</td>
<td class="${dirOf(r)}">${DIRECTIONS[dirOf(r)]}</td><td>${escapeHtml(METHODS[r.method] || r.method)}</td>
<td class="${dirOf(r)}">${money(r.amount)}</td><td>${escapeHtml(r.notes)}</td></tr>`).join("\n");
  return `<div class="report">
<h1>${TITLE}</h1>
<p class="meta">كشف المعاملات ${escapeHtml(period)} · ${money(rows.length)} معاملة</p>
<div class="sums"><span class="in">داخل: ${money(t.in)}</span><span class="out">خارج: ${money(t.out)}</span><span>الصافي: ${money(t.net)} جنيه</span></div>
<table><thead><tr>${HEADERS.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>
${lines}
</tbody></table>
</div>`;
}

export const REPORT_CSS = `
.report{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#0f172a;direction:rtl}
.report h1{margin:0;color:#1f3a68;font-size:1.5rem}
.report .meta{margin:4px 0 14px;color:#64748b}
.report .sums{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;font-weight:700}
.report .sums span{border:1px solid #cbd5e1;border-radius:8px;padding:6px 14px}
.report table{width:100%;border-collapse:collapse;font-size:.9rem}
.report th,.report td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right}
.report th{background:#f1f5f9}
.report tr{break-inside:avoid}
.report .in{color:#166534}.report .out{color:#991b1b}`;

const reportPage = (rows, period) => `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE} - كشف المعاملات</title><style>body{margin:20px}${REPORT_CSS}</style></head>
<body>${reportBody(rows, period)}</body></html>`;

// ---------- الاستيراد ----------
const latin = (s) => String(s ?? "")
  .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));

// بيرجّع { date, hasTime } أو null
export function parseDate(value) {
  let y, m, d, h = 12, min = 0, hasTime = false;
  if (typeof value === "number") {
    if (!(value > 20000 && value < 80000)) return null;
    const u = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 1440) * 60000);
    [y, m, d] = [u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate()];
    if (value % 1) { h = u.getUTCHours(); min = u.getUTCMinutes(); hasTime = true; }
  } else {
    const s = latin(value).trim();
    const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2}))?$/); // يوم/شهر/سنة
    const hit = iso || dmy;
    if (!hit) return null;
    [y, m, d] = iso ? [+hit[1], +hit[2], +hit[3]] : [+hit[3], +hit[2], +hit[1]];
    if (hit[4] !== undefined) { h = +hit[4]; min = +hit[5]; hasTime = true; }
  }
  const date = new Date(y, m - 1, d, h, min);
  const valid = date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d && h < 24 && min < 60;
  return valid ? { date, hasTime } : null;
}

function parseAmount(value) {
  if (typeof value === "number") return value > 0 && value < 1e10 ? Math.round(value * 100) / 100 : null;
  const s = latin(value).replace(/٫/g, ".").replace(/جنيه|ج\.م|[٬,،\s]/g, "");
  return /^\d{1,10}(\.\d{1,2})?$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

function parseDirection(value) {
  const s = nameKey(value);
  if (/^(داخل|دخل|وارد|ايراد|ايرادات|in|income|deposit|credit)$/.test(s)) return "in";
  if (/^(خارج|خرج|صادر|مصروف|مصروفات|مصاريف|out|expense|expenses|debit|withdrawal)$/.test(s)) return "out";
  return null;
}

function parseMethod(value) {
  const s = nameKey(value);
  if (/فودا|vodafone/.test(s)) return "vodafone";
  if (/انست|insta/.test(s)) return "instapay";
  if (/^(كاش|نقدي|نقدا|cash)$/.test(s)) return "cash";
  return null;
}

const keyOf = (direction, method, name, amount, when) =>
  [direction, method, nameKey(name), Math.round(amount * 100), when].join("|");

// أسماء الأعمدة المقبولة (بتاعتنا، وبتاعة برامج المصاريف التانية). الترتيب = الأولوية
const ALIASES = {
  date: ["التاريخ", "تاريخ", "تاريخ المعاملة", "date", "transaction date"],
  name: ["الاسم", "اسم العميل", "العميل", "name", "client name", "client", "customer",
    "الوصف", "البيان", "التفاصيل", "description", "details"],
  direction: ["النوع", "نوع المعاملة", "الحركة", "type", "transaction type", "direction"],
  method: ["طريقة الدفع", "طريقة السداد", "وسيلة الدفع", "payment method", "method"],
  account: ["الحساب", "المحفظة", "account", "wallet"],
  amount: ["المبلغ", "القيمة", "amount", "value"],
  notes: ["ملاحظات", "ملاحظة", "notes", "note", "memo"],
  category: ["الفئة", "التصنيف", "القسم", "category"],
  hint: ["تلميح", "hint"],
  currency: ["العملة", "currency"],
  counted: ["محسوب", "counted"],
};
// حركات بين حساباتك نفسك، مش داخل ولا خارج
const INTERNAL = /transfer|credit card payment|atm|saved to goal|^تحويل/;

// بندوّر على صف العناوين: بعض البرامج بتكتب ملخص فوق الجدول
function findHeader(table) {
  for (let i = 0; i < Math.min(table.length, 40); i++) {
    const headers = (table[i] || []).map(nameKey);
    const col = {};
    for (const [field, names] of Object.entries(ALIASES)) {
      const found = names.map((n) => headers.indexOf(nameKey(n))).find((at) => at !== -1);
      col[field] = found ?? -1;
    }
    if (col.date !== -1 && col.amount !== -1) return { at: i, col };
  }
  return null;
}

// table = صفوف الملف. existing = المعاملات الموجودة
export function readRows(table, existing) {
  const header = findHeader(table);
  const col = header?.col;
  const missing = [
    (!col || col.date === -1) && "التاريخ",
    (!col || col.name === -1) && "الاسم",
    (!col || col.direction === -1) && "النوع",
    (!col || col.amount === -1) && "المبلغ",
  ].filter(Boolean);
  if (missing.length) throw new Error("أعمدة ناقصة في الملف: " + missing.join("، ") + ". نزّل النموذج واكتب عليه.");

  const byMinute = new Set();
  const byDay = new Set();
  for (const t of existing) {
    const at = new Date(t.created_at);
    byMinute.add(keyOf(dirOf(t), t.method, t.client_name, t.amount, stamp(at)));
    byDay.add(keyOf(dirOf(t), t.method, t.client_name, t.amount, dayOf(at)));
  }

  // لو الأسماء جاية من عمود "الوصف" ما نضيفهاش لقائمة العملاء
  const nameHeader = nameKey(table[header.at][col.name]);
  const namesAreDescriptions = ["description", "details", "الوصف", "البيان", "التفاصيل"].some((n) => nameKey(n) === nameHeader);

  const good = [], duplicates = [], errors = [];
  let skipped = 0, assumedCash = 0;
  table.slice(header.at + 1).forEach((cells, i) => {
    if (cells.every((c) => String(c ?? "").trim() === "")) return;
    const get = (f) => (col[f] === -1 ? "" : String(cells[col[f]] ?? "").trim());
    const type = nameKey(get("direction"));
    if (INTERNAL.test(type) || /^(no|لا)$/.test(nameKey(get("counted")))) { skipped++; return; }

    const when = parseDate(col.date === -1 ? "" : cells[col.date]);
    const name = get("name").slice(0, 100);
    const direction = parseDirection(type);
    // لو الملف ما فيهوش عمود طريقة الدفع بناخدها من اسم الحساب، وإلا كاش
    let method = parseMethod(get(col.method === -1 ? "account" : "method"));
    const guessed = !method && col.method === -1;
    if (guessed) method = "cash";
    const amount = parseAmount(cells[col.amount]);
    const foreignMoney = get("currency") && !/^(egp|جنيه|ج\.م)$/i.test(get("currency"));
    const bad = [!when && "التاريخ", !name && "الاسم", !direction && "النوع", !method && "طريقة الدفع",
      !amount && "المبلغ", foreignMoney && "العملة مش جنيه"].filter(Boolean);
    if (bad.length) { errors.push(`صف ${header.at + i + 2}: ${bad.join("، ")}`); return; }
    if (guessed) assumedCash++;

    const notes = [get("notes"), get("category"), get("hint")].filter(Boolean).join(" · ").slice(0, 500);
    const row = {
      created_at: when.date.toISOString(), client_name: name, direction, method, amount,
      notes: notes || null,
    };
    const repeated = when.hasTime
      ? byMinute.has(keyOf(direction, method, name, amount, stamp(when.date)))
      : byDay.has(keyOf(direction, method, name, amount, dayOf(when.date)));
    (repeated ? duplicates : good).push(row);
  });
  return { good, duplicates, errors, skipped, assumedCash, namesAreDescriptions };
}

export async function readFile(file, XLSX) {
  if (file.size > MAX_FILE) throw new Error("الملف أكبر من 5 ميجا.");
  XLSX ??= await loadXlsx();
  const csv = /\.(csv|txt)$/i.test(file.name);
  // CSV لازم يتقرا كنص UTF-8 عشان العربي
  const book = csv
    ? XLSX.read((await file.text()).replace(/^\uFEFF/, ""), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array" });
  const table = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: true, defval: "" });
  if (table.length - 1 > MAX_ROWS) throw new Error(`الملف فيه أكتر من ${MAX_ROWS} صف. قسّمه على ملفين.`);
  return table;
}

// لينكات رسالة جاهزة. المتصفح ما يقدرش يرفق ملف من لينك، فالمستخدم بيرفقه بإيده
export function mailLinks(to, period) {
  const subject = encodeURIComponent(`${TITLE} - كشف المعاملات ${period}`.trim());
  const body = encodeURIComponent("السلام عليكم،\nمرفق كشف المعاملات.");
  const address = encodeURIComponent(to).replace(/%40/g, "@");
  return {
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${address}&su=${subject}&body=${body}`,
    app: `mailto:${address}?subject=${subject}&body=${body}`,
  };
}

// ---------- ربط الأزرار ----------
// على الموبايل بيفتح قائمة المشاركة (حفظ في الملفات / واتساب)، وعلى الكمبيوتر بينزّل الملف
async function deliver(data, name, type) {
  const file = new File([data], name, { type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (err) { if (err.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export function initTransfer({ getRows, insertRows, getToken }) {
  const $ = (id) => document.getElementById(id);
  let pending = null;

  const chosen = (direction = $("x-direction").value) => {
    const filters = { direction, from: $("x-from").value, to: $("x-to").value };
    const period = [
      filters.direction && `(${DIRECTIONS[filters.direction]})`,
      filters.from && `من ${filters.from}`,
      filters.to && `إلى ${filters.to}`,
    ].filter(Boolean).join(" ");
    return { rows: selectRows(getRows(), filters), period };
  };

  const onExport = (id, run) => $(id).addEventListener("click", async () => {
    const msg = $("x-msg");
    const { rows, period } = chosen();
    msg.textContent = "";
    if (!rows.length) { msg.textContent = "مفيش معاملات في الاختيار ده."; return; }
    $(id).disabled = true;
    try { await run(rows, period); }
    catch (err) { console.error(err); msg.textContent = "التصدير ما اشتغلش. اتأكد من النت وجرّب تاني."; }
    finally { $(id).disabled = false; }
  });

  const fileName = (ext) => `المتحدة-للثلج-${dayOf(new Date())}.${ext}`;
  onExport("x-excel", async (rows) => deliver(await excelBytes(rows), fileName("xlsx"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
  onExport("x-html", (rows, period) => deliver(reportPage(rows, period), fileName("html"), "text/html"));
  // PDF: من شاشة الطباعة "حفظ كـ PDF" (بتطلّع العربي مظبوط)
  const printPdf = (rows, period) => {
    $("print-area").innerHTML = `<style>${REPORT_CSS}</style>${reportBody(rows, period)}`;
    window.print();
  };
  onExport("x-pdf", printPdf);

  // ---------- الإرسال بالإيميل ----------
  const hideReady = () => {
    $("m-ready").classList.add("hidden");
    $("m-sent").classList.add("hidden");
  };
  ["m-to", "m-kind", "m-direction", "x-from", "x-to"].forEach((id) => $(id).addEventListener("input", hideReady));

  // الإيميل والاختيار من خانة الإرسال. بيرجّع null لو فيه حاجة ناقصة
  const mailRequest = () => {
    const to = $("m-to").value.trim();
    const { rows, period } = chosen($("m-direction").value);
    $("m-msg").textContent = "";
    hideReady();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) { $("m-msg").textContent = "اكتب إيميل صحيح."; return null; }
    if (!rows.length) { $("m-msg").textContent = "مفيش معاملات في الاختيار ده."; return null; }
    return { to, rows, period };
  };

  $("m-send").addEventListener("click", async () => {
    const request = mailRequest();
    if (!request) return;
    const msg = $("m-msg");
    if ($("m-kind").value !== "excel") { msg.textContent = "الإرسال المباشر بيبعت Excel بس. للـPDF دوس «جهّز الملف»."; return; }
    const { to, rows, period } = request;
    if (!confirm(`هتبعت ${money(rows.length)} معاملة إلى ${to}؟`)) return;

    $("m-send").disabled = true;
    try {
      const body = new FormData();
      body.append("to", to);
      body.append("period", period);
      body.append("file", new Blob([await excelBytes(rows)]), "report.xlsx");
      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: { authorization: `Bearer ${await getToken()}` },
        body,
      });
      if (res.status === 503) { msg.textContent = "الإرسال المباشر لسه محتاج تفعيل (مرة واحدة بس)."; return; }
      if (!res.ok) throw new Error(`send ${res.status}`);
      $("m-sent").textContent = `اتبعت إلى ${to}.`;
      $("m-sent").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      msg.textContent = "الإيميل ما اتبعتش. جرّب تاني، أو دوس «جهّز الملف».";
    } finally {
      $("m-send").disabled = false;
    }
  });

  $("mail-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const request = mailRequest();
    if (!request) return;
    const msg = $("m-msg");
    const { to, rows, period } = request;

    $("m-prepare").disabled = true;
    try {
      const pdf = $("m-kind").value === "pdf";
      if (pdf) printPdf(rows, period);
      else await deliver(await excelBytes(rows), fileName("xlsx"),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      const links = mailLinks(to, period);
      $("m-gmail").href = links.gmail;
      $("m-app").href = links.app;
      $("m-note").textContent = pdf
        ? "احفظ الـPDF من شاشة الطباعة، وبعدين افتح الإيميل وارفق الملف."
        : `نزّلنا الملف «${fileName("xlsx")}». افتح الإيميل وارفقه من التنزيلات.`;
      $("m-ready").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      msg.textContent = "ما قدرتش أجهّز الملف. اتأكد من النت وجرّب تاني.";
    } finally {
      $("m-prepare").disabled = false;
    }
  });

  $("i-template").addEventListener("click", async () => {
    const sample = [{ created_at: new Date().toISOString(), client_name: "مثال (امسح الصف ده)", direction: "in", method: "cash", amount: 100, notes: "" }];
    try {
      await deliver(await excelBytes(sample), "نموذج-الاستيراد.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (err) { console.error(err); $("i-msg").textContent = "ما قدرتش أنزّل النموذج. اتأكد من النت."; }
  });

  const resetImport = () => {
    pending = null;
    $("i-file").value = "";
    $("i-preview").classList.add("hidden");
  };

  function updateCount() {
    const count = pending.good.length + ($("i-include-dup").checked ? pending.duplicates.length : 0);
    $("i-confirm").textContent = `استيراد ${money(count)} معاملة`;
    $("i-confirm").disabled = !count;
  }

  $("i-file").addEventListener("change", async () => {
    const file = $("i-file").files[0];
    $("i-msg").textContent = "";
    $("i-done").classList.add("hidden");
    $("i-preview").classList.add("hidden");
    if (!file) return;
    try {
      pending = readRows(await readFile(file), getRows());
    } catch (err) {
      console.error(err);
      $("i-msg").textContent = err.message.startsWith("أعمدة") || err.message.startsWith("الملف")
        ? err.message : "ما قدرتش أقرا الملف. لازم يكون Excel أو CSV.";
      $("i-file").value = "";
      return;
    }
    const t = totalsOf([...pending.good]);
    $("i-summary").textContent =
      `جاهز: ${money(pending.good.length)} (داخل ${money(t.in)}، خارج ${money(t.out)}) · ` +
      `متكرر: ${money(pending.duplicates.length)} · فيه خطأ: ${money(pending.errors.length)}` +
      (pending.assumedCash ? `\nالملف ما بيقولش طريقة الدفع في ${money(pending.assumedCash)} معاملة، فهتتسجّل كاش.` : "") +
      (pending.skipped ? `\nاتساب ${money(pending.skipped)} صف (تحويل بين حساباتك أو مش محسوب).` : "");
    $("i-errors").replaceChildren(...pending.errors.slice(0, 10).map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }));
    $("i-dup-box").classList.toggle("hidden", !pending.duplicates.length);
    $("i-include-dup").checked = false;
    updateCount();
    $("i-preview").classList.remove("hidden");
  });

  $("i-include-dup").addEventListener("change", updateCount);
  $("i-cancel").addEventListener("click", resetImport);
  $("i-confirm").addEventListener("click", async () => {
    const rows = [...pending.good, ...($("i-include-dup").checked ? pending.duplicates : [])];
    $("i-confirm").disabled = true;
    try {
      await insertRows(rows, { addClients: !pending.namesAreDescriptions });
      resetImport();
      $("i-done").textContent = `تم استيراد ${money(rows.length)} معاملة.`;
      $("i-done").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      $("i-msg").textContent = "الاستيراد ما تمّش، ومفيش حاجة اتسجّلت: " + (err?.message || "غير معروف");
      updateCount();
    }
  });
}
