(function () {
  "use strict";
  if (window.KulshiFeedback) return;

  const STORAGE_KEY = "kulshi_feedback_enabled_v1";
  const SUCCESS_RE = /(تم\s*(النشر|نشر|الإرسال|الارسال|الإضافة|الاضافة|الحفظ|الشراء|البيع|إرسال|ارسال|إضافة|اضافة|حفظ|التسجيل|تسجيل|إنشاء|انشاء|الإعجاب|اعجاب|قبول|استلام|تأكيد|تاكيد|العملية|الطلب)|تمت\s*(إضافة|اضافة|نشر|إرسال|ارسال|حفظ|إنشاء|انشاء|تسجيل|إعجاب|اعجاب|قبول|استلام|تأكيد|تاكيد)|نجح|بنجاح|published|sent successfully|saved successfully|successfully)/i;
  const LABELS = {
    publish: /نشر|منشور|publish|post/i,
    taxi: /تكسي|تاكسي|توصيل|نقل|ride|taxi|delivery/i,
    message: /رسالة|محادث|message|send|إرسال/i,
    comment: /تعليق|comment|رد|reply/i,
    like: /إعجاب|اعجب|like|❤️|👍/i,
    account: /تسجيل|حساب|عضو|signup|register/i,
    trade: /شراء|بيع|طلب|سلة|شراء|checkout|order|buy|sell/i,
    admin: /إشعار|تنبيه|إدارة|مدير|notification|alert/i
  };
  let enabled = true;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "0") enabled = false;
    if (saved === "1") enabled = true;
  } catch (_) {}

  let audio = null;
  let unlocked = false;
  let pending = null;
  let pendingTimer = null;
  let button = null;
  let toastNode = null;
  const seenNotifications = new WeakSet();

  function getAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audio) audio = new Ctx();
    return audio;
  }

  function unlockAudio() {
    const ctx = getAudio();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(function () {});
    unlocked = true;
  }

  function tone(frequency, start, duration, type, volume) {
    const ctx = getAudio();
    if (!ctx || !enabled || !unlocked || ctx.state !== "running") return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type || "sine";
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + start);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(volume || 0.055, ctx.currentTime + start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(ctx.currentTime + start);
    oscillator.stop(ctx.currentTime + start + duration + 0.03);
  }

  const melodies = {
    publish: [[660, 0], [880, 0.11]],
    taxi: [[523, 0], [659, 0.10], [784, 0.20]],
    message: [[740, 0], [988, 0.12]],
    comment: [[587, 0], [740, 0.10]],
    like: [[880, 0]],
    account: [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36]],
    trade: [[659, 0], [784, 0.12], [988, 0.24]],
    admin: [[784, 0], [784, 0.16], [1046, 0.32]],
    success: [[784, 0], [1046, 0.13]]
  };

  function play(kind) {
    if (!enabled) return;
    const notes = melodies[kind] || melodies.success;
    notes.forEach(function (note) { tone(note[0], note[1], 0.13, "sine", 0.045); });
    if (navigator.vibrate) {
      const patterns = { taxi: [35, 25, 35], admin: [45, 35, 45], like: [18], success: [25] };
      try { navigator.vibrate(patterns[kind] || patterns.success); } catch (_) {}
    }
  }

  function classify(value) {
    const text = String(value || "").slice(0, 500);
    for (const key of ["taxi", "publish", "comment", "message", "like", "account", "trade", "admin"]) {
      if (LABELS[key].test(text)) return key;
    }
    return null;
  }

  function describeAction(target) {
    if (!target) return "";
    const form = target.closest && target.closest("form");
    const bits = [
      target.innerText, target.textContent, target.getAttribute && target.getAttribute("aria-label"),
      target.getAttribute && target.getAttribute("title"), target.id, target.className,
      target.getAttribute && target.getAttribute("data-action"),
      form && form.innerText, form && form.id
    ];
    return bits.filter(Boolean).join(" ").slice(0, 1200);
  }

  function setPending(kind) {
    if (!kind) return;
    pending = { kind: kind, at: Date.now() };
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(function () { pending = null; }, 25000);
  }

  function notifySuccess(kind) {
    const selected = kind || (pending && pending.kind) || "success";
    if (pendingTimer) clearTimeout(pendingTimer);
    pending = null;
    play(selected);
    showMark(selected);
  }

  function showMark(kind) {
    if (!enabled) return;
    if (!toastNode) {
      toastNode = document.createElement("div");
      toastNode.id = "kulshiFeedbackMark";
      toastNode.setAttribute("aria-hidden", "true");
      toastNode.style.cssText = "position:fixed;z-index:99999;left:14px;bottom:calc(66px + env(safe-area-inset-bottom));width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:#102b49;color:#f4c76a;border:1px solid #e7b85b;box-shadow:0 4px 16px #0003;font-size:19px;opacity:0;transform:scale(.8);transition:opacity .16s,transform .16s;pointer-events:none";
      document.body.appendChild(toastNode);
    }
    const icons = { publish: "📣", taxi: "🚕", message: "✉️", comment: "💬", like: "❤️", account: "👤", trade: "🛍️", admin: "🔔", success: "✓" };
    toastNode.textContent = icons[kind] || icons.success;
    toastNode.style.opacity = "1";
    toastNode.style.transform = "scale(1)";
    clearTimeout(showMark.timer);
    showMark.timer = setTimeout(function () {
      if (toastNode) { toastNode.style.opacity = "0"; toastNode.style.transform = "scale(.8)"; }
    }, 950);
  }

  function syncButton() {
    if (!button) return;
    button.textContent = enabled ? "🔔 الأصوات مفعّلة" : "🔕 الأصوات مكتومة";
    button.setAttribute("aria-pressed", enabled ? "true" : "false");
    button.title = enabled ? "كتم أصوات وإشعارات التطبيق" : "تشغيل أصوات وإشعارات التطبيق";
  }

  function installButton() {
    if (button && button.isConnected) return;
    const host = document.querySelector("#bashaDrawer nav, .basha-drawer nav, #bashaDrawer .drawer-menu, .basha-drawer .drawer-menu");
    if (!host) return;
    button = document.createElement("button");
    button.type = "button";
    button.id = "kulshiFeedbackToggle";
    button.className = "kulshi-feedback-toggle";
    button.style.cssText = "display:flex;align-items:center;gap:8px;width:100%;padding:11px 14px;margin:5px 0;border-radius:12px;background:#102b49;color:#f4c76a;border:1px solid #d8ad55;font-weight:700;text-align:right";
    button.addEventListener("click", function () {
      enabled = !enabled;
      try { localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0"); } catch (_) {}
      if (enabled) { unlockAudio(); play("success"); }
      else if (navigator.vibrate) { try { navigator.vibrate(0); } catch (_) {} }
      syncButton();
    });
    host.appendChild(button);
    syncButton();
  }

  function inspectAdded(node) {
    if (!node) return;
    if (node.nodeType === 3) node = node.parentElement;
    if (!node || node.nodeType !== 1) return;
    const notification = node.matches && node.matches(".notification-item,.notification-card,.app-notification,[data-notification-id],[data-notification]") ? node : (node.closest && node.closest(".notification-item,.notification-card,.app-notification,[data-notification-id],[data-notification]"));
    if (notification && !seenNotifications.has(notification)) {
      seenNotifications.add(notification);
      play("admin");
      showMark("admin");
      return;
    }
    const candidates = [node];
    if (node.querySelectorAll) {
      node.querySelectorAll('[role="status"],[role="alert"],[aria-live],.toast,.notification-toast,.success-message,.alert-success').forEach(function (el) {
        candidates.push(el);
      });
    }
    for (const el of candidates) {
      const text = (el.innerText || el.textContent || "").trim();
      if (!text || !SUCCESS_RE.test(text)) continue;
      if (pending && Date.now() - pending.at < 25000) {
        notifySuccess(pending.kind);
        return;
      }
    }
  }

  document.addEventListener("pointerdown", unlockAudio, { passive: true, capture: true });
  document.addEventListener("keydown", unlockAudio, { capture: true });
  document.addEventListener("click", function (event) {
    const target = event.target && event.target.closest ? event.target.closest("button,a,[role='button'],input[type='submit']") : null;
    if (!target) return;
    if (target.id === "kulshiFeedbackToggle") return;
    const kind = classify(describeAction(target));
    if (kind === "like") { play("like"); showMark("like"); return; }
    if (kind) setPending(kind);
  }, true);
  document.addEventListener("submit", function (event) {
    const form = event.target;
    const kind = classify(describeAction(form));
    if (kind) setPending(kind);
  }, true);

  const observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
      mutation.addedNodes.forEach(inspectAdded);
      if (mutation.type === "characterData" && mutation.target.parentElement) inspectAdded(mutation.target.parentElement);
    });
    installButton();
  });
  function start() {
    installButton();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();

  window.KulshiFeedback = {
    play: function (kind) { play(classify(kind) || kind || "success"); },
    success: notifySuccess,
    setEnabled: function (value) {
      enabled = !!value;
      try { localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0"); } catch (_) {}
      syncButton();
    },
    isEnabled: function () { return enabled; }
  };
})();