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
 function start(){installHome();installScanner();}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener("load",start);setTimeout(start,500);setTimeout(start,1600);
})();
