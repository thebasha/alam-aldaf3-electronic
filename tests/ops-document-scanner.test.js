import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html=readFileSync("index.html","utf8"),js=readFileSync("kulshi-ops-scanner.js","utf8"),css=readFileSync("kulshi-ops-scanner.css","utf8"),prep=readFileSync("scripts/prepare-web-assets.js","utf8");
test("OPS and scanner assets are wired into web and Android packaging",()=>{assert.match(html,/kulshi-ops-scanner\.js/);assert.match(html,/kulshi-ops-scanner\.css/);assert.match(prep,/kulshi-ops-scanner\.js/);assert.match(prep,/kulshi-ops-scanner\.css/);});
test("OPS offers scanner, payments, local files and sales destinations",()=>{for(const key of ["ops","scanner","payments","files","sales"])assert.ok(js.includes('data-kos-go="'+key+'"'));assert.match(js,/kulshiOpsPage/);assert.match(js,/kulshiScannerPage/);});
test("scanner provides camera, image upload, page ordering and rotation",()=>{assert.match(js,/getUserMedia/);assert.match(js,/accept="image\/\*" multiple/);assert.match(js,/"up"/);assert.match(js,/"down"/);assert.match(js,/"rotate"/);assert.match(js,/"delete"/);});
test("PDF generation is A4 and local-only",()=>{assert.match(js,/MediaBox \[0 0 595\.28 841\.89\]/);assert.match(js,/application\/pdf/);assert.match(js,/لم يُرفع إلى أي خادم/);});
test("the UI explicitly discloses advanced correction is not enabled",()=>{assert.match(js,/تصحيح المنظور التلقائي المتقدم/);assert.match(css,/#kulshiScannerPage/);});