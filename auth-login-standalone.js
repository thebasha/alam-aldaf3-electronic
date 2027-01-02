/* KULSHI standalone authentication controller.
   Kept separate from the large application script so a failure in an unrelated
   feature cannot leave the sign-in controls without working handlers. */
(function () {
  "use strict";
  if (window.__kulshiStandaloneLoginInstalled) return;
  window.__kulshiStandaloneLoginInstalled = true;

  const byId = (id) => document.getElementById(id);

  // Minimal Facebook-style sign-in and a single guided account-creation entry.
  function installLoginRefresh() {
    const view = byId("loginView");
    if (!view || view.dataset.kulshiLoginSimple === "1") return;
    view.dataset.kulshiLoginSimple = "1";
    const card = view.querySelector(".auth-card");
    const signIn = byId("signInPanel");
    if (!card || !signIn) return;

    // Remove the previous decorative login header and keep the authentication
    // logic, Firebase providers and account-registration form unchanged.
    view.querySelectorAll(".kulshi-login-v4-header,.kulshi-reference-login-brand").forEach(n => n.remove());
    const style = document.createElement("style");
    style.id = "kulshi-login-simple-style";
    style.textContent = `
      :root{--kulshi-login-green:#0d625d;--kulshi-login-gold:#f5b735;--kulshi-login-bg:#f3f7f7}
      body:has(#loginView:not(.hidden)){background:var(--kulshi-login-bg)!important;background-image:none!important;color:#173b39!important}
      body:has(#loginView:not(.hidden)) .shell{width:100%!important;max-width:none!important;min-height:100vh!important;margin:0!important;padding:0!important;background:transparent!important;box-shadow:none!important}
      body:has(#loginView:not(.hidden)) .top,body:has(#loginView:not(.hidden)) .kulshi-home-heading{display:none!important}
      body:has(#loginView:not(.hidden)) #loginView{display:block!important;width:100%!important;max-width:520px!important;min-height:100vh!important;margin:0 auto!important;padding:0 0 28px!important;box-sizing:border-box!important}
      body:has(#loginView:not(.hidden)) #loginView>.auth-card{width:100%!important;max-width:none!important;min-height:100vh!important;margin:0!important;padding:0 32px 34px!important;border:0!important;border-radius:0!important;background:var(--kulshi-login-bg)!important;color:#173b39!important;box-shadow:none!important;box-sizing:border-box!important}
      .kulshi-simple-brand{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:164px;margin:0 -32px 22px;padding:22px 14px 26px;border-radius:0 0 48px 48px;background:var(--kulshi-login-green);color:#fff;text-align:center;font-size:35px;font-weight:900;letter-spacing:0;line-height:1.35}
      .kulshi-simple-brand small{display:block;margin-top:5px;color:#dcefed;font-size:17px;font-weight:500;letter-spacing:0}
      .kulshi-simple-title{margin:0 0 18px;text-align:center;color:#1c1e21;font-size:20px;font-weight:600}
      #signInPanel .quick-entry-title,#signInPanel .quick-consumer-banner,#signInPanel .quick-entry-grid{display:none!important}
      body:has(#loginView:not(.hidden)) .footer{display:none!important}
      body:has(#loginView:not(.hidden)) #signInPanel .auth-role-switch{display:none!important}
      body:has(#loginView:not(.hidden)) #signInPanel #showPhoneLoginBtn{display:none!important}
      #signInPanel .field{margin:13px 0!important;gap:7px!important}
      #signInPanel .field label{display:block;margin:0 0 6px;color:#173b39!important;font-size:14px!important;font-weight:800!important}
      #signInPanel .field input{width:100%!important;min-height:60px!important;padding:12px 15px!important;border:1.5px solid #d5dfde!important;border-radius:17px!important;background:#fff!important;color:#173b39!important;font-size:16px!important;box-shadow:0 1px 2px #173b3910!important;text-align:right!important}
      #signInPanel .field input::placeholder{color:#9aa5a3!important}
      #signInPanel .field input:focus{border-color:var(--kulshi-login-green)!important;background:#fff!important;outline:0!important;box-shadow:0 0 0 3px #0d625d18!important}
      #signInPanel .password-control{display:flex!important;align-items:center!important;gap:8px!important;padding:0 10px!important;border:1.5px solid #d5dfde!important;border-radius:17px!important;background:#fff!important}
      #signInPanel .password-control input{flex:1!important;min-width:0!important;border:0!important;box-shadow:none!important;background:transparent!important}
      #signInPanel #togglePasswordBtn{flex:0 0 auto!important;min-width:58px!important;min-height:42px!important;padding:6px!important;background:transparent!important;color:var(--kulshi-login-green)!important;font-size:14px!important;font-weight:800!important}
      #signInPanel .auth-options{display:flex!important;align-items:center!important;justify-content:flex-start!important;margin:8px 0 15px!important}
      #signInPanel .auth-remember{display:none!important}
      #signInPanel #forgotPasswordBtn{padding:4px 0!important;color:var(--kulshi-login-green)!important;font-size:14px!important;font-weight:800!important}
      #signInPanel #loginBtn{display:block!important;width:100%!important;min-height:63px!important;margin:18px 0 13px!important;border:0!important;border-radius:17px!important;background:var(--kulshi-login-green)!important;color:#fff!important;font-size:19px!important;font-weight:900!important;box-shadow:none!important}
      #signInPanel #showSignupBtn{display:block!important;width:100%!important;min-width:0!important;min-height:62px!important;margin:13px auto 0!important;padding:0 20px!important;border:1.5px solid var(--kulshi-login-green)!important;border-radius:17px!important;background:transparent!important;color:var(--kulshi-login-green)!important;font-size:18px!important;font-weight:900!important}
      #signInPanel .kulshi-social-heading{display:flex;align-items:center;gap:10px;margin:20px 0 12px;color:#788482;font-size:13px;font-weight:600}
      #signInPanel .kulshi-social-heading:before,#signInPanel .kulshi-social-heading:after{content:"";height:1px;flex:1;background:#d8e0df}
      #signInPanel .kulshi-social-icons-under-signup{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0!important}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider{min-width:0;min-height:56px;padding:8px 4px;border:1.5px solid #d5dfde!important;border-radius:15px!important;background:#fff!important;color:#173b39!important;display:flex;flex-direction:column;gap:4px;font-size:12px}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider svg{width:22px;height:22px}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider .social-label{font-size:12px;min-width:0}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider.pending{background:#fff!important;color:#687875!important;border:1.5px solid #d5dfde!important;opacity:.72}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider.facebook{background:#fff!important;color:#173b39!important;border-color:#d5dfde!important}
      #kulshiStudentEntry{display:block;width:100%;min-height:63px;margin:22px 0 0;border:0;border-radius:17px;background:var(--kulshi-login-gold);color:#241d0b;font-size:18px;font-weight:900}
      #authMessage{margin-top:12px!important;padding:8px!important;border:0!important;background:transparent!important;color:#536461!important;text-align:center!important;font-size:13px!important}
      #signUpPanel .auth-title h2,#phoneLoginPanel .auth-title h2{color:#173b39!important;font-size:22px!important;font-weight:800!important}
      #signUpPanel .auth-title p,#phoneLoginPanel .auth-title p{color:#667773!important}
      #signUpPanel .field{margin:12px 0!important}
      #signUpPanel .field label{color:#405b56!important;font-weight:700!important}
      #signUpPanel .field input,#signUpPanel .field select,#signUpPanel .field textarea{width:100%!important;min-height:46px!important;border:1px solid #ccd8d6!important;border-radius:12px!important;background:#fff!important;color:#173b39!important;box-shadow:none!important}
      #signUpPanel .panel{border:1px solid #d5dfde!important;border-radius:12px!important;background:#fff!important;color:#1c1e21!important}
      #signUpPanel .panel strong,#signUpPanel .panel .muted{color:#405b56!important}
      #signUpPanel #signupSubmitBtn{min-height:50px!important;border:0!important;border-radius:12px!important;background:var(--kulshi-login-green)!important;color:#fff!important;font-weight:800!important}
      #signUpPanel #showLoginBtn{display:block!important;margin:14px auto 0!important;color:var(--kulshi-login-green)!important}
      #appDownloadQrPanel{display:none!important}
      @media(max-width:420px){body:has(#loginView:not(.hidden)) #loginView{padding-bottom:20px!important}body:has(#loginView:not(.hidden)) #loginView>.auth-card{padding:0 32px 24px!important}.kulshi-simple-brand{min-height:164px;margin-inline:-32px;font-size:32px}#signInPanel .field input{min-height:60px!important}#kulshiStudentEntry{margin-top:22px}}
      @media(max-width:360px){body:has(#loginView:not(.hidden)) #loginView>.auth-card{padding-inline:22px!important}.kulshi-simple-brand{margin-inline:-22px}}
    `;

    document.head.appendChild(style);

    // The global app footer belongs to the signed-in application, not the login screen.
    document.querySelectorAll(".shell > .footer").forEach((node) => {
      node.style.display = "none";
      node.setAttribute("aria-hidden", "true");
    });
    // Avoid a synchronous walk of the entire application DOM during login startup.
    // The obsolete decorative text marker is harmless and is not worth delaying input.

    const brand = document.createElement("div");
    brand.className = "kulshi-simple-brand";
    brand.innerHTML = 'كلشي يمك<small>عالم الدفع الالكتروني</small>';
    card.insertBefore(brand, signIn);

    const title = signIn.querySelector(".auth-title");
    if (title) title.remove();
    const createButton = document.createElement("button");
    createButton.type = "button";
    createButton.id = "showSignupBtn";
    createButton.textContent = "إنشاء حساب جديد";
    signIn.appendChild(createButton);

    // Place the social sign-in choices directly beneath the create-account action.
    // Facebook uses the existing Firebase OAuth flow; WhatsApp and Instagram stay
    // visibly marked as unavailable until their supported authentication flows exist.
    const socialChoices = signIn.querySelector(".kulshi-social-icons");
    if (socialChoices) {
      socialChoices.classList.add("kulshi-social-icons-under-signup");
      const heading = document.createElement("div");
      heading.className = "kulshi-social-heading";
      heading.textContent = "أو المتابعة باستخدام";
      createButton.insertAdjacentElement("afterend", heading);
      heading.insertAdjacentElement("afterend", socialChoices);
      socialChoices.querySelectorAll("button").forEach((button) => {
        if (button.id === "whatsappLoginBtn") {
          button.disabled = true;
          button.setAttribute("aria-disabled", "true");
          button.title = "الدخول عبر واتساب غير متاح حالياً";
        }
        if (button.id === "instagramLoginBtn") {
          button.disabled = true;
          button.setAttribute("aria-disabled", "true");
          button.title = "الدخول عبر إنستغرام غير متاح حالياً";
        }
      });
    }
    style.textContent += `
      #signInPanel .kulshi-social-heading{display:flex;align-items:center;gap:10px;margin:17px 0 10px;color:#606770;font-size:13px;font-weight:600}
      #signInPanel .kulshi-social-heading:before,#signInPanel .kulshi-social-heading:after{content:"";height:1px;flex:1;background:#dadde1}
      #signInPanel .kulshi-social-icons-under-signup{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:0!important}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider{min-width:0;min-height:58px;padding:8px 4px;border-radius:10px;display:flex;flex-direction:column;gap:4px;font-size:11px}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider svg{width:22px;height:22px}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider .social-label{font-size:11px;min-width:0}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider.pending{background:#f0f2f5!important;color:#65676b!important;border:1px solid #d8dade!important;opacity:1}
      #signInPanel .kulshi-social-icons-under-signup .auth-provider.facebook{background:#1877f2!important;color:#fff!important}
    `;

    // Keep the student sign-in flow available as the gold action shown in the approved mockup.
    if (!byId("kulshiStudentEntry")) {
      const studentEntry = document.createElement("button");
      studentEntry.type = "button";
      studentEntry.id = "kulshiStudentEntry";
      studentEntry.textContent = "دخول الطلاب";
      studentEntry.addEventListener("click", function () {
        const studentMode = byId("studentModeBtn");
        if (studentMode) studentMode.click();
      });
      card.appendChild(studentEntry);
    }

    // Registration begins with the existing account-type selector and its
    // matching information fields; no account data or Firebase flow is changed.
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
          // Never expose the partially initialized app shell after a startup failure.
          // Keep the sign-in surface visible until the main app confirms readiness.
          byId("loginView")?.classList.remove("hidden");
          byId("appView")?.classList.add("hidden");
          byId("nav")?.classList.add("hidden");
          status("تم التحقق من الحساب، لكن تهيئة التطبيق لم تكتمل. أعد المحاولة بعد لحظات.", "error");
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

  // Let the login form paint and accept input before restoring Firebase auth state.
  // Authentication is still initialized on demand immediately when the user signs in.
  window.setTimeout(function () {
    try { getAuth(); }
    catch (error) {
      console.error("Standalone Firebase initialization:", error);
      status(error.message, "error");
    }
  }, 1200);
})();
