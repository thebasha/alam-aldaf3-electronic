import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

const projectId = "demo-alam-wallet-security";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const records = [
      ["wallets/user-a", { balanceIQD: 100000, status: "active" }],
      ["wallets/user-b", { balanceIQD: 50000, status: "active" }],
      ["walletTransactions/tx-a", { uid: "user-a", amountIQD: -1000 }],
      ["walletTransactions/tx-b", { uid: "user-b", amountIQD: -2000 }],
      ["walletTransfers/transfer-a", { senderUid: "user-a", receiverUid: "user-b", amountIQD: 1000 }],
      ["walletDepositRequests/deposit-a", { uid: "user-a", amountIQD: 5000, status: "pending_review" }],
      ["walletWithdrawalRequests/withdrawal-a", { uid: "user-a", amountIQD: 3000, status: "pending_review" }],
      ["walletPayments/payment-a", { uid: "user-a", amountIQD: 2500, status: "paid" }],
      ["walletPlatformRevenue/main", { totalIQD: 7000 }],
      ["walletSettings/main", { transferFeeIQD: 500 }],
      ["walletNumberIndex/10000001", { uid: "user-a" }]
    ];
    for (const [path, data] of records) await setDoc(doc(db, path), data);
  });
});

after(async () => { await env?.cleanup(); });

test("المستخدم يقرأ محفظته وسجلاته فقط", async () => {
  const a = env.authenticatedContext("user-a").firestore();
  await assertSucceeds(getDoc(doc(a, "wallets/user-a")));
  await assertSucceeds(getDoc(doc(a, "walletTransactions/tx-a")));
  await assertSucceeds(getDoc(doc(a, "walletTransfers/transfer-a")));
  await assertSucceeds(getDoc(doc(a, "walletDepositRequests/deposit-a")));
  await assertSucceeds(getDoc(doc(a, "walletWithdrawalRequests/withdrawal-a")));
  await assertSucceeds(getDoc(doc(a, "walletPayments/payment-a")));
  await assertFails(getDoc(doc(a, "wallets/user-b")));
  await assertFails(getDoc(doc(a, "walletTransactions/tx-b")));
  await assertFails(getDoc(doc(a, "walletPlatformRevenue/main")));
  await assertFails(getDoc(doc(a, "walletNumberIndex/10000001")));
});

test("العميل لا يستطيع إنشاء أو تعديل أو حذف سجلات مالية أو إعدادات المحفظة", async () => {
  const db = env.authenticatedContext("user-a").firestore();
  const forbiddenWrites = [
    setDoc(doc(db, "wallets/user-a"), { balanceIQD: 999999 }),
    setDoc(doc(db, "walletTransactions/fake"), { uid: "user-a", amountIQD: 999999 }),
    setDoc(doc(db, "walletTransfers/fake"), { senderUid: "user-a", receiverUid: "user-b" }),
    setDoc(doc(db, "walletDepositRequests/fake"), { uid: "user-a", amountIQD: 1000 }),
    setDoc(doc(db, "walletWithdrawalRequests/fake"), { uid: "user-a", amountIQD: 1000 }),
    setDoc(doc(db, "walletPayments/fake"), { uid: "user-a", amountIQD: 1000 }),
    setDoc(doc(db, "walletSettings/main"), { transferFeeIQD: 0 }),
    setDoc(doc(db, "walletPlatformRevenue/main"), { totalIQD: 999999 }),
    setDoc(doc(db, "walletNumberIndex/10000002"), { uid: "user-a" })
  ];
  for (const write of forbiddenWrites) await assertFails(write);
});

test("المدير يستطيع قراءة سجلات المحفظة والإيرادات دون منح العميل صلاحية الكتابة", async () => {
  const admin = env.authenticatedContext("admin-a", { admin: true }).firestore();
  await assertSucceeds(getDoc(doc(admin, "wallets/user-a")));
  await assertSucceeds(getDoc(doc(admin, "walletPlatformRevenue/main")));
  await assertSucceeds(getDoc(doc(admin, "walletTransactions/tx-b")));
});
