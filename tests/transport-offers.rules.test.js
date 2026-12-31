import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-transport-offers";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("transport request requires mapped pickup, mapped destination and written location descriptions", async () => {
  const customer = env.authenticatedContext("customer-1").firestore();
  const valid = {
    customerUid: "customer-1", contact: "07700000000", kind: "taxi",
    pickup: { lat: 33.3, lng: 44.4 }, pickupText: "الرمادي، شارع المستشفى",
    governorate: "الأنبار", destination: "بغداد، المنصور، شارع 14 رمضان",
    destinationText: "بغداد، المنصور، شارع 14 رمضان",
    destinationCoords: { lat: 33.31, lng: 44.41 }, notes: "",
    status: "pending", createdAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(customer, "transportRequests/request-valid-01"), valid));
  await assertFails(setDoc(doc(customer, "transportRequests/request-invalid-01"), {
    ...valid, destinationCoords: null
  }));
  await assertFails(setDoc(doc(customer, "transportRequests/request-invalid-02"), {
    ...valid, pickupText: ""
  }));
});

test("fare offers are readable only by the request customer and the offering provider", async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "transportRequests/request-offer-01"), {
      customerUid: "customer-1", status: "pending", kind: "taxi",
      pickup: { lat: 33.3, lng: 44.4 }, destinationCoords: { lat: 33.4, lng: 44.5 }
    });
    await setDoc(doc(db, "transportRequests/request-offer-01/offers/provider-1"), {
      providerUid: "provider-1", fareIQD: 12000, status: "pending"
    });
  });
  const customer = env.authenticatedContext("customer-1").firestore();
  const provider = env.authenticatedContext("provider-1").firestore();
  const stranger = env.authenticatedContext("stranger-1").firestore();
  const offerPath = "transportRequests/request-offer-01/offers/provider-1";
  await assertSucceeds(getDoc(doc(customer, offerPath)));
  await assertSucceeds(getDoc(doc(provider, offerPath)));
  await assertFails(getDoc(doc(stranger, offerPath)));
  await assertFails(setDoc(doc(provider, "transportRequests/request-offer-01/offers/provider-2"), {
    providerUid: "provider-1", fareIQD: 9000, status: "pending"
  }));
  await assertFails(updateDoc(doc(customer, offerPath), { fareIQD: 1 }));
});


test("transport provider fee settings are visible only to admins and remain server-write-only", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "transportProviderSettings/main"), {
      feeIQD: 500, updatedBy: "admin-1"
    });
  });
  const member = env.authenticatedContext("member-1").firestore();
  const admin = env.authenticatedContext("admin-1", { admin: true }).firestore();
  await assertFails(getDoc(doc(member, "transportProviderSettings/main")));
  await assertSucceeds(getDoc(doc(admin, "transportProviderSettings/main")));
  await assertFails(setDoc(doc(admin, "transportProviderSettings/main"), { feeIQD: 1 }));
});
