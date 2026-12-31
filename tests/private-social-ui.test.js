import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const moduleSource = readFileSync("kulshi-private-social.js", "utf8");
const css = readFileSync("kulshi-private-social.css", "utf8");

test("private social hub is mounted as a personal-profile feature and documented in About", () => {
  assert.match(html, /kulshi-private-social\.css/);
  assert.match(html, /kulshi-private-social\.js/);
  assert.match(moduleSource, /id = "kulshiPrivateSocial"/);
  assert.match(moduleSource, /bashaAboutPage/);
  assert.match(moduleSource, /التواصل الاجتماعي/);
});

test("private social client reads only uid-scoped private collections and does not write credentials", () => {
  assert.match(moduleSource, /collection\("privateSocialAccounts"\)\.doc\(user\.uid\)/);
  assert.match(moduleSource, /collection\("privateSocialPosts"\)\.doc\(user\.uid\)/);
  assert.doesNotMatch(moduleSource, /setDoc\(|addDoc\(|updateDoc\(|accessToken|refreshToken/);
  assert.match(css, /\.kulshi-private-social/);
});