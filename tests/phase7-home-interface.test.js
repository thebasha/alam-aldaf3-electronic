import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const homeFrame = readFileSync("kulshi-home-frame.js", "utf8");
const homeFrameCss = readFileSync("kulshi-home-frame.css", "utf8");
const approved = readFileSync("kulshi-approved-unified.js", "utf8");
const approvedCss = readFileSync("kulshi-approved-unified.css", "utf8");
const refreshCss = readFileSync("kulshi-refresh.css", "utf8");
const login = readFileSync("auth-login-standalone.js", "utf8");
const header = readFileSync("kulshi-header-shell-fix.js", "utf8");

test("the homepage remains the sole owner of the nineteen homepage section launchers", () => {
  const start = html.indexOf('id="kulshiHomeCategoryGrid"');
  const end = html.indexOf("</div>", start);
  assert.ok(start >= 0 && end > start);
  assert.equal((html.slice(start, end).match(/class="phone-section-icon"/g) || []).length, 19);
  const sectionsStart = html.indexOf('<section id="mainSectionsPage"');
  const sectionsEnd = html.indexOf("</section>", sectionsStart);
  assert.ok(sectionsStart >= 0 && sectionsEnd > sectionsStart);
  assert.doesNotMatch(html.slice(sectionsStart, sectionsEnd), /phone-section-icon|main-section-card/);
  assert.match(html.slice(sectionsStart, sectionsEnd), /الأقسام معروضة في الصفحة الرئيسية فقط/);
});

test("the legacy horizontal category rail stays hidden while the canonical four-column grid remains visible", () => {
  assert.match(approved, /if\(rail\)rail\.remove\(\)/);
  assert.doesNotMatch(approvedCss, /#appView #home #kulshiHomeSubcategoryRail\s*\{/);
  assert.match(approvedCss, /#appView #home #kulshiHomeCategoryGrid\{display:grid!important;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
});

test("homepage ad and member ticker placement is scoped to Home and keeps the ad zone in document flow", () => {
  assert.match(approved, /home\.insertBefore\(promo,frame\?frame\.nextSibling:home\.firstElementChild\)/);
  assert.match(approved, /home\.insertBefore\(ad,promo\.nextSibling\)/);
  assert.match(approved, /home\.insertBefore\(member,ad\.nextSibling\)/);
  assert.match(approvedCss, /\.page:not\(#home\) \.kulshi-app-promo-banner,#appView \.page:not\(#home\) \.kulshi-member-ads\{display:none!important\}/);
  assert.ok(html.includes("#home .alam-unified-ad-zone,"));
  assert.match(html, /#home \.alam-unified-ad-zone,[\s\S]*?position: static !important/);
});

test("Arabic and English switching has a real control before the app binds its click handler", () => {
  assert.match(html, /let langToggleButton=\$\("langBtn"\);[\s\S]*?langToggleButton\.id="langBtn"/);
  assert.match(html, /langToggleButton\.addEventListener\("click",[\s\S]*?localStorage\.setItem\("alam_lang",lang\)/);
  assert.match(html, /document\.documentElement\.lang=lang;document\.documentElement\.dir=lang==="ar"\?"rtl":"ltr"/);
  assert.match(homeFrame, /document\.getElementById\("langBtn"\)/);
  assert.match(homeFrame, /frameActions\.insertBefore\(languageButton,frameActions\.firstChild\)/);
  assert.match(homeFrameCss, /\.kulshi-frame-actions #langBtn\{display:inline-flex!important/);
});

test("the home header keeps the app identity, language control, notification bell, and menu without changing login authentication", () => {
  assert.match(homeFrame, /kulshi-frame-name/);
  assert.match(homeFrame, /kulshi-frame-bell/);
  assert.match(homeFrame, /bashaSideTools/);
  assert.match(login, /installLoginRefresh/);
  assert.match(login, /getAuth/);
  assert.match(html, /signInWithPhoneNumber/);
  assert.match(login, /كلشي/);
  assert.match(header, /kulshiHeaderBack/);
  assert.match(header, /window\.goBackPage/);
});

test("product cards retain the compact three-column square layout on phones", () => {
  assert.match(refreshCss, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)!important/);
  assert.match(refreshCss, /aspect-ratio:1\/1!important/);
});


test("the language switch is mounted on login first, then relocated to the visible home header", () => {
  assert.ok(html.includes('const loginMount=document.getElementById("loginView");'));
  assert.ok(html.includes("mount.insertBefore(langToggleButton,mount.firstChild);"));
  assert.ok(homeFrameCss.includes("#loginView>#langBtn{display:inline-flex!important"));
});


test("the language toggle stays on login until the app opens and returns on logout", () => {
  assert.match(homeFrame, /!app\.classList\.contains\("hidden"\).*languageButton\.parentElement!==frameActions/);
  assert.match(homeFrame, /else if\(app\.classList\.contains\("hidden"\)\)/);
  assert.match(homeFrame, /appStateObserver\.observe\(appRoot,\{attributes:true,attributeFilter:\["class"\]\}\)/);
});

test("login stays focused: no stale dated update banner or duplicate service/benefit panels", () => {
  assert.doesNotMatch(login, /20\/12\/2026|kulshiLoginV4Update|kulshi-login-v4-benefits/);
  assert.doesNotMatch(login, /kulshi-login-v4-services/);
  assert.match(login, /Keep the sign-in surface focused on authentication controls/);
  assert.match(login, /getAuth/);
  assert.match(html, /id="memberModeBtn"/);
  assert.match(html, /id="studentModeBtn"/);
  assert.match(html, /id="username"/);
  assert.match(html, /id="password"/);
  assert.match(html, /id="togglePasswordBtn"/);
});


test("legacy service rail is removed while the canonical shortcuts and financial drawer entries remain", () => {
  assert.match(approved, /if\(rail\)rail\.remove\(\)/);
  assert.match(html, /id="kulshiHomeCategoryGrid"/);
  for (const label of ["سحب الأرباح", "طلبات التحويل والطلبات", "الخدمات الرقمية والعروض", "البطاقات الإلكترونية"]) {
    assert.ok(html.includes(label), "missing financial service in the side drawer: " + label);
  }
  assert.match(html, /class="kulshi-drawer-group"><h3>الخدمات المالية والرقمية<\/h3>/);
});


test("legacy injected dashboard cannot recreate duplicate homepage shortcuts or reorder the ad area", () => {
  const refresh = readFileSync("kulshi-refresh.js", "utf8");
  assert.doesNotMatch(refresh, /kulshiHomeDashboard/);
  assert.doesNotMatch(refresh, /function start\(\)\{installHome\(\)/);
  assert.match(refresh, /function start\(\)\{installScanner\(\);installOfficialNavigation\(\);installStorefront\(\);\}/);
});
