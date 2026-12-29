/* KULSHI standalone authentication controller.
   Kept separate from the large application script so a failure in an unrelated
   feature cannot leave the sign-in controls without working handlers. */
(function () {
  "use strict";
  if (window.__kulshiStandaloneLoginInstalled) return;
  window.__kulshiStandaloneLoginInstalled = true;

  const byId = (id) => document.getElementById(id);

  // Approved 20 Dec 2026 login refresh: presentation only; keep existing Firebase flows intact.
  function installLoginRefresh() {
    const view = byId("loginView");
    if (!view || view.dataset.kulshiLoginV4 === "1") return;
    view.dataset.kulshiLoginV4 = "1";
    const card = view.querySelector(".auth-card");
    if (!card) return;

    const style = document.createElement("style");
    style.id = "kulshi-login-v4-style";
    style.textContent = `
      body:has(#loginView:not(.hidden)){background:#06265c!important;background-image:radial-gradient(ellipse at 50% 0%,#087be8 0,transparent 48%),linear-gradient(180deg,#063b91,#031a49)!important;color:#082b62!important}
      body:has(#loginView:not(.hidden)) .shell{max-width:720px!important;background:transparent!important;box-shadow:none!important}
      body:has(#loginView:not(.hidden)) #loginView{max-width:660px!important;padding:12px clamp(10px,3vw,22px) 20px!important}
      .kulshi-login-v4-header{position:relative;overflow:hidden;padding:18px 16px 15px;border:1px solid #48b9ff;border-radius:24px 24px 14px 14px;background:radial-gradient(circle at 12% 30%,#178df0 0,transparent 35%),linear-gradient(135deg,#06357f,#0757b9 62%,#03245e);color:#fff;box-shadow:0 12px 28px #00143d55;text-align:center}
      .kulshi-login-v4-brand{display:flex;align-items:center;justify-content:center;gap:12px}
      .kulshi-login-v4-brand img{width:66px;height:66px;object-fit:contain;filter:drop-shadow(0 4px 8px #001b55)}
      .kulshi-login-v4-brand h1{font-size:clamp(27px,6vw,38px);font-weight:900;line-height:1.2;margin:0;color:#fff}
      .kulshi-login-v4-brand h1 span{color:#ffd22e}
      .kulshi-login-v4-brand p{font-size:14px;font-weight:700;margin:4px 0 0;color:#e7f3ff}
      .kulshi-login-v4-slogan{display:inline-block;margin:12px auto 13px;padding:8px 18px;border-radius:30px;background:linear-gradient(180deg,#ffe66b,#ffc51b);color:#092d67;font-size:14px;font-weight:900;box-shadow:0 3px 0 #bd8510}
      .kulshi-login-v4-services{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
      .kulshi-login-v4-services span{display:flex;min-height:66px;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:7px 4px;border:1px solid #8bc8ff66;border-radius:13px;background:#ffffff18;color:#fff;font-size:11px;font-weight:800;line-height:1.35}
      .kulshi-login-v4-services b{font-size:22px;line-height:1.2}
      .kulshi-login-v4-card{margin-top:12px!important;padding:clamp(16px,4vw,25px)!important;border:1px solid #c4d9f5!important;border-radius:24px!important;background:linear-gradient(160deg,#fff,#edf4ff)!important;color:#092b61!important;box-shadow:0 14px 34px #001c4b55!important}
      .kulshi-login-v4-card .auth-title h2{color:#073c91!important;font-size:25px!important;font-weight:900!important}
      .kulshi-login-v4-card .auth-title p{color:#405b7e!important}
      .kulshi-login-v4-card .field label{color:#082f70!important;font-weight:800!important}
      .kulshi-login-v4-card .field input{min-height:50px!important;background:#fff!important;color:#142f55!important;border:1px solid #b4cbed!important;border-radius:14px!important;box-shadow:inset 0 1px 3px #0b397010!important}
      .kulshi-login-v4-card .field input::placeholder{color:#7589a4!important}
      .kulshi-login-v4-card .auth-login{min-height:54px!important;background:linear-gradient(180deg,#ffe35d,#ffbf08)!important;color:#082b62!important;border:1px solid #e9ad00!important;border-radius:14px!important;font-size:18px!important;font-weight:900!important;box-shadow:0 4px 0 #c18c00!important}
      .kulshi-login-v4-card .auth-register{min-height:50px!important;background:linear-gradient(110deg,#0d65d7,#073a9a)!important;color:#fff!important;border:1px solid #56baff!important;border-radius:14px!important;font-weight:900!important}
      .kulshi-login-v4-card .auth-link{color:#0750b5!important;font-weight:800!important}
      .kulshi-login-v4-card .auth-role-switch button{border-radius:12px!important}
      .kulshi-login-v4-card .auth-provider-list{display:flex!important;justify-content:center!important;gap:13px!important;margin:12px 0!important}
      .kulshi-login-v4-card .auth-provider{width:48px!important;height:48px!important;min-height:48px!important;border-radius:50%!important;display:grid!important;place-items:center!important}
      .kulshi-login-v4-card .auth-provider svg{width:25px!important;height:25px!important}
      .kulshi-login-v4-card #authMessage{background:#eaf3ff!important;color:#123d75!important;border:1px solid #c3d8f3!important}
      .kulshi-login-v4-update{margin-top:11px;padding:11px 13px;border:1px solid #7fb4ff;border-radius:15px;background:linear-gradient(110deg,#062d70,#074aa2);color:#fff;text-align:center}
      .kulshi-login-v4-update strong{display:block;color:#ffdc42;font-size:14px}
      .kulshi-login-v4-update span{display:block;margin-top:3px;color:#e6f2ff;font-size:11px}
      .kulshi-login-v4-benefits{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin-top:9px;padding:10px 7px;border:1px solid #78a9eb;border-radius:15px;background:#e7f0ff;color:#0a3476}
      .kulshi-login-v4-benefits span{text-align:center;font-size:10px;font-weight:800;line-height:1.4}
      .kulshi-login-v4-benefits b{display:block;font-size:19px;margin-bottom:2px}
      @media(max-width:390px){.kulshi-login-v4-header{padding:14px 10px 11px}.kulshi-login-v4-brand img{width:52px;height:52px}.kulshi-login-v4-brand h1{font-size:25px}.kulshi-login-v4-services span{font-size:9px;min-height:59px}.kulshi-login-v4-services b{font-size:19px}.kulshi-login-v4-card{padding:14px!important}.kulshi-login-v4-benefits span{font-size:9px}}
    `;
    document.head.appendChild(style);

    const header = document.createElement("section");
    header.className = "kulshi-login-v4-header";
    header.setAttribute("aria-label", "كلشي يمك");
    header.innerHTML = `
      <div class="kulshi-login-v4-brand">
        <img src="assets/kulshi-logo.svg" alt="شعار كلشي يمك">
        <div><h1>كلشي <span>يمك</span></h1><p>عالم الدفع الإلكتروني</p></div>
      </div>
      <div class="kulshi-login-v4-slogan">كل ما تحتاجه .. في مكان واحد</div>
      <div class="kulshi-login-v4-services">
        <span><b>🛒</b>السوق والمنتجات</span>
        <span><b>🚕</b>خدمة التوصيل</span>
        <span><b>🩺</b>الصحة والطب والأدوية</span>
        <span><b>💼</b>وظائف وفرص عمل</span>
      </div>`;
    view.insertBefore(header, card);
    card.classList.add("kulshi-login-v4-card");

    const message = byId("authMessage");
    if (message && !byId("kulshiLoginV4Update")) {
      const update = document.createElement("section");
      update.id = "kulshiLoginV4Update";
      update.className = "kulshi-login-v4-update";
      update.innerHTML = "<strong>⚡ آخر تحديث للتطبيق · 20/12/2026</strong><span>تحسين الأداء وتجربة الدخول وإضافة مزايا جديدة</span>";
      message.insertAdjacentElement("afterend", update);
      const benefits = document.createElement("div");
      benefits.className = "kulshi-login-v4-benefits";
      benefits.innerHTML = "<span><b>🛡️</b>حماية وأمان</span><span><b>⚡</b>أداء أسرع</span><span><b>👛</b>محفظة إلكترونية</span><span><b>🔄</b>تحديثات مستمرة</span>";
      update.insertAdjacentElement("afterend", benefits);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installLoginRefresh, { once: true });
  } else {
    installLoginRefresh();
  }
  let authInstance = null;
  let busy = false;

  function status(message, state) {
    const node = byId("authMessage");
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state || "info";
    node.setAttribute("role", state === "error" ? "alert" : "status");
    node.setAttribute("aria-live", "polite");
  }

  function showPanel(which) {
    const ids = ["signInPanel", "phoneLoginPanel", "signUpPanel"];
    ids.forEach((id) => {
      const node = byId(id);
      if (node) node.classList.toggle("hidden", id !== which);
    });
    if (which === "signUpPanel" && typeof refreshSignupVerificationUI === "function") {
      try { refreshSignupVerificationUI(); } catch (error) { console.warn("Signup UI:", error); }
    }
    if (which === "signInPanel") status("أدخل بريدك الإلكتروني وكلمة المرور للمتابعة.", "info");
    if (which === "phoneLoginPanel") status("أدخل رقم الهاتف المرتبط بحسابك.", "info");
    if (which === "signUpPanel") status("أنشئ حسابك للبدء باستخدام كلشي يمك.", "info");
  }

  function getAuth() {
    if (authInstance) return authInstance;
    if (!window.firebase || !window.firebase.auth) {
      throw new Error("تعذر تحميل خدمة تسجيل الدخول. تحقق من الإنترنت ثم أعد تحميل الصفحة.");
    }
    const config = {
      apiKey: "AIzaSyAIPPRYE863NAWlIZId4mOgsSd9UiR1bAE",
      authDomain: "alam-aldaf3-electronic-922f5.firebaseapp.com",
      projectId: "alam-aldaf3-electronic-922f5",
      storageBucket: "alam-aldaf3-electronic-922f5.firebasestorage.app",
      messagingSenderId: "324856471079",
      appId: "1:324856471079:web:85a0538a7fc09f8958b802",
      measurementId: "G-5316DT4TTS"
    };
    if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(config);
    authInstance = firebase.auth();
    async function openSignedInApp(user) {
      if (!user || window.__kulshiAppReady) return;
      // The login screen can become interactive before the large application
      // script has finished parsing. Wait for its global entry point instead
      // of leaving the user on the success message forever.
      let attempts = 0;
      while (typeof window.showApp !== "function" && attempts < 100) {
        await new Promise(function (resolve) { setTimeout(resolve, 100); });
        attempts++;
      }
      try {
        if (typeof window.showApp === "function") {
          await Promise.race([
            Promise.resolve().then(function () { return window.showApp(); }),
            new Promise(function (_, reject) {
              setTimeout(function () { reject(new Error("انتهت مهلة تهيئة واجهة التطبيق.")); }, 12000);
            })
          ]);
        } else {
          throw new Error("لم تجهز واجهة التطبيق بعد تحميل الصفحة.");
        }
        // Keep the authenticated user from being stranded on the login panel
        // if a non-critical startup task fails after Firebase accepts the login.
        byId("loginView")?.classList.add("hidden");
        byId("appView")?.classList.remove("hidden");
        byId("nav")?.classList.remove("hidden");
        status("تم تسجيل الدخول بنجاح.", "success");
      } catch (error) {
        console.error("Standalone auth startup:", error);
        if (authInstance && authInstance.currentUser) {
          byId("loginView")?.classList.add("hidden");
          byId("appView")?.classList.remove("hidden");
          byId("nav")?.classList.remove("hidden");
          status("تم تسجيل الدخول. بعض خدمات التطبيق لم تكتمل؛ أعد تحميل الصفحة إذا لم تظهر الأقسام.", "error");
        } else {
          status("تعذر فتح التطبيق بعد التحقق. أعد المحاولة.", "error");
        }
      }
    }
    window.openSignedInApp = openSignedInApp;
    authInstance.onAuthStateChanged(function (user) {
      if (!user) {
        const loginView = byId("loginView");
        if (loginView && !loginView.classList.contains("hidden")) {
          status("أدخل بيانات حسابك أو أنشئ حساباً جديداً.", "info");
        }
        return;
      }
      openSignedInApp(user);
    });
    // If this async file runs before the large application script, retry after parsing.
    document.addEventListener("DOMContentLoaded", function () {
      if (authInstance && authInstance.currentUser) openSignedInApp(authInstance.currentUser);
    }, { once: true });
    return authInstance;
  }

  async function signIn() {
    if (busy) return;
    const identifier = (byId("username")?.value || "").trim();
    const email = identifier.toLowerCase();
    const password = byId("password")?.value || "";
    if (identifier && !identifier.includes("@")) {
      const phone = byId("loginPhone");
      if (phone) phone.value = identifier;
      showPanel("phoneLoginPanel");
      status("للدخول برقم الهاتف، أدخل الرقم ثم اضغط «إرسال رمز التحقق».", "info");
      return;
    }
    if (!email || !password) {
      status("أدخل البريد الإلكتروني وكلمة المرور أولاً.", "error");
      if (!email) byId("username")?.focus();
      else byId("password")?.focus();
      return;
    }
    const button = byId("loginBtn");
    busy = true;
    if (button) { button.disabled = true; button.setAttribute("aria-busy", "true"); }
    status("جارٍ الاتصال والتحقق من بيانات الدخول…", "loading");
    try {
      const auth = getAuth();
      // Do not block sign-in on browser storage persistence: some Android WebViews
      // leave setPersistence pending when IndexedDB is unavailable or restricted.
      // Sign in first; Firebase's configured default persistence remains in effect.
      const signInTask = auth.signInWithEmailAndPassword(email, password);
      let timeoutId;
      const timeoutTask = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          const timeout = new Error("انتهت مهلة الاتصال بخدمة الدخول. تحقق من الإنترنت ثم حاول مجدداً.");
          timeout.code = "auth/timeout";
          reject(timeout);
        }, 15000);
      });
      try {
        await Promise.race([signInTask, timeoutTask]);
      } finally {
        clearTimeout(timeoutId);
      }
      status("تم التحقق من الحساب. جارٍ فتح التطبيق…", "success");
      await window.openSignedInApp(auth.currentUser);
    } catch (error) {
      console.error("Standalone email sign-in:", error);
      const messages = {
        "auth/user-not-found": "لا يوجد حساب بهذا البريد الإلكتروني.",
        "auth/wrong-password": "كلمة المرور غير صحيحة.",
        "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
        "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة.",
        "auth/user-disabled": "هذا الحساب معطّل. تواصل مع الدعم.",
        "auth/network-request-failed": "تعذر الاتصال بالإنترنت. تحقق من الاتصال ثم أعد المحاولة.",
        "auth/too-many-requests": "محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.",
        "auth/operation-not-allowed": "تسجيل الدخول بالبريد وكلمة المرور غير مفعّل في Firebase.",
        "auth/invalid-api-key": "إعدادات Firebase غير صالحة."
      };
      status(messages[error && error.code] || ("تعذر تسجيل الدخول: " + (error && error.message ? error.message : "خطأ غير معروف")), "error");
    } finally {
      busy = false;
      if (button) { button.disabled = false; button.removeAttribute("aria-busy"); }
    }
  }

  async function invokeExisting(name, event) {
    // The standalone controller can load before the main application bundle.
    // Wait briefly for the real registration function instead of showing a
    // misleading "not ready" message on the first submit.
    for (let attempt = 0; attempt < 80; attempt++) {
      const fn = window[name] ||
        (name === "registerAccount" && typeof registerAccount === "function" ? registerAccount : null) ||
        (name === "sendLoginPhoneCode" && typeof sendLoginPhoneCode === "function" ? sendLoginPhoneCode : null) ||
        (name === "confirmLoginPhoneCode" && typeof confirmLoginPhoneCode === "function" ? confirmLoginPhoneCode : null);
      if (typeof fn === "function") {
        try {
          await Promise.resolve(fn(name === "registerAccount" ? event : undefined));
          return;
        } catch (error) {
          console.error("Authentication action " + name + ":", error);
          status("تعذر إكمال التسجيل: " + (error && error.message ? error.message : "خطأ غير معروف"), "error");
          return;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    status("تعذر تحميل خدمة إنشاء الحساب. تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.", "error");
  }

  // Facebook OAuth uses Firebase's redirect flow, which is preferred on mobile devices.
  async function signInWithFacebook() {
    if (busy) return;
    busy = true;
    const button = byId("facebookLoginBtn");
    if (button) { button.disabled = true; button.setAttribute("aria-busy", "true"); }
    status("جارٍ تحويلك إلى Facebook لإكمال تسجيل الدخول بأمان…", "loading");
    try {
      const auth = getAuth();
      const provider = new firebase.auth.FacebookAuthProvider();
      provider.addScope("email");
      await auth.signInWithRedirect(provider);
    } catch (error) {
      console.error("Facebook sign-in:", error);
      const messages = {
        "auth/operation-not-allowed": "تسجيل Facebook غير مفعّل بعد في Firebase Authentication.",
        "auth/unauthorized-domain": "أضف نطاق التطبيق إلى Authorized domains في Firebase Authentication.",
        "auth/account-exists-with-different-credential": "هذا البريد مرتبط بطريقة دخول أخرى. سجّل بالطريقة الأصلية أولاً ثم اربط Facebook من إعدادات الحساب.",
        "auth/network-request-failed": "تعذر الاتصال. تحقق من الإنترنت ثم حاول مجدداً."
      };
      status(messages[error && error.code] || ("تعذر تسجيل الدخول عبر Facebook: " + (error && error.message ? error.message : "خطأ غير معروف")), "error");
      busy = false;
      if (button) { button.disabled = false; button.removeAttribute("aria-busy"); }
    }
  }

  // Accessible password visibility and member/manager selector.
  document.addEventListener("click", function (event) {
    const toggle = event.target && event.target.closest ? event.target.closest("#togglePasswordBtn") : null;
    if (toggle) {
      event.preventDefault(); event.stopImmediatePropagation();
      const input = byId("password");
      if (input) { const visible = input.type === "password"; input.type = visible ? "text" : "password"; toggle.textContent = visible ? "◉̸" : "◉"; toggle.setAttribute("aria-label", visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"); toggle.setAttribute("aria-pressed", visible ? "true" : "false"); }
      return;
    }
    const member = event.target && event.target.closest ? event.target.closest("#memberModeBtn") : null;
    if (member) { event.preventDefault(); event.stopImmediatePropagation(); member.classList.add("active"); member.setAttribute("aria-pressed","true"); byId("adminModeBtn")?.classList.remove("active"); byId("adminModeBtn")?.setAttribute("aria-pressed","false"); return; }
  }, true);

  // Capture phase intentionally takes ownership before any legacy click handlers.
  document.addEventListener("click", function (event) {
    const button = event.target && event.target.closest ? event.target.closest(
      "#loginBtn,#showSignupBtn,#showLoginBtn,#showPhoneLoginBtn,#backToEmailLoginBtn,#forgotPasswordBtn,#sendLoginCodeBtn,#confirmLoginCodeBtn,#facebookLoginBtn,#adminModeBtn"
    ) : null;
    if (!button) return;
    const id = button.id;
    if (id === "adminModeBtn") {
      event.preventDefault();
      event.stopImmediatePropagation();
      // Navigate explicitly to the standalone owner portal on both GitHub Pages
      // project paths and Firebase Hosting root paths.
      const ownerUrl = new URL("./owner-center.html?v=3", document.baseURI);
      window.location.assign(ownerUrl.href);
      return;
    }
    if (id === "facebookLoginBtn") {
      event.preventDefault(); event.stopImmediatePropagation(); signInWithFacebook(); return;
    }
    if (id === "loginBtn") {
      event.preventDefault(); event.stopImmediatePropagation(); signIn(); return;
    }
    if (id === "showSignupBtn") {
      event.preventDefault(); event.stopImmediatePropagation(); showPanel("signUpPanel"); return;
    }
    if (id === "showLoginBtn" || id === "backToEmailLoginBtn") {
      event.preventDefault(); event.stopImmediatePropagation(); showPanel("signInPanel"); return;
    }
    if (id === "showPhoneLoginBtn") {
      event.preventDefault(); event.stopImmediatePropagation(); showPanel("phoneLoginPanel"); return;
    }
    if (id === "forgotPasswordBtn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const email = (byId("username")?.value || "").trim();
      if (!email) { status("اكتب بريدك الإلكتروني أولاً ثم اضغط نسيت كلمة المرور.", "error"); byId("username")?.focus(); return; }
      (async function () {
        try { await getAuth().sendPasswordResetEmail(email); status("إذا كان البريد مسجلاً فسيصلك رابط استعادة كلمة المرور.", "success"); }
        catch (error) { console.error("Password reset:", error); status("تعذر إرسال رابط الاستعادة: " + (error.message || error.code || ""), "error"); }
      })();
      return;
    }
    if (id === "sendLoginCodeBtn" || id === "confirmLoginCodeBtn") {
      event.preventDefault(); event.stopImmediatePropagation();
      getAuth();
      invokeExisting(id === "sendLoginCodeBtn" ? "sendLoginPhoneCode" : "confirmLoginPhoneCode", event);
    }
  }, true);

  document.addEventListener("submit", function (event) {
    if (!event.target || event.target.id !== "signUpPanel") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    invokeExisting("registerAccount", event);
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && event.target && event.target.id === "password") {
      event.preventDefault();
      signIn();
    }
  }, true);

  // Initialize auth independently; failures are reported in the form, not as a frozen screen.
  try { getAuth(); }
  catch (error) { console.error("Standalone Firebase initialization:", error); status(error.message, "error"); }
})();
