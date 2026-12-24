// كلمة المرور: أول دخول بباسورد مؤقت + تغيير كلمة المرور + "نسيت كلمة المرور"
const MIN_LENGTH = 8;

const TITLES = {
  first: "غيّر كلمة المرور المؤقتة",
  recovery: "اكتب كلمة مرور جديدة",
  change: "تغيير كلمة المرور",
};

export function initAccount(supabase) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("password-dialog");
  const form = $("password-form");
  const message = $("password-msg");
  let mode = "change"; // first | recovery | change
  let locked = false;  // أول دخول: النافذة مش بتتقفل غير بعد التغيير أو الخروج

  // لازم نقرا الرابط هنا قبل ما Supabase يمسحه
  let fromResetLink = location.hash.includes("type=recovery");
  if (location.hash.includes("error_description")) {
    $("login-error").textContent = "لينك تغيير كلمة المرور منتهي أو اتستخدم قبل كده. اطلب لينك جديد.";
  }

  function openDialog(nextMode) {
    mode = nextMode;
    locked = mode === "first";
    form.reset();
    message.textContent = "";
    $("password-title").textContent = TITLES[mode];
    $("password-note").classList.toggle("hidden", mode !== "first");
    $("current-box").classList.toggle("hidden", mode === "recovery");
    $("password-done").classList.add("hidden");
    form.classList.remove("hidden");
    $("password-close").classList.toggle("hidden", locked);
    $("password-logout").classList.toggle("hidden", !locked);
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog() {
    locked = false;
    if (dialog.open) dialog.close();
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") { closeDialog(); return; }
    if (!session) return;
    const recovering = event === "PASSWORD_RECOVERY" || fromResetLink;
    // setTimeout عشان ما ننادّيش Supabase من جوه الـ callback
    setTimeout(() => {
      if (recovering) {
        fromResetLink = false;
        if (!(dialog.open && mode === "recovery")) openDialog("recovery");
      } else if (!session.user.user_metadata?.password_changed && !dialog.open) {
        openDialog("first");
      }
    }, 0);
  });

  $("change-password-btn").addEventListener("click", () => openDialog("change"));
  $("password-close").addEventListener("click", closeDialog);
  dialog.addEventListener("cancel", (e) => { if (locked) e.preventDefault(); });
  dialog.addEventListener("close", () => { if (locked) dialog.showModal(); }); // لو Escape اتضغط مرتين
  $("password-logout").addEventListener("click", async () => {
    closeDialog();
    await supabase.auth.signOut();
    location.reload();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const needsCurrent = mode !== "recovery";
    const current = $("current-password").value;
    const next = $("new-password").value;
    message.textContent = "";
    if (needsCurrent && !current) { message.textContent = "اكتب كلمة المرور الحالية"; return; }
    if (next.length < MIN_LENGTH) { message.textContent = `كلمة المرور الجديدة لازم ${MIN_LENGTH} حروف أو أرقام على الأقل`; return; }
    if (next !== $("confirm-password").value) { message.textContent = "كلمتا المرور الجديدتان مش زي بعض"; return; }
    if (needsCurrent && next === current) { message.textContent = "اختار كلمة مرور مختلفة عن الحالية"; return; }

    $("password-save").disabled = true;
    try {
      if (needsCurrent) {
        // نتأكد إن كلمة المرور الحالية صح
        const { data: { user } } = await supabase.auth.getUser();
        const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
        if (error) { message.textContent = "كلمة المرور الحالية غلط"; return; }
      }
      const { error } = await supabase.auth.updateUser({ password: next, data: { password_changed: true } });
      if (error) throw error;
      locked = false;
      form.reset();
      form.classList.add("hidden");
      $("password-note").classList.add("hidden");
      $("password-logout").classList.add("hidden");
      $("password-close").classList.remove("hidden");
      $("password-done").classList.remove("hidden");
    } catch (err) {
      console.error(err);
      message.textContent = "ما قدرناش نغيّر كلمة المرور: " + (err?.message || "حاول تاني");
    } finally {
      $("password-save").disabled = false;
    }
  });

  // ---------- نسيت كلمة المرور ----------
  const forgot = $("forgot-dialog");

  $("forgot-btn").addEventListener("click", () => {
    $("forgot-email").value = $("email").value.trim();
    $("forgot-msg").textContent = "";
    $("forgot-info").textContent = "";
    forgot.showModal();
  });
  $("forgot-close").addEventListener("click", () => forgot.close());

  $("forgot-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("forgot-email").value.trim();
    $("forgot-msg").textContent = "";
    $("forgot-info").textContent = "";
    if (!/^\S+@\S+\.\S+$/.test(email)) { $("forgot-msg").textContent = "اكتب بريد إلكتروني صحيح"; return; }
    $("forgot-send").disabled = true;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
    $("forgot-send").disabled = false;
    if (error) {
      console.error(error);
      $("forgot-msg").textContent = "ما قدرناش نبعت الإيميل دلوقتي. حاول بعد شوية.";
    } else {
      $("forgot-info").textContent = "لو الإيميل ده ليه حساب، هيوصلك لينك لتغيير كلمة المرور. بص في Spam كمان.";
    }
  });
}
