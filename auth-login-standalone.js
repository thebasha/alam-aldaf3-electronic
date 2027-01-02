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
      body:has(#loginView:not(.hidden)){background:#f0f2f5!important;background-image:none!important;color:#1c1e21!important}
      body:has(#loginView:not(.hidden)) .shell{width:100%!important;max-width:none!important;min-height:100vh!important;margin:0!important;padding:0!important;background:transparent!important;box-shadow:none!important}
      body:has(#loginView:not(.hidden)) .top,body:has(#loginView:not(.hidden)) .kulshi-home-heading{display:none!important}
      body:has(#loginView:not(.hidden)) #loginView{display:flex!important;align-items:center!important;justify-content:center!important;width:100%!important;min-height:100vh!important;margin:0!important;padding:24px 14px!important;box-sizing:border-box!important}
      body:has(#loginView:not(.hidden)) #loginView>.auth-card{width:100%!important;max-width:420px!important;min-height:0!important;margin:0!important;padding:24px!important;border:1px solid #dddfe2!important;border-radius:10px!important;background:#fff!important;color:#1c1e21!important;box-shadow:0 2px 10px #00000012!important;box-sizing:border-box!important}
      .kulshi-simple-brand{text-align:center;margin:0 0 20px;color:#1877f2;font-size:34px;font-weight:800;letter-spacing:-1px}
      .kulshi-simple-brand small{display:block;margin-top:4px;color:#606770;font-size:14px;font-weight:400;letter-spacing:0}
      .kulshi-simple-title{margin:0 0 18px;text-align:center;color:#1c1e21;font-size:20px;font-weight:600}
      #signInPanel .quick-entry-title,#signInPanel .quick-consumer-banner,#signInPanel .quick-entry-grid{display:none!important}
      body:has(#loginView:not(.hidden)) .footer{display:none!important}
      body:has(#loginView:not(.hidden)) #signInPanel .auth-role-switch{display:grid!important;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 16px!important}
      body:has(#loginView:not(.hidden)) #signInPanel .auth-role-switch button{min-height:43px;border:1px solid #cbd8e8;border-radius:8px;background:#f0f4f9;color:#24415f;font-weight:700}
      body:has(#loginView:not(.hidden)) #signInPanel .auth-role-switch button.active{background:#e3f0ff;border-color:#1877f2;color:#145db5}
      body:has(#loginView:not(.hidden)) #signInPanel #showPhoneLoginBtn{display:block!important}
      #signInPanel .field{margin:12px 0!important}
      #signInPanel .field label{display:block;margin:0 0 6px;color:#606770!important;font-size:13px;font-weight:600}
      #signInPanel .field input{width:100%!important;min-height:50px!important;padding:12px 14px!important;border:1px solid #dddfe2!important;border-radius:7px!important;background:#f5f6f7!important;color:#1c1e21!important;font-size:16px!important;box-shadow:none!important}
      #signInPanel .field input:focus{border-color:#1877f2!important;background:#fff!important;outline:0!important}
      #signInPanel .auth-options{display:flex!important;align-items:center!important;justify-content:flex-end!important;margin:8px 0 15px!important}
      #signInPanel .auth-remember{display:none!important}
      #signInPanel #forgotPasswordBtn{color:#1877f2!important;font-size:14px!important;font-weight:600!important}
      #signInPanel #loginBtn{display:block!important;width:100%!important;min-height:49px!important;margin:0 0 12px!important;border:0!important;border-radius:7px!important;background:#1877f2!important;color:#fff!important;font-size:19px!important;font-weight:700!important;box-shadow:none!important}
      #signInPanel #showSignupBtn{display:block!important;width:fit-content!important;min-width:190px!important;min-height:46px!important;margin:14px auto 0!important;padding:0 20px!important;border:0!important;border-radius:7px!important;background:#42b72a!important;color:#fff!important;font-size:16px!important;font-weight:700!important}
      #signInPanel:after{display:block;content:"";height:1px;margin:18px 0 0;background:#dadde1}
      #authMessage{margin-top:16px!important;padding:9px!important;border:0!important;background:transparent!important;color:#606770!important;text-align:center!important;font-size:13px!important}
      #signUpPanel .auth-title h2,#phoneLoginPanel .auth-title h2{color:#1c1e21!important;font-size:22px!important;font-weight:700!important}
      #signUpPanel .auth-title p,#phoneLoginPanel .auth-title p{color:#606770!important}
      #signUpPanel .field{margin:12px 0!important}
      #signUpPanel .field label{color:#606770!important;font-weight:600!important}
      #signUpPanel .field input,#signUpPanel .field select,#signUpPanel .field textarea{width:100%!important;min-height:46px!important;border:1px solid #ccd0d5!important;border-radius:7px!important;background:#f5f6f7!important;color:#1c1e21!important;box-shadow:none!important}
      #signUpPanel .panel{border:1px solid #dddfe2!important;border-radius:8px!important;background:#f7f8fa!important;color:#1c1e21!important}
      #signUpPanel .panel strong,#signUpPanel .panel .muted{color:#444950!important}
      #signUpPanel #signupSubmitBtn{min-height:48px!important;border:0!important;border-radius:7px!important;background:#1877f2!important;color:#fff!important;font-weight:700!important}
      #signUpPanel #showLoginBtn{display:block!important;margin:14px auto 0!important;color:#1877f2!important}
      #appDownloadQrPanel{display:none!important}
      @media(max-width:420px){body:has(#loginView:not(.hidden)) #loginView{align-items:flex-start!important;padding:28px 12px!important}body:has(#loginView:not(.hidden)) #loginView>.auth-card{padding:20px 16px!important}.kulshi-simple-brand{font-size:30px}}
    `;
    document.head.appendChild(style);

    // The global app footer belongs to the signed-in application, not the login screen.
    document.querySelectorAll(".shell > .footer").forEach((node) => {
      node.style.display = "none";
      node.setAttribute("aria-hidden", "true");
    });
    // Remove an orphaned literal marker if an older page fragment injected it below login.
    const walker = document.createTreeWalker(document.querySelector(".shell") || view, NodeFilter.SHOW_TEXT);
    const strayNodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/^\\s*n\\s*\\/\\s*n\\s*\\/?\\s*$/i.test(node.nodeValue || "")) strayNodes.push(node);
    }
    strayNodes.forEach((node) => node.parentNode && node.parentNode.removeChild(node));

    const brand = document.createElement("div");
    brand.className = "kulshi-simple-brand";
    brand.innerHTML = 'كلشي يمك<small>تسجيل الدخول</small>';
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

  // Initialize auth independently; failures are reported in the form, not as a frozen screen.
  try { getAuth(); }
  catch (error) { console.error("Standalone Firebase initialization:", error); status(error.message, "error"); }
})();
