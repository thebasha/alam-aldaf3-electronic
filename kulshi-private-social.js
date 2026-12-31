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
      '<div class="kps-title"><strong>منشوراتي الاجتماعية الخاصة</strong></div>' +
      '<div id="kpsPosts" class="kps-posts"><div class="empty">جارٍ تحميل المنشورات الخاصة…</div></div>' +
      '<p id="kpsState" class="muted" role="status" aria-live="polite"></p>' +
      '<div class="kps-note">الربط والنشر والتفاعل المباشر يتطلب تفويض OAuth وموافقات رسمية ومفاتيح خادمية لكل منصة. لن نعرض الحساب على أنه مربوط قبل نجاح التفويض الفعلي.</div>';
    const anchor = byId("alamFriendsPanel") || byId("logoutBtn") || byId("profileForm");
    if (anchor && anchor.parentNode === profile) profile.insertBefore(section, anchor);
    else profile.appendChild(section);
    byId("kpsRefresh").addEventListener("click", refresh);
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
      host.appendChild(card);
    });
  }

  function renderPosts(rows) {
    const host = byId("kpsPosts");
    if (!host) return;
    host.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "لا توجد منشورات اجتماعية خاصة مستوردة لهذا الحساب حالياً.";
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
      date.textContent = formatDate(post.createdAt);
      heading.append(source, date);
      card.appendChild(heading);
      const body = document.createElement("p");
      body.textContent = String(post.text || post.caption || post.message || "منشور دون نص").slice(0, 5000);
      card.appendChild(body);
      const url = safeHttps(post.permalink);
      if (url) {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "فتح المنشور الأصلي";
        card.appendChild(link);
      }
      host.appendChild(card);
    });
  }

  async function refresh() {
    const userAuth = currentAuth();
    const database = currentDb();
    const user = userAuth && userAuth.currentUser;
    if (!user || !database) {
      activeUid = "";
      renderAccounts([]);
      renderPosts([]);
      setState("سجّل الدخول لعرض مساحتك الخاصة.", true);
      return;
    }
    if (busy) return;
    busy = true;
    activeUid = user.uid;
    setState("جارٍ تحميل بيانات حسابك الخاصة…");
    try {
      const root = database.collection("privateSocialAccounts").doc(user.uid);
      const feed = database.collection("privateSocialPosts").doc(user.uid);
      const results = await Promise.all([
        root.collection("accounts").limit(30).get(),
        feed.collection("posts").orderBy("createdAt", "desc").limit(30).get()
      ]);
      if (!currentAuth() || !currentAuth().currentUser || currentAuth().currentUser.uid !== activeUid) return;
      renderAccounts(results[0].docs.map((doc) => doc.data()));
      renderPosts(results[1].docs.map((doc) => doc.data()));
      setState("تم تحميل المساحة الخاصة بهذا الحساب. لا يمكن للحسابات الأخرى قراءة هذه البيانات.");
    } catch (error) {
      renderAccounts([]);
      renderPosts([]);
      setState("تعذر تحميل المحتوى الخاص. تحقق من اتصالك وصلاحيات الحساب.", true);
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
      "<p>يوفر كلشي يمك مساحة خاصة لصاحب الحساب لإدارة حساباته الاجتماعية وعرض المحتوى المرتبط بها في مكان واحد، مع إتاحة النشر والتفاعل والرسائل بحسب واجهات الربط الرسمية وسياسات كل منصة.</p>" +
      "<p><strong>الخصوصية:</strong> الحسابات المرتبطة والمنشورات المستوردة والرسائل الخاصة لا تظهر للآخرين. الوصول إليها مقصور على صاحب الحساب، وتُفرض الحماية في قواعد قاعدة البيانات والتخزين، وليس بإخفاء العناصر من الواجهة فقط.</p>" +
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