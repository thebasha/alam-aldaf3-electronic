(() => {
  const pages = ["home","sections","store","posts","profile","detail"];
  const labels = {
    shopping:"تسوق ومنتجات",taxi:"تكسي وتوصيل",medical:"أطباء وصيدليات",
    traders:"تجار ومحلات",offices:"مكاتب وخدمات",energy:"طاقة شمسية وكهربائيات",
    realestate:"عقارات وبناء",jobs:"وظائف وفرص عمل",booking:"ملاعب وحجوزات",
    friday:"سوق الجمعة",teachers:"المدرسين",assistant:"مساعد ذكي",
    digitalTopup:"شحن البرامج والألعاب",promotion:"الرشق والترويج"
  };
  const grid = document.getElementById("homeSections");
  const all = document.getElementById("allSections");
  if (grid && all) all.innerHTML = grid.innerHTML;
  function showPage(id) {
    if (!pages.includes(id)) return;
    document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === id));
    document.querySelectorAll(".bottom-nav [data-page]").forEach(button => button.classList.toggle("active", button.dataset.page === id));
    window.scrollTo({top:0,behavior:"instant"});
  }
  function openSection(key) {
    document.getElementById("detailTitle").textContent = labels[key] || "القسم";
    showPage("detail");
  }
  document.addEventListener("click", event => {
    const pageButton = event.target.closest("[data-page]");
    const sectionButton = event.target.closest("[data-section]");
    if (pageButton) showPage(pageButton.dataset.page);
    if (sectionButton) openSection(sectionButton.dataset.section);
  });
  const search = document.getElementById("globalSearch");
  search?.addEventListener("input", () => {
    const q = search.value.trim().toLocaleLowerCase("ar");
    document.querySelectorAll("#homeSections .section-tile").forEach(tile => {
      tile.hidden = q && !tile.textContent.toLocaleLowerCase("ar").includes(q);
    });
  });
  document.getElementById("searchButton")?.addEventListener("click", () => {
    search?.focus();
    window.scrollTo({top:0,behavior:"smooth"});
  });
  document.getElementById("menuButton")?.addEventListener("click", () => showPage("sections"));
  document.getElementById("accountButton")?.addEventListener("click", () => showPage("profile"));
  window.KulshiV2 = {showPage, openSection, sectionNames:labels};
})();