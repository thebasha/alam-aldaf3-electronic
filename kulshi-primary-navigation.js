(function () {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);

  function show(id) {
    if (typeof window.showPage === "function") {
      window.showPage(id);
      return;
    }
    document.querySelectorAll(".page").forEach((page) => {
      page.classList.toggle("active", page.id === id);
    });
  }

  function ensureBookingsPage() {
    if ($("#kulshiBookingsHub")) return;

    const page = document.createElement("section");
    page.id = "kulshiBookingsHub";
    page.className = "page";
    page.dir = "rtl";
    page.innerHTML = `
      <div class="store-head">
        <h2>📅 الحجوزات</h2>
        <p>اختر نوع الحجز لعرض الجهات والتفرعات والمعلومات والمواعيد المتاحة.</p>
      </div>
      <div class="kulshi-booking-grid">
        <button class="kulshi-booking-card" type="button" data-booking="stadiums">
          <span class="kulshi-booking-icon">⚽</span><strong>حجز ملعب</strong>
          <small>الملاعب، الصور، الموقع، الأوقات والأسعار</small>
        </button>
        <button class="kulshi-booking-card" type="button" data-booking="doctors">
          <span class="kulshi-booking-icon">🩺</span><strong>حجز طبيب</strong>
          <small>الأطباء والاختصاصات والعيادات والمواعيد</small>
        </button>
        <button class="kulshi-booking-card" type="button" data-booking="pharmacies">
          <span class="kulshi-booking-icon">💊</span><strong>الصيدليات</strong>
          <small>دليل الصيدليات ومراسلة الصيدلية وطلبات التجهيز</small>
        </button>
        <button class="kulshi-booking-card" type="button" data-booking="restaurants">
          <span class="kulshi-booking-icon">🍽️</span><strong>حجز مطعم</strong>
          <small>المطاعم والعروض ومعلومات التواصل</small>
        </button>
        <button class="kulshi-booking-card" type="button" data-booking="offices">
          <span class="kulshi-booking-icon">🏢</span><strong>حجز مكتب أو خدمة</strong>
          <small>المكاتب ومقدمو الخدمات ومعلوماتهم</small>
        </button>
        <button class="kulshi-booking-card" type="button" data-booking="teachers">
          <span class="kulshi-booking-icon">🎓</span><strong>حجز مدرس أو درس</strong>
          <small>المدرسون والمواد والمراحل والدروس</small>
        </button>
      </div>
      <div class="kulshi-booking-note notice">
        تُفتح أنظمة الأطباء والملاعب والصيدليات الموجودة في التطبيق مباشرة. أما المطاعم والمكاتب والمدرسون فتُعرض أدلتهم وبياناتهم المتاحة؛ لا يُنشأ حجز فعلي إلا من خلال الخدمة المرتبطة بذلك القسم.
      </div>
      <div class="section-head"><h3>حجوزاتي ومتابعة المواعيد</h3></div>
      <button type="button" class="secondary full" data-booking="myBookings">📋 عرض حجوزاتي ورسائل الصيدليات</button>
    `;

    const app = $("#appView");
    const main = app && (app.querySelector("main") || app);
    if (main) main.appendChild(page);

    page.addEventListener("click", (event) => {
      const button = event.target.closest("[data-booking]");
      if (!button) return;
      const target = button.dataset.booking;

      if (target === "stadiums") {
        show("stadiumsPage");
        if (typeof window.loadStadiumsPage === "function") window.loadStadiumsPage();
      } else if (target === "doctors") {
        show("doctorDirectoryPage");
        if (typeof window.directory === "function") window.directory("doctor");
      } else if (target === "pharmacies") {
        show("pharmacyDirectoryPage");
      } else if (target === "restaurants") {
        show("customer-ads");
        setTimeout(() => {
          const food = $('[data-home-cat="food"]');
          if (food) food.click();
        }, 120);
      } else if (target === "offices") {
        if (typeof window.openCommunityListings === "function") {
          window.openCommunityListings("office");
        } else {
          show("officeCommunityListingsPage");
        }
      } else if (target === "teachers") {
        show("profile");
        setTimeout(() => {
          const panel = $("#teacherClassroomPanel");
          if (panel) {
            panel.classList.remove("hidden");
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 250);
      } else if (target === "myBookings") {
        show("medicalRequestsPage");
      }
    });
  }

  function installNavigation() {
    const nav = $("#nav .navinner");
    if (!nav || nav.dataset.kulshiPrimaryNav === "ready") return;

    nav.innerHTML = `
      <button id="alamBottomBackButton" type="button" aria-label="رجوع" title="رجوع">
        <span aria-hidden="true">↩</span><b>رجوع</b>
      </button>
      <button data-go="home" type="button"><span aria-hidden="true">⌂</span><b>الرئيسية</b></button>
      <button data-go="kulshiBookingsHub" type="button"><span aria-hidden="true">📅</span><b>الحجوزات</b></button>
      <button data-go="customer-ads" type="button"><span aria-hidden="true">🛍️</span><b>المتجر</b></button>
      <button data-go="transport" type="button"><span aria-hidden="true">🚕</span><b>التكسي والتنقلات</b></button>
      <button data-go="orders" type="button"><span aria-hidden="true">🛒</span><b>سلة الطلبات</b></button>
    `;
    nav.dataset.kulshiPrimaryNav = "ready";

    const back = $("#alamBottomBackButton", nav);
    if (back) back.addEventListener("click", () => {
      if (typeof window.goBackPage === "function") window.goBackPage();
      else show("home");
    });

    const cart = $("#cart");
    if (cart && !$("#kulshiOrdersShortcut", cart)) {
      const shortcut = document.createElement("button");
      shortcut.id = "kulshiOrdersShortcut";
      shortcut.type = "button";
      shortcut.className = "secondary full";
      shortcut.textContent = "📋 متابعة طلباتي وطلبات الزبائن";
      shortcut.addEventListener("click", () => show("orders"));
      const heading = $(".store-head", cart);
      if (heading) heading.insertAdjacentElement("afterend", shortcut);
      else cart.prepend(shortcut);
    }

    const orders = $("#orders");
    if (orders) orders.setAttribute("aria-hidden", "false");
    if (orders && !$("#kulshiCartShortcut", orders)) {
      const shortcut = document.createElement("button");
      shortcut.id = "kulshiCartShortcut";
      shortcut.type = "button";
      shortcut.className = "secondary full";
      shortcut.textContent = "🛍️ فتح سلة المشتريات";
      shortcut.style.margin = "10px 0";
      shortcut.addEventListener("click", () => show("cart"));
      orders.insertBefore(shortcut, orders.firstChild);
    }
  }

  function installStyles() {
    if ($("#kulshi-primary-navigation-style")) return;
    const style = document.createElement("style");
    style.id = "kulshi-primary-navigation-style";
    style.textContent = `
      #nav .navinner {
        display: grid !important;
        grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
        align-items: stretch;
        gap: 2px !important;
        max-width: 760px !important;
      }
      #nav .navinner button {
        min-width: 0 !important;
        padding: 5px 1px !important;
        gap: 3px !important;
        white-space: normal !important;
        line-height: 1.25 !important;
      }
      #nav .navinner button b {
        display: block;
        font-size: clamp(8px, 2.2vw, 11px) !important;
        white-space: normal !important;
        overflow-wrap: anywhere;
      }
      #nav .navinner button span { font-size: 18px !important; }
      .kulshi-booking-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        margin: 12px 0;
      }
      .kulshi-booking-card {
        min-width: 0;
        min-height: 126px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 7px;
        padding: 12px 8px;
        border: 1px solid #c8d8e8;
        border-radius: 16px;
        background: #fff;
        color: #172b43;
        text-align: center;
        box-shadow: 0 5px 16px #102b4810;
      }
      .kulshi-booking-icon {
        width: 46px;
        height: 46px;
        display: grid;
        place-items: center;
        border-radius: 14px;
        background: #e8f1f8;
        font-size: 26px;
      }
      .kulshi-booking-card strong { font-size: 13px; }
      .kulshi-booking-card small {
        color: #586d83;
        font-size: 10px;
        line-height: 1.55;
      }
      .kulshi-booking-note { margin: 12px 0; }
      @media (min-width: 650px) {
        .kulshi-booking-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
        .kulshi-booking-card { min-height: 145px; }
      }
    `;
    document.head.appendChild(style);
  }

  function start() {
    installStyles();
    ensureBookingsPage();
    installNavigation();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
  window.addEventListener("load", start);
  setTimeout(start, 500);
  setTimeout(start, 1600);
})();