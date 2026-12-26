(function(){
 "use strict";
 function install(){
  const app=document.getElementById("appView"),home=document.getElementById("home");
  if(!app||!home)return false;
  let frame=home.querySelector(".kulshi-home-frame");
  if(!frame){
   frame=document.createElement("header");frame.className="kulshi-home-frame";frame.setAttribute("aria-label","رأس تطبيق كلشي يمك");
   frame.innerHTML='<div class="kulshi-frame-right"><img class="kulshi-frame-logo" src="./assets/kulshi-icon.svg" alt="شعار كلشي يمك"><strong class="kulshi-frame-name">كلشي يمك</strong><div class="kulshi-frame-menu"></div></div><div class="kulshi-frame-actions"><a class="kulshi-frame-social" href="https://www.facebook.com/share/1KUSvyqZHv/" target="_blank" rel="noopener noreferrer" aria-label="فيسبوك" title="فيسبوك">f</a><a class="kulshi-frame-social" href="https://wa.me/qr/AQ667FF66V7HF1" target="_blank" rel="noopener noreferrer" aria-label="واتساب" title="واتساب">◉</a><a class="kulshi-frame-social" href="https://t.me/H5N8D" target="_blank" rel="noopener noreferrer" aria-label="تليغرام" title="تليغرام">➤</a><button class="kulshi-frame-call" type="button" aria-label="الاتصال المجاني">📞 الاتصال المجاني</button></div>';
   home.insertBefore(frame,home.firstElementChild);
   frame.querySelector(".kulshi-frame-call").addEventListener("click",function(){
    if(typeof window.openSpecialService==="function")window.openSpecialService("free-calling","الاتصال المجاني","تقديم طلب الاستفسار عن خدمات الاتصال المجاني المتاحة ومراجعتها قبل التفعيل.");
    else if(typeof window.showPage==="function")window.showPage("free-calling");
   });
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
 setTimeout(install,250);setTimeout(install,900);
})();