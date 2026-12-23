/* KULSHI personal features: subscription badge and AI assistant shell. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const getAuth = () => (typeof auth !== "undefined" ? auth : window.auth);
  const getDb = () => (typeof db !== "undefined" ? db : window.db);
  let assistantBusy = false;
  let assistantHistoryUid = null;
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

  function appendAssistantMessage(role, text) {
    const node = document.createElement("div");
    node.className = role === "assistant" ? "kulshi-ai-answer" : "kulshi-ai-user-message";
    node.textContent = text;
    $("kulshiAiMessages").appendChild(node);
    return node;
  }

  async function loadAssistantHistory() {
    const user = getAuth() && getAuth().currentUser;
    if (!user || !window.firebase || !window.firebase.functions || assistantHistoryUid === user.uid) return;
    const messages = $("kulshiAiMessages");
    messages.innerHTML = "";
    try {
      const result = await window.firebase.functions().httpsCallable("aiGetHistory")({});
      const history = result && result.data && Array.isArray(result.data.messages) ? result.data.messages : [];
      if (!history.length) {
        const empty = document.createElement("div");
        empty.className = "kulshi-ai-empty";
        empty.textContent = "اكتب سؤالك أو اضغط الميكروفون لبدء الإملاء الصوتي.";
        messages.appendChild(empty);
      } else {
        history.forEach((item) => appendAssistantMessage(item.role, item.text || ""));
      }
      assistantHistoryUid = user.uid;
    } catch (error) {
      console.warn("Load private AI history:", error);
      $("kulshiAiStatus").textContent = "تعذر تحميل المحادثات السابقة. يمكنك بدء محادثة جديدة.";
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
    if (messages.querySelector(".kulshi-ai-empty")) messages.innerHTML = "";
    appendAssistantMessage("user", prompt);
    $("kulshiAiPrompt").value = "";
    assistantBusy = true;
    $("kulshiAiSend").disabled = true;
    $("kulshiAiStatus").textContent = mode === "design" ? "جارٍ إنشاء التصميم…" : "جارٍ إعداد إجابة المساعد…";
    try {
      if (!window.firebase || !window.firebase.functions) throw new Error("خدمات الذكاء الاصطناعي غير مهيأة.");
      if (mode === "design") {
        const result = await window.firebase.functions().httpsCallable("aiGenerateImage")({ prompt });
        const imageDataUrl = result && result.data && result.data.imageDataUrl;
        if (typeof imageDataUrl !== "string" || !imageDataUrl.startsWith("data:image/")) throw new Error("لم تصل صورة صالحة من خدمة التصميم.");
        const wrap = document.createElement("div");
        wrap.className = "kulshi-ai-answer kulshi-ai-image-result";
        const img = document.createElement("img");
        img.src = imageDataUrl;
        img.alt = "تصميم مولّد بواسطة المساعد الذكي";
        img.loading = "lazy";
        const download = document.createElement("a");
        download.href = imageDataUrl;
        download.download = "kulshi-ai-design.png";
        download.textContent = "⬇️ حفظ التصميم";
        wrap.appendChild(img);
        wrap.appendChild(download);
        messages.appendChild(wrap);
        $("kulshiAiStatus").textContent = "اكتمل التصميم. يمكنك حفظ الصورة على جهازك.";
      } else {
        const result = await window.firebase.functions().httpsCallable("aiAssistant")({ prompt, mode, locale: "ar-IQ" });
        const answer = result && result.data && result.data.answer;
        if (typeof answer !== "string" || !answer.trim()) throw new Error("لم يصل رد من المساعد.");
        appendAssistantMessage("assistant", answer);
        if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
          const utterance = new SpeechSynthesisUtterance(answer);
          utterance.lang = "ar";
          window.speechSynthesis.speak(utterance);
        }
        $("kulshiAiStatus").textContent = "وصل رد المساعد.";
      }
    } catch (error) {
      console.warn("KULSHI AI assistant:", error);
      appendAssistantMessage("assistant", error && error.message ? error.message : "تعذر الاتصال بخدمة الذكاء الاصطناعي. تحقق من تفعيل الخدمة ومفتاحها على الخادم.");
      $("kulshiAiStatus").textContent = "تعذر إكمال الطلب حالياً.";
    } finally {
      assistantBusy = false;
      $("kulshiAiSend").disabled = false;
      messages.scrollTop = messages.scrollHeight;
    }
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
    if (!user || assistantHistoryUid !== user.uid) {
      assistantHistoryUid = null;
      const messages = $("kulshiAiMessages");
      if (messages) messages.innerHTML = '<div class="kulshi-ai-empty">محادثات كل حساب خاصة به.</div>';
    }
    updateSubscriberBadge(user);
    if (!user) {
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
      loadAssistantHistory();
    });
    nav.appendChild(button);
  }

  function install() {
    ensureAssistantPage();
    /* Home categories now own long-press reordering; do not inject a second hidden reorder UI. */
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


/* Load the single authoritative home-layout layer after legacy inline styles. */
(function installCanonicalKulshiStyles(){
  "use strict";
  function load(){
    if(!document.head || document.querySelector('link[data-kulshi-canonical-ui="1"]')) return;
    const link=document.createElement("link");
    link.rel="stylesheet";
    link.href=new URL("./kulshi-canonical-ui.css?v=20261221-1",document.baseURI).href;
    link.dataset.kulshiCanonicalUi="1";
    link.addEventListener("error",()=>console.error("Kulshi canonical UI stylesheet failed to load."),{once:true});
    document.head.appendChild(link);
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",load,{once:true});
  else load();
  window.addEventListener("pageshow",load);
})();
