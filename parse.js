// تحليل جملة منطوقة مثل: "العميل أحمد محمد دفعلي ألف وخمسمية كاش"
// بيطلّع منها: الاسم، المبلغ، طريقة الدفع، والنوع (داخل/خارج). ملف مستقل عشان يتجرّب لوحده.

// توحيد النص: أرقام عربي → إنجليزي، شيل التشكيل، وتوحيد الألف والياء والتاء المربوطة
export const normalizeArabic = (s) => String(s ?? "")
  .toLowerCase()
  .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
  .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآ]/g, "ا")
  .replace(/ى/g, "ي")
  .replace(/ة/g, "ه")
  .trim();

// ---------- الأرقام المكتوبة بالكلام ----------
const SMALL = {
  واحد: 1, اتنين: 2, اثنين: 2, تلاته: 3, ثلاثه: 3, تلت: 3, اربعه: 4, ربع: 4, اربع: 4, خمسه: 5, خمس: 5,
  سته: 6, ست: 6, سبعه: 7, سبع: 7, تمانيه: 8, ثمانيه: 8, تمن: 8, تمان: 8, تسعه: 9, تسع: 9,
  عشره: 10, عشر: 10, حداشر: 11, اتناشر: 12, تلتاشر: 13, اربعتاشر: 14, خمستاشر: 15,
  ستاشر: 16, سبعتاشر: 17, تمنتاشر: 18, تسعتاشر: 19,
  عشرين: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70,
  تمانين: 80, ثمانين: 80, تسعين: 90,
};

const HUNDRED = ["ميه", "مايه", "مئه", "مائه", "ميت", "مئت"];
const HUNDREDS = { ميتين: 200, مئتين: 200, مائتين: 200, متين: 200 };
for (const [prefix, n] of Object.entries({
  تلت: 3, تلات: 3, ثلاث: 3, ربع: 4, اربع: 4, خمس: 5, ست: 6, سبع: 7, تمن: 8, تمان: 8, ثمان: 8, تسع: 9,
})) {
  for (const h of HUNDRED) HUNDREDS[prefix + h] = n * 100;
}

const SCALE = { الف: 1000, الاف: 1000, تلاف: 1000, مليون: 1000000, ملايين: 1000000 };
const DOUBLE = { الفين: 2000, مليونين: 2000000 };
const HALF = ["نص", "نصف"];

const isNumberWord = (w) =>
  w in SMALL || w in HUNDREDS || w in SCALE || w in DOUBLE || HUNDRED.includes(w) || HALF.includes(w);

// "وخمسميه" → "خمسميه"
function numberToken(tok) {
  if (/^\d+(\.\d+)?$/.test(tok) || isNumberWord(tok)) return tok;
  if (tok.startsWith("و")) {
    const rest = tok.slice(1);
    if (/^\d+(\.\d+)?$/.test(rest) || isNumberWord(rest)) return rest;
  }
  return null;
}

function groupValue(words) {
  let total = 0;
  let current = 0;
  let lastScale = 0;
  for (const w of words) {
    if (/^\d/.test(w)) current += Number(w);
    else if (w in SMALL) current += SMALL[w];
    else if (w in HUNDREDS) { current += HUNDREDS[w]; lastScale = 100; }
    else if (HUNDRED.includes(w)) {
      current = current > 0 && current < 10 ? current * 100 : current + 100; // "خمس ميه"
      lastScale = 100;
    } else if (w in DOUBLE) { total += DOUBLE[w]; lastScale = DOUBLE[w] / 2; }
    else if (w in SCALE) { total += (current || 1) * SCALE[w]; current = 0; lastScale = SCALE[w]; }
    else if (HALF.includes(w)) current += lastScale / 2; // "الف ونص"
  }
  return total + current;
}

function findAmount(tokens) {
  const groups = [];
  let group = [];
  for (const t of tokens) {
    const n = numberToken(t);
    if (n !== null) group.push(n);
    else if (t !== "و" && group.length) { groups.push(group); group = []; }
  }
  if (group.length) groups.push(group);
  const values = groups.map(groupValue);
  return values.length ? Math.max(...values) || null : null;
}

function findMethod(text) {
  if (/فودا\s?فون|vodafone/.test(text)) return "vodafone"; // قبل "كاش" عشان "فودافون كاش"
  if (/انست|insta/.test(text)) return "instapay";
  if (/كاش|نقدي|نقدا|cash/.test(text)) return "cash";
  return null;
}

// فلوس داخلة: حد دفعلك أو حوّلك
const INCOMING = /(^| )و?(دفعلي|دفعتلي|دفع لي|دفعت لي|دفع ليا|دفعت ليا|اداني|ادالي|ادتني|حولي|حوللي|بعتلي|سددلي|استلمت|قبضت|اخدت)( |$)/;
// فلوس خارجة: إنت اللي دفعت
const OUT_VERB = /^و?(دفعتله|دفعتلها|اديت|اديته|اديتها|اديتله|حولتله|حولتلها|بعتله|بعتلها|صرفت|سددت|هبعت|هدفع|جبت)$/;
const OUTGOING = /(^| )و?(انا دفعت|دفعت له|دفعت (?!ليا?( |$))ل|حولت (?!ليا?( |$))ل|بعت (?!ليا?( |$))ل|مصاريف|مصروف)/;

// كلمات بتنهي اسم العميل
const STOP = /^(صرفت|اديت|هبعت|هدفع|سددت|بعتله|حولتله|مصاريف|مصروف|دفع|دفعلي|دفعت|دفعتلي|دفعتله|دعت|دعتلي|ادا|اداني|ادالي|ادي|اديته|اديتله|حول|حولي|حولت|حولتلي|حوللي|بعت|بعتلي|سدد|سددلي|جاب|مبلغ|بمبلغ|قيمه|جنيه|كاش|نقدي|نقدا|انست.*|فودا.*|عن|طريق|بطريقه|ب|لي|ليا|له|انا)$/;
const LEAD = /^(العميله|عميله|العميل|عميل|الزبون|زبون|من|استلمت|قبضت|اخدت|اسمه|الاستاذ|استاذ|مبلغ)$/;

// ---------- البيان: "بتاع الكهرباء"، "عشان السولار"، "مرتب" ----------
const MARKER = /^(بتاع|بتاعه|بتاعت|عشان|علشان|مقابل|حساب)$/;
const EXPENSE = /^و?(ال|لل)?(كهربا|كهرباء|سولار|بنزين|جاز|غاز|مرتب|مرتبه|مصروف|مصاريف|ايجار|صيانه|تصليح|سلفه|نقل|اسمنت)$/;
const ENDS_NOTE = /^(من|انا|جنيه|مبلغ|بمبلغ|كاش|نقدي|نقدا|انست.*|فودا.*|عن|طريق|ب|و?(دفع|استلمت|قبضت|حولت|بعت|صرفت).*)$/;

// بيفصل البيان عن باقي الجملة، عشان ما يدخلش في اسم الشخص
function splitNote(words, tokens) {
  const used = new Set();
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i)) continue;
    if (MARKER.test(tokens[i])) {
      let j = i + 1;
      while (j < tokens.length && j < i + 4 && numberToken(tokens[j]) === null && !ENDS_NOTE.test(tokens[j])
        && !(j > i + 1 && tokens[j].startsWith("ل"))) j++;
      if (j > i + 1) for (let k = i; k < j; k++) used.add(k);
    } else if (EXPENSE.test(tokens[i])) used.add(i);
  }
  const keep = (_, i) => !used.has(i);
  return {
    note: words.filter((_, i) => used.has(i)).join(" "),
    words: words.filter(keep),
    tokens: tokens.filter(keep),
  };
}

function findClient(words, tokens, clientNames, out) {
  // 1) اسم محفوظ موجود في الجملة (الأطول أولاً)
  const sentence = ` ${tokens.join(" ")} `;
  const known = [...clientNames]
    .sort((a, b) => b.length - a.length)
    .find((n) => [" ", " ل"].some((lead) => sentence.includes(`${lead}${normalizeArabic(n)} `)));
  if (known) return known;

  // 2) اسم جديد: بعد "العميل" أو "من"، وإلا من أول الجملة
  let start = tokens.findIndex((t) => t === "العميل" || t === "عميل" || t === "العميله");
  if (start === -1) start = tokens.indexOf("من");
  start = start === -1 ? 0 : start;

  while (start < tokens.length && (LEAD.test(tokens[start]) || numberToken(tokens[start]) !== null || tokens[start] === "جنيه")) start++;

  const name = [];
  for (let i = start; i < tokens.length && name.length < 4; i++) {
    const t = tokens[i];
    // "ربيع" و"ستين" ممكن تبقى أرقام، فنقف عند أي رقم
    const verb = t.replace(/^و(?=دفع|ادا|ادي|حول|بعت|سدد)/, ""); // "ودفعتله"
    // "على" حرف جر، لكن "علي" اسم (الاتنين بيتوحّدوا بعد التنظيف)
    if (words[i] === "على" || STOP.test(verb) || numberToken(t) !== null) break;
    name.push(words[i]);
  }
  if (name.length) return name.join(" ");

  // 3) "دفعت لمحمود ..." الاسم جاي بعد الفعل
  // وكمان "دفعت لي منى" (هي اللي دفعت)
  const verbAt = tokens.findIndex((t) => OUT_VERB.test(t) || /^و?(دفعت|حولت|بعت|صرفت)$/.test(t)
    || (!out && /^و?(دفعلي|دفعتلي|حولي|حولتلي|بعتلي|سددلي)$/.test(t)));
  if (verbAt === -1) return "";
  let i = verbAt + 1;
  // "دفعت 5500 لمحمد": بنعدّي المبلغ لحد الاسم
  while (i < tokens.length && (/^(ل|له|لي|ليا|جنيه|مبلغ|و)$/.test(tokens[i]) || numberToken(tokens[i]) !== null)) i++;
  for (; i < tokens.length && name.length < 4; i++) {
    if (words[i] === "على" || STOP.test(tokens[i]) || numberToken(tokens[i]) !== null) break;
    name.push(!name.length && words[i].startsWith("ل") && words[i].length > 3 ? words[i].slice(1) : words[i]);
  }
  return name.join(" ");
}

// جملة بتبدأ ببند مصروف ("مصروف المصنع 5500"): دي خارج، والبيان كله هو الاسم، زي الدفتر
const SPEND_START = /^(مصروف|مصاريف|صرف|مرتب|سلفه|ثمن|تمن|ايجار|فاتوره|سولار|بنزين|جاز|غاز|كهربا|كهرباء|اسمنت|صيانه|تصليح|نقل)$/;
const NOT_PART_OF_NAME = /^(جنيه|مبلغ|بمبلغ|ب|و|عن|طريق|بطريقه|على|كاش|نقدي|نقدا|انست.*|باي|بي|پاي|فودا.*|فون)$/;

function spendName(words, tokens) {
  // "على" بتتوحّد مع "علي"، فبنقارن الأصل
  return words.filter((w, i) => i === 0 || w === "علي"
    || (numberToken(tokens[i]) === null && !NOT_PART_OF_NAME.test(tokens[i]))).join(" ");
}

export function parseSentence(input, clientNames = []) {
  const clean = String(input ?? "")
    .replace(/(\d)[,٬](?=\d{3})/g, "$1") // 1,500 → 1500
    .replace(/(^|\s|ب)([1-9]\d{0,2})\.(\d{3})(?!\d)/g, "$1$2$3") // 5.500 يعني خمس آلاف ونص، مش خمسة ونص
    .replace(/(\d)٫(\d)/g, "$1.$2")
    .replace(/[،,؛!؟?]/g, " ")
    .replace(/\.(?!\d)/g, " ")
    .replace(/(^|\s)(ب)(?=[\d٠-٩])/g, "$1$2 ") // "ب500" → "ب 500"
    .trim();
  const words = clean.split(/\s+/).filter(Boolean); // الشكل الأصلي (للاسم)
  const tokens = words.map(normalizeArabic);       // الشكل الموحّد (للمقارنة)
  const text = tokens.join(" ");

  const incoming = INCOMING.test(text);
  // "دفعت محمد..." في أول الجملة يعني أنا اللي دفعت. "سارة دفعت" يعني هي اللي دفعت
  const paidFirst = /^((انا|النهارده|امبارح) )*و?دفعت(?! ليا?( |$))( |$)/.test(text);
  const spend = SPEND_START.test(tokens[0] || "") && !incoming;
  const outgoing = spend || paidFirst || OUTGOING.test(text) || tokens.some((t) => OUT_VERB.test(t));
  const direction = outgoing && !incoming ? "out" : "in";

  const rest = spend ? { note: "" } : splitNote(words, tokens);
  const client = spend
    ? spendName(words, tokens)
    : findClient(rest.words, rest.tokens, clientNames, direction === "out");

  return {
    // مفيش اسم شخص ("دفعت 150 بنزين")؟ البيان نفسه هو الاسم
    client: client || rest.note,
    notes: client ? rest.note : "",
    amount: findAmount(tokens),
    method: findMethod(text),
    direction,
    unsureDirection: incoming && outgoing, // الجملة فيها الاتنين
  };
}
