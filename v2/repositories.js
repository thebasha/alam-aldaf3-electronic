(() => {
  "use strict";
  const fb = () => window.KulshiFirebase;
  const db = async () => { await fb().ready; return fb().db; };
  const authUser = () => fb().auth && fb().auth.currentUser;
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const rows = snap => snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  async function getProfile(uid) {
    const store = await db(), snap = await store.collection("users").doc(uid).get();
    return snap.exists ? { uid, ...snap.data() } : { uid };
  }
  async function list(query, limit = 40) {
    const snap = await query.limit(limit).get();
    return rows(snap);
  }
  async function listSection(key) {
    const store = await db(), user = authUser();
    if (!user) throw new Error("سجّل الدخول لعرض محتوى الأقسام.");
    switch (key) {
      case "medical": {
        const [health, pharmacies] = await Promise.all([
          list(store.collection("healthcareProviders").where("verificationStatus", "==", "verified")),
          list(store.collection("providerProfiles").where("role", "==", "pharmacy").where("published", "==", true))
        ]);
        return [...health, ...pharmacies];
      }
      case "booking":
        return list(store.collection("stadiums").where("published", "==", true));
      case "jobs":
        return list(store.collection("jobListings").where("status", "==", "active"));
      case "traders":
      case "offices":
      case "taxi":
      case "teachers": {
        const role = ({traders:"trader",offices:"office",taxi:"taxi",teachers:"teacher"})[key];
        return list(store.collection("providerProfiles").where("role", "==", role).where("published", "==", true));
      }
      case "energy":
      case "realestate": {
        const items = await list(store.collection("serviceListings").where("status", "==", "active"), 80);
        const keywords = key === "energy" ? ["energy","solar","طاقة","كهرب","شمسي"] : ["realestate","property","عقار","بناء"];
        return items.filter(item => {
          const value = String(item.section || item.category || item.serviceType || "").toLowerCase();
          return keywords.some(word => value.includes(word));
        });
      }
      case "shopping": {
        const token = await user.getIdTokenResult();
        if (token.claims.admin !== true) throw new Error("قواعد Firestore الحالية تقصر قراءة مجموعة المنتجات listings على المدير. لم نفتح البيانات للعامة لتجاوز الخصوصية.");
        return list(store.collection("listings").where("status", "==", "approved"), 80);
      }
      case "friday":
        return list(store.collection("feedPosts"), 30);
      case "digitalTopup":
        return list(store.collection("orders").where("uid", "==", user.uid), 30);
      case "promotion":
        return list(store.collection("serviceListings").where("status", "==", "active"), 40);
      case "assistant":
        return fb().callable("aiGetHistory", {});
      default:
        return [];
    }
  }
  async function getMyOrders() {
    const store = await db(), user = authUser();
    if (!user) throw new Error("سجّل الدخول أولاً.");
    return list(store.collection("orders").where("uid", "==", user.uid), 40);
  }
  async function getMyWallet() {
    const store = await db(), user = authUser();
    if (!user) throw new Error("سجّل الدخول أولاً.");
    await fb().callable("ensureWallet", {});
    const snap = await store.collection("wallets").doc(user.uid).get();
    return snap.exists ? snap.data() : null;
  }
  async function getMyTaxiRequests() {
    const store = await db(), user = authUser();
    if (!user) throw new Error("سجّل الدخول أولاً.");
    const [taxi, transport] = await Promise.all([
      list(store.collection("taxiRequests").where("customerUid", "==", user.uid), 30),
      list(store.collection("transportRequests").where("customerUid", "==", user.uid), 30)
    ]);
    return [...taxi.map(x => ({...x, source:"taxi"})), ...transport.map(x => ({...x, source:"transport"}))];
  }
  async function getAdminSnapshot() {
    const user = authUser();
    if (!user) throw new Error("سجّل الدخول أولاً.");
    const token = await user.getIdTokenResult(true);
    if (token.claims.admin !== true) throw new Error("هذه الصفحة مخصصة للمدير المعتمد.");
    const names = ["getWalletAdminFinance", "listWalletAdminQueue", "listSettlementAccounts", "listWalletAdminNotifications"];
    const results = await Promise.allSettled(names.map(name => fb().callable(name, {})));
    return Object.fromEntries(names.map((name, i) => [name, results[i].status === "fulfilled" ? results[i].value : { unavailable: results[i].reason && results[i].reason.message }]));
  }
  window.KulshiData = { getProfile, listSection, getMyOrders, getMyWallet, getMyTaxiRequests, getAdminSnapshot, escapeHtml };
})();
