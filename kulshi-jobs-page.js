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
   '<div id="kulshiJobsList" class="list"><div class="empty">اضغط تحديث لعرض الإعلانات.</div></div>';
  app.appendChild(page);
  page.addEventListener("click",e=>{const b=e.target.closest("[data-jobs-filter]");if(!b)return;filter=b.dataset.jobsFilter;page.querySelectorAll("[data-jobs-filter]").forEach(x=>x.classList.toggle("active",x===b));load();});
  $("kulshiJobsRefresh").addEventListener("click",load);
  $("kulshiJobForm").addEventListener("submit",publish);
  return page;
 }
 function currentUser(){return (typeof auth!=="undefined"&&auth&&auth.currentUser)|| (window.auth&&window.auth.currentUser)||null;}
 function firestore(){return (typeof db!=="undefined"&&db)||window.db||null;}
 function status(message,bad){const el=$("kulshiJobStatus");if(el){el.textContent=message;el.style.color=bad?"#b42318":"#187348";}}
 function open(){
  const page=ensurePage();if(!page)return;
  if(typeof window.showPage==="function")window.showPage("alamWorkTransportPage");
  load();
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
   await db.collection("jobListings").add({ownerUid:user.uid,ownerName:String(user.displayName||user.email||"مستخدم").slice(0,80),kind:"jobs",jobType,title,area,details,contact,status:"active",createdAt:(typeof firebase!=="undefined"?firebase:window.firebase).firestore.FieldValue.serverTimestamp()});
   $("kulshiJobForm").reset();status("تم نشر إعلان العمل بنجاح.");await load();
  }catch(error){console.error("[Kulshi jobs] publish failed",error);status("تعذر نشر الإعلان. تحقق من قواعد Firestore والحقول المطلوبة.",true);}
  finally{if(button)button.disabled=false;}
 }
 window.openKulshiJobsPage=open;
 window.loadKulshiJobsPage=load;
 document.addEventListener("click",e=>{const b=e.target.closest('[data-kulshi-menu="jobs"]');if(b)open();});
})();
