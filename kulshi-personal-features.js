/* KULSHI personal features: per-user section order, subscription badge, AI assistant shell. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const getAuth = () => (typeof auth !== "undefined" ? auth : window.auth);
  const getDb = () => (typeof db !== "undefined" ? db : window.db);
  const DEFAULT_KEYS = ["doctors", "traders", "offices", "jobs", "transport", "market", "assistant"];
  let currentUid = null;
  let sectionCards = [];
  let dragKey = null;
  let reorderMode = false;
  let assistantBusy = false;
  const labels = {
    doctors: "قسم الأطباء", traders: "قسم التجار", offices: "قسم المكاتب والمحال",
    jobs: "قسم العمل", transport: "قسم التكسي والنقل", market: "المتجر المختلط",
    assistant: "المساعد الذكي"
  };

  function toast(message) {
    let node = $("kulshiPersonalToast");
    if (!node) {
      node = document.createElement("div");
      node.id = "kulshiPersonalToast";
      node.setAttribute("role", "status");
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add("show");
    window.setTimeout(() => node.classList.remove("show"), 2800);
  }

  function dbReady() {
    return !!getDb() && !!getAuth();
  }

  function ensureAssistantPage() {
    if ($("kulshiAiAssistantPage")) return;
    const app = $("appView");
    if (!app) return;
    const page = document.createElement("section");
    page.id = "kulshiAiAssistantPage";
    page.className = "page";
    page.dir = "rtl";
    page.innerHTML =
      '<div class="store-head"><h2>✨ المساعد الذكي</h2><p>اسأل بالصوت أو الكتابة، واطلب أفكاراً وتصاميم وإعلانات.</p></div>' +
      '<div class="kulshi-ai-panel">' +
      '<div class="kulshi-ai-modes"><button type="button" class="active" data-ai-mode="chat">💬 استفسار ومحادثة</button><button type="button" data-ai-mode="design">🎨 تصميم وإبداع</button></div>' +
      '<div class="kulshi-ai-intro">المساعد متاح لجميع المستخدمين. محادثاتك خاصة بحسابك.</div>' +
      '<div id="kulshiAiMessages" class="kulshi-ai-messages"><div class="kulshi-ai-empty">اكتب سؤالك أو اضغط الميكروفون لبدء الإملاء الصوتي.</div></div>' +
      '<form id="kulshiAiForm" class="kulshi-ai-form"><textarea id="kulshiAiPrompt" rows="3" maxlength="3000" placeholder="اكتب سؤالك أو صف التصميم الذي تريده…"></textarea>' +
      '<div class="kulshi-ai-actions"><button type="button" id="kulshiAiMic" class="secondary">🎙️ تحدث</button><button type="submit" id="kulshiAiSend" class="primary">إرسال</button></div></form>' +
      '<p id="kulshiAiStatus" class="kulshi-ai-status" aria-live="polite">التحدث الصوتي يعتمد على دعم المتصفح والميكروفون.</p>' +
      '</div>';
    app.appendChild(page);
    page.querySelectorAll("[data-ai-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        page.querySelectorAll("[data-ai-mode]").forEach((b) => b.classList.toggle("active", b === button));
        $("kulshiAiPrompt").placeholder = button.dataset.aiMode === "design"
          ? "صف التصميم المطلوب: شعار، إعلان، بطاقة، أو منشور…"
          : "اكتب سؤالك أو استفسارك…";
      });
    });
    $("kulshiAiMic").addEventListener("click", startDictation);
    $("kulshiAiForm").addEventListener("submit", sendAssistantPrompt);
  }

  function startDictation() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      $("kulshiAiStatus").textContent = "الإملاء الصوتي غير مدعوم في هذا المتصفح. يمكنك الكتابة بدلاً منه.";
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "ar-IQ";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    $("kulshiAiStatus").textContent = "استمع إليك الآن… تحدث بوضوح.";
    recognition.onresult = (event) => {
      $("kulshiAiPrompt").value = (event.results[0][0].transcript || "").trim();
      $("kulshiAiStatus").textContent = "تم تحويل كلامك إلى نص. يمكنك مراجعته ثم إرساله.";
    };
    recognition.onerror = () => { $("kulshiAiStatus").textContent = "تعذر استخدام الميكروفون. تحقق من إذن الوصول."; };
    recognition.onend = () => {};
    try { recognition.start(); } catch (error) {
      $("kulshiAiStatus").textContent = "تعذر بدء التسجيل الصوتي. حاول مرة أخرى.";
    }
  }

  async function sendAssistantPrompt(event) {
    event.preventDefault();
    if (assistantBusy) return;
    const user = getAuth() && getAuth().currentUser;
    if (!user) {
      $("kulshiAiStatus").textContent = "سجّل الدخول لاستخدام المساعد.";
      return;
    }
    const prompt = ($("kulshiAiPrompt").value || "").trim();
    if (!prompt) {
      $("kulshiAiStatus").textContent = "اكتب سؤالك أو وصف التصميم أولاً.";
      return;
    }
    const modeButton = document.querySelector("[data-ai-mode].active");
    const mode = modeButton ? modeButton.dataset.aiMode : "chat";
    const messages = $("kulshiAiMessages");
    const item = document.createElement("div");
    item.className = "kulshi-ai-user-message";
    item.textContent = prompt;
    messages.appendChild(item);
    $("kulshiAiPrompt").value = "";
    assistantBusy = true;
    $("kulshiAiSend").disabled = true;
    $("kulshiAiStatus").textContent = "جارٍ الاتصال بخدمة المساعد…";
    try {
      if (!window.firebase || !window.firebase.functions) throw new Error("AI_SERVICE_NOT_CONFIGURED");
      const callable = window.firebase.functions().httpsCallable("aiAssistant");
      const result = await callable({ prompt, mode, locale: "ar-IQ" });
      const answer = result && result.data && result.data.answer;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("EMPTY_AI_RESPONSE");
      const response = document.createElement("div");
      response.className = "kulshi-ai-answer";
      response.textContent = answer;
      messages.appendChild(response);
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        const utterance = new SpeechSynthesisUtterance(answer);
        utterance.lang = "ar";
        window.speechSynthesis.speak(utterance);
      }
      $("kulshiAiStatus").textContent = "وصل رد المساعد.";
    } catch (error) {
      console.warn("KULSHI AI assistant:", error);
      const response = document.createElement("div");
      response.className = "kulshi-ai-answer";
      response.textContent = "واجهة المساعد جاهزة، لكن خدمة الذكاء الاصطناعي لم تُفعّل على الخادم بعد. يلزم ربط مزوّد ذكاء اصطناعي بمفتاح سري محفوظ على الخادم، ثم نشر وظيفة المساعد. لن نضع أي مفتاح سري داخل التطبيق.";
      messages.appendChild(response);
      $("kulshiAiStatus").textContent = "خدمة الإجابات والتصميم قيد الربط الآمن.";
    } finally {
      assistantBusy = false;
      $("kulshiAiSend").disabled = false;
      messages.scrollTop = messages.scrollHeight;
    }
  }

  function addAssistantCard(grid) {
    if (!grid || grid.querySelector('[data-section-key="assistant"]')) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "main-section-card";
    button.dataset.sectionKey = "assistant";
    button.innerHTML = '<span>✨</span><strong>المساعد الذكي</strong><small>محادثة صوتية واستفسارات وأفكار وتصاميم</small>';
    button.addEventListener("click", () => window.showPage && window.showPage("kulshiAiAssistantPage"));
    grid.appendChild(button);
  }

  function installReorderControls() {
    const page = $("mainSectionsPage");
    const grid = page && page.querySelector(".main-sections-grid");
    if (!grid) return;
    sectionCards = Array.from(grid.querySelectorAll(".main-section-card"));
    const keys = ["doctors", "traders", "offices", "jobs", "transport", "market"];
    sectionCards.forEach((card, index) => {
      if (!card.dataset.sectionKey) card.dataset.sectionKey = keys[index] || ("section" + index);
    });
    addAssistantCard(grid);
    sectionCards = Array.from(grid.querySelectorAll(".main-section-card"));
    let controls = $("kulshiSectionOrderControls");
    if (!controls) {
      controls = document.createElement("div");
      controls.id = "kulshiSectionOrderControls";
      controls.className = "kulshi-order-controls";
      controls.innerHTML = '<button type="button" id="kulshiToggleReorder" class="secondary">↕️ ترتيب أقسامي</button><label for="kulshiOrderSelect">القسم:</label><select id="kulshiOrderSelect"><option value="doctors">قسم الأطباء</option><option value="traders">قسم التجار</option><option value="offices">قسم المكاتب والمحال</option><option value="jobs">قسم العمل</option><option value="transport">قسم التكسي والنقل</option><option value="market">المتجر المختلط</option><option value="assistant">المساعد الذكي</option></select><button type="button" data-move-selected="-1" class="secondary">↑ للأعلى</button><button type="button" data-move-selected="1" class="secondary">↓ للأسفل</button><button type="button" id="kulshiResetOrder" class="secondary">استعادة الترتيب الأصلي</button><span id="kulshiOrderHint">ترتيب الأقسام خاص بحسابك فقط.</span>';
      page.querySelector(".section-head").insertAdjacentElement("afterend", controls);
      $("kulshiToggleReorder").addEventListener("click", toggleReorder);
      $("kulshiResetOrder").addEventListener("click", resetOrder);
      grid.addEventListener("dragstart", onDragStart);
      grid.addEventListener("dragover", onDragOver);
      grid.addEventListener("drop", onDrop);
      grid.addEventListener("dragend", onDragEnd);
      controls.querySelectorAll("[data-move-selected]").forEach((button) => button.addEventListener("click", moveSelected));
    }
    applyOrder(DEFAULT_KEYS);
  }

  function toggleReorder() {
    reorderMode = !reorderMode;
    const grid = document.querySelector("#mainSectionsPage .main-sections-grid");
    if (!grid) return;
    grid.querySelectorAll(".main-section-card").forEach((card) => {
      card.draggable = reorderMode;
      card.classList.toggle("kulshi-draggable", reorderMode);
    });
    $("kulshiToggleReorder").textContent = reorderMode ? "✓ إنهاء الترتيب" : "↕️ ترتيب أقسامي";
    $("kulshiOrderHint").textContent = reorderMode ? "اسحب القسم أو استخدم السهمين لتغيير مكانه." : "تم حفظ ترتيب أقسامك في حسابك.";
  }

  async function moveSelected(event) {
    if (!reorderMode) return;
    const select = $("kulshiOrderSelect");
    const grid = document.querySelector("#mainSectionsPage .main-sections-grid");
    const card = grid && grid.querySelector('[data-section-key="' + select.value + '"]');
    if (!card) return;
    const direction = Number(event.currentTarget.dataset.moveSelected);
    const sibling = direction < 0 ? card.previousElementSibling : card.nextElementSibling;
    if (!sibling) return;
    if (direction < 0) grid.insertBefore(card, sibling);
    else grid.insertBefore(sibling, card);
    await saveOrder();
  }

  function onDragStart(event) {
    if (!reorderMode) { event.preventDefault(); return; }
    const card = event.target.closest(".main-section-card");
    if (!card) return;
    dragKey = card.dataset.sectionKey;
    card.classList.add("kulshi-dragging");
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  }
  function onDragOver(event) {
    if (!reorderMode || !dragKey) return;
    event.preventDefault();
    const target = event.target.closest(".main-section-card");
    if (!target || target.dataset.sectionKey === dragKey) return;
    const grid = target.parentElement;
    const rect = target.getBoundingClientRect();
    const after = (event.clientY - rect.top) > rect.height / 2;
    grid.insertBefore(document.querySelector('[data-section-key="' + dragKey + '"]'), after ? target.nextSibling : target);
  }
  async function onDrop(event) {
    if (!reorderMode || !dragKey) return;
    event.preventDefault();
    dragKey = null;
    await saveOrder();
  }
  function onDragEnd() {
    document.querySelectorAll(".kulshi-dragging").forEach((card) => card.classList.remove("kulshi-dragging"));
    dragKey = null;
  }
  function applyOrder(order) {
    const grid = document.querySelector("#mainSectionsPage .main-sections-grid");
    if (!grid) return;
    const cards = new Map(Array.from(grid.querySelectorAll(".main-section-card")).map((card) => [card.dataset.sectionKey, card]));
    const sequence = (Array.isArray(order) ? order : []).filter((key) => cards.has(key));
    DEFAULT_KEYS.forEach((key) => { if (cards.has(key) && !sequence.includes(key)) sequence.push(key); });
    sequence.forEach((key) => grid.appendChild(cards.get(key)));
  }
  async function saveOrder() {
    const user = getAuth() && getAuth().currentUser;
    if (!user || !getDb()) {
      toast("سجّل الدخول لحفظ ترتيب أقسامك.");
      return;
    }
    const grid = document.querySelector("#mainSectionsPage .main-sections-grid");
    const order = Array.from(grid.querySelectorAll(".main-section-card")).map((card) => card.dataset.sectionKey);
    try {
      await getDb().collection("users").doc(user.uid).set({
        sectionOrder: order,
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      toast("تم حفظ ترتيب الأقسام في حسابك فقط.");
    } catch (error) {
      console.error("Save personal section order:", error);
      toast("تعذر حفظ الترتيب. تحقق من نشر قواعد قاعدة البيانات.");
    }
  }
  async function loadOrder(user) {
    if (!user || !getDb()) { applyOrder(DEFAULT_KEYS); return; }
    try {
      const snapshot = await getDb().collection("users").doc(user.uid).get();
      const profile = snapshot.exists ? snapshot.data() : {};
      applyOrder(Array.isArray(profile.sectionOrder) ? profile.sectionOrder : DEFAULT_KEYS);
    } catch (error) {
      console.warn("Load personal section order:", error);
      applyOrder(DEFAULT_KEYS);
    }
  }
  async function resetOrder() {
    applyOrder(DEFAULT_KEYS);
    await saveOrder();
    toast("استعدت الترتيب الأصلي لأقسام حسابك.");
  }

  async function updateSubscriberBadge(user) {
    const name = $("profileName");
    if (!name) return;
    let badge = $("kulshiSubscriberBadge");
    if (!badge) {
      badge = document.createElement("span");
      badge.id = "kulshiSubscriberBadge";
      badge.className = "kulshi-subscriber-badge";
      badge.textContent = "★ مشترك";
      name.insertAdjacentElement("afterend", badge);
    }
    badge.hidden = true;
    if (!user || !getDb()) return;
    try {
      const snapshot = await getDb().collection("subscriptions").doc(user.uid).get();
      if (!snapshot.exists) return;
      const data = snapshot.data() || {};
      const now = Date.now();
      const expiry = data.expiresAt && typeof data.expiresAt.toMillis === "function" ? data.expiresAt.toMillis() : 0;
      const trialExpiry = data.trialEndsAt && typeof data.trialEndsAt.toMillis === "function" ? data.trialEndsAt.toMillis() : 0;
      const active = (data.status === "active" && (!expiry || expiry > now)) ||
        (data.status === "trial" && (!trialExpiry || trialExpiry > now));
      badge.hidden = !active;
      badge.title = active ? "اشتراك فعال" : "لا يوجد اشتراك فعال";
    } catch (error) {
      console.warn("Subscriber badge:", error);
    }
  }

  function onAuth(user) {
    currentUid = user ? user.uid : null;
    loadOrder(user);
    updateSubscriberBadge(user);
    if (!user) {
      applyOrder(DEFAULT_KEYS);
      const badge = $("kulshiSubscriberBadge");
      if (badge) badge.hidden = true;
    }
  }

  function addAssistantMenuEntry() {
    const nav = document.querySelector("#bashaDrawer nav");
    if (!nav || nav.querySelector("[data-kulshi-ai-open]")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.kulshiAiOpen = "1";
    button.textContent = "✨ المساعد الذكي";
    button.addEventListener("click", () => {
      const drawer = $("bashaDrawer");
      if (drawer) drawer.classList.remove("open");
      const backdrop = $("bashaDrawerBackdrop");
      if (backdrop) backdrop.classList.remove("open");
      if (window.showPage) window.showPage("kulshiAiAssistantPage");
    });
    nav.appendChild(button);
  }

  function install() {
    ensureAssistantPage();
    installReorderControls();
    addAssistantMenuEntry();
    if (dbReady() && !window.__kulshiPersonalFeaturesAuthBound) {
      window.__kulshiPersonalFeaturesAuthBound = true;
      getAuth().onAuthStateChanged(onAuth);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, { once: true });
  else install();
  window.addEventListener("load", install);
  window.addEventListener("pageshow", install);
  window.setTimeout(install, 700);
})();
