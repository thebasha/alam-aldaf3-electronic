import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const auth = readFileSync("auth-login-standalone.js", "utf8");
const html = readFileSync("index.html", "utf8");

test("login screen hides app navigation, support tools, and footer until authentication completes", () => {
  assert.match(auth, /body:has\(#loginView:not\(\.hidden\)\) #nav[\s\S]*?display:none!important/);
  assert.match(auth, /body:has\(#loginView:not\(\.hidden\)\) \.quick-tools/);
  assert.match(auth, /body:has\(#loginView:not\(\.hidden\)\) \.footer/);
});

test("successful authentication opens the homepage and exposes app navigation", () => {
  assert.match(auth, /byId\("loginView"\)\?\.classList\.add\("hidden"\)/);
  assert.match(auth, /byId\("appView"\)\?\.classList\.remove\("hidden"\)/);
  assert.match(auth, /byId\("nav"\)\?\.classList\.remove\("hidden"\)/);
  assert.match(auth, /window\.showPage\("home"\)/);
});

test("login button remains wired to Firebase email and password authentication", () => {
  assert.match(html, /id="loginBtn"/);
  assert.match(auth, /#loginBtn/);
  assert.match(auth, /signInWithEmailAndPassword\(email, password\)/);
});
