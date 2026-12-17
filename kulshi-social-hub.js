(function(){
"use strict";
const $=id=>document.getElementById(id);
const DOC="socialHub";
let rows=[],admin=false,loaded=false;
const platforms=[
 {id:"facebook",name:"Facebook",icon:"📘",hint:"رابط صفحة أو حساب فيسبوك",kind:"url"},
 {id:"instagram",name:"Instagram",icon:"📸",hint:"رابط حساب إنستغرام",kind:"url"},
 {id:"whatsapp",name:"WhatsApp Business",icon:"🟢",hint:"رقم واتساب مع رمز الدولة، مثال 9647xxxxxxxxx",kind:"phone"}
];
function safe(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function status(t,err){const e=$("kulshiSocialState");if(e){e.textContent=t;e.style.color=err?"#b91c1c":"#137547";}}
function mount(){
 const dash=$("adminDashboard");if(!dash||$("kulshiSocialPanel"))return;
 const menu=dash.querySelector(".admin-menu");
 if(menu){const group=document.createElement("details");group.className="admin-menu-group";group.innerHTML='<summary>🌐 مركز التواصل والحسابات الاجتماعية</summary><div class="admin-menu-links"><button type="button" data-admin-tab="kulshiSocialPanel">ربط الحسابات والمشاركة الخارجية</button></div>';menu.appendChild(group);}
 const panel=document.createElement("div");panel.id="kulshiSocialPanel";panel.className="admin-panel-section hidden";panel.setAttribute("data-admin-panel","");
 panel.innerHTML=`
 <section class="panel" dir="rtl">
  <h3>🌐 مركز التواصل والحسابات الاجتماعية</h3>
  <p class="muted">أضف أكثر من صفحة أو حساب لكل منصة، واحفظ روابطها لتظهر لك عند إعداد المشاركة. لا تدخل كلمات المرور أو رموز التحقق هنا.</p>
  <div id="kulshiSocialAccounts"></div>
  <button type="button" class="secondary full" id="kulshiAddSocialAccount">＋ إضافة حساب اجتماعي</button>
  <button type="button" class="primary full" id="kulshiSaveSocialAccounts">حفظ الحسابات</button>
  <p id="kulshiSocialState" class="muted" aria-live="polite"></p>
 </section>
 <section class="panel" dir="rtl">
  <h3>📣 مشاركة إعلان أو منشور</h3>
  <div class="field"><label for="kulshiShareTitle">عنوان المنشور</label><input id="kulshiShareTitle" maxlength="120" placeholder="عنوان المنتج أو الإعلان"></div>
  <div class="field"><label for="kulshiShareText">نص المشاركة</label><textarea id="kulshiShareText" rows="4" maxlength="2000" placeholder="اكتب وصف المنتج أو الإعلان"></textarea></div>
  <div class="field"><label for="kulshiShareUrl">رابط المنتج أو المنشور (اختياري)</label><input id="kulshiShareUrl" type="url" placeholder="https://..."></div>
  <div class="field"><label for="kulshiShareAccount">الحساب الذي تريد المشاركة إليه</label><select id="kulshiShareAccount"><option value="">اختر حساباً محفوظاً</option></select></div>
  <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="kulshiShareBrand" checked> إضافة علامة صغيرة «كلشي يمك» إلى نص المشاركة</label>
  <button type="button" class="primary full" id="kulshiShareNow">مشاركة الآن</button>
  <p class="muted">تفتح المشاركة التطبيق أو نافذة المشاركة الرسمية؛ راجع المحتوى واضغط إرسال بنفسك. النشر الآلي المباشر يتطلب موافقات وواجهات API رسمية.</p>
  <p id="kulshiShareState" class="muted" aria-live="polite"></p>
 </section>
 <section class="panel" dir="rtl">
  <h3>🔐 حالة الربط الرسمي</h3>
  <p class="muted">حفظ رابط الحساب لا يمنح التطبيق صلاحية النشر داخله. الربط الآمن متعدد الحسابات عبر تسجيل الدخول الرسمي يحتاج إعداد تطبيق Meta، وعناوين OAuth، وخادماً آمناً لحفظ الرموز، ومراجعة الصلاحيات المطلوبة. لا تحفظ رموز الوصول في المتصفح أو Firestore المكشوف.</p>
  <div class="rowitem"><strong>Facebook Pages / Instagram Professional</strong><span class="badge">يتطلب OAuth وموافقة Meta</span></div>
  <div class="rowitem"><strong>WhatsApp Business Platform</strong><span class="badge">يتطلب Cloud API</span></div>
 </section>`;
 dash.appendChild(panel);
 $("kulshiAddSocialAccount").addEventListener("click",()=>addRow());
 $("kulshiSaveSocialAccounts").addEventListener("click",save);
 $("kulshiShareNow").addEventListener("click",share);
}
function addRow(item={platform:"facebook",label:"",address:""}){
 const host=$("kulshiSocialAccounts");if(!host)return;
 const row=document.createElement("div");row.className="panel";row.style.cssText="padding:10px;margin:8px 0;border:1px solid var(--line);";
 row.innerHTML='<div class="field"><label>المنصة</label><select class="ks-platform">'+platforms.map(p=>'<option value="'+p.id+'" '+(p.id===item.platform?'selected':'')+'>'+p.icon+' '+p.name+'</option>').join("")+'</select></div><div class="field"><label>اسم الحساب أو الصفحة</label><input class="ks-label" maxlength="80" placeholder="مثال: متجر الباشا" value="'+safe(item.label)+'"></div><div class="field"><label class="ks-hint">'+(platforms.find(p=>p.id===item.platform)||platforms[0]).hint+'</label><input class="ks-address" maxlength="300" value="'+safe(item.address)+'" placeholder="رابط الصفحة أو رقم واتساب"></div><button type="button" class="danger ks-remove">حذف الحساب</button>';
 row.querySelector(".ks-platform").addEventListener("change",ev=>{const p=platforms.find(x=>x.id===ev.target.value);row.querySelector(".ks-hint").textContent=p.hint;row.querySelector(".ks-address").placeholder=p.kind==="phone"?"9647xxxxxxxxx":"https://...";});
 row.querySelector(".ks-remove").addEventListener("click",()=>row.remove());host.appendChild(row);
}
function collect(){
 return [...$("kulshiSocialAccounts").children].map(r=>({platform:r.querySelector(".ks-platform").value,label:r.querySelector(".ks-label").value.trim(),address:r.querySelector(".ks-address").value.trim()})).filter(x=>x.label&&x.address).slice(0,30);
}
async function load(){
 if(loaded||typeof db==="undefined"||typeof auth==="undefined"||!auth.currentUser)return;
 try{
  const token=await auth.currentUser.getIdTokenResult(true);admin=token.claims.admin===true;
  if(!admin){status("هذه الصفحة متاحة للمدير المعتمد فقط.",true);return;}
  const snap=await db.collection("appSettings").doc(DOC).get();rows=snap.exists&&Array.isArray(snap.data().accounts)?snap.data().accounts:[];
  $("kulshiSocialAccounts").innerHTML="";rows.forEach(addRow);if(!rows.length)addRow();
  refreshSelect();loaded=true;status("تم تحميل الحسابات المحفوظة.");
 }catch(e){status("تعذر تحميل الحسابات: "+e.message,true);}
}
async function save(){
 const b=$("kulshiSaveSocialAccounts");b.disabled=true;status("جارٍ حفظ الحسابات…");
 try{const t=await auth.currentUser.getIdTokenResult(true);if(t.claims.admin!==true)throw new Error("صلاحية المدير مطلوبة.");
 rows=collect();await db.collection("appSettings").doc(DOC).set({accounts:rows,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:auth.currentUser.uid},{merge:true});refreshSelect();status("تم حفظ الحسابات بنجاح.");}
 catch(e){status("تعذر الحفظ: "+e.message,true);}finally{b.disabled=false;}
}
function refreshSelect(){
 const s=$("kulshiShareAccount");if(!s)return;s.innerHTML='<option value="">اختر حساباً محفوظاً</option>';
 rows.forEach((r,i)=>{const p=platforms.find(x=>x.id===r.platform);const o=document.createElement("option");o.value=String(i);o.textContent=(p?p.name:r.platform)+" — "+r.label;s.appendChild(o);});
}
async function share(){
 const state=$("kulshiShareState"),idx=$("kulshiShareAccount").value,account=rows[Number(idx)];
 if(!account){state.textContent="اختر حساباً محفوظاً أولاً.";return;}
 const title=$("kulshiShareTitle").value.trim(),body=$("kulshiShareText").value.trim(),url=$("kulshiShareUrl").value.trim();
 if(!title&&!body&&!url){state.textContent="اكتب عنواناً أو نصاً أو رابطاً للمشاركة.";return;}
 const branded=$("kulshiShareBrand").checked;
 const text=[title,body,url,branded?"— كلشي يمك":""].filter(Boolean).join("\n");
 try{
  if(account.platform==="whatsapp"){
   const phone=account.address.replace(/\D/g,"");
   const href="https://wa.me/"+phone+"?text="+encodeURIComponent(text);
   window.open(href,"_blank","noopener");
  }else if(account.platform==="facebook"){
   const target=encodeURIComponent(url||location.href);
   window.open("https://www.facebook.com/sharer/sharer.php?u="+target+"&quote="+encodeURIComponent([title,body,branded?"— كلشي يمك":""].filter(Boolean).join("\n")),"_blank","noopener");
  }else{
   if(navigator.share){await navigator.share({title:title||"كلشي يمك",text,url:url||undefined});}
   else{await navigator.clipboard.writeText(text);window.open("https://www.instagram.com/","_blank","noopener");}
  }
  state.textContent="تم فتح نافذة المشاركة. اختر الصفحة أو الحساب داخل المنصة ثم أكمل الإرسال بنفسك.";
 }catch(e){if(e.name!=="AbortError")state.textContent="تعذرت المشاركة: "+e.message;}
}
function boot(){
 mount();
 const tab=document.querySelector('[data-admin-tab="kulshiSocialPanel"]');
 if(tab&&!tab.dataset.ksBound){tab.dataset.ksBound="1";tab.addEventListener("click",()=>setTimeout(load,50));}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
new MutationObserver(boot).observe(document.body,{childList:true,subtree:true});
if(typeof auth!=="undefined"&&auth.onAuthStateChanged)auth.onAuthStateChanged(()=>{loaded=false;});
})();