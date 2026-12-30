/* Jobs and employment section backed by the existing jobListings Firestore rules. */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 let filter="all",loading=false;
 function ensurePage(){
  let page=$("alamWorkTransportPage");
  if(page)return page;
  const app=$("appView");if(!app)return null;
  page=document.createElement("section");page.id="alamWorkTransportPage";page.className="page";page.dir="rtl";
  page.innerHTML='<div class="store-head"><h2>💼 العمل والوظائف</h2><p>اعرض فرصة عمل أو ابحث عن فرصة مناسبة. لا تُنشر بياناتك إلا عند إرسال الإعلان.</p></div>'+
   '<div class="kulshi-jobs-toolbar"><button type="button" class="active" data-jobs-filter="all">الكل</button><button type="button" data-jobs-filter="offer">فرص عمل</button><button type="button" data-jobs-filter="seeking">باحثون عن عمل</button></div>'+
   '<div class="panel kulshi-jobs-form"><h3>＋ إضافة إعلان عمل</h3><form id="kulshiJobForm">'+
   '<div class="field"><label for="kulshiJobType">نوع الإعلان</label><select id="kulshiJobType" required><option value="offer">أعرض فرصة عمل</option><option value="seeking">أبحث عن عمل</option></select></div>'+
   '<div class="field"><label for="kulshiJobTitle">عنوان الوظيفة أو المهارة</label><input id="kulshiJobTitle" maxlength="100" required placeholder="مثال: موظف مبيعات / أبحث عن عمل محاسبة"></div>'+
   '<div class="field"><label for="kulshiJobArea">المنطقة</label><input id="kulshiJobArea" maxlength="80" required placeholder="المحافظة والمنطقة"></div>'+
   '<div class="field"><label for="kulshiJobDetails">التفاصيل</label><textarea id="kulshiJobDetails" maxlength="700" placeholder="اكتب تفاصيل مختصرة عن العمل أو خبرتك"></textarea></div>'+
   '<div class="field"><label for="kulshiJobContact">رقم التواصل</label><input id="kulshiJobContact" type="tel" maxlength="40" minlength="7" required placeholder="رقم الهاتف للتواصل"></div>'+
   '<button class="primary full" id="kulshiJobSubmit" type="submit">نشر إعلان العمل</button><p id="kulshiJobStatus" class="muted" role="status" aria-live="polite"></p></form></div>'+
   '<div class="section-head"><h3>الإعلانات المتاحة</h3><button type="button" class="secondary" id="kulshiJobsRefresh">تحديث</button></div>'+
   '<div id="kulshiJobsList" class="list"><div class="empty">اضغط تحديث لعرض الإعلانات.</div></div>' +
   '<section class="panel kulshi-construction-panel"><h3>🏗️ طلب مقاولة وأعمال بناء</h3><p class="muted">اطلب كوادر متخصصة للبناء أو اللبخ أو البياض أو الجص. تصلك تفاصيل الطلب بشكل خاص إلى إدارة التطبيق.</p>' +
   '<form id="kulshiConstructionForm">' +
   '<div class="field"><label for="kcWorkType">نوع العمل</label><select id="kcWorkType" required><option value="building">بناء منزل / هيكل</option><option value="plastering">لبخ</option><option value="painting">بياض</option><option value="gypsum">جص وديكورات</option><option value="multiple">أكثر من خدمة / مقاولة كاملة</option></select></div>' +
   '<div class="field"><label for="kcCountry">الدولة</label><input id="kcCountry" maxlength="80" required placeholder="الدولة"></div>' +
   '<div class="field"><label for="kcCity">المحافظة / المدينة / المنطقة</label><input id="kcCity" maxlength="140" required placeholder="المحافظة، المدينة، الحي"></div>' +
   '<div class="field"><label for="kcAreaSqm">المساحة بالمتر المربع</label><input id="kcAreaSqm" type="number" min="1" max="100000" step="0.1" required placeholder="مثال: 250"></div>' +
   '<div class="field"><label for="kcDetails">تفاصيل العمل المطلوب</label><textarea id="kcDetails" maxlength="2000" required placeholder="نوع البناء، عدد الطوابق، حالة المنزل، المواد المطلوبة، القياسات وأي تفاصيل مهمة"></textarea></div>' +
   '<div class="field"><label for="kcStartDate">موعد البدء المطلوب</label><input id="kcStartDate" type="date"></div>' +
   '<div class="field"><label for="kcContact">رقم التواصل</label><input id="kcContact" type="tel" minlength="7" maxlength="40" required placeholder="رقم الهاتف"></div>' +
   '<button class="primary full" id="kcSubmit" type="submit">إرسال طلب المقاولة</button><p id="kcStatus" class="muted" role="status" aria-live="polite"></p></form></section>' +
   '<section class="panel kulshi-construction-manager hidden" id="kulshiConstructionManager"><h3>🔐 إدارة طلبات المقاولات الخاصة بك</h3><p class="muted">هذه القائمة تظهر لحساب المدير فقط. حدّد سعر المتر واتفاق الكادر وحالة المشروع.</p><div id="kcManagerList" class="list"><div class="empty">جارٍ تحميل الطلبات…</div></div></section>';
  app.appendChild(page);
  page.addEventListener("click",e=>{const b=e.target.closest("[data-jobs-filter]");if(!b)return;filter=b.dataset.jobsFilter;page.querySelectorAll("[data-jobs-filter]").forEach(x=>x.classList.toggle("active",x===b));load();});
  $("kulshiJobsRefresh").addEventListener("click",load);
  $("kulshiJobForm").addEventListener("submit",publish);
  $("kulshiConstructionForm").addEventListener("submit",submitConstruction);
  $("kulshiConstructionManager").addEventListener("click",saveConstructionUpdateClick);
  $("kulshiConstructionManager").addEventListener("input",updateConstructionEstimate);
  return page;
 }
 function currentUser(){return (typeof auth!=="undefined"&&auth&&auth.currentUser)|| (window.auth&&window.auth.currentUser)||null;}
 function firestore(){return (typeof db!=="undefined"&&db)||window.db||null;}
 function status(message,bad){const el=$("kulshiJobStatus");if(el){el.textContent=message;el.style.color=bad?"#b42318":"#187348";}}
 function open(){
  const page=ensurePage();if(!page)return;
  if(typeof window.showPage==="function")window.showPage("alamWorkTransportPage");
  load();
  checkConstructionManager();
 }
 async function load(){
  const root=$("kulshiJobsList"),db=firestore(),user=currentUser();if(!root)return;
  if(!user){root.innerHTML='<div class="panel empty">سجّل الدخول أولاً لعرض إعلانات العمل والتواصل مع أصحابها.</div>';return;}
  if(loading)return;loading=true;root.innerHTML='<div class="empty">جارٍ تحميل إعلانات العمل…</div>';
  try{
   const snap=await db.collection("jobListings").where("status","==","active").get();
   const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>((b.createdAt&&b.createdAt.toMillis?b.createdAt.toMillis():0)-(a.createdAt&&a.createdAt.toMillis?a.createdAt.toMillis():0)));
   const visible=rows.filter(x=>filter==="all"||x.jobType===filter);
   root.innerHTML=visible.length?visible.map(x=>'<article class="panel kulshi-job-card"><div class="rowitem"><strong>'+esc(x.title)+'</strong><span class="badge '+(x.jobType==="offer"?"ok":"")+'">'+(x.jobType==="offer"?"فرصة عمل":"باحث عن عمل")+'</span></div><p class="muted">📍 '+esc(x.area)+'</p><p>'+esc(x.details||"لا توجد تفاصيل إضافية.")+'</p><div class="rowitem"><small>👤 '+esc(x.ownerName||"مستخدم")+'</small><a href="tel:'+esc(x.contact)+'">اتصال: '+esc(x.contact)+'</a></div></article>').join(""):'<div class="panel empty">لا توجد إعلانات في هذا التصنيف حالياً.</div>';
  }catch(error){console.error("[Kulshi jobs] load failed",error);root.innerHTML='<div class="panel empty">تعذر تحميل إعلانات العمل. تحقق من الاتصال وصلاحيات قاعدة البيانات ثم أعد المحاولة.</div>';}
  finally{loading=false;}
 }
 async function publish(event){
  event.preventDefault();const user=currentUser(),db=firestore(),button=$("kulshiJobSubmit");
  if(!user){status("سجّل الدخول قبل نشر إعلان العمل.",true);return;}
  if(!db){status("خدمة البيانات غير متاحة حالياً.",true);return;}
  const jobType=$("kulshiJobType").value,title=$("kulshiJobTitle").value.trim(),area=$("kulshiJobArea").value.trim(),details=$("kulshiJobDetails").value.trim(),contact=$("kulshiJobContact").value.trim();
  if(!title||!area||contact.length<7){status("أكمل العنوان والمنطقة ورقم التواصل الصحيح.",true);return;}
  if(button)button.disabled=true;status("جارٍ نشر الإعلان…");
  try{
   await db.collection("jobListings").add({ownerUid:user.uid,ownerName:String(user.displayName||"مستخدم").slice(0,80),kind:"jobs",jobType,title,area,details,contact,status:"active",createdAt:(typeof firebase!=="undefined"?firebase:window.firebase).firestore.FieldValue.serverTimestamp()});
   $("kulshiJobForm").reset();status("تم نشر إعلان العمل بنجاح.");await load();
  }catch(error){console.error("[Kulshi jobs] publish failed",error);status("تعذر نشر الإعلان. تحقق من قواعد Firestore والحقول المطلوبة.",true);}
  finally{if(button)button.disabled=false;}
 }
 async function submitConstruction(event){
  event.preventDefault();const user=currentUser(),db=firestore(),button=$("kcSubmit");
  if(!user){$("kcStatus").textContent="سجّل الدخول لإرسال طلب المقاولة.";return;}
  if(!db){$("kcStatus").textContent="خدمة البيانات غير متاحة حالياً.";return;}
  const data={ownerUid:user.uid,ownerName:String(user.displayName||"مستخدم").slice(0,80),workType:$("kcWorkType").value,country:$("kcCountry").value.trim(),city:$("kcCity").value.trim(),areaSqm:Number($("kcAreaSqm").value),details:$("kcDetails").value.trim(),startDate:$("kcStartDate").value,contact:$("kcContact").value.trim(),status:"new",createdAt:(typeof firebase!=="undefined"?firebase:window.firebase).firestore.FieldValue.serverTimestamp()};
  if(!data.country||!data.city||!Number.isFinite(data.areaSqm)||data.areaSqm<1||data.areaSqm>100000||data.details.length<5||data.contact.length<7){$("kcStatus").textContent="تحقق من الموقع والمساحة والتفاصيل ورقم التواصل.";return;}
  button.disabled=true;$("kcStatus").textContent="جارٍ إرسال طلبك بشكل خاص…";
  try{await db.collection("constructionRequests").add(data);$("kulshiConstructionForm").reset();$("kcStatus").textContent="وصل طلبك إلى الإدارة بنجاح. سيتم التواصل معك للاتفاق على التفاصيل والسعر.";}
  catch(error){console.error("[Kulshi construction] submit failed",error);$("kcStatus").textContent="تعذر إرسال الطلب. تحقق من الاتصال وصلاحيات قاعدة البيانات.";}
  finally{button.disabled=false;}
 }
 async function checkConstructionManager(){
  const panel=$("kulshiConstructionManager"),user=currentUser();if(!panel||!user)return;
  try{const token=await user.getIdTokenResult();if(token.claims&&token.claims.admin===true){panel.classList.remove("hidden");await loadConstructionRequests();}}
  catch(error){console.warn("[Kulshi construction] manager check failed",error);}
 }
 async function loadConstructionRequests(){
  const root=$("kcManagerList"),db=firestore(),user=currentUser();if(!root||!db||!user)return;
  try{const token=await user.getIdTokenResult();if(token.claims.admin!==true)return;
   const snap=await db.collection("constructionRequests").orderBy("createdAt","desc").limit(100).get();
   root.innerHTML=snap.empty?'<div class="empty">لا توجد طلبات مقاولات حتى الآن.</div>':snap.docs.map(doc=>{const x=doc.data(),sqm=Number(x.areaSqm)||0,rate=Number(x.ratePerSqm)||0;return '<article class="panel kc-manager-card" data-kc-id="'+esc(doc.id)+'" data-sqm="'+sqm+'"><div class="rowitem"><strong>'+esc(({building:"بناء",plastering:"لبخ",painting:"بياض",gypsum:"جص وديكورات",multiple:"مقاولة متعددة الخدمات"})[x.workType]||"طلب مقاولة")+'</strong><span class="badge">'+esc(x.status||"new")+'</span></div><p>👤 '+esc(x.ownerName)+' · 📍 '+esc([x.country,x.city].filter(Boolean).join(" – "))+'</p><p><strong>المساحة:</strong> '+sqm.toLocaleString("en-US")+' م²</p><p>'+esc(x.details)+'</p><p>📞 '+esc(x.contact)+' · موعد البدء: '+esc(x.startDate||"غير محدد")+'</p><div class="field"><label>سعر المتر</label><input data-kc-rate type="number" min="0" step="1" value="'+rate+'" placeholder="السعر لكل متر"></div><p class="kc-estimate">المجموع التقديري: '+(sqm*rate).toLocaleString("en-US")+'</p><div class="field"><label>اتفاق الكادر / اسم المجموعة</label><input data-kc-crew maxlength="120" value="'+esc(x.crewName||"")+'" placeholder="الكادر المتفق معه"></div><div class="field"><label>ملاحظات الإدارة والاتفاق</label><textarea data-kc-notes maxlength="1500" placeholder="تفاصيل الاتفاق والملاحظات">'+esc(x.managerNotes||"")+'</textarea></div><div class="field"><label>حالة الطلب</label><select data-kc-status><option value="new" '+(x.status==="new"?"selected":"")+'>جديد</option><option value="reviewing" '+(x.status==="reviewing"?"selected":"")+'>قيد المراجعة</option><option value="quoted" '+(x.status==="quoted"?"selected":"")+'>تم تحديد السعر</option><option value="agreed" '+(x.status==="agreed"?"selected":"")+'>تم الاتفاق مع الزبون</option><option value="assigned" '+(x.status==="assigned"?"selected":"")+'>تم إسناد العمل للكادر</option><option value="in_progress" '+(x.status==="in_progress"?"selected":"")+'>قيد التنفيذ</option><option value="completed" '+(x.status==="completed"?"selected":"")+'>مكتمل</option><option value="cancelled" '+(x.status==="cancelled"?"selected":"")+'>ملغي</option></select></div><button type="button" class="primary full" data-kc-save>حفظ تحديث الطلب</button><p class="muted" data-kc-feedback role="status"></p></article>';}).join("");
  }catch(error){console.error("[Kulshi construction] manager load failed",error);root.innerHTML='<div class="empty">تعذر تحميل الطلبات الخاصة. تحقق من صلاحية المدير وقواعد Firestore.</div>';}
 }
 function updateConstructionEstimate(event){const card=event.target.closest("[data-kc-id]");if(!card||!event.target.matches("[data-kc-rate]"))return;const sqm=Number(card.dataset.sqm)||0,rate=Number(event.target.value||0),label=card.querySelector(".kc-estimate");if(label)label.textContent="المجموع التقديري: "+(sqm*rate).toLocaleString("en-US");}
 async function saveConstructionUpdateClick(event){
  const button=event.target.closest("[data-kc-save]");if(!button)return;const card=button.closest("[data-kc-id]"),user=currentUser(),db=firestore();if(!card||!user||!db)return;
  try{const token=await user.getIdTokenResult();if(token.claims.admin!==true)throw new Error("غير مصرح");
   const rate=Number(card.querySelector("[data-kc-rate]").value),statusValue=card.querySelector("[data-kc-status]").value;
   if(!Number.isFinite(rate)||rate<0||rate>100000000)throw new Error("أدخل سعراً صحيحاً للمتر.");
   await db.collection("constructionRequests").doc(card.dataset.kcId).update({ratePerSqm:rate,estimatedTotal:rate*(Number(card.dataset.sqm)||0),crewName:card.querySelector("[data-kc-crew]").value.trim(),managerNotes:card.querySelector("[data-kc-notes]").value.trim(),status:statusValue,updatedAt:(typeof firebase!=="undefined"?firebase:window.firebase).firestore.FieldValue.serverTimestamp()});
   card.querySelector("[data-kc-feedback]").textContent="تم حفظ تحديث الطلب.";await loadConstructionRequests();
  }catch(error){card.querySelector("[data-kc-feedback]").textContent=error.message||"تعذر حفظ التحديث.";}
 }
 window.openKulshiJobsPage=open;
 window.loadKulshiJobsPage=load;
 document.addEventListener("click",e=>{const b=e.target.closest('[data-kulshi-menu="jobs"]');if(b)open();});
})();
