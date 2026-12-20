(function () {
  "use strict";
  const OWNER_UID = "Aigy7fJ5lsa4p4PCcmdAG76jGx63";
  const config = {
    apiKey: "AIzaSyAIPPRYE863NAWlIZId4mOgsSd9UiR1bAE",
    authDomain: "alam-aldaf3-electronic-922f5.firebaseapp.com",
    projectId: "alam-aldaf3-electronic-922f5",
    storageBucket: "alam-aldaf3-electronic-922f5.firebasestorage.app",
    messagingSenderId: "324856471079",
    appId: "1:324856471079:web:85a0538a7fc09f8958b802",
    measurementId: "G-5316DT4TTS"
  };
  const form = document.getElementById("ownerLoginForm");
  const email = document.getElementById("ownerEmail");
  const password = document.getElementById("ownerPassword");
  const button = document.getElementById("ownerLoginButton");
  const status = document.getElementById("ownerStatus");
  const verified = document.getElementById("ownerVerified");
  const logout = document.getElementById("ownerLogoutButton");
  let auth;
  function message(text, state) {
    status.textContent = text;
    status.dataset.state = state || "info";
  }
  function getAuth() {
    if (auth) return auth;
    if (!window.firebase || !firebase.auth) throw new Error("تعذر تحميل خدمة الدخول. أعد تحميل الصفحة.");
    if (!firebase.apps.length) firebase.initializeApp(config);
    auth = firebase.auth();
    return auth;
  }
  function showOwner(user) {
    const allowed = !!user && user.uid === OWNER_UID;
    verified.hidden = !allowed;
    form.hidden = allowed;
    if (allowed) message("تم التحقق بنجاح. صلاحية المالك مثبتة من معرّف الحساب المعتمد.", "success");
    return allowed;
  }
  async function verifyExistingSession(user) {
    if (!user) return;
    if (!showOwner(user)) {
      message("هذا الحساب ليس حساب المالك المعتمد. تم رفض الدخول.", "error");
      await getAuth().signOut();
    }
  }
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    message("جارٍ التحقق من بيانات الحساب وصلاحية المالك…", "info");
    try {
      const credential = await getAuth().signInWithEmailAndPassword(email.value.trim(), password.value);
      await credential.user.reload();
      if (credential.user.uid !== OWNER_UID) {
        await getAuth().signOut();
        throw new Error("هذا الحساب غير مخوّل بصفة المالك. تم رفض الدخول.");
      }
      showOwner(credential.user);
      password.value = "";
    } catch (error) {
      const messages = {
        "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
        "auth/user-not-found": "الحساب غير موجود.",
        "auth/wrong-password": "كلمة المرور غير صحيحة.",
        "auth/too-many-requests": "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.",
        "auth/network-request-failed": "تعذر الاتصال. تحقق من الإنترنت."
      };
      message(messages[error.code] || error.message || "تعذر إكمال تسجيل الدخول.", "error");
    } finally {
      button.disabled = false;
    }
  });
  logout.addEventListener("click", async function () {
    try { await getAuth().signOut(); verified.hidden = true; form.hidden = false; password.value = ""; message("تم تسجيل الخروج.", "info"); }
    catch (error) { message("تعذر تسجيل الخروج: " + error.message, "error"); }
  });
  try { getAuth().onAuthStateChanged(verifyExistingSession); }
  catch (error) { message(error.message, "error"); }
})();