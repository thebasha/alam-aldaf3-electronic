import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const rules = readFileSync("firestore.rules", "utf8");

test("login accepts an email or phone identifier and keeps password visibility controls", () => {
  assert.match(html, /id="username" type="text" inputmode="text"/);
  assert.match(html, /البريد الإلكتروني أو رقم الهاتف/);
  assert.match(html, /id="password" type="password"/);
  assert.match(html, /id="togglePasswordBtn"/);
  assert.match(html, /id="forgotPasswordBtn"/);
});

test("phone sign-in routes to SMS verification before requiring an email password", () => {
  const start = html.indexOf("async function login()");
  const end = html.indexOf("let inactivityTimer", start);
  assert.ok(start >= 0 && end > start);
  const login = html.slice(start, end);
  const phone = login.indexOf("const phoneIdentifier=normalizeIraqiPhone(rawIdentifier)");
  const password = login.indexOf('if(!p){setLoginStatus("أدخل كلمة المرور للمتابعة."');
  assert.ok(phone >= 0 && password > phone, "phone routing must occur before email password validation");
  assert.match(login, /phoneLoginPanel/);
  assert.match(html, /sendLoginCodeBtn/);
  assert.match(html, /confirmLoginCodeBtn/);
});

test("quick registration exposes the eight approved account roles and opens the existing signup form", () => {
  const roles = [...html.matchAll(/data-signup-role="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(roles, ["consumer", "trader", "office", "taxi", "teacher", "stadium", "doctor", "pharmacy"]);
  assert.match(html, /document\.querySelectorAll\("\[data-signup-role\]"\)/);
  assert.match(html, /select\.value=role;refreshSignupRoleFields\(\)/);
  assert.match(html, /id="signUpPanel"/);
  assert.match(html, /id="signupSubmitBtn"/);
});

test("signup role options remain aligned with Firestore's allowed requested roles", () => {
  const expected = ["consumer", "trader", "office", "taxi", "teacher", "stadium", "doctor", "pharmacy"];
  for (const role of expected) {
    assert.ok(html.includes('<option value="' + role + '"'), "missing signup option: " + role);
    assert.ok(rules.includes("'" + role + "'"), "Firestore rules do not include role: " + role);
  }
});

test("password recovery is email-based and phone recovery is not falsely presented as active", () => {
  const i = html.indexOf('$("forgotPasswordBtn").addEventListener');
  assert.ok(i >= 0);
  const handler = html.slice(i, i + 1800);
  assert.match(handler, /sendPasswordResetEmail/);
  assert.match(handler, /استعادة كلمة المرور عبر الهاتف غير مفعّلة حالياً/);
});

test("unconfigured WhatsApp and Instagram login providers stay disabled", () => {
  assert.match(html, /id="whatsappLoginBtn"[^>]*disabled/);
  assert.match(html, /id="instagramLoginBtn"[^>]*disabled/);
});
