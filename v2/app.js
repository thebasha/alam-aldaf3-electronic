(() => {
  "use strict";
  const pages = ["home","sections","store","posts","profile","detail"];
  const labels = {
    shopping:"تسوق ومنتجات",taxi:"تكسي وتوصيل",medical:"أطباء وصيدليات",
    traders:"تجار ومحلات",offices:"مكاتب وخدمات",energy:"طاقة شمسية وكهربائيات",
    realestate:"عقارات وبناء",jobs:"وظائف وفرص عمل",booking:"ملاعب وحجوزات",
    friday:"سوق الجمعة",teachers:"المدرسين",assistant:"مساعد ذكي",
    digitalTopup:"شحن البرامج والألعاب",promotion:"الرشق والترويج"
  };
  const $ = id => document.getElementById(id);
  let currentUser = null, currentProfile = null, currentSection = null;
  let pageStack = ["home"];
  const setStatus = message => { if ($("authStatus")) $("authStatus").textContent = message; };
  const escapeHtml = value => window.KulshiData ? window.KulshiData.escapeHtml(value) : String(value || "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function showPage(id, remember = true) {
    if (!pages.includes(id)) return;
    const active = document.querySelector(".page.active");
    if (remember && active && active.id !== id) pageStack.push(active.id);
    document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === id));
    document.querySelectorAll(".bottom-nav [data-page]").forEach(button => button.classList.toggle("active", button.dataset.page === id));
    window.scrollTo({top:0,behavior:"instant"});
    if (id === "profile") loadProfile();
    if (id === "store") loadStore();
    if (id === "posts") loadFeed();
  }
  function renderCards(rootId, items, emptyText) {
    const root = $(rootId);
    if (!root) return;
    if (!Array.isArray(items) || !items.length) {
      root.innerHTML = '<div class="empty-card"><span>📭</span><b>'+escapeHtml(emptyText || "لا توجد بيانات متاحة حالياً.")+'</b></div>';
      return;
    }
    root.innerHTML = items.map(item => {
      const title = item.title || item.name || item.serviceName || item.stadiumName || item.shopName || item.requestTitle || "عنصر من التطبيق";
      const desc = item.description || item.about || item.specialty || item.notes || item.text || "";
      const city = item.city || item.governorate || item.stadiumCity || "";
      const price = item.priceIQD || item.pricePerHourIQD || item.stadiumPricePerHourIQD;
      const meta = [city, price ? new Intl.NumberFormat("ar-IQ").format(Number(price))+" د.ع" : "", item.status || ""].filter(Boolean).join(" · ");
      return '<article class="data-card"><strong>'+escapeHtml(title)+'</strong><p>'+escapeHtml(desc)+'</p><p>'+escapeHtml(meta)+'</p></article>';
    }).join("");
  }
  function renderError(rootId, error) {
    const root = $(rootId);
    if (root) root.innerHTML = '<div class="data-note">'+escapeHtml(error && error.message ? error.message : "تعذر تحميل البيانات. تحقق من صلاحيات الحساب والاتصال.")+'</div>';
  }
  async function openSection(key) {
    currentSection = key;
    $("detailTitle").textContent = labels[key] || "القسم";
    $("sectionData").innerHTML = '<div class="empty-card"><span>⏳</span><b>جارٍ تحميل بيانات القسم…</b></div>';
    showPage("detail");
    if (!currentUser) {
      $("sectionData").innerHTML = '<div class="data-note">سجّل الدخول أولاً. لن يتم تجاوز صلاحيات قاعدة البيانات أو عرض بيانات غير مصرح بها.</div>';
      return;
    }
    if (key === "booking" && window.KulshiBookings) {
      await window.KulshiBookings.render("sectionData", currentUser);
      return;
    }
    if (key === "digitalTopup" && window.KulshiOrderForms) {
      await window.KulshiOrderForms.renderDigitalTopup("sectionData", currentUser);
      return;
    }
    if (key === "promotion" && window.KulshiOrderForms) {
      await window.KulshiOrderForms.renderPromotion("sectionData", currentUser);
      return;
    }
    if (key === "taxi" && window.KulshiTransportProvider) {
      try {
        currentProfile = await window.KulshiData.getProfile(currentUser.uid);
        await window.KulshiTransportProvider.render("sectionData", currentUser, currentProfile);
      } catch (error) { renderError("sectionData", error); }
      return;
    }
    try {
      const data = await window.KulshiData.listSection(key);
      if (key === "assistant" && data && data.messages) renderCards("sectionData", data.messages, "لا توجد محادثات محفوظة.");
      else renderCards("sectionData", data, key === "shopping" ? "قد تكون قراءة قوائم المنتجات مقصورة على الحسابات المخولة حالياً." : "لا توجد عناصر منشورة ومتاحة لهذا القسم حالياً.");
    } catch (error) {
      renderError("sectionData", error);
    }
  }
  function renderSession(user) {
    const signed = !!user;
    if ($("authHeading")) $("authHeading").textContent = signed ? "الحساب متصل" : "الدخول إلى حسابك";
    if ($("authLoginBtn")) $("authLoginBtn").hidden = signed;
    if ($("authRegisterBtn")) $("authRegisterBtn").hidden = signed;
    if ($("authLogoutBtn")) $("authLogoutBtn").hidden = !signed;
    if ($("sendPhoneCodeBtn")) $("sendPhoneCodeBtn").hidden = signed;
    if ($("verifyPhoneCodeBtn")) $("verifyPhoneCodeBtn").hidden = signed;
    if (signed) setStatus("تم تسجيل الدخول: " + (user.email || user.phoneNumber || user.uid.slice(0,8)));
    else setStatus("غير مسجل الدخول. يمكنك الدخول بالبريد أو الهاتف.");
    if ($("accountButton")) $("accountButton").textContent = signed ? "✓" : "👤";
    if ($("loadAdminBtn")) $("loadAdminBtn").hidden = true;
    if (signed) loadProfile();
  }
  async function loadProfile() {
    const root = $("profileData");
    if (!currentUser) {
      if (root) root.innerHTML = '<div class="avatar large">👤</div><div><b>حساب المستخدم</b><small>سجّل الدخول لعرض بيانات الحساب.</small></div>';
      return;
    }
    try {
      currentProfile = await window.KulshiData.getProfile(currentUser.uid);
      const name = currentProfile.displayName || currentProfile.nickname || currentUser.email || currentUser.phoneNumber || "مستخدم كلشي يمك";
      if (root) root.innerHTML = '<div class="avatar large">👤</div><div><b>'+escapeHtml(name)+'</b><small>'+escapeHtml(currentProfile.accountType || currentProfile.requestedRole || "حساب شخصي")+'</small></div>';
      const token = await currentUser.getIdTokenResult();
      if ($("loadAdminBtn")) $("loadAdminBtn").hidden = token.claims.admin !== true;
    } catch (error) { renderError("profileDataResults", error); }
  }
  async function loadStore() {
    if (!currentUser) return renderError("storeData", new Error("سجّل الدخول لعرض المتجر."));
    try { renderCards("storeData", await window.KulshiData.listSection("shopping"), "لا توجد منتجات متاحة لهذا الحساب."); }
    catch (error) { renderError("storeData", error); }
  }
  async function loadOrders(rootId) {
    if (!currentUser) return renderError(rootId, new Error("سجّل الدخول لعرض طلباتك."));
    try { renderCards(rootId, await window.KulshiData.getMyOrders(), "لا توجد طلبات مرتبطة بحسابك."); }
    catch (error) { renderError(rootId, error); }
  }
  async function loadFeed() {
    if (!currentUser) return renderError("postsData", new Error("سجّل الدخول لعرض المنشورات."));
    try { renderCards("postsData", await window.KulshiData.listSection("friday"), "لا توجد منشورات متاحة حالياً."); }
    catch (error) { renderError("postsData", error); }
  }
  async function createProfileIfMissing(user, method) {
    const db = window.KulshiFirebase.db;
    const ref = db.collection("users").doc(user.uid);
    const existing = await ref.get();
    if (existing.exists) return;
    const email = user.email || "";
    const phone = user.phoneNumber || "";
    const displayName = (email ? email.split("@")[0] : phone) || "مستخدم كلشي يمك";
    const data = {
      uid: user.uid, displayName: displayName.slice(0,80), email, phone,
      accountType: "consumer", requestedRole: "consumer", capabilities: [],
      verificationMethod: method || (phone ? "phone" : "email"),
      phoneVerified: !!phone,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    try { await ref.set(data); }
    catch (error) {
      const after = await ref.get();
      if (!after.exists) throw error;
    }
  }
  async function signIn() {
    const email = $("authEmail").value.trim(), password = $("authPassword").value;
    if (!email || !password) return setStatus("أدخل البريد الإلكتروني وكلمة المرور.");
    try { await window.KulshiFirebase.auth.signInWithEmailAndPassword(email, password); setStatus("تم تسجيل الدخول."); }
    catch (error) { setStatus(error.message || "تعذر تسجيل الدخول."); }
  }
  async function register() {
    const email = $("authEmail").value.trim(), password = $("authPassword").value;
    if (!email || password.length < 6) return setStatus("أدخل بريداً صحيحاً وكلمة مرور من 6 أحرف على الأقل.");
    try { const credential = await window.KulshiFirebase.auth.createUserWithEmailAndPassword(email, password); await createProfileIfMissing(credential.user, "email"); await loadProfile(); setStatus("تم إنشاء الحساب وتسجيل الدخول."); }
    catch (error) { setStatus(error.message || "تعذر إنشاء الحساب."); }
  }
  async function sendPhoneCode() {
    try { await window.KulshiFirebase.sendPhoneCode($("authPhone").value.trim()); setStatus("تم طلب رمز التحقق. إذا لم يصل، تحقق من إعدادات Phone Authentication والحدود المجانية في Firebase."); }
    catch (error) { setStatus(error.message || "تعذر إرسال رمز التحقق."); }
  }
  async function verifyPhoneCode() {
    try { const user = await window.KulshiFirebase.confirmPhoneCode($("authPhoneCode").value); await createProfileIfMissing(user, "phone"); await loadProfile(); setStatus("تم التحقق من رقم الهاتف وتسجيل الدخول."); }
    catch (error) { setStatus(error.message || "رمز التحقق غير صحيح أو انتهت صلاحيته."); }
  }
  async function loadWallet() {
    const root = $("profileDataResults");
    root.innerHTML = '<div class="data-note">جارٍ تحميل المحفظة من الخدمة الحالية…</div>';
    try {
      const wallet = await window.KulshiData.getMyWallet();
      if (!wallet) { root.innerHTML = '<div class="data-note">لم تُرجع خدمة المحفظة بيانات لهذا الحساب.</div>'; return; }
      root.innerHTML = '<article class="data-card"><strong>محفظتك الحالية</strong><p>الرصيد: <b>'+escapeHtml(new Intl.NumberFormat("ar-IQ").format(Number(wallet.balanceIQD || 0)))+' د.ع</b></p><p>عمولة الشحن والسحب: 1% من المبلغ. في السحب تضاف العمولة فوق مبلغ الاستلام.</p></article>'+
      '<article class="data-card"><strong>طلب شحن المحفظة</strong><div class="auth-grid"><label>مبلغ الشحن بالدينار<input id="walletDepositAmount" type="number" min="1000" step="1000" value="10000"></label><label>طريقة الدفع<select id="walletDepositMethod"><option value="zaincash">زين كاش</option><option value="superqi">سوبر كي</option><option value="qi_card">بطاقة Qi</option><option value="bank_transfer">تحويل مصرفي</option><option value="other">أخرى</option></select></label><label style="grid-column:1/-1">مرجع العملية<input id="walletDepositReference" maxlength="120" placeholder="مرجع الدفع"></label></div><p id="walletDepositQuote" class="muted">العمولة 1% تضاف فوق مبلغ الشحن.</p><button id="walletDepositSubmit" class="auth-actions-button">إرسال طلب الشحن</button></article>'+
      '<article class="data-card"><strong>طلب سحب المحفظة</strong><div class="auth-grid"><label>المبلغ الذي تريد استلامه<input id="walletWithdrawAmount" type="number" min="1000" step="1000" value="10000"></label><label>طريقة السحب<select id="walletWithdrawMethod"><option value="zaincash">زين كاش</option><option value="superqi">سوبر كي</option><option value="bank_transfer">تحويل مصرفي</option><option value="other">أخرى</option></select></label><label style="grid-column:1/-1">بيانات الاستلام<input id="walletWithdrawDestination" maxlength="120" placeholder="رقم المحفظة أو الحساب"></label></div><p id="walletWithdrawQuote" class="muted">المبلغ المطلوب + عمولة 1% = إجمالي الخصم.</p><button id="walletWithdrawSubmit" class="auth-actions-button">إرسال طلب السحب</button><p id="walletActionsMessage" class="muted" aria-live="polite"></p></article>';
      const updateQuotes = () => {
        const deposit = Number($("walletDepositAmount")?.value || 0), withdraw = Number($("walletWithdrawAmount")?.value || 0);
        if ($("walletDepositQuote")) $("walletDepositQuote").textContent = "عمولة الشحن 1%: "+new Intl.NumberFormat("ar-IQ").format(Math.round(deposit*0.01))+" د.ع · إجمالي الدفع: "+new Intl.NumberFormat("ar-IQ").format(deposit+Math.round(deposit*0.01))+" د.ع.";
        if ($("walletWithdrawQuote")) $("walletWithdrawQuote").textContent = "عمولة السحب 1%: "+new Intl.NumberFormat("ar-IQ").format(Math.round(withdraw*0.01))+" د.ع · إجمالي الخصم: "+new Intl.NumberFormat("ar-IQ").format(withdraw+Math.round(withdraw*0.01))+" د.ع · تستلم كامل المبلغ المطلوب.";
      };
      updateQuotes();
      root.oninput = event => { if (event.target.id==="walletDepositAmount" || event.target.id==="walletWithdrawAmount") updateQuotes(); };
      root.onclick = async event => {
        const message=$("walletActionsMessage");
        if (event.target.closest("#walletDepositSubmit")) {
          const button=event.target.closest("#walletDepositSubmit");button.disabled=true;
          try {
            const result=await window.KulshiFirebase.callable("requestWalletDeposit",{
              amountIQD:Number($("walletDepositAmount").value),method:$("walletDepositMethod").value,
              reference:$("walletDepositReference").value.trim(),requestId:(crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"dep"+Date.now())
            });
            message.textContent="طلب الشحن قيد المراجعة. عمولة: "+result.commissionIQD+" د.ع · إجمالي الدفع: "+result.totalDueIQD+" د.ع.";
          } catch(error) { message.textContent=error.message||"تعذر إرسال طلب الشحن."; }
          finally { button.disabled=false; }
        }
        if (event.target.closest("#walletWithdrawSubmit")) {
          const button=event.target.closest("#walletWithdrawSubmit");button.disabled=true;
          try {
            const result=await window.KulshiFirebase.callable("requestWalletWithdrawal",{
              amountIQD:Number($("walletWithdrawAmount").value),method:$("walletWithdrawMethod").value,
              destination:$("walletWithdrawDestination").value.trim(),requestId:(crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"wd"+Date.now())
            });
            const confirmation="طلب السحب قيد المراجعة. تستلم: "+result.payoutAmountIQD+" د.ع · العمولة: "+result.commissionIQD+" د.ع · إجمالي الخصم: "+result.totalDebitIQD+" د.ع.";
            await loadWallet();
            if ($("walletActionsMessage")) $("walletActionsMessage").textContent=confirmation;
          } catch(error) { message.textContent=error.message||"تعذر إرسال طلب السحب."; }
          finally { button.disabled=false; }
        }
      };
    } catch (error) { renderError("profileDataResults", error); }
  }
  async function loadAdmin() {
    const root = $("profileDataResults");
    root.innerHTML = '<div class="data-note">جارٍ التحقق من صلاحيات المدير وجلب بيانات الإدارة…</div>';
    try {
      const data = await window.KulshiData.getAdminSnapshot();
      root.innerHTML = '<article class="data-card"><strong>ملخص خدمات الإدارة المتصلة</strong><pre>'+escapeHtml(JSON.stringify(data,null,2))+'</pre></article>';
    } catch (error) { renderError("profileDataResults", error); }
  }
  document.addEventListener("click", event => {
    const pageButton = event.target.closest("[data-page]");
    const sectionButton = event.target.closest("[data-section]");
    if (pageButton) showPage(pageButton.dataset.page);
    if (sectionButton) openSection(sectionButton.dataset.section);
  });
  $("navBack")?.addEventListener("click", () => { const previous = pageStack.pop() || "home"; showPage(previous, false); });
  $("authLoginBtn")?.addEventListener("click", signIn);
  $("authRegisterBtn")?.addEventListener("click", register);
  $("authLogoutBtn")?.addEventListener("click", () => window.KulshiFirebase.auth.signOut().then(() => setStatus("تم تسجيل الخروج.")));
  $("sendPhoneCodeBtn")?.addEventListener("click", sendPhoneCode);
  $("verifyPhoneCodeBtn")?.addEventListener("click", verifyPhoneCode);
  $("loadWalletBtn")?.addEventListener("click", loadWallet);
  $("loadOrdersBtn")?.addEventListener("click", () => loadOrders("profileDataResults"));
  $("loadAdminBtn")?.addEventListener("click", loadAdmin);
  const search = $("globalSearch");
  search?.addEventListener("input", () => {
    const q = search.value.trim().toLocaleLowerCase("ar");
    document.querySelectorAll("#homeSections .section-tile").forEach(tile => { tile.hidden = q && !tile.textContent.toLocaleLowerCase("ar").includes(q); });
  });
  $("searchButton")?.addEventListener("click", () => { search?.focus(); window.scrollTo({top:0,behavior:"smooth"}); });
  $("menuButton")?.addEventListener("click", () => showPage("sections"));
  $("accountButton")?.addEventListener("click", () => showPage("profile"));
  window.KulshiV2 = {showPage, openSection, sectionNames:labels};
  window.KulshiFirebase?.ready.then(() => {
    window.KulshiFirebase.auth.onAuthStateChanged(user => { currentUser = user; renderSession(user); });
    setStatus("اتصال Firebase جاهز.");
  }).catch(error => setStatus(error.message || "تعذر الاتصال بمشروع Firebase الحالي."));
})();
