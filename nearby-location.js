(function () {
  "use strict";
  const KEY = "kulshi_nearby_location_v1";
  const IRAQ_GOVERNORATES = ["بغداد","الأنبار","البصرة","نينوى","أربيل","السليمانية","دهوك","كركوك","ديالى","صلاح الدين","بابل","كربلاء","النجف","القادسية","المثنى","ذي قار","ميسان","واسط","حلبجة"];
  const $ = id => document.getElementById(id);
  let userLocation = null;

  function readSaved() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "null");
      if (value && (Number.isFinite(value.lat) && Number.isFinite(value.lng) || value.source === "manual" && typeof value.governorate === "string")) return value;
    } catch (_) {}
    return null;
  }
  function save(value) {
    userLocation = value;
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch (_) {}
    window.__kulshiNearbyLocation = value;
    updateStatus();
    sortVisibleListings();
    document.dispatchEvent(new CustomEvent("kulshi:nearby-location-changed", { detail: value }));
  }
  function distanceKm(a, b) {
    const rad = n => n * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const q = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(q), Math.sqrt(1 - q));
  }
  function listingPoint(item) {
    const p = item && item.location;
    if (!p) return null;
    const lat = Number(p.lat ?? p.latitude), lng = Number(p.lng ?? p.lon ?? p.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  function getListings() { return Array.isArray(window.__approvedListings) ? window.__approvedListings : []; }
  function sortVisibleListings() {
    if (!userLocation || !Number.isFinite(userLocation.lat) || !Number.isFinite(userLocation.lng)) return;
    const records = getListings();
    const byId = new Map(records.map(item => [String(item.id), item]));
    document.querySelectorAll("#homeCustomerListings .store-grid, #homeCustomerListingsPreview .store-grid, #storeGrid .store-grid").forEach(grid => {
      const currentCards = Array.from(grid.querySelectorAll("[data-product-id]"));
      const cards = currentCards.slice();
      cards.sort((a, b) => {
        const pa = listingPoint(byId.get(a.getAttribute("data-product-id")));
        const pb = listingPoint(byId.get(b.getAttribute("data-product-id")));
        if (pa && pb) return distanceKm(userLocation, pa) - distanceKm(userLocation, pb);
        if (pa) return -1;
        if (pb) return 1;
        return 0;
      });
      if (cards.some((card, index) => card !== currentCards[index])) cards.forEach(card => grid.appendChild(card));
    });
  }
  function updateStatus() {
    const status = $("kulshiNearbyStatus");
    if (!status) return;
    if (userLocation) {
      const place = [userLocation.governorate, userLocation.area].filter(Boolean).join(" – ");
      status.textContent = "موقعك: " + (place || "تم تحديد الموقع") + (Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng) ? " · ترتيب الأقرب أولاً" : " · تم اختيار المنطقة يدوياً");
    } else {
      status.textContent = "حدد موقعك لعرض الخدمات والإعلانات القريبة أولاً.";
    }
  }
  function createPanel() {
    const home = $("home");
    if (!home || $("kulshiNearbyPanel")) return;
    const panel = document.createElement("section");
    panel.id = "kulshiNearbyPanel";
    panel.className = "panel";
    panel.setAttribute("dir", "rtl");
    panel.innerHTML =
      '<div class="rowitem"><strong>📍 الخدمات القريبة منك</strong><span class="muted" id="kulshiNearbyStatus">حدد موقعك لعرض الأقرب أولاً.</span></div>' +
      '<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin-top:9px">' +
      '<select id="kulshiNearbyGovernorate" aria-label="اختر المحافظة"><option value="">اختر المحافظة يدوياً</option>' +
      IRAQ_GOVERNORATES.map(name => '<option value="' + name + '">' + name + '</option>').join("") + '</select>' +
      '<input id="kulshiNearbyArea" maxlength="80" placeholder="القضاء / المنطقة (مثال: الكرمة)" aria-label="القضاء أو المنطقة">' +
      '</div><div class="grid" style="grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">' +
      '<button type="button" class="primary" id="kulshiNearbyUseGps">📍 تحديد موقعي تلقائياً</button>' +
      '<button type="button" class="secondary" id="kulshiNearbySaveArea">حفظ المنطقة يدوياً</button></div>' +
      '<p class="muted" style="margin:7px 0 0">لا يُشارك موقعك الدقيق مع الآخرين. يُستخدم على هذا الجهاز لترتيب النتائج التي تتوفر لها إحداثيات موقع.</p>';
    const anchor = home.querySelector("#kulshiHomeCategoryGrid") || home.firstElementChild;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(panel, anchor);
    else home.prepend(panel);
    updateStatus();
  }
  async function useGps(button) {
    const status = $("kulshiNearbyStatus");
    if (!navigator.geolocation) { status.textContent = "ميزة GPS غير متاحة في هذا الجهاز أو المتصفح."; return; }
    button.disabled = true;
    status.textContent = "بانتظار إذن الموقع وتحديد موقعك…";
    navigator.geolocation.getCurrentPosition(async position => {
      const coords = { lat: position.coords.latitude, lng: position.coords.longitude };
      let governorate = $("kulshiNearbyGovernorate")?.value || "";
      let area = $("kulshiNearbyArea")?.value.trim() || "";
      try {
        const url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=" +
          encodeURIComponent(coords.lat) + "&lon=" + encodeURIComponent(coords.lng);
        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (response.ok) {
          const data = await response.json(), a = data.address || {};
          governorate = governorate || a.state || a.governorate || a.region || "";
          area = area || a.suburb || a.neighbourhood || a.town || a.city_district || a.city || a.village || "";
        }
      } catch (_) {}
      if (governorate && !IRAQ_GOVERNORATES.includes(governorate)) {
        const match = IRAQ_GOVERNORATES.find(name => governorate.includes(name));
        if (match) governorate = match;
      }
      $("kulshiNearbyGovernorate").value = IRAQ_GOVERNORATES.includes(governorate) ? governorate : "";
      $("kulshiNearbyArea").value = area;
      save({ ...coords, governorate, area, updatedAt: Date.now(), source: "gps" });
      button.disabled = false;
    }, error => {
      status.textContent = error.code === 1 ? "لم تسمح بإذن الموقع. اختر المحافظة والمنطقة يدوياً أو فعّل الإذن." :
        error.code === 2 ? "تعذر تحديد موقعك. تحقق من تشغيل GPS." : "انتهت مهلة تحديد الموقع؛ حاول مجدداً.";
      button.disabled = false;
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 300000 });
  }
  function saveManual() {
    const governorate = $("kulshiNearbyGovernorate")?.value || "";
    const area = $("kulshiNearbyArea")?.value.trim() || "";
    if (!governorate) { $("kulshiNearbyStatus").textContent = "اختر المحافظة أولاً."; return; }
    save({ governorate, area, updatedAt: Date.now(), source: "manual" });
    $("kulshiNearbyStatus").textContent = "تم حفظ " + governorate + (area ? " – " + area : "") + ". الترتيب بالمسافة يحتاج إحداثيات GPS.";
  }
  document.addEventListener("click", event => {
    const gps = event.target.closest("#kulshiNearbyUseGps");
    if (gps) { useGps(gps); return; }
    if (event.target.closest("#kulshiNearbySaveArea")) saveManual();
  });
  document.addEventListener("alam:listings-live-updated", sortVisibleListings);
  document.addEventListener("kulshi:nearby-location-changed", sortVisibleListings);
  const saved = readSaved();
  if (saved) { userLocation = saved; window.__kulshiNearbyLocation = saved; }
  function install() { createPanel(); sortVisibleListings(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, { once: true });
  else install();
  new MutationObserver(install).observe(document.documentElement, { childList: true, subtree: true });
})();