"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const smartSearch = fs.readFileSync(path.join(root, "kulshi-smart-search.js"), "utf8");
const jobs = fs.readFileSync(path.join(root, "kulshi-jobs-page.js"), "utf8");

function homeGrid() {
  const match = html.match(/<div class="phone-section-grid kulshi-phone-launcher" id="kulshiHomeCategoryGrid"[^>]*>[\s\S]*?<\/div>/);
  assert.ok(match, "the homepage must contain its canonical section grid");
  return match[0];
}

test("homepage has exactly 20 canonical sections and puts taxi and orders first", () => {
  const grid = homeGrid();
  const buttons = [...grid.matchAll(/<button class="phone-section-icon"[^>]*onclick="([^"]+)"[^>]*>[\s\S]*?<b>([^<]+)<\/b>[\s\S]*?<\/button>/g)];
  assert.equal(buttons.length, 20);
  assert.match(buttons[0][1], /showPage\('transport'\)/);
  assert.match(buttons[0][2], /تكسي وتوصيل/);
  assert.match(buttons[1][1], /showPage\('orders'\)/);
  assert.match(buttons[1][2], /الطلبات/);
});

test("restored sections point to existing pages or existing feature entry points", () => {
  const grid = homeGrid();
  for (const page of ["transport", "orders", "customer-ads", "doctorDirectoryPage", "profile", "stadiumsPage", "pharmacyDirectoryPage", "medicalRequestsPage", "spareParts", "fridayMarketPage"]) {
    assert.match(html, new RegExp('<section id="' + page + '"'));
  }
  assert.match(html, /function\s+openCommunityListings|window\.openCommunityListings/);
  assert.match(jobs, /openKulshiJobsPage/);
  assert.match(html, /function\s+openService|openService\s*=/);
  assert.match(grid, /window\.KulshiSmartSearch&&window\.KulshiSmartSearch\.open\(\)/);
  assert.match(smartSearch, /window\.KulshiSmartSearch=\{searchText,searchImage,open/);
});

test("electrical, solar and pet categories can be opened from homepage shortcuts", () => {
  assert.match(homeGrid(), /data-home-cat=electrical/);
  assert.match(html, /data-home-cat="electrical"/);
  assert.match(homeGrid(), /data-home-cat=pets/);
  assert.match(html, /data-home-cat="pets"/);
});

test("the final desktop override preserves the four-column section grid", () => {
  const desktop = html.lastIndexOf("@media(min-width:700px){");
  assert.ok(desktop >= 0);
  const tail = html.slice(desktop, html.indexOf("</style>", desktop));
  assert.match(tail, /#appView #home #kulshiHomeCategoryGrid\{[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(tail, /#appView #home #kulshiHomeCategoryGrid>\.phone-section-icon/);
});

test("promotion and free-calling remain available in the horizontal rail", () => {
  assert.ok(html.includes('id:"promotion"'));
  assert.ok(html.includes('special:"promotion-marketing"'));
  assert.ok(html.includes('id:"free-calling"'));
  assert.ok(html.includes('special:"free-calling"'));
  assert.ok(html.includes('item.special&&typeof window.openSpecialService==="function"'));
});

test("digital service rail remains complete without duplicating main home sections", () => {
  assert.match(html, /id="kulshiHomeSubcategoryRail"/);
  const railStart = html.indexOf("const items=[", html.indexOf("kulshiHomeSubcategoryTrack") - 10000);
  const railEnd = html.indexOf("];", railStart);
  assert.ok(railStart >= 0 && railEnd > railStart);
  const railItems = html.slice(railStart, railEnd);
  assert.equal([...railItems.matchAll(/\\{id:"/g)].length, 14);
  for (const id of ["cards","entertainment","telecom","digital","game-topup","apps","google-play","app-store","mobile-recharge","zain-cash","mastercard","global-earnings"]) {
    assert.ok(html.includes('id:"' + id + '"'), "missing digital service rail item " + id);
  }
  for (const duplicate of ['id:"taxi-delivery"','id:"phone-repair"','id:"accessories"']) {
    assert.ok(!html.includes(duplicate), "duplicate shortcut remains in the digital rail: " + duplicate);
  }
  const directory = html.match(/<section id="mainSectionsPage"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(directory);
  assert.doesNotMatch(directory[0], /phone-section-icon|main-sections-grid/);
});
