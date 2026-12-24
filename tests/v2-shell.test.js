const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("v2/index.html", "utf8");
const css = fs.readFileSync("v2/styles.css", "utf8");
const js = fs.readFileSync("v2/app.js", "utf8");

test("V2 shell contains the twelve approved main categories", () => {
  const count = (html.match(/class="section-tile" data-section=/g) || []).length;
  assert.equal(count, 12);
  assert.match(html, /data-section="digitalTopup"/);
  assert.match(html, /data-section="promotion"/);
});

test("V2 shell has separate main destinations and no old app replacement", () => {
  for (const id of ["home", "sections", "store", "posts", "profile"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.match(html, new RegExp('data-page="' + id + '"'));
  }
  assert.match(html, /id="detailTitle"/);
  assert.match(js, /function openSection\(key\)/);
});

test("V2 shell keeps compact responsive category layout", () => {
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
});

test("V2 remains isolated and does not reinitialize or mutate Firebase data", () => {
  assert.doesNotMatch(html + js, /firebase\.initializeApp|collection\(["']users["']\)\.delete/);
  assert.match(fs.readFileSync("v2/README.md", "utf8"), /لا تستبدل التطبيق الحالي/);
});
