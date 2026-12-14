import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("الواجهة العامة لا تحتوي على بيانات استلام أو أرقام مالية خاصة", () => {
  for (const file of ["index.html", "www/index.html"]) {
    const html = readFileSync(file, "utf8");
    assert.ok(!html.includes("oskarbash86@gmail.com"), file + ": PayPal account must not be public");
    assert.ok(!html.includes("07733661844"), file + ": payment/support number must not be embedded");
    assert.ok(!html.includes("m.banqi.qi.iq/shortlink/web/csb/f6vlgqz6"), file + ": private SuperQi link must not be public");
    assert.ok(!html.includes("الكلشيية"), file + ": old typo must be corrected");
    assert.ok(html.includes('href="privacy.html"'), file + ": privacy policy link must be visible");
    assert.match(html, /<select id="transportGovernorate">[\s\S]{0,1000}حلبجة/, file + ": Halabja must be selectable for transport requests");
    assert.ok(!html.includes("</script>\\n<script"), file + ": stray escaped newline between scripts");
  }
  for (const file of ["privacy.html", "www/privacy.html"]) {
    const policy = readFileSync(file, "utf8");
    assert.ok(policy.includes("سياسة الخصوصية"), file + ": Arabic privacy policy is present");
    assert.ok(policy.includes("البيانات الطبية") && policy.includes("مرفقات الوصفات"), file + ": medical data and prescription attachment privacy are described");
    assert.ok(policy.includes("الموقع الجغرافي"), file + ": location privacy is described");
  }
});

test("اسم التطبيق موحّد في الواجهة", () => {
  const web = readFileSync("index.html", "utf8");
  const android = readFileSync("www/index.html", "utf8");
  assert.match(web, /<title>كلشي يمك \| سوق وخدمات العراق<\/title>/);
  assert.match(android, /<title>كلشي يمك \| سوق وخدمات العراق<\/title>/);
  assert.ok(!android.includes("عالم الدفع الإلكتروني"));
  assert.ok(web.includes("محفظة كلشي الرقمية"));
  assert.ok(android.includes("محفظة كلشي الرقمية"));
});
