(function(){
"use strict";
const PACKS=[
 {id:"points_5",points:5,priceIQD:5500,label:"5 نقاط"},
 {id:"points_10",points:10,priceIQD:10500,label:"10 نقاط"},
 {id:"points_15",points:15,priceIQD:15500,label:"15 نقطة"}
];
const GROUPS=[
 ["taxi","أصحاب التكسي"],["doctors","الأطباء"],["pharmacies","الصيدليات"],
 ["traders","التجار والمحلات"],["consumers","المستهلكون"],["stadiums","أصحاب الملاعب"],
 ["offices","أصحاب المكاتب"],["teachers","المدرسون"],["restaurants","المطاعم"],["other","أعضاء آخرون"]
];
const money=n=>Number(n||0).toLocaleString("en-US")+" د.ع";
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function functions(){if(!window.firebase||!firebase.apps||!firebase.apps.length)throw new Error("خدمات الحساب غير جاهزة حالياً.");return firebase.functions();}
function requestId(){return window.crypto&&crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"req"+Date.now()+Math.random().toString(36).slice(2,18);}
function style(){
 if(document.getElementById("kulshi-points-manager-style"))return;
 const s=el("style");s.id="kulshi-points-manager-style";s.textContent=
 "#kulshiPointsCards .points-pack-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}"+
 "#kulshiPointsCards .points-pack{border:1px solid #c9d9e7;border-radius:14px;padding:12px 6px;background:#f6fbff;color:#143b5a;font-weight:800;cursor:pointer}"+
 "#kulshiPointsCards .points-pack[aria-pressed=true]{border:2px solid #d6a32d;background:#fff8e7}"+
 "#kulshiPointsCards .points-pack small{display:block;margin-top:6px;font-weight:600}"+
 "#kulshiPointsCards input,#kulshiPointsCards select{width:100%;padding:11px;border:1px solid #cbd5df;border-radius:9px;margin:7px 0}"+
 ".kulshi-manager-group-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}"+
 ".kulshi-manager-group-tabs button{border:1px solid #cbd5df;border-radius:18px;padding:7px 10px;background:#f5f8fb;color:#183b58}"+
 ".kulshi-manager-group-tabs button[aria-pressed=true]{background:#173d5c;color:#fff}"+
 ".kulshi-manager-member,.kulshi-points-purchase{padding:10px;border:1px solid #e0e7ed;border-radius:10px;margin:7px 0;background:#fff}"+
 ".kulshi-manager-member small,.kulshi-points-purchase small{display:block;color:#5c6b78;margin-top:4px;overflow-wrap:anywhere}"+
 "@media(max-width:420px){#kulshiPointsCards .points-pack-grid{grid-template-columns:1fr}}";
 document.head.appendChild(s);
}
function addPointsCardShop(){
 const wallet=document.getElementById("wallet");if(!wallet||document.getElementById("kulshiPointsCards"))return;
 const panel=el("section","panel");panel.id="kulshiPointsCards";panel.dir="rtl";
 panel.append(el("h3","","🎟️ بطاقات نقاط وعمولات كلشي يمك"));
 panel.append(el("p","muted","كل نقطة تساوي 250 د.ع. مثال: عمولة 500 د.ع = نقطتين. النقاط مخصصة لعمولات التطبيق والحجوزات والتكسي والاشتراكات المشمولة فقط. لا يمكن تحويلها إلى عضو آخر أو استخدامها لشراء منتجات الأعضاء."));
 const balance=el("p","notice","رصيد نقاطك: جارٍ التحميل…");balance.id="kulshiPointsBalance";panel.append(balance);
 const grid=el("div","points-pack-grid");let selected=PACKS[0];
 PACKS.forEach(pack=>{const b=el("button","points-pack");b.type="button";b.setAttribute("aria-pressed",String(pack.id===selected.id));b.append(el("span","",pack.label));b.append(el("small","",money(pack.priceIQD)));b.addEventListener("click",()=>{selected=pack;grid.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.pack===pack.id)));});b.dataset.pack=pack.id;grid.append(b);});
 panel.append(grid);
 panel.append(el("p","muted","بعد الدفع إلى حساب متجر الباشا المعتمد في SuperQi، أدخل مرجع العملية. لا تُمنح النقاط إلا بعد تأكيد المدير استلام المبلغ."));
 const ref=el("input");ref.id="kulshiPointsPaymentReference";ref.maxLength=120;ref.placeholder="مرجع عملية SuperQi";ref.autocomplete="off";panel.append(ref);
 const submit=el("button","primary full","إرسال طلب شراء البطاقة");submit.type="button";panel.append(submit);
 const status=el("p","muted","");status.id="kulshiPointsPurchaseStatus";status.setAttribute("aria-live","polite");panel.append(status);
 const history=el("div","list");history.id="kulshiPointsHistory";panel.append(history);
 wallet.append(panel);
 async function refresh(){
  try{const data=await functions().httpsCallable("getMyPointsBalance")({});balance.textContent="رصيد نقاطك: "+Number(data.data.balancePoints||0)+" نقطة · تعادل "+(Number(data.data.balancePoints||0)*250).toLocaleString("en-US")+" د.ع للعمولات";
   history.textContent="";(data.data.purchases||[]).slice(0,5).forEach(p=>{const row=el("div","kulshi-manager-member");row.append(el("b","",Number(p.points||0)+" نقاط · "+money(p.priceIQD)));row.append(el("small","", "الحالة: "+String(p.status||"قيد المراجعة")));history.append(row);});
  }catch(e){balance.textContent=e.message||"تعذر تحميل رصيد النقاط.";}
 }
 submit.addEventListener("click",async()=>{submit.disabled=true;status.textContent="جارٍ إرسال الطلب…";try{
  const paymentReference=ref.value.trim();if(paymentReference.length<3)throw new Error("أدخل مرجع عملية SuperQi أولاً.");
  const result=await functions().httpsCallable("requestPointsCardPurchase")({packageId:selected.id,paymentReference,requestId:requestId()});
  status.textContent="تم تسجيل طلب البطاقة ("+result.data.purchaseId.slice(0,10)+"). تُضاف النقاط بعد تأكيد الاستلام من المدير.";
  ref.value="";await refresh();
 }catch(e){status.textContent=e.message||"تعذر إرسال الطلب.";}finally{submit.disabled=false;}});
 refresh();
}
function addManagerTools(){
 const root=document.getElementById("adminWalletPanel");if(!root||document.getElementById("kulshiManagerMembersPanel"))return;
 const members=el("section","panel");members.id="kulshiManagerMembersPanel";members.dir="rtl";
 members.append(el("h3","","👥 غرفة الأعضاء والمشتركين حسب القسم"));
 members.append(el("p","muted","قوائم منفصلة حسب نوع العضوية، مع منع تكرار العضو داخل القسم نفسه."));
 const total=el("p","notice","اضغط تحديث لتحميل القوائم.");total.id="kulshiManagerMembersTotal";members.append(total);
 const tabs=el("div","kulshi-manager-group-tabs");tabs.id="kulshiManagerGroupTabs";members.append(tabs);
 const list=el("div","list");list.id="kulshiManagerMembersList";members.append(list);
 let current="taxi",data={};
 function render(){
  list.textContent="";const items=data[current]||[];
  if(!items.length){list.append(el("div","empty","لا يوجد أعضاء مسجلون في هذا القسم حالياً."));return;}
  items.forEach(m=>{const row=el("article","kulshi-manager-member");row.append(el("b","",m.displayName||m.phone||m.uid));row.append(el("small","",["UID: "+m.uid,m.phone||"",m.accountType||m.requestedRole||"",m.verificationStatus||m.status||""].filter(Boolean).join(" · ")));list.append(row);});
 }
 GROUPS.forEach(([key,label])=>{const b=el("button","",label);b.type="button";b.addEventListener("click",()=>{current=key;tabs.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.group===key)));render();});b.dataset.group=key;b.setAttribute("aria-pressed",String(key===current));tabs.append(b);});
 const refresh=el("button","secondary full","تحديث قوائم الأعضاء");refresh.type="button";members.insertBefore(refresh,total.nextSibling);
 refresh.addEventListener("click",async()=>{refresh.disabled=true;total.textContent="جارٍ تحميل الأعضاء…";try{const result=await functions().httpsCallable("listManagerMembers")({});data=result.data.groups||{};total.textContent="إجمالي الحسابات الفريدة: "+Number(result.data.totalMembers||0)+(result.data.truncated?" · النتائج محدودة بأول 500 سجل لكل مجموعة مصدر":"");render();}catch(e){total.textContent=e.message||"تعذر تحميل قوائم الأعضاء.";}finally{refresh.disabled=false;}});
 const points=el("section","panel");points.id="kulshiPointsAdminPanel";points.dir="rtl";
 points.append(el("h3","","🎟️ مراجعة بطاقات النقاط"));
 points.append(el("p","muted","لا تعتمد الطلب إلا بعد فحص وصول المبلغ فعلياً داخل حساب SuperQi التجاري."));
 const q=el("div","list");q.id="kulshiPointsAdminQueue";q.append(el("div","empty","اضغط تحديث لتحميل طلبات البطاقات."));points.append(q);
 const qbtn=el("button","secondary full","تحديث طلبات البطاقات");qbtn.type="button";points.insertBefore(qbtn,q);
 qbtn.addEventListener("click",async()=>{qbtn.disabled=true;q.textContent="جارٍ تحميل الطلبات…";try{const result=await functions().httpsCallable("listPointsCardPurchaseQueue")({});q.textContent="";(result.data.purchases||[]).forEach(p=>{
  const row=el("article","kulshi-points-purchase");row.append(el("b","",Number(p.points)+" نقاط · "+money(p.priceIQD)));
  row.append(el("small","", "الحساب: "+p.uid+" · مرجع العضو: "+p.paymentReference+" · "+new Date(p.createdAt&&p.createdAt._seconds?p.createdAt._seconds*1000:Date.now()).toLocaleString("ar-IQ")));
  const approve=el("button","primary","تأكيد الاستلام ومنح النقاط");approve.type="button";
  const reject=el("button","secondary","رفض الطلب");reject.type="button";
  approve.addEventListener("click",async()=>{const amount=Number(prompt("أدخل المبلغ الذي استلمته فعلياً. المطلوب: "+money(p.priceIQD)));if(amount!==Number(p.priceIQD)){alert("المبلغ غير مطابق؛ لم تُمنح النقاط.");return;}const receivedReference=prompt("أدخل مرجع الاستلام الذي تحققت منه داخل SuperQi:");if(!receivedReference)return;approve.disabled=true;try{await functions().httpsCallable("reviewPointsCardPurchase")({purchaseId:p.id,decision:"approve",receivedConfirmed:true,receivedAmountIQD:amount,receivedReference});alert("تم منح النقاط للحساب بعد التأكيد.");qbtn.click();}catch(e){alert(e.message||"تعذر اعتماد البطاقة.");approve.disabled=false;}});
  reject.addEventListener("click",async()=>{if(!confirm("هل تريد رفض طلب البطاقة؟"))return;reject.disabled=true;try{await functions().httpsCallable("reviewPointsCardPurchase")({purchaseId:p.id,decision:"reject"});qbtn.click();}catch(e){alert(e.message||"تعذر رفض الطلب.");reject.disabled=false;}});
  row.append(approve,reject);q.append(row);
 });if(!q.children.length)q.append(el("div","empty","لا توجد طلبات بطاقات معلقة."));}catch(e){q.textContent=e.message||"تعذر تحميل الطلبات.";}finally{qbtn.disabled=false;}});
 root.append(members,points);
}
function start(){style();addPointsCardShop();addManagerTools();}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
const observer=new MutationObserver(()=>{addPointsCardShop();addManagerTools();});
if(document.body)observer.observe(document.body,{childList:true,subtree:true});
window.addEventListener("pageshow",start);
})();