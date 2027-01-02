// استيراد من صورة (كشف مكتوب / إيصال / سكرين شوت تحويل):
// الصورة تتبعت للسيرفر، الذكاء الاصطناعي يقرا المعاملات، والمستخدم يراجعها قبل الحفظ.
import { parseDate } from "./transfer.js";

const $ = (id) => document.getElementById(id);
const count = (n) => n.toLocaleString("ar-EG");
const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const latinAmount = (s) => String(s ?? "")
  .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/٫/g, ".")
  .replace(/[^0-9.]/g, "");

// بيحوّل رد الموديل لصفوف جاهزة للمراجعة. أي حاجة الموديل ما عرفهاش بتتعلّم "راجعها"
export function toDrafts(rows) {
  return (Array.isArray(rows) ? rows : []).slice(0, 200).map((r) => {
    const when = parseDate(r?.date ?? "");
    const d = when?.date;
    const amount = Number(latinAmount(r?.amount));
    return {
      date: d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : today(),
      name: String(r?.name ?? "").trim().slice(0, 100),
      direction: r?.direction === "out" ? "out" : "in",
      method: ["cash", "instapay", "vodafone"].includes(r?.method) ? r.method : "cash",
      amount: amount > 0 ? amount : "",
      notes: String(r?.notes ?? "").trim().slice(0, 500),
      guessed: {
        name: !String(r?.name ?? "").trim(),
        amount: !(amount > 0),
        date: !d,
        direction: !["in", "out"].includes(r?.direction),
        method: !["cash", "instapay", "vodafone"].includes(r?.method),
      },
    };
  }).filter((r) => r.name || r.amount);
}

// بيرجّع الصف الجاهز للحفظ، أو null لو فيه حاجة ناقصة
export function toRow({ date, name, direction, method, amount, notes }) {
  const when = parseDate(date);
  const value = Number(latinAmount(amount));
  if (!when || !name.trim() || !(value > 0) || value >= 1e10) return null;
  return {
    created_at: when.date.toISOString(), client_name: name.trim(), direction, method,
    amount: Math.round(value * 100) / 100, notes: notes.trim() || null,
  };
}

function field(label, key, draft, options) {
  const wrap = document.createElement("label");
  wrap.textContent = label;
  const input = document.createElement(options ? "select" : "input");
  if (options) options.forEach(([value, text]) => input.add(new Option(text, value)));
  else input.type = key === "date" ? "date" : "text";
  if (key === "amount") input.inputMode = "decimal";
  input.dataset.key = key;
  input.value = draft[key];
  if (draft.guessed[key]) input.classList.add("guessed");
  input.addEventListener("input", () => input.classList.remove("guessed"));
  wrap.append(input);
  return wrap;
}

function draftCard(draft, onChange) {
  const li = document.createElement("li");
  li.className = "draft";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "draft-remove";
  remove.setAttribute("aria-label", "شيل الصف");
  remove.textContent = "✕";
  remove.addEventListener("click", () => { li.remove(); onChange(); });
  li.append(
    remove,
    field("الاسم", "name", draft),
    field("المبلغ", "amount", draft),
    field("النوع", "direction", draft, [["in", "داخل"], ["out", "خارج"]]),
    field("طريقة الدفع", "method", draft, [["cash", "كاش"], ["instapay", "إنستا باي"], ["vodafone", "فودافون كاش"]]),
    field("التاريخ", "date", draft),
    field("ملاحظات", "notes", draft),
  );
  return li;
}

export function initImageImport({ supabase, compressImage, getNames, insertRows }) {
  const list = $("p-list");
  const status = (text, busy = false) => {
    $("p-status").textContent = text;
    $("p-status").classList.toggle("busy", busy);
  };
  const readDraft = (li) => Object.fromEntries([...li.querySelectorAll("[data-key]")].map((el) => [el.dataset.key, el.value]));

  const update = () => {
    const n = list.children.length;
    $("p-confirm").textContent = `حفظ ${count(n)} معاملة`;
    if (!n) reset();
  };

  function reset() {
    list.replaceChildren();
    $("p-review").classList.add("hidden");
    $("p-file").value = "";
  }

  $("p-file").addEventListener("change", async () => {
    const file = $("p-file").files[0];
    if (!file) return;
    list.replaceChildren();
    $("p-review").classList.add("hidden");
    $("p-done").classList.add("hidden");
    $("p-file").disabled = true;
    try {
      status("بقرا الصورة... ممكن تاخد شوية", true);
      const image = await compressImage(file, 600 * 1024, 1800);
      const { data: { session } } = await supabase.auth.getSession();
      const body = new FormData();
      body.append("image", image, "page.jpg");
      body.append("names", getNames().slice(0, 60).join("، "));
      body.append("today", today());
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { authorization: `Bearer ${session?.access_token}` },
        body,
        signal: AbortSignal.timeout?.(180000),
      });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${res.status} ${answer.error || ""} ${answer.detail || ""}`.trim());

      const drafts = toDrafts(answer.rows);
      if (!drafts.length) { status("ما لقيتش معاملات في الصورة. صوّرها أوضح وفي نور كويس."); return; }
      list.append(...drafts.map((d) => draftCard(d, update)));
      status("");
      $("p-review").classList.remove("hidden");
      update();
    } catch (err) {
      console.error(err);
      status("ما قدرتش أقرا الصورة: " + (err?.message || "غير معروف"));
    } finally {
      $("p-file").disabled = false;
      $("p-file").value = "";
    }
  });

  $("p-cancel").addEventListener("click", () => { reset(); status(""); });

  $("p-confirm").addEventListener("click", async () => {
    const rows = [...list.children].map((li) => {
      const row = toRow(readDraft(li));
      li.classList.toggle("invalid", !row);
      return row;
    });
    if (rows.includes(null)) { status("فيه صفوف ناقصة (المعلّمة بالأحمر): اكتب الاسم والمبلغ والتاريخ."); return; }
    $("p-confirm").disabled = true;
    try {
      const added = await insertRows(rows);
      reset();
      status("");
      $("p-done").textContent = `تم حفظ ${count(added)} معاملة من الصورة.` +
        (added < rows.length ? ` اتساب ${count(rows.length - added)} متسجّلين قبل كده.` : "");
      $("p-done").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      status("الحفظ ما تمّش، ومفيش حاجة اتسجّلت: " + (err?.message || "غير معروف"));
    } finally {
      $("p-confirm").disabled = false;
    }
  });
}
