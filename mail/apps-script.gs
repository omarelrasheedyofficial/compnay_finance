// بيبعت كشف المعاملات من Gmail بتاعك. بيتحط في https://script.google.com (مش جزء من الموقع)
//
// 1) New project، امسح اللي فيه والصق الملف ده.
// 2) اكتب في KEY كلمة سر طويلة من عندك (20 حرف أو أكتر). ما تبعتهاش لحد.
// 3) Deploy → New deployment → النوع Web app
//    Execute as: Me  ·  Who has access: Anyone  → Deploy ووافق على الصلاحية.
// 4) انسخ لينك Web app.
// 5) في Cloudflare: Workers → compnay-finance → Settings → Variables and Secrets
//    ضيف Secret اسمه MAIL_URL (اللينك) و Secret اسمه MAIL_KEY (نفس كلمة السر) واضغط Deploy.

const KEY = "";

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (KEY.length < 20 || d.key !== KEY) return reply({ ok: false, error: "unauthorized" });
    const file = Utilities.newBlob(
      Utilities.base64Decode(d.data),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      d.fileName
    );
    MailApp.sendEmail({
      to: d.to,
      subject: d.subject,
      body: "السلام عليكم،\nمرفق كشف المعاملات.",
      name: "المتحدة للثلج",
      attachments: [file],
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

const reply = (data) =>
  ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
