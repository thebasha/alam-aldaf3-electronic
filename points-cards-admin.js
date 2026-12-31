(function(){
"use strict";
const PACKS=[
 {id:"points_5",points:5,priceIQD:5500,label:"5 نقاط"},
 {id:"points_10",points:10,priceIQD:10500,label:"10 نقاط"},
 {id:"points_15",points:15,priceIQD:15500,label:"15 نقطة"}
];
const GROUPS=[
 ["taxi","أصحاب التكسي"],["delivery","أصحاب الدلفري"],["doctors","الأطباء"],["pharmacies","الصيدليات"],
 ["traders","التجار والمحلات"],["consumers","المستهلكون"],["stadiums","أصحاب الملاعب"],
 ["offices","أصحاب المكاتب"],["teachers","المدرسون"],["restaurants","المطاعم"],["other","أعضاء آخرون"]
];
const money=n=>Number(n||0).toLocaleString("en-US")+" د.ع";
const DEFAULT_PRICES={points_5:5500,points_10:10500,points_15:15500};
const node=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
const db=()=>{if(!window.firebase||!firebase.apps||!firebase.apps.length)throw new Error("خدمة الحساب غير جاهزة حالياً.");return firebase.firestore();};
const uid=()=>firebase.auth().currentUser&&firebase.auth().currentUser.uid;
const millis=value=>value&&typeof value.toMillis==="function"?value.toMillis():0;
function style(){
 if(document.getElementById("kulshi-points-manager-style"))return;
 const s=node("style");s.id="kulshi-points-manager-style";
 s.textContent="#kulshiPointsCards .points-pack-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}"+
 "#kulshiPointsCards .points-pack{border:1px solid #c9d9e7;border-radius:14px;padding:12px 6px;background:#f6fbff;color:#143b5a;font-weight:800;cursor:pointer}"+
 "#kulshiPointsCards .points-pack[aria-pressed=true]{border:2px solid #d6a32d;background:#fff8e7}"+
 "#kulshiPointsCards .points-pack small{display:block;margin-top:6px;font-weight:600}"+
 "#kulshiPointsCards input{width:100%;padding:11px;border:1px solid #cbd5df;border-radius:9px;margin:7px 0}"+
 ".kulshi-manager-group-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}"+
 ".kulshi-manager-group-tabs button{border:1px solid #cbd5df;border-radius:18px;padding:7px 10px;background:#f5f8fb;color:#183b58}"+
 ".kulshi-manager-group-tabs button[aria-pressed=true]{background:#173d5c;color:#fff}"+
 ".kulshi-manager-member,.kulshi-points-purchase{padding:10px;border:1px solid #e0e7ed;border-radius:10px;margin:7px 0;background:#fff}"+
 ".kulshi-manager-member small,.kulshi-points-purchase small{display:block;color:#5c6b78;margin-top:4px;overflow-wrap:anywhere}"+
 "@media(max-width:520px){#kulshiPointsCards .points-pack-grid{grid-template-columns:1fr}}";
 document.head.appendChild(s);
}
function ensureShop(){
 const wallet=document.getElementById("wallet");
 if(!wallet||document.getElementById("kulshiPointsCards"))return;
 const panel=node("section","panel");panel.id="kulshiPointsCards";panel.dir="rtl";
 panel.append(node("h3","","🎟️ بطاقات نقاط وعمولات كلشي يمك"));
 panel.append(node("p","muted","كل نقطة تساوي 250 د.ع. النقاط مخصصة لرسوم التطبيق والعمولات والاشتراكات المشمولة فقط، وليست رصيداً نقدياً ولا يمكن تحويلها أو شراء منتجات الأعضاء بها."));
 const balance=node("p","notice","رصيد نقاطك: جارٍ التحميل…");balance.id="kulshiPointsBalance";panel.append(balance);
 const grid=node("div","points-pack-grid");let selected=PACKS[0],prices={...DEFAULT_PRICES},pricesLoaded=false,purchasesEnabled=false;
 const renderPacks=()=>{grid.textContent="";PACKS.forEach(pack=>{const b=node("button","points-pack");b.type="button";b.dataset.pack=pack.id;b.setAttribute("aria-pressed",String(pack===selected));b.append(node("span","",pack.label),node("small","",money(prices[pack.id])));b.addEventListener("click",()=>{selected=pack;grid.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.pack===pack.id)));});grid.append(b);});};renderPacks();
 panel.append(grid);
 panel.append(node("p","muted","بعد تحويل مبلغ البطاقة إلى حساب متجر الباشا المعتمد في SuperQi، أدخل مرجع العملية. لا تُمنح النقاط إلا بعد مراجعة المدير وتأكيد وصول المبلغ فعلياً."));
 const ref=node("input");ref.id="kulshiPointsPaymentReference";ref.maxLength=120;ref.placeholder="مرجع عملية SuperQi";ref.autocomplete="off";panel.append(ref);
 const submit=node("button","secondary full","شراء البطاقات غير متاح حالياً");submit.type="button";submit.disabled=true;panel.append(submit);
 const note=node("p","muted","لا تحوّل أي مبلغ ولا ترسل طلب شراء حالياً. سيتم فتح شراء البطاقات بعد تفعيل خصم النقاط من الرسوم عبر خدمة خلفية موثوقة واختبارها.");note.id="kulshiPointsSpendingNotice";panel.append(note);
 const status=node("p","muted","");status.id="kulshiPointsPurchaseStatus";status.setAttribute("aria-live","polite");panel.append(status);
 const history=node("div","list");history.id="kulshiPointsHistory";panel.append(history);wallet.append(panel);
 async function refresh(){
  try{
   if(!uid())return;
   const d=db(),[bal,ledger,purchases]=await Promise.all([
    d.collection("memberPoints").doc(uid()).get(),
    d.collection("memberPointsLedger").where("uid","==",uid()).limit(20).get(),
    d.collection("pointsCardPurchases").where("uid","==",uid()).limit(10).get()
   ]);
   const points=bal.exists?Number(bal.data().balancePoints||0):0;
   const priceSnap=await d.collection("appSettings").doc("pointsCardPricing").get();prices={...DEFAULT_PRICES,...(priceSnap.exists?priceSnap.data():{})};purchasesEnabled=!!(priceSnap.exists&&priceSnap.data().salesEnabled===true&&priceSnap.data().redemptionEnabled===true);pricesLoaded=true;renderPacks();submit.disabled=!purchasesEnabled;submit.textContent=purchasesEnabled?"إرسال طلب شراء البطاقة":"شراء البطاقات غير متاح حالياً";
   balance.textContent="رصيد نقاطك: "+points+" نقطة · القيمة المحاسبية للرسوم: "+money(points*250);
   history.textContent="";
   purchases.docs.sort((a,b)=>millis(b.data().createdAt)-millis(a.data().createdAt)).forEach(doc=>{const p=doc.data(),row=node("div","kulshi-manager-member");row.append(node("b","",Number(p.points||0)+" نقاط · "+money(p.priceIQD)),node("small","","الحالة: "+({pending_review:"بانتظار تأكيد الاستلام",approved:"تمت الموافقة وإضافة النقاط",rejected:"مرفوض"}[p.status]||p.status)));history.append(row);});
   (ledger.docs||[]).slice(0,5).forEach(doc=>{const x=doc.data(),row=node("div","kulshi-manager-member");row.append(node("small","",(x.type==="card_purchase_credit"?"إضافة بطاقة":"حركة نقاط")+" · "+Number(x.points||0)+" نقطة"));history.append(row);});
  }catch(e){balance.textContent=e.message||"تعذر تحميل رصيد النقاط.";submit.disabled=true;}
 }
 submit.addEventListener("click",async()=>{
  submit.disabled=true;status.textContent="جارٍ تسجيل طلب البطاقة…";
  try{
   const paymentReference=ref.value.trim();if(paymentReference.length<3)throw new Error("أدخل مرجع عملية SuperQi أولاً.");
   if(!uid())throw new Error("سجّل الدخول أولاً.");
   if(!pricesLoaded)throw new Error("انتظر تحميل أسعار البطاقات أولاً.");
   if(!purchasesEnabled)throw new Error("شراء النقاط متوقف حالياً حتى يكتمل تفعيل الصرف الآمن للعمولات.");
   const pack=selected;
   const latest=await db().collection("appSettings").doc("pointsCardPricing").get();
   const latestPrices={...DEFAULT_PRICES,...(latest.exists?latest.data():{})};
   const purchasePrice=latestPrices[pack.id];
   if(!Number.isSafeInteger(purchasePrice)||purchasePrice<1000||purchasePrice>1000000||purchasePrice%250!==0)throw new Error("سعر البطاقة غير صالح حالياً؛ تواصل مع الإدارة.");
   prices[pack.id]=purchasePrice;renderPacks();
   const doc=await db().collection("pointsCardPurchases").add({uid:uid(),packageId:pack.id,points:pack.points,priceIQD:purchasePrice,currency:"IQD",paymentMethod:"superqi",paymentReference,status:"pending_review",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
   status.textContent="تم تسجيل طلب البطاقة "+doc.id.slice(0,10)+". ستضاف النقاط بعد تأكيد المدير استلام المبلغ.";
   ref.value="";await refresh();
  }catch(e){status.textContent=e.message||"تعذر إرسال الطلب.";}
  finally{submit.disabled=false;}
 });
 window.kulshiRefreshPointsCardShop=refresh;
 refresh();
}
function normalizeRole(value){
 const role=String(value||"").trim().toLowerCase().replace(/_(pending|approved|active|owner)$/g,"");
 if(["taxi","taxi_driver","driver","تكسي"].includes(role))return "taxi";
 if(["delivery","delivery_driver","courier","مندوب","دلفري"].includes(role))return "delivery";
 if(["doctor","medical","طبيب"].includes(role))return "doctors";
 if(["pharmacy","صيدلية"].includes(role))return "pharmacies";
 if(["trader","merchant","shop","seller","تاجر","محل"].includes(role))return "traders";
 if(["consumer","customer","user","مستهلك","زبون"].includes(role))return "consumers";
 if(["stadium","sports","ملعب"].includes(role))return "stadiums";
 if(["office","مكتب"].includes(role))return "offices";
 if(["teacher","مدرس"].includes(role))return "teachers";
 if(["restaurant","مطعم"].includes(role))return "restaurants";
 return "other";
}
async function referenceId(value){
 if(!window.crypto||!crypto.subtle)throw new Error("تعذر إنشاء مرجع آمن على هذا الجهاز.");
 const normalized=String(value||"").trim().replace(/\s+/g,"").toUpperCase();
 const bytes=new TextEncoder().encode("superqi:"+normalized);
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
function ensureManager(){
 const root=document.getElementById("adminWalletPanel");
 if(!root||document.getElementById("kulshiManagerMembersPanel"))return;
 const pricing=node("section","panel");pricing.id="kulshiPointsPricingPanel";pricing.dir="rtl";
 pricing.append(node("h3","","⚙️ أسعار بطاقات النقاط"));
 pricing.append(node("p","muted","يمكن للمدير رفع أو خفض سعر كل فئة بالدينار. تُحفظ الأسعار الجديدة للطلبات القادمة فقط، وتبقى طلبات الشراء السابقة على السعر الذي قُدّم به الطلب."));
 const priceInputs={};PACKS.forEach(pack=>{const label=node("label","","سعر "+pack.label+" (د.ع)");label.htmlFor="kulshiPrice_"+pack.id;const input=node("input");input.id="kulshiPrice_"+pack.id;input.type="number";input.min="1000";input.max="1000000";input.step="250";input.value=DEFAULT_PRICES[pack.id];input.inputMode="numeric";pricing.append(label,input);priceInputs[pack.id]=input;});
 const savePrices=node("button","primary full","حفظ أسعار البطاقات");savePrices.type="button";pricing.append(savePrices);
 const pricingStatus=node("p","muted","");pricing.append(pricingStatus);
 savePrices.addEventListener("click",async()=>{savePrices.disabled=true;try{const values={};for(const pack of PACKS){const value=Number(priceInputs[pack.id].value);if(!Number.isSafeInteger(value)||value<1000||value>1000000||value%250!==0)throw new Error("يجب أن يكون كل سعر رقماً صحيحاً بين 1,000 و1,000,000 ومن مضاعفات 250.");values[pack.id]=value;}await db().collection("appSettings").doc("pointsCardPricing").set({...values,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});pricingStatus.textContent="تم حفظ أسعار البطاقات الجديدة."; }catch(e){pricingStatus.textContent=e.message||"تعذر حفظ الأسعار. تأكد من صلاحية المدير.";}finally{savePrices.disabled=false;}});
 db().collection("appSettings").doc("pointsCardPricing").get().then(snap=>{if(snap.exists)PACKS.forEach(pack=>{if(Number.isSafeInteger(snap.data()[pack.id]))priceInputs[pack.id].value=snap.data()[pack.id];});}).catch(()=>{});
 root.append(pricing);
 const members=node("section","panel");members.id="kulshiManagerMembersPanel";members.dir="rtl";
 members.append(node("h3","","👥 غرفة الأعضاء والمشتركين حسب القسم"));
 members.append(node("p","muted","تقسيم الحسابات إلى فئات مستقلة مع منع تكرار العضو داخل المجموعة."));
 const total=node("p","notice","اضغط تحديث لتحميل القوائم.");total.id="kulshiManagerMembersTotal";members.append(total);
 const tabs=node("div","kulshi-manager-group-tabs");members.append(tabs);
 const list=node("div","list");members.append(list);
 let current="taxi",groups={};
 function render(){
  list.textContent="";const items=groups[current]||[];
  if(!items.length){list.append(node("div","empty","لا توجد حسابات مسجلة في هذا القسم حالياً."));return;}
  items.forEach(m=>{const row=node("article","kulshi-manager-member");row.append(node("b","",m.displayName||m.phone||m.uid),node("small","",["UID: "+m.uid,m.phone||"",m.accountType||m.requestedRole||"",m.verificationStatus||m.status||""].filter(Boolean).join(" · ")));list.append(row);});
 }
 GROUPS.forEach(([key,label])=>{const b=node("button","",label);b.type="button";b.dataset.group=key;b.setAttribute("aria-pressed",String(key===current));b.addEventListener("click",()=>{current=key;tabs.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.group===key)));render();});tabs.append(b);});
 const refresh=node("button","secondary full","تحديث قوائم الأعضاء");refresh.type="button";members.insertBefore(refresh,total.nextSibling);
 refresh.addEventListener("click",async()=>{
  refresh.disabled=true;total.textContent="جارٍ تحميل الأعضاء…";
  try{
   const d=db(),[users,providers]=await Promise.all([d.collection("users").limit(500).get(),d.collection("providerProfiles").limit(500).get()]);
   const byUid=new Map();
   function add(id,data,role){if(!id)return;const prior=byUid.get(id)||{uid:id,roles:[]};const normalized=normalizeRole(role||data.requestedRole||data.accountType||data.role);if(!prior.roles.includes(normalized))prior.roles.push(normalized);prior.displayName=prior.displayName||data.displayName||data.name||data.nickname||data.businessName;prior.phone=prior.phone||data.phone;prior.accountType=prior.accountType||data.accountType;prior.requestedRole=prior.requestedRole||data.requestedRole;prior.verificationStatus=prior.verificationStatus||data.verificationStatus;prior.status=prior.status||data.status;byUid.set(id,prior);}
   users.docs.forEach(doc=>add(doc.id,doc.data(),doc.data().requestedRole||doc.data().accountType||doc.data().role));
   providers.docs.forEach(doc=>{const data=doc.data();add(data.uid||doc.id,data,data.role);});
   groups={taxi:[],delivery:[],doctors:[],pharmacies:[],traders:[],consumers:[],stadiums:[],offices:[],teachers:[],restaurants:[],other:[]};
   byUid.forEach(m=>{const roles=m.roles.filter(x=>groups[x]);(roles.length?roles:["other"]).forEach(role=>groups[role].push(m));});
   Object.values(groups).forEach(rows=>rows.sort((a,b)=>String(a.displayName||a.phone||"").localeCompare(String(b.displayName||b.phone||""),"ar")));
   total.textContent="إجمالي الحسابات الفريدة: "+byUid.size+(users.size===500||providers.size===500?" · النتائج محدودة بأول 500 سجل من كل مصدر":"");
   render();
  }catch(e){total.textContent=e.message||"تعذر تحميل قوائم الأعضاء. تأكد من صلاحية المدير.";}
  finally{refresh.disabled=false;}
 });
 root.append(members);
 const panel=node("section","panel");panel.id="kulshiPointsAdminPanel";panel.dir="rtl";
 panel.append(node("h3","","🎟️ مراجعة بطاقات النقاط"));
 panel.append(node("p","muted","لا تعتمد الطلب إلا بعد التحقق من وصول المبلغ فعلياً إلى حساب SuperQi التجاري."));
 const queue=node("div","list");panel.append(queue);
 const qbtn=node("button","secondary full","تحديث طلبات البطاقات");qbtn.type="button";panel.insertBefore(qbtn,queue);
 qbtn.addEventListener("click",async()=>{
  qbtn.disabled=true;queue.textContent="جارٍ تحميل الطلبات…";
  try{
   const snap=await db().collection("pointsCardPurchases").where("status","==","pending_review").limit(100).get();
   queue.textContent="";
   snap.docs.sort((a,b)=>millis(a.data().createdAt)-millis(b.data().createdAt)).forEach(doc=>{
    const p=doc.data(),row=node("article","kulshi-points-purchase");
    row.append(node("b","",Number(p.points)+" نقاط · "+money(p.priceIQD)));
    row.append(node("small","","الحساب: "+p.uid+" · مرجع العضو: "+p.paymentReference));
    const approve=node("button","primary","تأكيد الاستلام ومنح النقاط");approve.type="button";
    const reject=node("button","secondary","رفض الطلب");reject.type="button";
    approve.addEventListener("click",async()=>{
     const amount=Number(prompt("أدخل المبلغ الذي استلمته فعلياً. المطلوب: "+money(p.priceIQD)));
     if(amount!==Number(p.priceIQD)){alert("المبلغ غير مطابق؛ لم تُمنح النقاط.");return;}
     const receivedReference=prompt("أدخل مرجع الاستلام الذي تحققت منه داخل SuperQi:");if(!receivedReference)return;
     const normalizedReference=receivedReference.trim().replace(/\s+/g,"").toUpperCase();
     if(normalizedReference.length<3||normalizedReference.length>120){alert("مرجع الاستلام يجب أن يكون بين 3 و120 حرفاً.");return;}
     approve.disabled=true;
     try{
      const refId=await referenceId(normalizedReference),d=db(),purchaseRef=d.collection("pointsCardPurchases").doc(doc.id),refRef=d.collection("pointsCardPaymentReferences").doc(refId),balanceRef=d.collection("memberPoints").doc(p.uid),ledgerRef=d.collection("memberPointsLedger").doc(doc.id);
      await d.runTransaction(async tx=>{
       const [purchaseSnap,referenceSnap,balanceSnap]=await Promise.all([tx.get(purchaseRef),tx.get(refRef),tx.get(balanceRef)]);
       if(!purchaseSnap.exists||purchaseSnap.data().status!=="pending_review")throw new Error("تمت مراجعة هذا الطلب مسبقاً.");
       const purchase=purchaseSnap.data(),pack=PACKS.find(x=>x.id===purchase.packageId);
       if(!pack||purchase.points!==pack.points||!Number.isSafeInteger(purchase.priceIQD)||purchase.priceIQD<1000||purchase.priceIQD>1000000||amount!==purchase.priceIQD)throw new Error("بيانات البطاقة أو المبلغ غير مطابق.");
       if(referenceSnap.exists)throw new Error("مرجع الاستلام مستخدم مسبقاً.");
       const old=balanceSnap.exists?Number(balanceSnap.data().balancePoints||0):0;if(!Number.isSafeInteger(old)||old<0||old>100000000)throw new Error("رصيد النقاط الحالي غير صالح.");
       const now=firebase.firestore.FieldValue.serverTimestamp();
       tx.set(balanceRef,{uid:p.uid,balancePoints:old+pack.points,totalGrantedPoints:(Number(balanceSnap.data()?.totalGrantedPoints)||0)+pack.points,updatedAt:now},{merge:true});
       tx.set(ledgerRef,{uid:p.uid,type:"card_purchase_credit",points:pack.points,amountEquivalentIQD:pack.points*250,balanceAfterPoints:old+pack.points,purchaseId:doc.id,priceIQD:pack.priceIQD,createdAt:now});
       tx.set(refRef,{purchaseId:doc.id,uid:p.uid,reference:normalizedReference,confirmedBy:uid(),createdAt:now});
       tx.update(purchaseRef,{status:"approved",receivedAmountIQD:amount,receivedReference:normalizedReference,reviewedBy:uid(),reviewedAt:now});
      });
      alert("تم تأكيد الاستلام وإضافة النقاط.");
      qbtn.click();
     }catch(e){alert(e.message||"تعذر اعتماد البطاقة.");approve.disabled=false;}
    });
    reject.addEventListener("click",async()=>{
     if(!confirm("هل تريد رفض طلب البطاقة؟"))return;reject.disabled=true;
     try{await doc.ref.update({status:"rejected",reviewedBy:uid(),reviewedAt:firebase.firestore.FieldValue.serverTimestamp()});qbtn.click();}
     catch(e){alert(e.message||"تعذر رفض الطلب.");reject.disabled=false;}
    });
    row.append(approve,reject);queue.append(row);
   });
   if(!queue.children.length)queue.append(node("div","empty","لا توجد طلبات بطاقات معلقة."));
  }catch(e){queue.textContent=e.message||"تعذر تحميل طلبات البطاقات.";}
  finally{qbtn.disabled=false;}
 });
 root.append(panel);
}
function start(){if(!window.firebase||!firebase.apps||!firebase.apps.length)return;style();ensureShop();ensureManager();}
function boot(){
 start();
 if(window.firebase&&firebase.auth)firebase.auth().onAuthStateChanged(()=>{start();if(window.kulshiRefreshPointsCardShop)window.kulshiRefreshPointsCardShop();});
 const observer=new MutationObserver(()=>{ensureShop();ensureManager();});
 if(document.body)observer.observe(document.body,{childList:true,subtree:true});
 window.addEventListener("pageshow",start);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();