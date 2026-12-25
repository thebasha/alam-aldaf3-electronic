/* KULSHI clean navigation redesign — keeps existing page IDs and data handlers */
(function(){
 "use strict";
 const byId=id=>document.getElementById(id);
 function openSideMenu(){
  const toggle=byId("bashaMenuToggle");
  if(toggle)toggle.click();
  else if(typeof window.showPage==="function")window.showPage("home");
 }
 function install(){
  const app=byId("appView"),home=byId("home"),nav=byId("nav");
  if(!app||!home||!nav)return false;
  home.classList.add("kulshi-home-clean");
  let ad=byId("kulshiRedesignAd");
  if(!ad){
   ad=document.createElement("section");
   ad.id="kulshiRedesignAd";
   ad.setAttribute("aria-label","الشريط الإعلاني");
   ad.innerHTML='<div><strong>كلشي يمك</strong><small>مساحة الإعلانات والعروض</small></div><span class="ad-mark" aria-hidden="true">✦</span>';
   home.insertBefore(ad,home.firstChild);
  }
  nav.classList.add("kulshi-nav-v2");
  const inner=nav.querySelector(".navinner")||nav;
  inner.setAttribute("dir","rtl");
  inner.innerHTML=
   '<button type="button" data-kulshi-action="back" aria-label="رجوع"><span>↶</span><b>رجوع</b></button>'+
   '<button type="button" data-kulshi-action="menu" aria-label="القائمة"><span>☰</span><b>القائمة</b></button>'+
   '<button type="button" data-kulshi-page="bookings"><span>▣</span><b>الحجز</b></button>'+
   '<button type="button" data-kulshi-page="customer-ads"><span>▤</span><b>المتجر</b></button>'+
   '<button type="button" data-kulshi-page="transport"><span>🚕</span><b>التكسي</b></button>'+
   '<button type="button" data-kulshi-page="cart"><span>🛒</span><b>السلة</b></button>';
  function syncActive(){
   const active=app.querySelector(".page.active")?.id||"home";
   nav.querySelectorAll("button").forEach(button=>{
    const target=button.dataset.kulshiPage||"";
    const isMenu=button.dataset.kulshiAction==="menu";
    button.classList.toggle("active",target===active||(isMenu&&active==="mainSectionsPage"));
   });
  }
  if(!nav.dataset.kulshiObserver){
   const observer=new MutationObserver(syncActive);
   app.querySelectorAll(".page").forEach(page=>observer.observe(page,{attributes:true,attributeFilter:["class"]}));
   nav.dataset.kulshiObserver="1";
  }
  syncActive();
  nav.dataset.kulshiReady="1";
  if(!nav.dataset.kulshiBound){
   nav.addEventListener("click",function(ev){
    const button=ev.target.closest("button");
    if(!button||!nav.contains(button))return;
    if(button.dataset.kulshiAction==="back"){
     if(typeof window.goBackPage==="function")window.goBackPage();
     else if(typeof window.showPage==="function")window.showPage("home");
    }else if(button.dataset.kulshiAction==="menu")openSideMenu();
    else if(button.dataset.kulshiPage){
     const page=button.dataset.kulshiPage;
     if(typeof window.showPage==="function")window.showPage(page);
    }
   });
   nav.dataset.kulshiBound="1";
  }
  return true;
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});
 else install();
 window.addEventListener("load",install,{once:true});
})();


// Square product-image pipeline: preserve the complete item in a 1200x1200 frame.
// The same optimized master is used by existing storage/listing fields to preserve schema compatibility.
(function(){
 "use strict";
 window.compressListingImage=async function(file){
  if(!file||!String(file.type||"").toLowerCase().startsWith("image/"))throw new Error("اختر صورة بصيغة JPG أو PNG أو WEBP.");
  if(file.size>20*1024*1024)throw new Error("حجم الصورة أكبر من 20 ميغابايت؛ اختر صورة أصغر.");
  let bitmap=null,objectUrl="",img=null;
  const loadImage=src=>new Promise((resolve,reject)=>{const el=new Image();el.onload=()=>el.naturalWidth&&el.naturalHeight?resolve(el):reject(new Error("أبعاد الصورة غير صالحة."));el.onerror=()=>reject(new Error("تعذر قراءة الصورة؛ جرّب صورة أخرى."));el.src=src;});
  try{
   if(typeof createImageBitmap==="function"){try{bitmap=await createImageBitmap(file);img=bitmap;}catch(e){console.warn("ImageBitmap fallback",e);}}
   if(!img){objectUrl=URL.createObjectURL(file);img=await loadImage(objectUrl);}
   const w=img.width||img.naturalWidth,h=img.height||img.naturalHeight;
   if(!w||!h)throw new Error("تعذر تحديد أبعاد الصورة.");
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   if(!ctx)throw new Error("تعذر تجهيز الصورة على هذا الجهاز.");
   const size=1200,scale=Math.min(size/w,size/h),dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));
   canvas.width=size;canvas.height=size;ctx.fillStyle="#f5f7fa";ctx.fillRect(0,0,size,size);
   ctx.drawImage(img,Math.round((size-dw)/2),Math.round((size-dh)/2),dw,dh);
   for(const mime of ["image/webp","image/jpeg"]){
    let quality=.84,out="";
    for(let n=0;n<10;n++){
     out=canvas.toDataURL(mime,quality);
     if(out.startsWith("data:"+mime)&&out.length<=400000)return out;
     quality=Math.max(.45,quality-.05);
    }
   }
   throw new Error("تعذر ضغط الصورة إلى الحجم المناسب؛ اختر صورة أصغر.");
  }finally{if(bitmap&&typeof bitmap.close==="function")try{bitmap.close();}catch(e){}if(objectUrl)URL.revokeObjectURL(objectUrl);}
 };
})();
