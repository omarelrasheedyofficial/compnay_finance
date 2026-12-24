// زرار "تثبيت التطبيق"
(() => {
  const buttons = document.querySelectorAll(".install-btn");
  const dialog = document.getElementById("install-help");
  const steps = document.getElementById("install-steps");

  // لو مفتوح كتطبيق أصلاً، مفيش داعي للزرار
  const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const setVisible = (on) => buttons.forEach((b) => b.classList.toggle("hidden", !on));
  setVisible(!installed);

  // أندرويد/كروم: المتصفح بيدّينا نافذة التثبيت الجاهزة
  let promptEvent = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptEvent = e;
  });
  window.addEventListener("appinstalled", () => setVisible(false));

  function manualSteps() {
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) return [
      "افتح الموقع من متصفح Safari.",
      "اضغط زرار المشاركة (مربع فيه سهم لفوق).",
      "اختار «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).",
      "اضغط «إضافة».",
    ];
    if (/android/i.test(ua)) return [
      "افتح الموقع من متصفح Chrome.",
      "اضغط القائمة ⋮ فوق.",
      "اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
      "اضغط «تثبيت».",
    ];
    return [
      "افتح نفس رابط الموقع على الموبايل.",
      "أندرويد (Chrome): القائمة ⋮ ثم «تثبيت التطبيق».",
      "آيفون (Safari): زرار المشاركة ثم «إضافة إلى الشاشة الرئيسية».",
    ];
  }

  buttons.forEach((b) => b.addEventListener("click", async () => {
    if (promptEvent) {
      const event = promptEvent;
      promptEvent = null; // النافذة بتتستخدم مرة واحدة
      event.prompt();
      return;
    }
    steps.replaceChildren(...manualSteps().map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }));
    dialog.showModal();
  }));
})();
