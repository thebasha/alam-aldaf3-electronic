import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-kulshi-wallet-privacy",
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("بيانات المحفظة والمالية لا يقرأها إلا صاحبها أو المدير المخوّل", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "wallets/user-a"), { uid: "user-a", balanceIQD: 25000 });
    await setDoc(doc(db, "wallets/user-b"), { uid: "user-b", balanceIQD: 90000 });
    await setDoc(doc(db, "walletTransactions/tx-a"), { uid: "user-a", amountIQD: 1000 });
    await setDoc(doc(db, "walletPlatformRevenue/main"), { totalIQD: 500000 });
    await setDoc(doc(db, "walletVerifications/user-a"), { status: "pending" });
    await setDoc(doc(db, "walletAdminNotifications/notice-a"), { message: "private" });
    await setDoc(doc(db, "settlementAccounts/main"), { accountNumber: "private-account" });
  });

  const anonymous = env.unauthenticatedContext().firestore();
  const userA = env.authenticatedContext("user-a").firestore();
  const userB = env.authenticatedContext("user-b").firestore();
  const admin = env.authenticatedContext("admin-1", { admin: true }).firestore();

  await assertFails(getDoc(doc(anonymous, "wallets/user-a")));
  await assertSucceeds(getDoc(doc(userA, "wallets/user-a")));
  await assertFails(getDoc(doc(userA, "wallets/user-b")));
  await assertSucceeds(getDoc(doc(userA, "walletTransactions/tx-a")));
  await assertFails(getDoc(doc(userB, "walletTransactions/tx-a")));

  for (const path of [
    "walletPlatformRevenue/main",
    "walletVerifications/user-a",
    "walletAdminNotifications/notice-a"
  ]) {
    await assertFails(getDoc(doc(userA, path)));
    await assertSucceeds(getDoc(doc(admin, path)));
  }
  // Settlement account records are server-only; admins use callable functions backed by Admin SDK.
  await assertFails(getDoc(doc(userA, "settlementAccounts/main")));
  await assertFails(getDoc(doc(admin, "settlementAccounts/main")));

  await assertFails(setDoc(doc(userA, "wallets/user-a"), { uid: "user-a", balanceIQD: 999999 }));
  await assertFails(setDoc(doc(admin, "walletPlatformRevenue/main"), { totalIQD: 0 }));
});
