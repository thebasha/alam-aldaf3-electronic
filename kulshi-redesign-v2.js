/* KULSHI clean navigation redesign — keeps existing page IDs and data handlers */
(function(){
 "use strict";
 const byId=id=>document.getElementById(id);
 function openSideMenu(){
  if(typeof window.showPage==="function")window.showPage("mainSectionsPage");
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
