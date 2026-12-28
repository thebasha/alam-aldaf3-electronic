/* KULSHI official vertical category rows + per-user ordering. */
(function () {
  "use strict";
  if (window.__kulshiHomeRowsInstalled) return;
  window.__kulshiHomeRowsInstalled = true;

  const DEFAULT_ORDER = ["doctors","education","commerce","offices","taxi","sports","restaurants","announcements","electronics","vehicles","realestate","solar","cosmetics","construction"];
  const CATEGORIES = [
    {key:"doctors",label:"الصحة والطب",icon:"🩺",match:/الأطباء/,subs:["أطباء","صيدليات","دليل الأطباء","حجز طبي","عيادات","مختبرات","مستشفيات","أسنان","عيون","علاج طبيعي"]},
    {key:"education",label:"التعليم والمدرسون",icon:"🎓",match:/المدرسون/,subs:["ابتدائي","متوسط","إعدادي","معاهد","جامعات وكليات","دروس خصوصية","لغات","دورات مهنية","مناهج وكتب"]},
    {key:"commerce",label:"التجارة والأسواق",icon:"🏪",match:/التجار/,subs:["مواد غذائية","ملابس رجالية","ملابس نسائية","ملابس أطفال","أحذية","حقائب وساعات","أثاث منزلي","أجهزة منزلية","أدوات منزلية","مفروشات","أواني ومطبخ","مواد تنظيف","طيور ودواجن","زراعة ومواشي","بطاقات وأرصدة","منتجات متنوعة","المتجر","سلة الطلبات"]},
    {key:"offices",label:"المكاتب والخدمات",icon:"🏢",match:/المكاتب/,subs:["مكاتب خدمات","خدمات إلكترونية","طباعة وتصوير","استنساخ","شحن وتوصيل","صيانة وخدمات","العمل والوظائف"]},
    {key:"taxi",label:"التكسي والنقل",icon:"🚕",match:/التكسي/,subs:["تكسي عادي","تكسي VIP","سيارات عائلية","باصات","توصيل طلبات","شاحنات ونقليات","حمل أثاث","حفارات وشفلات","معدات ثقيلة"]},
    {key:"sports",label:"الملاعب والقاعات",icon:"⚽",match:/الملاعب/,subs:["ملاعب كرة قدم","ملاعب خماسية","صالات رياضية","قاعات مناسبات","قاعات اجتماعات","نوادي رياضية","حجز بالساعة","الحجوزات"]},
    {key:"restaurants",label:"المطاعم والأطعمة",icon:"🍽️",match:/المطاعم/,subs:["مطاعم","وجبات سريعة","كافيهات","حلويات","مخابز","لحوم ودواجن","أسماك","خضروات وفواكه","مشروبات","مواد غذائية"]},
    {key:"announcements",label:"الإعلانات والمنشورات",icon:"📢",match:/المنشورات/,subs:["منشورات عامة","إعلانات بيع وشراء","عروض وخصومات","وظائف","خدمات","الرشق والترويج"]},
    {key:"electronics",label:"الموبايلات والإلكترونيات",icon:"📱",match:null,subs:["موبايلات","كفرات","إكسسوارات","شاشات","قطع غيار","سماعات وشواحن","تابلت ولابتوب","تلفزيونات","أجهزة منزلية","ألعاب وبرامج","بطاقات رقمية","الشحن الإلكتروني","شحن الألعاب","شحن التطبيقات"]},
    {key:"vehicles",label:"السيارات والدراجات",icon:"🚗",match:/السيارات/,subs:["سيارات","دراجات نارية","قطع غيار","إطارات","زيوت","بطاريات","إكسسوارات سيارات","صيانة","معدات زراعية"]},
    {key:"realestate",label:"العقارات والمنازل",icon:"🏠",match:/العقارات/,subs:["بيع عقارات","إيجار منازل","شقق","أراضٍ","محلات ومكاتب","مخازن","مزارع واستراحات"]},
    {key:"solar",label:"الطاقة الشمسية",icon:"☀️",match:null,subs:["منظومات شمسية","ألواح","بطاريات","إنفرترات","منظمات شحن","مضخات","مولدات","صيانة"]},
    {key:"cosmetics",label:"مستحضرات التجميل",icon:"💄",match:null,subs:["عطور","مكياج","عناية بالبشرة","عناية بالشعر","مستلزمات صالونات","عناية شخصية"]},
    {key:"construction",label:"المواد الإنشائية والكهربائية",icon:"🧱",match:null,subs:["سمنت وطابوق","رمل وحصى","حديد تسليح","مواد إنشائية","كهربائيات","أسلاك وإنارة","أدوات صحية","أنابيب","أصباغ","أخشاب وأبواب","عدد وأدوات"]}
  ];

  const byId = id => document.getElementById(id);
  const getAuth = () => (typeof auth !== "undefined" ? auth : window.auth);
  const getDb = () => (typeof db !== "undefined" ? db : window.db);
  const page = id => { if (typeof window.showPage === "function") window.showPage(id); };
  let activePointer = null, holdTimer = null, dragging = false, startY = 0, activeRow = null;

  function injectCss() {
    if (document.querySelector('link[data-kulshi-home-rows="1"]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("./kulshi-home-rows.css?v=2", document.baseURI).href;
    link.dataset.kulshiHomeRows = "1";
    document.head.appendChild(link);
  }

  function openCategory(key, sourceButton) {
    if (sourceButton && sourceButton !== null) { sourceButton.click(); return; }
    const routes = {
      doctors:() => page("doctorDirectoryPage"),
      education:() => { page("profile"); window.setTimeout(() => { const p=byId("teacherClassroomPanel"); if(p){p.classList.remove("hidden");p.scrollIntoView({behavior:"smooth",block:"start"});} },250); },
      commerce:() => { if(typeof window.openCommunityListings==="function")window.openCommunityListings("trader");else page("customer-ads"); },
      offices:() => { if(typeof window.openCommunityListings==="function")window.openCommunityListings("office");else page("customer-ads"); },
      taxi:() => page("transport"),
      sports:() => { page("stadiumsPage"); if(window.loadStadiumsPage)window.loadStadiumsPage(); },
      restaurants:() => { page("customer-ads"); const b=document.querySelector('#homeListingTabs [data-home-cat="food"]');if(b)b.click(); },
      announcements:() => page("fridayMarketPage"),
      electronics:() => page("spareParts"),
      vehicles:() => { page("customer-ads");const b=document.querySelector('#homeListingTabs [data-home-cat="vehicles"]');if(b)b.click(); },
      realestate:() => { page("customer-ads");const b=document.querySelector('#homeListingTabs [data-home-cat="property"]');if(b)b.click(); },
      solar:() => page("customer-ads"),
      cosmetics:() => { page("customer-ads");const b=document.querySelector('#homeListingTabs [data-home-cat="cosmetics"]');if(b)b.click(); },
      construction:() => { page("customer-ads");const b=document.querySelector('#homeListingTabs [data-home-cat="construction"]');if(b)b.click(); }
    };
    (routes[key] || (()=>page("customer-ads")))();
  }

  function openSubcategory(key, label, sourceButton) {
    const quickRoutes = {
      "المتجر": "customer-ads",
      "صيدليات": "pharmacyDirectoryPage",
      "أطباء": "doctorDirectoryPage",
      "دليل الأطباء": "doctorDirectoryPage",
      "حجز طبي": "bookings",
      "سلة الطلبات": "cart",
      "الحجوزات": "bookings",
      "الشحن الإلكتروني": "shippingSectionPage",
      "شحن الألعاب": "gamesSectionPage",
      "شحن التطبيقات": "appsSectionPage",
      "الرشق والترويج": "promotionSectionPage"
    };
    if (label === "العمل والوظائف") {
      page("alamWorkTransportPage");
      window.setTimeout(() => document.querySelector('[data-aw-mode="jobs"]')?.click(), 120);
      return;
    }
    if (quickRoutes[label]) { page(quickRoutes[label]); return; }
    const filters = {
      "موبايلات":"accessories","كفرات":"accessories","إكسسوارات":"accessories",
      "سماعات وشواحن":"accessories","شاشات":"spare_parts","قطع غيار":"spare_parts",
      "مواد غذائية":"food","سيارات":"vehicles","دراجات":"vehicles",
      "بيع عقارات":"property","إيجار منازل":"property",
      "عطور":"cosmetics","مكياج":"cosmetics","مستحضرات التجميل":"cosmetics",
      "مواد إنشائية":"construction","كهربائيات":"construction"
    };
    if (filters[label]) {
      page("customer-ads");
      window.setTimeout(() => document.querySelector('#homeListingTabs [data-home-cat="' + filters[label] + '"]')?.click(), 120);
      return;
    }
    openCategory(key, sourceButton);
  }

  function buildRows() {
    const pageEl = byId("mainSectionsPage");
    const sourceGrid = pageEl && pageEl.querySelector(".kulshi-main-app-drawer");
    const home = byId("home");
    if (!sourceGrid || !home || byId("kulshiHomeCategoryRows")) return;
    const originalButtons = Array.from(sourceGrid.querySelectorAll(".phone-section-icon"));
    const grid = document.createElement("div");
    grid.id = "kulshiHomeCategoryRows";
    grid.className = "kulshi-home-rows-list";
    grid.dir = "rtl";
    const quickNav = document.createElement("nav");
    const anchor = home.querySelector(".kulshi-sections-box");
    if (anchor) anchor.insertAdjacentElement("afterend", quickNav);
    else home.appendChild(quickNav);
    quickNav.insertAdjacentElement("afterend", grid);
    quickNav.id = "kulshiHomeQuickNav";
    quickNav.setAttribute("aria-label", "الوصول السريع للأقسام");
    quickNav.dir = "rtl";
    [
      ["🚕","التكسي","transport"],
      ["📦","المنتجات","customer-ads"],
      ["🧾","الطلبات","cart"],
      ["🛍️","المتجر","customer-ads"]
    ].forEach(([icon,label,target]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "kulshi-home-quick-link";
      button.innerHTML = '<span aria-hidden="true">'+icon+'</span><b>'+label+'</b>';
      button.addEventListener("click", () => page(target));
      quickNav.appendChild(button);
    });
    const rows = new Map();
    CATEGORIES.forEach(category => {
      const source = category.match ? originalButtons.find(button => category.match.test(button.textContent || "")) : null;
      const row = document.createElement("article");
      row.className = "kulshi-home-row";
      row.dataset.categoryKey = category.key;
      const head = document.createElement("div");
      head.className = "kulshi-home-row-head";
      const title = document.createElement("strong");
      title.className = "kulshi-home-row-title";
      title.textContent = category.icon + "  " + category.label;
      const open = document.createElement("button");
      open.type = "button";
      open.className = "kulshi-home-row-open";
      open.textContent = "عرض القسم";
      open.addEventListener("click", () => openCategory(category.key, source));
      const suborder = document.createElement("button");
      suborder.type = "button";
      suborder.className = "kulshi-home-row-suborder-toggle";
      suborder.textContent = "ترتيب الفروع";
      suborder.addEventListener("click", () => {
        const enabled = rail.classList.toggle("kulshi-suborder-enabled");
        suborder.textContent = enabled ? "إنهاء ترتيب الفروع" : "ترتيب الفروع";
      });
      head.append(title, suborder, open);
      const rail = document.createElement("div");
      rail.className = "kulshi-home-row-rail";
      rail.setAttribute("aria-label", "الأقسام الفرعية: " + category.label);
      category.subs.forEach(sub => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "kulshi-home-subcategory-chip";
        chip.dataset.subcategoryLabel = sub;
        chip.textContent = sub;
        chip.tabIndex = 0;
        chip.addEventListener("click", event => {
          if (chip.dataset.justDragged === "1") {
            delete chip.dataset.justDragged;
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
          }
          openSubcategory(category.key, sub, source);
        });
        rail.appendChild(chip);
      });
      installSubcategoryReorder(rail);
      const move = document.createElement("div");
      move.className = "kulshi-home-row-move";
      move.innerHTML = '<button type="button" data-row-move="-1" aria-label="تحريك للأعلى">↑</button><button type="button" data-row-move="1" aria-label="تحريك للأسفل">↓</button>';
      move.addEventListener("click", event => {
        const button = event.target.closest("[data-row-move]");
        if (!button) return;
        moveRow(row, Number(button.dataset.rowMove));
      });
      row.append(head, rail, move);
      rows.set(category.key, row);
    });
    originalButtons.forEach(button => button.remove());
    sourceGrid.hidden = true;
    const directoryHead = pageEl.querySelector(".section-head");
    if (directoryHead && !pageEl.querySelector(".kulshi-home-rows-directory-note")) {
      const note = document.createElement("p");
      note.className = "kulshi-home-rows-directory-note";
      note.textContent = "جميع الصفوف والأقسام أصبحت في الصفحة الرئيسية. يمكنك الرجوع إليها من زر الرئيسية.";
      directoryHead.insertAdjacentElement("afterend", note);
    }
    grid.replaceChildren(...CATEGORIES.map(category => rows.get(category.key)));
    installReorder(grid);
    loadOrder();
  }

  function orderedSubcategories() {
    const result = {};
    const grid = byId("kulshiHomeCategoryRows");
    if (!grid) return result;
    grid.querySelectorAll(".kulshi-home-row").forEach(row => {
      const key = row.dataset.categoryKey;
      const rail = row.querySelector(".kulshi-home-row-rail");
      result[key] = Array.from(rail.querySelectorAll(".kulshi-home-subcategory-chip")).map(chip => chip.dataset.subcategoryLabel);
    });
    return result;
  }

  function applySubcategoryOrder(saved) {
    const grid = byId("kulshiHomeCategoryRows");
    if (!grid || !saved || typeof saved !== "object") return;
    grid.querySelectorAll(".kulshi-home-row").forEach(row => {
      const key = row.dataset.categoryKey;
      const rail = row.querySelector(".kulshi-home-row-rail");
      const chips = new Map(Array.from(rail.querySelectorAll(".kulshi-home-subcategory-chip")).map(chip => [chip.dataset.subcategoryLabel, chip]));
      const order = Array.isArray(saved[key]) ? saved[key].filter(label => chips.has(label)) : [];
      const sequence = [...new Set(order)];
      Array.from(chips.keys()).forEach(label => { if (!sequence.includes(label)) sequence.push(label); });
      sequence.forEach(label => rail.appendChild(chips.get(label)));
    });
  }

  function installSubcategoryReorder(rail) {
    let pointer = null, timer = null, source = null, startX = 0, moving = false;
    rail.addEventListener("pointerdown", event => {
      if (!rail.classList.contains("kulshi-suborder-enabled")) return;
      const chip = event.target.closest(".kulshi-home-subcategory-chip");
      if (!chip) return;
      pointer = event.pointerId; source = chip; startX = event.clientX; moving = false;
      try { rail.setPointerCapture(event.pointerId); } catch (_) {}
      timer = window.setTimeout(() => {
        if (source && pointer !== null) {
          moving = true;
          source.classList.add("kulshi-subcategory-dragging");
          if (navigator.vibrate) navigator.vibrate(20);
        }
      }, 420);
    });
    rail.addEventListener("pointermove", event => {
      if (pointer !== event.pointerId || !source) return;
      if (!moving && Math.abs(event.clientX - startX) > 10) {
        window.clearTimeout(timer); source = null; pointer = null; return;
      }
      if (!moving) return;
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".kulshi-home-subcategory-chip");
      if (!target || target === source || target.parentElement !== rail) return;
      const rect = target.getBoundingClientRect();
      const insertAfter = event.clientX < rect.left + rect.width / 2;
      rail.insertBefore(source, insertAfter ? target.nextSibling : target);
    });
    const finish = async event => {
      if (pointer !== event.pointerId) return;
      window.clearTimeout(timer);
      const changed = moving;
      if (source) {
        source.classList.remove("kulshi-subcategory-dragging");
        if (changed) {
          source.dataset.justDragged = "1";
          window.setTimeout(() => delete source.dataset.justDragged, 700);
        }
      }
      pointer = null; source = null; moving = false;
      if (changed) await saveOrder();
    };
    rail.addEventListener("pointerup", finish);
    rail.addEventListener("pointercancel", finish);
    rail.addEventListener("lostpointercapture", finish);
    rail.addEventListener("keydown", event => {
      if (!rail.classList.contains("kulshi-suborder-enabled") || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
      const chip = event.target.closest(".kulshi-home-subcategory-chip");
      if (!chip) return;
      event.preventDefault();
      const direction = event.key === "ArrowLeft" ? 1 : -1;
      const sibling = direction > 0 ? chip.nextElementSibling : chip.previousElementSibling;
      if (!sibling) return;
      if (direction > 0) rail.insertBefore(sibling, chip);
      else rail.insertBefore(chip, sibling);
      saveOrder();
    });
  }

  function orderedKeys() {
    const grid = byId("kulshiHomeCategoryRows");
    return grid ? Array.from(grid.children).filter(x=>x.matches(".kulshi-home-row")).map(x=>x.dataset.categoryKey) : DEFAULT_ORDER.slice();
  }
  function applyOrder(order) {
    const grid = byId("kulshiHomeCategoryRows");
    if (!grid) return;
    const valid = Array.isArray(order) ? order.filter(key => DEFAULT_ORDER.includes(key)) : [];
    const sequence = [...new Set(valid)];
    DEFAULT_ORDER.forEach(key => { if (!sequence.includes(key)) sequence.push(key); });
    sequence.forEach(key => {
      const row = grid.querySelector('[data-category-key="' + key + '"]');
      if (row) grid.appendChild(row);
    });
  }
  async function saveOrder() {
    const user = getAuth() && getAuth().currentUser;
    if (!user || !getDb()) return;
    try {
      await getDb().collection("users").doc(user.uid).set({
        homeCategoryOrder: orderedKeys(),
        homeSubcategoryOrder: orderedSubcategories(),
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
      }, {merge:true});
      announce("تم حفظ ترتيب الأقسام والفروع في حسابك فقط.");
    } catch (error) {
      console.error("KULSHI personal home order:", error);
      announce("تعذر حفظ الترتيب. بقي ترتيبك الحالي على هذه الصفحة.");
    }
  }
  async function loadOrder() {
    const user = getAuth() && getAuth().currentUser;
    if (!user || !getDb()) {
      applyOrder(DEFAULT_ORDER);
      applySubcategoryOrder(Object.fromEntries(CATEGORIES.map(category => [category.key, category.subs])));
      return;
    }
    try {
      const snapshot = await getDb().collection("users").doc(user.uid).get();
      const data = snapshot.exists ? snapshot.data() : {};
      applyOrder(Array.isArray(data.homeCategoryOrder) ? data.homeCategoryOrder : DEFAULT_ORDER);
      applySubcategoryOrder(data.homeSubcategoryOrder);
    } catch (error) {
      console.warn("KULSHI home order load:", error);
      applyOrder(DEFAULT_ORDER);
    }
  }
  function announce(message) {
    let node = byId("kulshiHomeRowsStatus");
    if (!node) { node=document.createElement("div");node.id="kulshiHomeRowsStatus";node.setAttribute("role","status");document.body.appendChild(node); }
    node.textContent=message;node.classList.add("show");
    window.setTimeout(()=>node.classList.remove("show"),2400);
  }
  function moveRow(row, direction) {
    const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return;
    if (direction < 0) row.parentElement.insertBefore(row,sibling);
    else row.parentElement.insertBefore(sibling,row);
    saveOrder();
  }
  function installReorder(grid) {
    const tools = document.createElement("div");
    tools.className = "kulshi-home-order-tools";
    tools.innerHTML = '<button type="button" id="kulshiHomeOrderToggle">ترتيب أقسامي</button><button type="button" id="kulshiHomeOrderReset">استعادة الترتيب الأصلي</button><span>اضغط «ترتيب أقسامي» ثم اضغط مطولاً على الصف واسحبه، أو استخدم الأسهم.</span>';
    grid.insertAdjacentElement("beforebegin", tools);
    byId("kulshiHomeOrderToggle").addEventListener("click", () => {
      const user = getAuth() && getAuth().currentUser;
      if (!user) { announce("سجّل الدخول لتخصيص ترتيب أقسامك."); return; }
      const enabled = grid.classList.toggle("kulshi-reorder-enabled");
      byId("kulshiHomeOrderToggle").textContent = enabled ? "إنهاء الترتيب" : "ترتيب أقسامي";
      announce(enabled ? "اسحب الصفوف لتغيير ترتيبها." : "تم إنهاء ترتيب الأقسام.");
    });
    byId("kulshiHomeOrderReset").addEventListener("click", () => {
      applyOrder(DEFAULT_ORDER);
      applySubcategoryOrder(Object.fromEntries(CATEGORIES.map(category => [category.key, category.subs])));
      saveOrder();
      announce("تمت استعادة الترتيب الافتراضي.");
    });
    grid.addEventListener("pointerdown", event => {
      if (!grid.classList.contains("kulshi-reorder-enabled")) return;
      const row = event.target.closest(".kulshi-home-row");
      if (!row || event.target.closest("button")) return;
      activePointer = event.pointerId; activeRow = row; startY = event.clientY; dragging = false;
      try { grid.setPointerCapture(event.pointerId); } catch (_) {}
      holdTimer = window.setTimeout(() => {
        if (activeRow && activePointer !== null) {
          dragging = true;
          grid.classList.add("kulshi-reorder-enabled");
          const toggle = byId("kulshiHomeOrderToggle");
          if (toggle) toggle.textContent = "إنهاء الترتيب";
          activeRow.classList.add("kulshi-row-dragging");
          if (navigator.vibrate) navigator.vibrate(25);
        }
      }, 450);
    });
    grid.addEventListener("pointermove", event => {
      if (activePointer !== event.pointerId || !activeRow) return;
      if (!dragging && Math.abs(event.clientY-startY)>12) { window.clearTimeout(holdTimer); activeRow=null; activePointer=null; return; }
      if (!dragging) return;
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX,event.clientY)?.closest(".kulshi-home-row");
      if (!target || target===activeRow || target.parentElement!==grid) return;
      const rect=target.getBoundingClientRect();
      grid.insertBefore(activeRow,event.clientY < rect.top+rect.height/2 ? target : target.nextSibling);
    });
    const finish = async event => {
      if (activePointer !== event.pointerId) return;
      window.clearTimeout(holdTimer);
      const changed=dragging;
      if (activeRow) activeRow.classList.remove("kulshi-row-dragging");
      activePointer=null;activeRow=null;dragging=false;
      if (changed) await saveOrder();
    };
    grid.addEventListener("pointerup",finish);
    grid.addEventListener("pointercancel",finish);
    grid.addEventListener("lostpointercapture",finish);
  }

  function init() {
    injectCss();
    buildRows();
    const auth = getAuth();
    if (auth && !window.__kulshiHomeRowsAuthBound && typeof auth.onAuthStateChanged === "function") {
      window.__kulshiHomeRowsAuthBound = true;
      auth.onAuthStateChanged(user => {
        if (user) loadOrder();
        else {
          applyOrder(DEFAULT_ORDER);
          applySubcategoryOrder(Object.fromEntries(CATEGORIES.map(category => [category.key, category.subs])));
        }
      });
    }
    window.addEventListener("pageshow", buildRows);
    window.setTimeout(buildRows, 500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
  window.addEventListener("load", init);
})();
