/* KULSHI home refresh + native document scanner */
(function(){
 "use strict";
 if(window.__kulshiRefreshLoaded)return;
 window.__kulshiRefreshLoaded=true;
 const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
 const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function page(id){ if(typeof window.showPage==="function") window.showPage(id); else { $$(".page").forEach(x=>x.classList.toggle("active",x.id===id)); } }
 function toast(msg){let n=$("#kulshiRefreshToast");if(!n){n=document.createElement("div");n.id="kulshiRefreshToast";n.setAttribute("role","status");document.body.appendChild(n);}n.textContent=msg;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2600);}
 function installHome(){
  const home=$("#home");if(!home||$("#kulshiHomeDashboard"))return;
  const dashboard=document.createElement("section");dashboard.id="kulshiHomeDashboard";dashboard.dir="rtl";
  dashboard.innerHTML='<div class="kulshi-home-title"><strong>كلشي يمك</strong><span>كل خدماتك في مكان واحد</span></div><div class="kulshi-home-grid">'+
   '<button data-kulshi-go="sections"><i>▦</i><b>استخدام الأقسام</b></button>'+
   '<button data-kulshi-go="offers"><i>📢</i><b>الإعلانات والعروض</b></button>'+
   '<button data-kulshi-go="apps"><i>📲</i><b>البرامج والألعاب</b></button>'+
   '<button data-kulshi-go="popular"><i>🔥</i><b>الأكثر مبيعاً</b></button>'+
   '<button data-kulshi-go="wallet"><i>💳</i><b>الرصيد</b></button>'+
   '<button data-kulshi-go="internet"><i>🌐</i><b>الإنترنت</b></button>'+
   '<button data-kulshi-go="services"><i>🏢</i><b>خدمات</b></button>'+
   '<button data-kulshi-go="games"><i>🎮</i><b>ألعاب</b></button>'+
   '<button data-kulshi-go="entertainment"><i>🎬</i><b>الترفيه</b></button>'+
   '<button data-kulshi-go="donations"><i>❤️</i><b>التبرعات</b></button>'+
   '</div>';
  const brand=$(".alam-home-brand",home), hub=$(".community-hub",home);
  if(brand)brand.insertAdjacentElement("afterend",dashboard); else if(hub)hub.insertAdjacentElement("beforebegin",dashboard); else home.prepend(dashboard);
  dashboard.addEventListener("click",e=>{
   const b=e.target.closest("[data-kulshi-go]");if(!b)return;
   const key=b.dataset.kulshiGo;
   if(key==="sections"){page("mainSectionsPage");return;}
   if(key==="offers"){page("customer-ads");return;}
   if(key==="wallet"){page("wallet");return;}
   if(key==="popular"){const p=$("#homeCustomerListingsPreview");if(p)p.scrollIntoView({behavior:"smooth",block:"start"});return;}
   if(key==="services"||key==="apps"||key==="games"||key==="internet"||key==="entertainment"){page("services");const t=$("#serviceListingCategories");if(t)t.scrollIntoView({behavior:"smooth",block:"start"});toast("اختر الخدمة أو القسم المتاح من القائمة.");return;}
   if(key==="donations"){toast("قسم التبرعات قيد التجهيز، ولن نستقبل أي مبالغ قبل تفعيل جهة موثوقة.");return;}
  });
  const adbar=$("#alamHomeNavAdBar",home), ad= $(".alam-ad-banner",home);
  if(adbar){dashboard.insertAdjacentElement("afterend",adbar);}
  else if(ad){dashboard.insertAdjacentElement("afterend",ad);}
  const wallet=$(".home-wallet-shortcut",home);
  if(wallet){wallet.classList.remove("home-wallet-in-ad");wallet.style.display="flex";wallet.style.position="static";wallet.style.width="100%";dashboard.insertAdjacentElement("afterend",wallet);}
  const offers=$(".alam-home-offers-card",home);
  if(offers){offers.style.display="flex";offers.style.position="static";offers.style.width="100%";}
 }
 function installScanner(){
  const app=$("#appView");if(!app||$("#documentScannerPage"))return;
  const pageEl=document.createElement("section");pageEl.id="documentScannerPage";pageEl.className="page";pageEl.dir="rtl";
  pageEl.innerHTML='<div class="store-head"><h2>📄 الماسح الذكي للمستندات</h2><p>صوّر المستند أو اختره من الهاتف، واجمع عدة صفحات في ملف واحد.</p></div>'+
   '<div class="panel kulshi-scanner-panel"><div class="kulshi-scanner-actions"><button type="button" class="primary" id="kulshiScanCamera">📷 تصوير بالكاميرا</button><button type="button" class="secondary" id="kulshiScanGallery">🖼️ اختيار من المعرض</button></div>'+
   '<input id="kulshiScanCameraInput" type="file" accept="image/*" capture="environment" hidden><input id="kulshiScanGalleryInput" type="file" accept="image/*" multiple hidden>'+
   '<p class="muted">يمكنك إضافة أكثر من صفحة، تدويرها، تحسين وضوحها، ثم طباعتها أو حفظها PDF من نافذة الطباعة.</p><div id="kulshiScanPages" class="kulshi-scan-pages"><div class="empty">لم تتم إضافة صفحات بعد.</div></div>'+
   '<div class="kulshi-scanner-actions"><button type="button" class="secondary" id="kulshiScanPrint" disabled>📑 حفظ / طباعة PDF</button><button type="button" class="secondary" id="kulshiScanClear" disabled>مسح الكل</button></div><p id="kulshiScanStatus" class="muted" aria-live="polite"></p></div>';
  app.appendChild(pageEl);
  const cats=$("#serviceListingCategories");
  if(cats&&!$("#kulshiScannerTile")){const tile=document.createElement("button");tile.id="kulshiScannerTile";tile.type="button";tile.className="service";tile.innerHTML='<div class="service-icon">📄</div><strong>ماسح المستندات</strong><small>تصوير وتجميع الصفحات وحفظ PDF</small>';tile.addEventListener("click",()=>page("documentScannerPage"));cats.prepend(tile);}
  let pages=[];
  const status=$("#kulshiScanStatus"),list=$("#kulshiScanPages"),print=$("#kulshiScanPrint"),clear=$("#kulshiScanClear");
  const render=()=>{
   list.innerHTML=pages.length?pages.map((p,i)=>'<article class="kulshi-scan-page"><img src="'+p.url+'" alt="صفحة '+(i+1)+'" style="transform:rotate('+p.rotation+'deg);filter:contrast('+p.contrast+') grayscale('+ (p.gray?1:0)+')"><b>الصفحة '+(i+1)+'</b><div class="kulshi-scan-tools"><button type="button" data-scan-rotate="'+i+'">↻ تدوير</button><button type="button" data-scan-contrast="'+i+'">☼ تحسين</button><button type="button" data-scan-remove="'+i+'">حذف</button></div></article>').join(""):'<div class="empty">لم تتم إضافة صفحات بعد.</div>';
   print.disabled=!pages.length;clear.disabled=!pages.length;
  };
  const addFiles=files=>{
   const valid=[...files].filter(f=>f.type.startsWith("image/"));
   if(!valid.length){status.textContent="لم يتم اختيار صورة صالحة.";return;}
   valid.forEach(f=>{const url=URL.createObjectURL(f);pages.push({file:f,url,rotation:0,contrast:1,gray:false});});
   status.textContent="تمت إضافة "+valid.length+" صفحة. إجمالي الصفحات: "+pages.length;render();
  };
  $("#kulshiScanCamera").addEventListener("click",()=>$("#kulshiScanCameraInput").click());
  $("#kulshiScanGallery").addEventListener("click",()=>$("#kulshiScanGalleryInput").click());
  $("#kulshiScanCameraInput").addEventListener("change",e=>{addFiles(e.target.files);e.target.value="";});
  $("#kulshiScanGalleryInput").addEventListener("change",e=>{addFiles(e.target.files);e.target.value="";});
  list.addEventListener("click",e=>{
   const r=e.target.closest("[data-scan-rotate]"),c=e.target.closest("[data-scan-contrast]"),d=e.target.closest("[data-scan-remove]");
   if(r){const p=pages[+r.dataset.scanRotate];p.rotation=(p.rotation+90)%360;}
   if(c){const p=pages[+c.dataset.scanContrast];p.contrast=p.contrast===1?1.35:1;p.gray=!p.gray;}
   if(d){const i=+d.dataset.scanRemove;URL.revokeObjectURL(pages[i].url);pages.splice(i,1);}
   render();
  });
  clear.addEventListener("click",()=>{pages.forEach(p=>URL.revokeObjectURL(p.url));pages=[];status.textContent="تم مسح الصفحات.";render();});
  print.addEventListener("click",()=>{
   if(!pages.length)return;
   const w=window.open("","_blank");if(!w){status.textContent="اسمح بفتح نافذة الطباعة لحفظ PDF.";return;}
   const imgs=pages.map((p,i)=>'<section><img src="'+p.url+'" style="transform:rotate('+p.rotation+'deg);filter:contrast('+p.contrast+') grayscale('+(p.gray?1:0)+')"><small>كلشي يمك · صفحة '+(i+1)+'</small></section>').join("");
   w.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>مستندات كلشي يمك</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;margin:0}section{height:270mm;page-break-after:always;display:flex;flex-direction:column;align-items:center;justify-content:center}img{max-width:100%;max-height:255mm;object-fit:contain}small{margin-top:8px;color:#777} </style>'+imgs+'<script>window.onload=()=>setTimeout(()=>window.print(),500)<\/script></html>');
   w.document.close();status.textContent="اختر «حفظ بتنسيق PDF» من نافذة الطباعة.";
  });
  render();
 }
 
 function installOfficialNavigation(){
  const app=$("#appView"),old=$("#nav");
  if(!app||$("#kulshiOfficialDock"))return;
  const dock=document.createElement("nav");dock.id="kulshiOfficialDock";dock.className="kulshi-official-dock";dock.setAttribute("aria-label","التنقل الرئيسي");
  dock.innerHTML='<button type="button" data-kulshi-page="back" aria-label="رجوع"><span>↩</span><b>رجوع</b></button>'+
   '<button type="button" data-kulshi-page="home"><span>⌂</span><b>الرئيسية</b></button>'+
   '<button type="button" data-kulshi-page="bookings"><span>▦</span><b>الحجوزات</b></button>'+
   '<button type="button" data-kulshi-page="store"><span>▣</span><b>المتجر</b></button>'+
   '<button type="button" data-kulshi-page="transport"><span>🚕</span><b>التكسي</b></button>'+
   '<button type="button" data-kulshi-page="cart"><span>🛒</span><b>السلة</b><i id="kulshiDockCartCount">0</i></button>';
  (old||app).insertAdjacentElement(old?"afterend":"beforeend",dock);
  if(old)old.classList.add("kulshi-legacy-nav-hidden");
  dock.addEventListener("click",e=>{
   const b=e.target.closest("[data-kulshi-page]");if(!b)return;
   const id=b.dataset.kulshiPage;
   if(id==="back"){if(typeof window.goBackPage==="function")window.goBackPage();else page("home");return;}
   page(id);
   dock.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));
   if(id==="bookings")$("#bookings")?.scrollIntoView({block:"start"});
  });
  const sync=()=>{const active=$(".page.active")?.id||"home";dock.querySelectorAll("button").forEach(b=>b.classList.toggle("active",b.dataset.kulshiPage===active));const count=$("#customerCartCount")?.textContent||"0";const badge=$("#kulshiDockCartCount");if(badge)badge.textContent=count;};
  document.addEventListener("click",e=>{if(e.target.closest(".page,.nav"))setTimeout(sync,0);});
  document.addEventListener("alam:listings-live-updated",sync);
  document.addEventListener("alam:cart-updated",sync);
  window.setInterval(sync,1800);sync();
 }
 function installStorefront(){
  const pageEl=$("#store"),grid=$("#storeGrid");if(!pageEl||!grid||$("#kulshiStorefront"))return;
  const hidden=grid.closest(".hidden");if(hidden)hidden.removeChild(grid);
  const oldEmpty=$(".panel.empty",pageEl);if(oldEmpty)oldEmpty.remove();
  const root=document.createElement("section");root.id="kulshiStorefront";root.dir="rtl";
  root.innerHTML='<div class="store-head"><h2>🛍️ المتجر</h2><p>تصفح البضائع والمنشورات المنشورة من التجار والمستخدمين.</p><button type="button" class="primary" id="kulshiStorePublish">＋ أضف منتجاً</button></div>'+
   '<div class="store-search"><input id="kulshiStoreSearch" type="search" placeholder="ابحث عن منتج أو تاجر..." aria-label="البحث في المتجر"></div>'+
   '<div class="store-tabs kulshi-store-categories" id="kulshiStoreCategories" aria-label="تصنيفات المتجر">'+
   '<button type="button" class="active" data-store-cat="all">الكل</button><button type="button" data-store-cat="accessories">📱 هواتف وإكسسوارات</button><button type="button" data-store-cat="spare_parts">🔧 قطع الغيار</button><button type="button" data-store-cat="cards">💳 بطاقات وأرصدة</button><button type="button" data-store-cat="games">🎮 ألعاب</button><button type="button" data-store-cat="property">🏠 عقارات</button><button type="button" data-store-cat="vehicles">🚗 مركبات</button><button type="button" data-store-cat="food">🥬 غذائيات</button><button type="button" data-store-cat="construction">🧱 إنشائيات</button><button type="button" data-store-cat="electrical">⚡ كهربائيات</button><button type="button" data-store-cat="cosmetics">💄 تجميل</button><button type="button" data-store-cat="other">أخرى</button></div>'+
   '<div class="kulshi-store-result-head"><strong>المنتجات المتاحة</strong><small id="kulshiStoreResultCount">جارٍ التحميل…</small></div><div id="kulshiStoreGridMount"></div>';
  pageEl.insertBefore(root,pageEl.firstChild);$("#kulshiStoreGridMount").appendChild(grid);grid.classList.add("kulshi-store-grid");
  const state={category:"all",query:""};
  const apply=()=>{
   const products=Array.isArray(window.__approvedListings)?window.__approvedListings:[];
   let visible=0;
   $(".store-item[data-product-id]",grid).forEach(card=>{
    const p=products.find(x=>String(x.id)===card.dataset.productId);
    const hay=[p?.title,p?.description,p?.sellerName,p?.category,p?.city].join(" ").toLocaleLowerCase("ar");
    const match=(state.category==="all"||String(p?.category||"other")===state.category)&&(!state.query||hay.includes(state.query));
    card.hidden=!match;if(match)visible++;
   });
   const count=$("#kulshiStoreResultCount");if(count)count.textContent=visible+" منتج";
  };
  $("#kulshiStoreSearch").addEventListener("input",e=>{state.query=e.target.value.trim().toLocaleLowerCase("ar");apply();});
  $("#kulshiStoreCategories").addEventListener("click",e=>{const b=e.target.closest("[data-store-cat]");if(!b)return;state.category=b.dataset.storeCat;$("[data-store-cat]",$("#kulshiStoreCategories")).forEach(x=>x.classList.toggle("active",x===b));apply();});
  $("#kulshiStorePublish").addEventListener("click",()=>{if(typeof window.openPublishPage==="function")window.openPublishPage();else page("publish");});
  const observer=new MutationObserver(apply);observer.observe(grid,{childList:true,subtree:true});
  apply();
 }


 function installRoleGate(){
  const root=$("#loginView"),signIn=$("#signInPanel"),signUp=$("#signUpPanel"),phone=$("#phoneLoginPanel");
  if(!root||!signIn||root.dataset.schoolRoleGate==="v1")return;
  root.dataset.schoolRoleGate="v1";
  const gate=document.createElement("section");gate.id="kulshiSchoolRoleGate";gate.className="kulshi-school-role-gate";gate.dir="rtl";
  const roles=[
   ["consumer","🛒","مستهلك","تسوق وشراء ومتابعة الطلبات"],
   ["trader","🏪","تاجر","عرض المنتجات وإدارة المتجر"],
   ["office","🏢","محل أو مكتب","الخدمات والمكاتب المحلية"],
   ["taxi","🚕","تكسي ونقل","التوصيل والنقل والخدمات الميدانية"],
   ["medical","🩺","القطاع الطبي","طبيب أو صيدلية أو دليل الأطباء"]
  ];
  gate.innerHTML='<div class="school-gate-head"><span>كلشي يمك</span><h2>اختر اختصاصك</h2><p>حدد المجال للمتابعة إلى تسجيل الدخول أو إنشاء الحساب.</p></div><div class="school-role-grid">'+roles.map(r=>'<button type="button" class="school-role-card" data-school-role="'+r[0]+'"><span>'+r[1]+'</span><b>'+r[2]+'</b><small>'+r[3]+'</small></button>').join("")+'</div><div class="school-role-subchoices" id="schoolMedicalChoices" hidden><h3>اختر التخصص الطبي</h3><div class="school-medical-grid"><button type="button" data-school-role="pharmacy">💊 الصيدلية</button><button type="button" data-school-role="doctor">🩺 الطبيب</button><button type="button" data-school-role="directory">📖 دليل الأطباء</button></div><button type="button" class="school-gate-back" data-school-back>رجوع للاختصاصات</button></div>';
  signIn.insertAdjacentElement("beforebegin",gate);
  signIn.classList.add("hidden");if(signUp)signUp.classList.add("hidden");if(phone)phone.classList.add("hidden");
  let selected="";
  const selectRole=role=>{
   selected=role==="directory"?"consumer":role;
   try{sessionStorage.setItem("kulshiSelectedRole",selected);if(role==="directory")sessionStorage.setItem("kulshiPostLoginIntent","doctorDirectoryPage");else sessionStorage.removeItem("kulshiPostLoginIntent");}catch(_){}
   const select=$("#signupRole");if(select){select.value=selected;if(typeof window.refreshSignupRoleFields==="function")window.refreshSignupRoleFields();}
   gate.classList.add("hidden");signIn.classList.remove("hidden");if(signUp)signUp.classList.add("hidden");if(phone)phone.classList.add("hidden");
   if(!signIn.querySelector("[data-school-change-role]")){const change=document.createElement("button");change.type="button";change.className="school-change-role";change.dataset.schoolChangeRole="1";change.textContent="تغيير الاختصاص";signIn.appendChild(change);}
  };
  // Bind each role button directly for reliable taps in Android WebView.
  gate.style.position="relative";gate.style.zIndex="20";
  const handleRole=(role)=>{
   if(role==="medical"){
    const grid=gate.querySelector(".school-role-grid"),choices=$("#schoolMedicalChoices");
    if(grid)grid.hidden=true;if(choices)choices.hidden=false;
    return;
   }
   selectRole(role);
  };
  gate.querySelectorAll("[data-school-role]").forEach(button=>{
   button.style.pointerEvents="auto";button.style.touchAction="manipulation";
   button.addEventListener("click",event=>{
    event.preventDefault();event.stopPropagation();
    handleRole(button.dataset.schoolRole);
   },{passive:false});
  });
  const backButton=gate.querySelector("[data-school-back]");
  if(backButton)backButton.addEventListener("click",event=>{
   event.preventDefault();event.stopPropagation();
   const choices=$("#schoolMedicalChoices"),grid=gate.querySelector(".school-role-grid");
   if(choices)choices.hidden=true;if(grid)grid.hidden=false;
  },{passive:false});
  signIn.addEventListener("click",e=>{if(e.target.closest("[data-school-change-role]")){signIn.classList.add("hidden");if(signUp)signUp.classList.add("hidden");if(phone)phone.classList.add("hidden");gate.classList.remove("hidden");}});
  document.addEventListener("click",e=>{
   if(e.target.closest("#showSignupBtn")&&selected){const s=$("#signupRole");if(s){s.value=selected;if(typeof window.refreshSignupRoleFields==="function")window.refreshSignupRoleFields();}}
   if(e.target.closest("#backToEmailLoginBtn")){if(!selected){gate.classList.remove("hidden");signIn.classList.add("hidden");}else signIn.classList.remove("hidden");}
  },true);
  const app=$("#appView");
  if(app&&window.MutationObserver){let pending=true;const mo=new MutationObserver(()=>{if(!pending||app.classList.contains("hidden"))return;pending=false;mo.disconnect();let intent="";try{intent=sessionStorage.getItem("kulshiPostLoginIntent")||"";sessionStorage.removeItem("kulshiPostLoginIntent");}catch(_){}if(intent)setTimeout(()=>page(intent),180);});mo.observe(app,{attributes:true,attributeFilter:["class"]});}
 }
 function installSchoolDirectory(){
  const app=$("#appView"),sections=$("#mainSectionsPage");if(!app||!sections||$("#kulshiSchoolSectionPage"))return;
  const grid=$(".phone-section-grid",sections);if(!grid)return;
  const data=[
   {id:"mobile",icon:"📱",name:"الموبايلات",subs:[["الموبايلات","accessories"],["الكفرات","accessories"],["الإكسسوارات","accessories"],["الشاشات","spare_parts"],["قطع الغيار","spare_parts"]]},
   {id:"medical",icon:"🩺",name:"الطب والصحة",subs:[["الصيدليات","pharmacy"],["الأطباء","doctor"],["دليل الأطباء","directory"]]},
   {id:"trade",icon:"🏪",name:"التجارة والأسواق",subs:[["المتاجر","trader"],["المواد الغذائية","food"],["المواد الإنشائية","construction"],["الكهربائيات","electrical"],["الملابس والمنزل","other"]]},
   {id:"offices",icon:"🏢",name:"المحال والمكاتب",subs:[["المكاتب","office"],["الطباعة والاستنساخ","office"],["الخدمات العامة","other"]]},
   {id:"transport",icon:"🚕",name:"التكسي والنقل",subs:[["التكسي","taxi"],["التوصيل","taxi"],["النقليات","taxi"],["الحفارات والشفلات","taxi"],["سيارات الحمل","taxi"]]},
   {id:"sports",icon:"⚽",name:"الملاعب والقاعات",subs:[["ملاعب سباعي","stadium"],["ملاعب سداسي","stadium"],["قاعات مناسبات","hall"],["قاعات اجتماعات","hall"]]},
   {id:"education",icon:"🎓",name:"التعليم والمدرسون",subs:[["المدرسون","teacher"],["الدروس الخصوصية","teacher"],["الدورات التعليمية","teacher"],["الغرف التعليمية","teacher"]]},
   {id:"restaurants",icon:"🍽️",name:"المطاعم والأطعمة",subs:[["مطاعم","food"],["وجبات","food"],["حلويات ومخبوزات","food"]]},
   {id:"ads",icon:"📢",name:"الإعلانات والمنشورات",subs:[["المنشورات العامة","posts"],["إعلانات العملاء","all"],["العروض","all"]]},
   {id:"vehicles",icon:"🚗",name:"السيارات والدراجات",subs:[["السيارات","vehicles"],["الدراجات","vehicles"],["قطع الغيار","vehicles"]]},
   {id:"property",icon:"🏠",name:"العقارات والمنازل",subs:[["بيع العقارات","property"],["إيجار المنازل","property"],["الأراضي","property"]]},
   {id:"solar",icon:"☀️",name:"الطاقة الشمسية",subs:[["الألواح الشمسية","electrical"],["البطاريات","electrical"],["الإنفرترات","electrical"]]},
   {id:"beauty",icon:"💄",name:"مستحضرات التجميل",subs:[["العناية بالبشرة","cosmetics"],["العطور","cosmetics"],["المكياج","cosmetics"]]},
   {id:"digital",icon:"🎮",name:"الشحن والألعاب",subs:[["شحن الألعاب بالـID","games_id"],["الشحن المباشر","games_direct"],["شحن البرامج","apps"],["البطاقات الإلكترونية","cards"]]},
   {id:"mesh",icon:"📡",name:"شبكة KULSHI MESH",subs:[["شبكة التواصل","mesh"],["الغرف العامة","mesh"],["المراسلة الخاصة","mesh"]]}
  ];
  grid.innerHTML=data.map(x=>'<button class="phone-section-icon school-main-icon" type="button" data-school-section="'+x.id+'"><span>'+x.icon+'</span><b>'+x.name+'</b></button>').join("");
  let detail=$("#kulshiSchoolSectionPage");
  if(!detail){detail=document.createElement("section");detail.id="kulshiSchoolSectionPage";detail.className="page";detail.dir="rtl";app.appendChild(detail);}
  const openDetail=id=>{
   const item=data.find(x=>x.id===id);if(!item)return;
   detail.innerHTML='<div class="school-detail-head"><button type="button" class="secondary" data-school-home>↩ الأقسام</button><div><span>'+item.icon+'</span><h2>'+item.name+'</h2><p>اختر تصنيفاً فرعياً من الشريط الأفقي.</p></div></div><div class="school-subcategory-rail" role="group" aria-label="التصنيفات الفرعية">'+item.subs.map((s,i)=>'<button type="button" data-school-sub="'+i+'"><span>›</span><b>'+s[0]+'</b></button>').join("")+'</div><div class="school-detail-note">تظهر المنتجات والخدمات داخل التصنيف المختار، مع الاحتفاظ ببيانات المتجر والمنشورات.</div>';
   detail.dataset.schoolSection=id;detail.dataset.schoolSubs=JSON.stringify(item.subs);page("kulshiSchoolSectionPage");
  };
  grid.addEventListener("click",e=>{const b=e.target.closest("[data-school-section]");if(b)openDetail(b.dataset.schoolSection);});
  detail.addEventListener("click",e=>{
   if(e.target.closest("[data-school-home]")){page("mainSectionsPage");return;}
   const b=e.target.closest("[data-school-sub]");if(!b)return;
   const subs=JSON.parse(detail.dataset.schoolSubs||"[]"),sub=subs[Number(b.dataset.schoolSub)];if(!sub)return;
   const key=sub[1];
   if(key==="doctor"||key==="directory"){page("doctorDirectoryPage");if(typeof window.directory==="function")window.directory("doctor");return;}
   if(key==="pharmacy"){page("doctorDirectoryPage");if(typeof window.directory==="function")window.directory("pharmacy");return;}
   if(key==="teacher"){page("profile");setTimeout(()=>{const p=$("#teacherClassroomPanel");if(p){p.classList.remove("hidden");p.scrollIntoView({behavior:"smooth",block:"start"});}},250);return;}
   if(key==="stadium"||key==="hall"){page("stadiumsPage");if(typeof window.loadStadiumsPage==="function")window.loadStadiumsPage();return;}
   if(key==="taxi"){page("transport");return;}
   if(key==="office"){if(typeof window.openCommunityListings==="function")window.openCommunityListings("office");else page("officeCommunityListingsPage");return;}
   if(key==="trader"){if(typeof window.openCommunityListings==="function")window.openCommunityListings("trader");else page("communityListingsPage");return;}
   if(key==="posts"){page("fridayMarketPage");return;}
   if(key==="mesh"){page("fridayMarketPage");return;}
   const cats=$("#homeListingTabs"),tab=cats&&cats.querySelector('[data-home-cat="'+key+'"]');
   page("home");
   if(tab){setTimeout(()=>{tab.click();const target=$("#homeCustomerListings");if(target)target.scrollIntoView({behavior:"smooth",block:"start"});},120);}
   else {const target=$("#homeCustomerListings");if(target)setTimeout(()=>target.scrollIntoView({behavior:"smooth",block:"start"}),120);}
  });
 }

 function start(){
  if(window.__kulshiRefreshStarted)return;
  window.__kulshiRefreshStarted=true;
  /* Keep the canonical home, store and #nav markup from index.html. Do not inject duplicate dashboards, storefronts or bottom navigation. */
  /* Login is handled by the explicit member/manager panel in index.html. */
  installSchoolDirectory();
  installScanner();
  installStorefront();
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
