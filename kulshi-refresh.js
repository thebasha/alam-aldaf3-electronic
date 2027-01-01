/* KULSHI home refresh + native document scanner */
(function(){
 "use strict";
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
  if(!app)return;
  let dock=$("#kulshiOfficialDock");
  if(!dock){
   dock=document.createElement("nav");dock.id="kulshiOfficialDock";dock.className="kulshi-official-dock";
   dock.setAttribute("aria-label","التنقل الرئيسي");
   dock.innerHTML=
    '<button type="button" data-kulshi-action="back" aria-label="رجوع"><span>↩</span><b>رجوع</b></button>'+
    '<button type="button" data-kulshi-page="home" aria-label="قائمة الأقسام"><span>☰</span><b>قائمة</b></button>'+
    '<button type="button" data-kulshi-page="bookings"><span>📅</span><b>الحجز</b></button>'+
    '<button type="button" data-kulshi-page="store"><span>🛍️</span><b>المتجر</b></button>'+
    '<button type="button" data-kulshi-page="transport"><span>🚕</span><b>التكسي</b></button>'+
    '<button type="button" data-kulshi-page="cart"><span>🛒</span><b>السلة</b></button>';
   (old||app).insertAdjacentElement(old?"afterend":"beforeend",dock);
  }
  if(old)old.classList.add("kulshi-legacy-nav-hidden");
  if(!document.getElementById("kulshi-official-dock-style")){
   const style=document.createElement("style");style.id="kulshi-official-dock-style";
   style.textContent=
    '#appView .nav.kulshi-legacy-nav-hidden{display:none!important}'+
    '#kulshiOfficialDock.kulshi-official-dock{position:fixed!important;inset-inline:0!important;bottom:0!important;z-index:10070!important;display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:3px!important;width:100%!important;max-width:900px!important;margin-inline:auto!important;padding:6px 7px calc(7px + env(safe-area-inset-bottom))!important;box-sizing:border-box!important;direction:rtl!important;background:rgba(255,255,255,.97)!important;border-top:1px solid #d9e4ef!important;box-shadow:0 -5px 22px rgba(12,42,72,.13)!important;backdrop-filter:blur(14px)!important}'+
    '#kulshiOfficialDock button{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:3px!important;min-width:0!important;min-height:54px!important;padding:4px 2px!important;border:0!important;border-radius:12px!important;background:transparent!important;color:#52677e!important;font:inherit!important}'+
    '#kulshiOfficialDock button>span{font-size:21px!important;line-height:1.15!important}'+
    '#kulshiOfficialDock button>b{display:block!important;max-width:100%!important;font-size:10px!important;line-height:1.25!important;font-weight:900!important;white-space:nowrap!important}'+
    '#kulshiOfficialDock button.active{background:#e8f1ff!important;color:#1457a6!important;box-shadow:inset 0 -2px #e0ae3c!important}'+
    'body:has(#appView:not(.hidden)) #appView.content{padding-bottom:calc(76px + env(safe-area-inset-bottom))!important}'+
    '@media(min-width:901px){#kulshiOfficialDock.kulshi-official-dock{left:50%!important;right:auto!important;transform:translateX(-50%)!important;border-inline:1px solid #e1e8ef!important;border-radius:16px 16px 0 0!important}}';
   document.head.appendChild(style);
  }
  const sync=()=>{const active=$("#appView .page.active")?.id||"home";dock.querySelectorAll("[data-kulshi-page]").forEach(b=>b.classList.toggle("active",b.dataset.kulshiPage===active));};
  if(dock.dataset.kulshiClickBound!=="1"){
   dock.dataset.kulshiClickBound="1";
   dock.addEventListener("click",e=>{
    const back=e.target.closest("[data-kulshi-action='back']");
    if(back){
     if(typeof window.goBackPage==="function")window.goBackPage();
     else if(window.history.length>1)window.history.back();
     else page("home");
     setTimeout(sync,0);
     return;
    }
    const b=e.target.closest("[data-kulshi-page]");if(!b)return;
    const id=b.dataset.kulshiPage;
    if(typeof window.showPage==="function")window.showPage(id);else page(id);
    sync();
   });
  }
  if(dock.dataset.kulshiSyncBound!=="1"){
   dock.dataset.kulshiSyncBound="1";
   document.addEventListener("click",e=>{if(e.target.closest(".page,.nav"))setTimeout(sync,0);});
   document.addEventListener("alam:listings-live-updated",sync);
   window.addEventListener("popstate",()=>setTimeout(sync,0));
   window.addEventListener("pageshow",sync);
  }
  sync();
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

 function start(){installHome();installScanner();installOfficialNavigation();installStorefront();}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener("load",start);setTimeout(start,500);setTimeout(start,1600);
})();
