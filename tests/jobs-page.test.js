import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html=readFileSync("index.html","utf8");
const jobs=readFileSync("kulshi-jobs-page.js","utf8");
const rules=readFileSync("firestore.rules","utf8");
test("jobs section is loaded and backed by the existing restricted jobListings collection",()=>{
 assert.match(html,/kulshi-jobs-page\.js/);
 assert.match(jobs,/collection\("jobListings"\)/);
 assert.ok(rules.includes("match /jobListings/{listingId}"));
 assert.match(jobs,/ownerUid:user\.uid/);
 assert.match(jobs,/kind:"jobs"/);
});
test("jobs page is created as a unique page and exposes open/load handlers",()=>{
 assert.match(jobs,/id="alamWorkTransportPage"/);
 assert.match(jobs,/window\.openKulshiJobsPage=open/);
 assert.match(jobs,/window\.loadKulshiJobsPage=load/);
});
