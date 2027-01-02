// تحليل شهري: الداخل والخارج لكل شهر، وتفاصيل الشهر المختار
const $ = (id) => document.getElementById(id);
const METHODS = { cash: "كاش", instapay: "إنستا باي", vodafone: "فودافون كاش" };
const pad = (n) => String(n).padStart(2, "0");
const monthOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const money = (piasters) => (piasters / 100).toLocaleString("ar-EG");
const monthName = (key, style = "long") =>
  new Date(`${key}-15T12:00:00`).toLocaleDateString("ar-EG", { month: style, year: style === "long" ? "numeric" : undefined });

// تقسيم تقريبي من كلمات الاسم والملاحظات (الأول اللي يطابق بياخد الصف)
const ITEMS = [
  ["معدات وصيانة", /موتور|تلاج|ثلاج|صيان|تصليح|مواسير|فلانش|سباك|كاميرا|مكثف|كمبروسر/],
  ["مواد بناء", /اسمنت|أسمنت|خرسان|رمل|طوب|حديد/],
  ["وقود", /سولار|بنزين|جاز|غاز/],
  ["كهرباء ومياه", /كهرب|مياه/],
  ["مرتبات وسلف", /مرتب|مراتب|سلف|يومي/],
  ["عربيات ونقل", /عربي|نقل/],
  ["مصروفات أشخاص", /مصروف|مصاريف|صرف/],
];
export const itemOf = (t) => ITEMS.find(([, re]) => re.test(`${t.client_name} ${t.notes || ""}`))?.[0] || "أخرى";

// كل الشهور من أول معاملة لآخر معاملة (حتى الفاضية)
export function byMonth(all) {
  const months = new Map();
  for (const t of all) {
    const key = monthOf(new Date(t.created_at));
    const m = months.get(key) || { key, in: 0, out: 0, count: 0, rows: [] };
    m[t.direction === "out" ? "out" : "in"] += Math.round(Number(t.amount) * 100);
    m.count++;
    m.rows.push(t);
    months.set(key, m);
  }
  const keys = [...months.keys()].sort();
  const list = [];
  for (let key = keys[0]; key && key <= keys.at(-1);) {
    list.push(months.get(key) || { key, in: 0, out: 0, count: 0, rows: [] });
    const [y, m] = key.split("-").map(Number);
    key = monthOf(new Date(y, m, 1));
  }
  return list;
}

// مجموع لكل مجموعة، من الأكبر للأصغر
function grouped(rows, label) {
  const sums = new Map();
  for (const t of rows) sums.set(label(t), (sums.get(label(t)) || 0) + Math.round(Number(t.amount) * 100));
  return [...sums].sort((a, b) => b[1] - a[1]);
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// قايمة بنود: اسم + مبلغ + شريط بنسبته
function bars(id, entries, kind) {
  const max = Math.max(...entries.map((e) => e[1]), 1);
  $(id).replaceChildren(...(entries.length ? entries.map(([name, value]) => {
    const li = el("li");
    const fill = el("i", kind);
    fill.style.width = `${Math.max(2, (value / max) * 100)}%`;
    li.append(el("span", "", name), el("b", "", money(value)), fill);
    return li;
  }) : [el("li", "muted", "مفيش")]));
}

const change = (now, before) => {
  if (!before) return "";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "زي الشهر اللي قبله" : `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString("ar-EG")}% عن الشهر اللي قبله`;
};

let months = [];
let selected = "";

function show() {
  const index = Math.max(0, months.findIndex((m) => m.key === selected));
  const month = months[index];
  const before = months[index - 1];
  $("s-month").value = month.key;
  $("s-in").textContent = money(month.in);
  $("s-out").textContent = money(month.out);
  $("s-net").textContent = money(month.in + month.out);
  $("s-in-change").textContent = change(month.in, before?.in);
  $("s-out-change").textContent = change(month.out, before?.out);

  const spend = month.rows.filter((t) => t.direction === "out");
  const income = month.rows.filter((t) => t.direction !== "out");
  // متوسط الصرف على الأيام اللي عدّت من الشهر
  const [y, m] = month.key.split("-").map(Number);
  const now = new Date();
  const days = month.key === monthOf(now) ? now.getDate() : new Date(y, m, 0).getDate();
  $("s-facts").textContent = `${month.count.toLocaleString("ar-EG")} معاملة · متوسط الصرف في اليوم ${money(Math.round(month.out / days))} جنيه`;

  bars("s-items", grouped(spend, itemOf), "out");
  bars("s-top", [...spend].sort((a, b) => b.amount - a.amount).slice(0, 5)
    .map((t) => [t.client_name, Math.round(Number(t.amount) * 100)]), "out");
  bars("s-income", grouped(income, (t) => t.client_name).slice(0, 5), "in");
  bars("s-methods", grouped(month.rows, (t) => METHODS[t.method] || t.method), "");

  document.querySelectorAll("#s-chart button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.key === month.key)));
  document.querySelectorAll("#s-table tr").forEach((r) => r.classList.toggle("current", r.dataset.key === month.key));
}

export function renderStats(all) {
  months = byMonth(all);
  $("s-empty").classList.toggle("hidden", months.length > 0);
  $("s-body").classList.toggle("hidden", !months.length);
  if (!months.length) return;
  if (!months.some((m) => m.key === selected)) selected = months.at(-1).key;

  $("s-month").replaceChildren(...[...months].reverse().map((m) => new Option(monthName(m.key), m.key)));

  const recent = months.slice(-12);
  const max = Math.max(...recent.flatMap((m) => [m.in, m.out]), 1);
  $("s-chart").replaceChildren(...recent.map((m) => {
    const button = el("button", "col");
    button.type = "button";
    button.dataset.key = m.key;
    button.title = `${monthName(m.key)}: داخل ${money(m.in)}، خارج ${money(m.out)}`;
    button.setAttribute("aria-label", button.title);
    const pair = el("span", "pair");
    for (const kind of ["in", "out"]) {
      const bar = el("i", kind);
      bar.style.height = `${m[kind] ? Math.max(2, (m[kind] / max) * 100) : 0}%`;
      pair.append(bar);
    }
    button.append(pair, el("small", "", monthName(m.key, "short")));
    button.addEventListener("click", () => { selected = m.key; show(); });
    return button;
  }));

  $("s-table").replaceChildren(...[...months].reverse().map((m) => {
    const tr = el("tr");
    tr.dataset.key = m.key;
    tr.append(el("td", "", monthName(m.key)), el("td", "amount in", money(m.in)), el("td", "amount out", money(m.out)),
      el("td", "amount", money(m.in + m.out)), el("td", "", m.count.toLocaleString("ar-EG")));
    ["الشهر", "داخل", "خارج", "الإجمالي", "العدد"].forEach((label, i) => { tr.children[i].dataset.label = label; });
    tr.addEventListener("click", () => { selected = m.key; show(); });
    return tr;
  }));
  show();
}

export function initStats() {
  $("s-month").addEventListener("change", () => { selected = $("s-month").value; show(); });
}
