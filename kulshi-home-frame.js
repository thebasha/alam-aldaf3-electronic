(function(){
 "use strict";
 function install(){
  const app=document.getElementById("appView"),home=document.getElementById("home");
  if(!app||!home)return false;
  let frame=home.querySelector(".kulshi-home-frame");
  if(!frame){
   frame=document.createElement("header");frame.className="kulshi-home-frame";frame.setAttribute("aria-label","رأس تطبيق كلشي يمك");
   frame.innerHTML='<div class="kulshi-frame-right"><div class="kulshi-frame-menu"></div><img class="kulshi-frame-logo" src="./assets/kulshi-icon.svg" alt="شعار كلشي يمك"><div class="kulshi-frame-brand-copy"><strong class="kulshi-frame-name">كلشي يمك</strong><small>عالم الدفع الإلكتروني</small></div></div><div class="kulshi-frame-actions"><button class="kulshi-frame-bell" type="button" aria-label="الإشعارات" title="الإشعارات">🔔</button><a class="kulshi-frame-social" href="https://www.facebook.com/share/1KUSvyqZHv/" target="_blank" rel="noopener noreferrer" aria-label="فيسبوك" title="فيسبوك">f</a><a class="kulshi-frame-social" href="https://wa.me/qr/AQ667FF66V7HF1" target="_blank" rel="noopener noreferrer" aria-label="واتساب" title="واتساب">◉</a><a class="kulshi-frame-social" href="https://t.me/H5N8D" target="_blank" rel="noopener noreferrer" aria-label="تليغرام" title="تليغرام">➤</a><button class="kulshi-frame-call" type="button" aria-label="الاتصال المجاني">📞 الاتصال المجاني</button></div>';
   home.insertBefore(frame,home.firstElementChild);
   const bell=frame.querySelector(".kulshi-frame-bell");
   if(bell){
    const panel=document.createElement("div");panel.className="kulshi-frame-notifications";panel.hidden=true;panel.dir="rtl";
    panel.innerHTML='<strong>الإشعارات والطلبات</strong><button type="button" data-notify-page="orders">📦 الطلبات</button><button type="button" data-notify-page="transport">🚕 التكسي والدلفري</button><button type="button" data-notify-page="fridayMarketPage">📰 المنشورات</button><button type="button" data-notify-page="store">🛍️ المتجر</button>';
    frame.appendChild(panel);
    bell.addEventListener("click",()=>{panel.hidden=!panel.hidden;});
    panel.addEventListener("click",event=>{const item=event.target.closest("[data-notify-page]");if(!item)return;panel.hidden=true;if(typeof window.showPage==="function")window.showPage(item.dataset.notifyPage);});
    document.addEventListener("click",event=>{if(!frame.contains(event.target))panel.hidden=true;});
   }
   frame.querySelector(".kulshi-frame-call").addEventListener("click",function(){
    if(typeof window.openSpecialService==="function")window.openSpecialService("free-calling","الاتصال المجاني","تقديم طلب الاستفسار عن خدمات الاتصال المجاني المتاحة ومراجعتها قبل التفعيل.");
    else if(typeof window.showPage==="function")window.showPage("free-calling");
   });
  }
  const languageButton=document.getElementById("langBtn");
  const frameActions=frame.querySelector(".kulshi-frame-actions");
  if(languageButton&&frameActions){
   if(!app.classList.contains("hidden")&&languageButton.parentElement!==frameActions){frameActions.insertBefore(languageButton,frameActions.firstChild);}
   else if(app.classList.contains("hidden")){
    const loginView=document.getElementById("loginView");
    if(loginView&&languageButton.parentElement!==loginView){loginView.insertBefore(languageButton,loginView.firstChild);}
   }
  }
  const menu=document.getElementById("bashaSideTools");
  const menuSlot=frame.querySelector(".kulshi-frame-menu");
  if(menu&&menuSlot&&menu.parentElement!==menuSlot){menu.classList.add("kulshi-frame-menu");menuSlot.appendChild(menu);}
  const oldSocial=document.getElementById("kulshiSocialMenuToggle");
  if(oldSocial){oldSocial.setAttribute("aria-hidden","true");oldSocial.tabIndex=-1;oldSocial.style.display="none";}
  const pop=document.getElementById("kulshiSocialPopover");
  if(pop&&pop.parentElement!==frame){frame.appendChild(pop);pop.classList.add("kulshi-social-popover");}
  const oldHeading=document.querySelector(".shell>header.top .kulshi-home-heading");
  if(oldHeading)oldHeading.hidden=true;
  const legacyBrand=home.querySelector(".alam-home-brand");
  if(legacyBrand)legacyBrand.hidden=true;
  return true;
 }
 if(!install()){
  const mo=new MutationObserver(()=>{if(install())mo.disconnect();});
  mo.observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener("DOMContentLoaded",()=>{if(install())mo.disconnect();},{once:true});
 }
 const observer=new MutationObserver(()=>install());
 document.addEventListener("DOMContentLoaded",()=>observer.observe(document.body,{childList:true,subtree:true}),{once:true});
 const appRoot=document.getElementById("appView");
 if(appRoot){const appStateObserver=new MutationObserver(()=>install());appStateObserver.observe(appRoot,{attributes:true,attributeFilter:["class"]});}
 setTimeout(install,250);setTimeout(install,900);
})();