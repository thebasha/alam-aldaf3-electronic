/* KULSHI standalone authentication controller.
   Kept separate from the large application script so a failure in an unrelated
   feature cannot leave the sign-in controls without working handlers. */
(function () {
  "use strict";
  if (window.__kulshiStandaloneLoginInstalled) return;
  window.__kulshiStandaloneLoginInstalled = true;

  const byId = (id) => document.getElementById(id);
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
    const email = (byId("username")?.value || "").trim().toLowerCase();
    const password = byId("password")?.value || "";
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

  // Capture phase intentionally takes ownership before any legacy click handlers.
  document.addEventListener("click", function (event) {
    const button = event.target && event.target.closest ? event.target.closest(
      "#loginBtn,#showSignupBtn,#showLoginBtn,#showPhoneLoginBtn,#backToEmailLoginBtn,#forgotPasswordBtn,#sendLoginCodeBtn,#confirmLoginCodeBtn,#facebookLoginBtn"
    ) : null;
    if (!button) return;
    const id = button.id;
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
