(function () {
  "use strict";

  const providers = [
    { id: "facebook", name: "Facebook", icon: "📘", url: "https://www.facebook.com/" },
    { id: "instagram", name: "Instagram", icon: "📸", url: "https://www.instagram.com/" },
    { id: "whatsapp", name: "WhatsApp", icon: "🟢", url: "https://web.whatsapp.com/" },
    { id: "tiktok", name: "TikTok", icon: "🎵", url: "https://www.tiktok.com/" },
    { id: "x", name: "X / Twitter", icon: "𝕏", url: "https://x.com/" },
    { id: "snapchat", name: "Snapchat", icon: "👻", url: "https://www.snapchat.com/" }
  ];

  const byId = (id) => document.getElementById(id);
  let activeUid = "";
  let busy = false;
  let linkedProviders = [];
  let selectedImage = null;
  const localDbName = "kulshi-private-social-local-v1";
  const localStoreName = "owner-posts";

  function currentAuth() {
    try { return typeof auth !== "undefined" ? auth : null; } catch (_) { return null; }
  }

  function currentDb() {
    try { return typeof db !== "undefined" ? db : null; } catch (_) { return null; }
  }

  function addStyles() {
    if (document.getElementById("kulshi-private-social-css")) return;
    const link = document.createElement("link");
    link.id = "kulshi-private-social-css";
    link.rel = "stylesheet";
    link.href = "./kulshi-private-social.css?v=20261231-1";
    document.head.appendChild(link);
  }

  function makeSection() {
    const profile = byId("profile");
    if (!profile || byId("kulshiPrivateSocial")) return;
    const section = document.createElement("section");
    section.id = "kulshiPrivateSocial";
    section.className = "panel kulshi-private-social";
    section.dir = "rtl";
    section.innerHTML =
      '<div class="kps-head"><div><h3>🔐 التواصل الاجتماعي الخاص</h3>' +
      '<p class="muted">مساحة شخصية لصاحب الحساب فقط. لا تظهر حساباتك أو منشوراتك للآخرين.</p></div>' +
      '<span class="kps-lock">خاص</span></div>' +
      '<div class="kps-security">🔒 تُقرأ البيانات من مسارات خاصة بمعرّف حسابك. لا تُحفظ كلمات المرور أو رموز الدخول في المتصفح.</div>' +
      '<div class="kps-title"><strong>حساباتي المرتبطة</strong><button type="button" class="secondary" id="kpsRefresh">تحديث</button></div>' +
      '<div id="kpsAccounts" class="kps-accounts"><div class="empty">جارٍ التحقق من الحسابات الخاصة…</div></div>' +
      '<div class="kps-title"><strong>مشاركة منشورات المتجر أو المكتب</strong></div>' +
      '<div class="kps-share-box">' +
      '<label for="kpsShareText">نص المنشور</label><textarea id="kpsShareText" rows="4" maxlength="5000" placeholder="اكتب وصف المنشور الذي تريد مشاركته…"></textarea>' +
      '<label for="kpsShareImage">صورة من جهازك (اختياري)</label><input id="kpsShareImage" type="file" accept="image/jpeg,image/png,image/webp">' +
      '<div id="kpsSharePreview" class="kps-share-preview">الصورة تبقى على هذا الجهاز ولا تُرفع إلى Firebase.</div>' +
      '<div class="kps-share-actions"><button type="button" class="secondary" id="kpsSaveDraft">حفظ المسودة على جهازي</button><button type="button" id="kpsShareNow">مشاركة المنشور</button></div>' +
      '<p class="muted">اختر الحسابات المرتبطة، راجع المحتوى، ثم أكّد بنفسك قبل الإرسال. النشر المباشر يتطلب تفعيل واجهة المنصة رسمياً.</p>' +
      '</div>' +
      '<div class="kps-title"><strong>منشوراتي الاجتماعية المحفوظة على هذا الجهاز</strong></div>' +
      '<div id="kpsPosts" class="kps-posts"><div class="empty">جارٍ تحميل المسودات المحلية…</div></div>' +
      '<p id="kpsState" class="muted" role="status" aria-live="polite"></p>' +
      '<div class="kps-note">الربط والنشر والتفاعل المباشر يتطلب تفويض OAuth وموافقات رسمية ومفاتيح خادمية لكل منصة. لن نعرض الحساب على أنه مربوط قبل نجاح التفويض الفعلي.</div>';
    const anchor = byId("alamFriendsPanel") || byId("logoutBtn") || byId("profileForm");
    if (anchor && anchor.parentNode === profile) profile.insertBefore(section, anchor);
    else profile.appendChild(section);
    byId("kpsRefresh").addEventListener("click", refresh);
    byId("kpsSaveDraft").addEventListener("click", saveDraft);
    byId("kpsShareNow").addEventListener("click", shareDraft);
    byId("kpsShareImage").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) { selectedImage = null; return; }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024) {
        event.target.value = "";
        selectedImage = null;
        setState("اختر صورة JPG أو PNG أو WEBP بحجم لا يتجاوز 12MB.", true);
        return;
      }
      selectedImage = file;
      byId("kpsSharePreview").textContent = "تم اختيار صورة محلية (" + Math.round(file.size / 1024) + "KB). لن تُرفع إلى Firebase عند حفظ المسودة.";
    });
  }

  function setState(message, isError) {
    const node = byId("kpsState");
    if (!node) return;
    node.textContent = message || "";
    node.classList.toggle("kps-error", !!isError);
  }

  function safeHttps(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" ? url.href : "";
    } catch (_) { return ""; }
  }

  function formatDate(value) {
    try {
      const date = value && typeof value.toDate === "function"
        ? value.toDate()
        : (typeof value === "number" ? new Date(value) : null);
      return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("ar-IQ") : "";
    } catch (_) { return ""; }
  }

  function renderAccounts(rows) {
    const host = byId("kpsAccounts");
    if (!host) return;
    host.replaceChildren();
    const linked = new Map(rows.map((row) => [String(row.provider || ""), row]));
    providers.forEach((provider) => {
      const account = linked.get(provider.id);
      const card = document.createElement("article");
      card.className = "kps-account";
      const top = document.createElement("div");
      top.className = "kps-account-top";
      const name = document.createElement("strong");
      name.textContent = provider.icon + " " + provider.name;
      const state = document.createElement("span");
      state.className = account && account.status === "connected" ? "kps-connected" : "kps-pending";
      state.textContent = account && account.status === "connected" ? "مربوط رسمياً" : "غير مربوط";
      top.append(name, state);
      card.appendChild(top);
      if (account && account.displayName) {
        const label = document.createElement("p");
        label.className = "muted";
        label.textContent = String(account.displayName).slice(0, 100);
        card.appendChild(label);
      }
      const open = document.createElement("button");
      open.type = "button";
      open.className = "secondary kps-open";
      open.textContent = "فتح المنصة";
      open.addEventListener("click", () => window.open(provider.url, "_blank", "noopener,noreferrer"));
      card.appendChild(open);
      const choose = document.createElement("label");
      choose.className = "kps-provider-choice";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = provider.id;
      checkbox.checked = !!(account && account.status === "connected");
      checkbox.disabled = !(account && account.status === "connected");
      choose.append(checkbox, document.createTextNode(" مشاركة"));
      card.appendChild(choose);
      host.appendChild(card);
    });
    linkedProviders = rows.filter((row) => row && row.status === "connected").map((row) => String(row.provider || "")).filter((id) => providers.some((p) => p.id === id));
  }

  function openLocalDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("التخزين المحلي غير مدعوم"));
      const request = indexedDB.open(localDbName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(localStoreName)) database.createObjectStore(localStoreName, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("تعذر فتح ذاكرة الجهاز"));
    });
  }

  async function localSave(record) {
    const database = await openLocalDb();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(localStoreName, "readwrite");
      tx.objectStore(localStoreName).put(record);
      tx.oncomplete = () => { database.close(); resolve(record); };
      tx.onerror = () => { database.close(); reject(tx.error || new Error("تعذر حفظ المسودة محلياً")); };
    });
  }

  async function localReadAll() {
    const database = await openLocalDb();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(localStoreName, "readonly");
      const request = tx.objectStore(localStoreName).getAll();
      request.onsuccess = () => { database.close(); resolve(request.result || []); };
      request.onerror = () => { database.close(); reject(request.error || new Error("تعذر قراءة المسودات")); };
    });
  }

  async function saveDraft() {
    const user = currentAuth() && currentAuth().currentUser;
    if (!user) return setState("سجّل الدخول أولاً.", true);
    const text = String(byId("kpsShareText")?.value || "").trim();
    if (!text && !selectedImage) return setState("أضف نصاً أو صورة قبل الحفظ.", true);
    try {
      const record = { id: user.uid + "-" + Date.now(), ownerUid: user.uid, text, image: selectedImage, updatedAt: Date.now() };
      await localSave(record);
      await refreshLocalPosts();
      setState("حُفظت المسودة في ذاكرة هذا الجهاز فقط، ولم تُرفع إلى Firebase.");
    } catch (error) { setState(error.message || "تعذر الحفظ المحلي.", true); }
  }

  async function refreshLocalPosts() {
    const user = currentAuth() && currentAuth().currentUser;
    const host = byId("kpsPosts");
    if (!host || !user) return;
    try {
      const rows = (await localReadAll()).filter((row) => row.ownerUid === user.uid).sort((a,b) => b.updatedAt-a.updatedAt);
      renderPosts(rows);
    } catch (error) {
      host.textContent = "تعذر الوصول إلى ذاكرة هذا الجهاز.";
    }
  }

  async function shareDraft() {
    const user = currentAuth() && currentAuth().currentUser;
    if (!user) return setState("سجّل الدخول أولاً.", true);
    const text = String(byId("kpsShareText")?.value || "").trim();
    if (!text && !selectedImage) return setState("أضف نصاً أو صورة قبل المشاركة.", true);
    const chosen = Array.from(document.querySelectorAll("#kpsAccounts input[type=checkbox]:checked")).map((input) => input.value);
    const targets = chosen.filter((id) => linkedProviders.includes(id));
    if (!targets.length) return setState("اربط حساباً واحداً على الأقل واختره للمشاركة.", true);
    const names = targets.map((id) => providers.find((p) => p.id === id)?.name || id).join("، ");
    const confirmation = window.confirm("سيتم تجهيز المنشور للمشاركة مع: " + names + ". هل تؤكد المتابعة؟ لن يتم الإرسال إلا عبر واجهة رسمية مفعّلة أو بعد اختيارك من نافذة المشاركة.");
    if (!confirmation) return;
    const publisher = window.kulshiSocialPublisher;
    if (publisher && typeof publisher.publish === "function") {
      try {
        setState("جارٍ إرسال طلب النشر إلى موصل المنصات المعتمد…");
        const result = await publisher.publish({ ownerUid: user.uid, text, image: selectedImage, providers: targets, requireConfirmation: true });
        if (result && result.success) setState("اكتملت المشاركة للمنصات التي أكدت نجاح النشر.");
        else setState("لم تؤكد المنصات اكتمال النشر. راجع حالة كل منصة.", true);
      } catch (error) { setState("تعذر النشر المباشر: " + (error.message || "خطأ غير معروف"), true); }
      return;
    }
    if (navigator.share) {
      try {
        const files = selectedImage && typeof File === "function" ? [new File([selectedImage], "kulshi-post-image", { type: selectedImage.type || "image/jpeg" })] : undefined;
        await navigator.share({ title: "منشور من كلشي يمك", text, files });
        setState("فُتحت نافذة المشاركة في جهازك. اختر المنصة وأكمل النشر بنفسك؛ لم يُنشر تلقائياً على كل الحسابات.");
      } catch (error) {
        if (error && error.name === "AbortError") setState("ألغيت المشاركة.");
        else setState("لم تتوفر المشاركة من الجهاز. لم يُرسل أي منشور.", true);
      }
    } else {
      setState("الربط المباشر لهذه المنصات غير مفعّل بعد. لم يُرسل أي منشور.", true);
    }
  }

  function renderPosts(rows) {
    const host = byId("kpsPosts");
    if (!host) return;
    host.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "لا توجد مسودات محفوظة محلياً على هذا الجهاز.";
      host.appendChild(empty);
      return;
    }
    rows.forEach((post) => {
      const card = document.createElement("article");
      card.className = "kps-post";
      const heading = document.createElement("div");
      heading.className = "kps-post-head";
      const provider = providers.find((item) => item.id === String(post.provider || ""));
      const source = document.createElement("strong");
      source.textContent = (provider ? provider.icon + " " + provider.name : "منشور اجتماعي");
      const date = document.createElement("small");
      date.textContent = formatDate(post.createdAt || post.updatedAt);
      heading.append(source, date);
      card.appendChild(heading);
      const body = document.createElement("p");
      body.textContent = String(post.text || post.caption || post.message || "منشور دون نص").slice(0, 5000);
      card.appendChild(body);
      if (post.image instanceof Blob) {
        const image = document.createElement("img");
        image.className = "kps-local-image";
        image.alt = "صورة محفوظة محلياً";
        image.src = URL.createObjectURL(post.image);
        card.appendChild(image);
      }
      const url = safeHttps(post.permalink);
      if (url) {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "فتح المنشور الأصلي";
        card.appendChild(link);
      }
      if (post.id) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "secondary";
        remove.textContent = "حذف المسودة من جهازي";
        remove.addEventListener("click", async () => {
          const database = await openLocalDb();
          const tx = database.transaction(localStoreName, "readwrite");
          tx.objectStore(localStoreName).delete(post.id);
          tx.oncomplete = () => { database.close(); refreshLocalPosts(); };
        });
        card.appendChild(remove);
      }
      host.appendChild(card);
    });
  }

  async function refresh() {
    const userAuth = currentAuth();
    const database = currentDb();
    const user = userAuth && userAuth.currentUser;
    if (!user) {
      activeUid = "";
      renderAccounts([]);
      renderPosts([]);
      setState("سجّل الدخول لعرض مساحتك الخاصة.", true);
      return;
    }
    if (!database) {
      activeUid = user.uid;
      renderAccounts([]);
      await refreshLocalPosts();
      setState("تعذر الاتصال بخدمة الحسابات؛ مسوداتك المحلية ما زالت محفوظة على هذا الجهاز.", true);
      return;
    }
    if (busy) return;
    busy = true;
    activeUid = user.uid;
    setState("جارٍ تحميل بيانات حسابك الخاصة…");
    try {
      const root = database.collection("privateSocialAccounts").doc(user.uid);
      const accounts = await root.collection("accounts").limit(30).get();
      if (!currentAuth() || !currentAuth().currentUser || currentAuth().currentUser.uid !== activeUid) return;
      renderAccounts(accounts.docs.map((doc) => doc.data()));
      await refreshLocalPosts();
      setState("الحسابات مرتبطة بحسابك. منشوراتك وصورك المحفوظة هنا تبقى في ذاكرة جهازك ولا تُرفع إلى Firebase.");
    } catch (error) {
      renderAccounts([]);
      await refreshLocalPosts();
      setState("تعذر تحديث بيانات الحسابات. بقيت مسوداتك المحلية محفوظة على هذا الجهاز.", true);
      console.warn("Private social hub load failed:", error);
    } finally {
      busy = false;
    }
  }

  function addAboutText() {
    const page = byId("bashaAboutPage");
    if (!page || byId("kpsAboutText")) return;
    const section = document.createElement("section");
    section.id = "kpsAboutText";
    section.className = "panel kps-about";
    section.innerHTML =
      "<h3>التواصل الاجتماعي</h3>" +
      "<p>يوفر كلشي يمك مساحة خاصة لصاحب الحساب لإدارة حساباته الاجتماعية ومشاركة منشوراته بعد اختياره للمنصات وتأكيده قبل الإرسال، مع إتاحة النشر والتفاعل والرسائل بحسب واجهات الربط الرسمية وسياسات كل منصة.</p>" +
      "<p><strong>الخصوصية والتخزين:</strong> الحسابات المرتبطة وبيانات التفويض فقط تُدار بصلاحيات خاصة. نصوص منشوراتك وصورك ومسوداتك تحفظ محلياً في ذاكرة جهازك ولا تُرفع إلى Firebase أو مخزن مركزي تابع للتطبيق. لا تتم مشاركة أي محتوى دون تأكيدك.</p>" +
      "<p class='muted'>تختلف إمكانات Facebook وInstagram وWhatsApp وTikTok وX وSnapchat. لا تُفعّل أي ميزة قبل اكتمال التفويض الرسمي ومراجعة صلاحيات المنصة.</p>";
    page.appendChild(section);
  }

  function boot() {
    addStyles();
    makeSection();
    addAboutText();
  }

  const observer = new MutationObserver(() => {
    if (!byId("kulshiPrivateSocial")) makeSection();
    addAboutText();
  });
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  const userAuth = currentAuth();
  if (userAuth && typeof userAuth.onAuthStateChanged === "function") {
    userAuth.onAuthStateChanged((user) => {
      activeUid = user ? user.uid : "";
      if (user) refresh();
      else {
        renderAccounts([]);
        renderPosts([]);
        setState("سجّل الدخول لعرض مساحتك الخاصة.", true);
      }
    });
  }
  const originalShowPage = window.showPage;
  if (typeof originalShowPage === "function") {
    window.showPage = function (id) {
      const result = originalShowPage.apply(this, arguments);
      if (id === "profile") setTimeout(refresh, 0);
      return result;
    };
  }
})();