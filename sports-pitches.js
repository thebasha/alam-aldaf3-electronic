/* Sports pitches: public catalogue, owner applications, and server-authorized wallet booking. */
(function () {
  "use strict";
  let selectedPitch = null;
  let pitches = [];
  const byId = (id) => document.getElementById(id);
  const escape = (value) => typeof escapeHtml === "function" ? escapeHtml(String(value ?? "")) : String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  async function loadSportsPitches(filter = "all") {
    const list = byId("sportsPitchesList");
    if (!list) return;
    list.innerHTML = '<div class="panel empty">جارٍ تحميل الملاعب المعتمدة…</div>';
    try {
      const snap = await db.collection("sportsPitches").where("status", "==", "published").limit(100).get();
      pitches = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(p => filter === "all" || p.pitchType === filter);
      if (!pitches.length) {
        list.innerHTML = '<div class="panel empty">لا توجد ملاعب معتمدة حالياً. يمكنك إرسال بيانات ملعبك للمراجعة.</div>';
        return;
      }
      list.innerHTML = pitches.map(p => '<article class="panel"><div class="rowitem"><strong>' + escape(p.name || "ملعب") + '</strong><span class="badge">' + (p.pitchType === "five" ? "خماسي" : p.pitchType === "seven" ? "سباعي" : "سداسي") + '</span></div><p class="muted">' + escape(p.governorate) + ' · ' + escape(p.address) + '</p><p><strong>' + Number(p.pricePerHourIQD || 0).toLocaleString("en-US") + ' د.ع / ساعة</strong></p><p class="muted">للتواصل: ' + escape(p.phone) + '</p><button type="button" class="primary full" data-book-sports-pitch="' + escape(p.id) + '">اختيار موعد وحجز</button></article>').join("");
    } catch (error) {
      console.error("Load sports pitches:", error);
      list.innerHTML = '<div class="panel empty">تعذر تحميل الملاعب. تحقق من اتصال Firebase.</div>';
    }
  }
  async function submitPitch() {
    const state = byId("sportsPitchState");
    const payload = {
      name: byId("sportsPitchName").value.trim(),
      pitchType: byId("sportsPitchType").value,
      governorate: byId("sportsPitchGovernorate").value.trim(),
      address: byId("sportsPitchAddress").value.trim(),
      phone: byId("sportsPitchPhone").value.trim(),
      pricePerHourIQD: Number(byId("sportsPitchPrice").value),
      requestId: newWalletRequestId()
    };
    if (!payload.name || !payload.governorate || !payload.address || !payload.phone ||
        !Number.isSafeInteger(payload.pricePerHourIQD) || payload.pricePerHourIQD < 1000) {
      state.textContent = "أكمل بيانات الملعب والسعر بشكل صحيح.";
      return;
    }
    const button = byId("submitSportsPitch");
    button.disabled = true;
    try {
      await walletFunctions.httpsCallable("submitSportsPitch")(payload);
      state.textContent = "تم استلام طلب الملعب، وسيظهر بعد مراجعة الإدارة.";
      ["sportsPitchName", "sportsPitchGovernorate", "sportsPitchAddress", "sportsPitchPhone", "sportsPitchPrice"].forEach(id => byId(id).value = "");
    } catch (error) {
      state.textContent = error.message || "تعذر إرسال الطلب.";
    } finally {
      button.disabled = false;
    }
  }

  async function refreshAvailability() {
    if (!selectedPitch || !byId("sportsBookingDate").value) return;
    const select = byId("sportsBookingTime");
    select.disabled = true;
    try {
      const result = await walletFunctions.httpsCallable("getSportsPitchAvailability")({
        pitchId: selectedPitch.id, date: byId("sportsBookingDate").value
      });
      const booked = new Set(result.data.bookedTimes || []);
      Array.from(select.options).forEach(option => {
        if (!option.value) return;
        const base = option.dataset.baseLabel || option.textContent;
        option.dataset.baseLabel = base;
        option.disabled = booked.has(option.value);
        option.textContent = base + (option.disabled ? " (محجوز)" : "");
      });
      byId("sportsBookingState").textContent = booked.size ? "المواعيد المحجوزة موضحة في القائمة." : "كل المواعيد المعروضة متاحة حالياً.";
    } catch (error) {
      byId("sportsBookingState").textContent = error.message || "تعذر التحقق من المواعيد.";
    } finally {
      select.disabled = false;
    }
  }
  async function confirmBooking() {
    const state = byId("sportsBookingState");
    const date = byId("sportsBookingDate").value;
    if (!selectedPitch || !date) { state.textContent = "اختر تاريخ الحجز أولاً."; return; }
    const amount = Number(selectedPitch.pricePerHourIQD || 0);
    if (!confirm("تفاصيل موافقة الحجز\\nالملعب: " + selectedPitch.name + "\\nالتاريخ: " + date + "\\nالوقت: " + byId("sportsBookingTime").value + "\\nأجرة الحجز: " + amount.toLocaleString("en-US") + " د.ع\\nعمولة التطبيق: 0 د.ع (لا توجد عمولة حجز مضافة حالياً)\\nالإجمالي المخصوم: " + amount.toLocaleString("en-US") + " د.ع\\nالمستفيد من أجرة الملعب: مالك الملعب.\\nبالموافقة سيتم تسجيل موافقتك وتفاصيل الخصم. هل تؤكد؟")) return;
    const button = byId("confirmSportsBooking");
    button.disabled = true;
    try {
      const result = await walletFunctions.httpsCallable("bookSportsPitch")({
        pitchId: selectedPitch.id, date, startTime: byId("sportsBookingTime").value, requestId: newWalletRequestId(), consentAccepted: true
      });
      state.textContent = "تم الحجز والدفع بنجاح. رقم الحجز: " + result.data.bookingId;
      if (typeof loadWalletAccount === "function") await loadWalletAccount();
    } catch (error) {
      state.textContent = error.message || "تعذر إتمام الحجز. تحقق من الرصيد والموعد.";
    } finally {
      button.disabled = false;
    }
  }
  async function loadAdminQueue() {
    const box = byId("sportsPitchAdminQueue");
    if (!box || !auth.currentUser) return;
    try {
      const result = await walletFunctions.httpsCallable("listSportsPitchApplications")({});
      const rows = result.data.applications || [];
      box.innerHTML = rows.length ? rows.map(p => '<article class="panel"><strong>' + escape(p.name) + '</strong><p class="muted">' + (p.pitchType === "five" ? "خماسي" : p.pitchType === "seven" ? "سباعي" : "سداسي") + ' · ' + escape(p.governorate) + ' · ' + escape(p.address) + '</p><p>' + Number(p.pricePerHourIQD).toLocaleString("en-US") + ' د.ع/ساعة · ' + escape(p.phone) + '</p><div class="row"><button class="primary" type="button" data-review-pitch="' + escape(p.id) + '" data-decision="approve">اعتماد ونشر</button><button class="danger" type="button" data-review-pitch="' + escape(p.id) + '" data-decision="reject">رفض</button></div></article>').join("") : '<div class="empty">لا توجد طلبات ملاعب معلقة.</div>';
    } catch (error) {
      box.textContent = error.message || "تعذر تحميل طلبات الملاعب (للمدير فقط).";
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    byId("refreshSportsPitches")?.addEventListener("click", () => loadSportsPitches());
    document.querySelectorAll("[data-sports-filter]").forEach(button => button.addEventListener("click", () => {
      document.querySelectorAll("[data-sports-filter]").forEach(item => item.classList.toggle("active", item === button));
      loadSportsPitches(button.dataset.sportsFilter);
    }));
    byId("submitSportsPitch")?.addEventListener("click", submitPitch);
    byId("confirmSportsBooking")?.addEventListener("click", confirmBooking);
    byId("sportsBookingDate")?.addEventListener("change", refreshAvailability);
    document.addEventListener("click", async event => {
      const bookButton = event.target.closest("[data-book-sports-pitch]");
      if (bookButton) {
        selectedPitch = pitches.find(p => p.id === bookButton.dataset.bookSportsPitch);
        if (!selectedPitch) return;
        byId("sportsSelectedPitch").textContent = selectedPitch.name + " · " + Number(selectedPitch.pricePerHourIQD).toLocaleString("en-US") + " د.ع للساعة";
        byId("sportsBookingPanel").classList.remove("hidden");
        byId("sportsBookingDate").min = new Date().toISOString().slice(0, 10);
        byId("sportsBookingDate").value = byId("sportsBookingDate").min;
        byId("sportsBookingState").textContent = "";
        refreshAvailability();
        byId("sportsBookingPanel").scrollIntoView({ behavior: "smooth", block: "start" });
      }
      const reviewButton = event.target.closest("[data-review-pitch]");
      if (reviewButton) {
        reviewButton.disabled = true;
        try {
          await walletFunctions.httpsCallable("reviewSportsPitch")({ applicationId: reviewButton.dataset.reviewPitch, decision: reviewButton.dataset.decision });
          await loadAdminQueue();
          await loadSportsPitches();
        } catch (error) {
          alert(error.message || "تعذر تحديث طلب الملعب.");
          reviewButton.disabled = false;
        }
      }
    });
    if (byId("sportsPitchAdminQueue")) loadAdminQueue();
  });
  if (typeof auth !== "undefined" && auth && auth.onAuthStateChanged) auth.onAuthStateChanged(user => { if (user) loadAdminQueue(); });
  window.loadSportsPitches = loadSportsPitches;
  window.loadSportsPitchAdminQueue = loadAdminQueue;
})();
