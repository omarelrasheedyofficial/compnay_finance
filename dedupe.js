// منع تكرار المعاملات: نفس النوع والطريقة والاسم والمبلغ في نفس الوقت = معاملة واحدة
import { normalizeArabic } from "./parse.js";

const pad = (n) => String(n).padStart(2, "0");
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minute = (d) => `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// الساعة 12 بالظبط معناها إن المصدر فيه تاريخ من غير وقت (ملف أو صورة)
const dateOnly = (d) => d.getHours() === 12 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;

const base = (t) => [t.direction === "out" ? "out" : "in", t.method,
  normalizeArabic(t.client_name).replace(/\s+/g, " "), Math.round(Number(t.amount) * 100)].join("|");

// بيقسم الصفوف الجديدة لـ fresh و repeated (مقارنة بالمتسجّل، وببعضها)
export function splitDuplicates(rows, existing) {
  const times = new Set(), days = new Set();
  const remember = (t) => {
    const at = new Date(t.created_at);
    times.add(`${base(t)}|${minute(at)}`);
    days.add(`${base(t)}|${day(at)}`);
  };
  existing.forEach(remember);

  const fresh = [], repeated = [];
  for (const row of rows) {
    const at = new Date(row.created_at);
    const seen = dateOnly(at) ? days.has(`${base(row)}|${day(at)}`) : times.has(`${base(row)}|${minute(at)}`);
    if (seen) repeated.push(row);
    else { fresh.push(row); remember(row); }
  }
  return { fresh, repeated };
}
