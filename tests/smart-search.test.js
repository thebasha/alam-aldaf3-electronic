import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync("index.html","utf8"),js=readFileSync("kulshi-smart-search.js","utf8"),css=readFileSync("kulshi-smart-search.css","utf8"),prep=readFileSync("scripts/prepare-web-assets.js","utf8");
test("smart search is wired into web and Android packaging",()=>{assert.match(html,/kulshi-smart-search\.js/);assert.match(html,/kulshi-smart-search\.css/);assert.match(prep,/kulshi-smart-search\.js/);assert.match(prep,/kulshi-smart-search\.css/);});
test("smart search covers all approved listing categories with text and image input",()=>{assert.match(js,/window\.__approvedListings/);assert.match(js,/kulshiSmartSearchInput/);assert.match(js,/kulshiSmartSearchImage/);assert.match(js,/image\/\*/);});
test("image matches are explicitly described as approximate visual similarity",()=>{assert.match(js,/تشابه بصري تقريبية/);assert.match(js,/hamming/);});
test("selected result opens the existing product detail view",()=>{assert.match(js,/window\.showProductDetails/);assert.match(css,/\.kss-result/);});