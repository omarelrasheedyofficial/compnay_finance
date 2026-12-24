// تغيير كلمة المرور + "نسيت كلمة المرور"
const MIN_LENGTH = 8;

export function initAccount(supabase) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("password-dialog");
  const form = $("password-form");
  const message = $("password-msg");
  let recovery = false; // true لما المستخدم يرجع من لينك "نسيت كلمة المرور"

  // لو لينك الإيميل منتهي أو اتستخدم قبل كده، Supabase بيرجّع الخطأ في الرابط
  if (location.hash.includes("error_description")) {
    $("login-error").textContent = "لينك تغيير كلمة المرور منتهي أو اتستخدم قبل كده. اطلب لينك جديد.";
  }

  function openDialog(isRecovery) {
    recovery = isRecovery;
    form.reset();
    message.textContent = "";
    $("password-title").textContent = isRecovery ? "اكتب كلمة مرور جديدة" : "تغيير كلمة المرور";
    $("current-box").classList.toggle("hidden", isRecovery);
    $("current-password").required = !isRecovery;
    $("password-done").classList.add("hidden");
    form.classList.remove("hidden");
    if (!dialog.open) dialog.showModal();
  }

  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") setTimeout(() => openDialog(true), 0);
  });

  $("change-password-btn").addEventListener("click", () => openDialog(false));
  $("password-close").addEventListener("click", () => dialog.close());

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const current = $("current-password").value;
    const next = $("new-password").value;
    message.textContent = "";
    if (!recovery && !current) { message.textContent = "اكتب كلمة المرور الحالية"; return; }
    if (next.length < MIN_LENGTH) { message.textContent = `كلمة المرور الجديدة لازم ${MIN_LENGTH} حروف أو أرقام على الأقل`; return; }
    if (next !== $("confirm-password").value) { message.textContent = "كلمتا المرور الجديدتان مش زي بعض"; return; }
    if (!recovery && next === current) { message.textContent = "اختار كلمة مرور مختلفة عن الحالية"; return; }

    $("password-save").disabled = true;
    try {
      if (!recovery) {
        // نتأكد إن كلمة المرور الحالية صح
        const { data: { user } } = await supabase.auth.getUser();
        const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
        if (error) { message.textContent = "كلمة المرور الحالية غلط"; return; }
      }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw error;
      recovery = false;
      form.reset();
      form.classList.add("hidden");
      $("password-done").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      message.textContent = "ما قدرناش نغيّر كلمة المرور: " + (err?.message || "حاول تاني");
    } finally {
      $("password-save").disabled = false;
    }
  });

  $("forgot-btn").addEventListener("click", async () => {
    const out = $("login-error");
    const info = $("login-info");
    const email = $("email").value.trim();
    out.textContent = "";
    info.textContent = "";
    if (!email) {
      out.textContent = "اكتب بريدك الإلكتروني الأول، وبعدين اضغط «نسيت كلمة المرور»";
      $("email").focus();
      return;
    }
    $("forgot-btn").disabled = true;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
    $("forgot-btn").disabled = false;
    if (error) {
      console.error(error);
      out.textContent = "ما قدرناش نبعت الإيميل دلوقتي. حاول بعد شوية.";
    } else {
      info.textContent = "لو الإيميل مسجّل عندنا، هيوصلك لينك لتغيير كلمة المرور. بص في Spam كمان.";
    }
  });
}
