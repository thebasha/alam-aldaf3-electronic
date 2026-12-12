import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, getDocs, collection, serverTimestamp } from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-kulshi-wallet-privacy",
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

async function check(label, promise, shouldSucceed) {
  try { await promise; if (!shouldSucceed) throw new Error("Expected denial but operation succeeded"); console.log("WALLET_RULE_PASS:", label); }
  catch (error) { if (!shouldSucceed && error.code === "permission-denied") { console.log("WALLET_RULE_PASS_DENIED:", label); return; } console.error("WALLET_RULE_FAIL:", label, error.message); throw error; }
}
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
    await setDoc(doc(db, "appSettings/traderSubscriptions"), { enabled: false });
    await setDoc(doc(db, "appSettings/secretPaymentConfig"), { paypal: "private", superQi: "private" });
  });

  const anonymous = env.unauthenticatedContext().firestore();
  const userA = env.authenticatedContext("user-a").firestore();
  const userB = env.authenticatedContext("user-b").firestore();
  const admin = env.authenticatedContext("admin-1", { admin: true }).firestore();

  await check("anonymous cannot read wallet", getDoc(doc(anonymous, "wallets/user-a")), false);
  await check("owner can read own wallet", getDoc(doc(userA, "wallets/user-a")), true);
  await check("owner cannot read another wallet", getDoc(doc(userA, "wallets/user-b")), false);
  await check("owner can read own transaction", getDoc(doc(userA, "walletTransactions/tx-a")), true);
  await check("other user cannot read transaction", getDoc(doc(userB, "walletTransactions/tx-a")), false);

  for (const path of [
    "walletPlatformRevenue/main",
    "walletVerifications/user-a",
    "walletAdminNotifications/notice-a"
  ]) {
    await check("regular user blocked from " + path, getDoc(doc(userA, path)), false);
    await check("admin can read " + path, getDoc(doc(admin, path)), true);
  }
  // Settlement account records are server-only; admins use callable functions backed by Admin SDK.
  await check("regular user blocked from settlement account", getDoc(doc(userA, "settlementAccounts/main")), false);
  await check("client admin blocked from server-only settlement account", getDoc(doc(admin, "settlementAccounts/main")), false);
  await check("signed-in user can read public subscription switch", getDoc(doc(userA, "appSettings/traderSubscriptions")), true);
  await check("signed-in user cannot read unlisted private settings", getDoc(doc(userA, "appSettings/secretPaymentConfig")), false);
  await check("admin can read private settings", getDoc(doc(admin, "appSettings/secretPaymentConfig")), true);
  await check("regular user cannot list app settings", getDocs(collection(userA, "appSettings")), false);

  await check("client cannot write wallet balance", setDoc(doc(userA, "wallets/user-a"), { uid: "user-a", balanceIQD: 999999 }), false);
  await check("admin client cannot write platform revenue", setDoc(doc(admin, "walletPlatformRevenue/main"), { totalIQD: 0 }), false);
});
