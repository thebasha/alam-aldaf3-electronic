(function(){
"use strict";
function apply(){
 const bar=document.querySelector(".topbar");
 const home=document.getElementById("home");
 if(!bar||!home)return;
 const search=document.getElementById("searchButton");
 if(search){search.textContent="🔔";search.setAttribute("aria-label","الإشعارات");search.title="الإشعارات";}
 const main=document.getElementById("mainContent");
 if(main&&!main.querySelector(".kulshi-v2-promo")){
  const promo=document.createElement("div");promo.className="kulshi-v2-promo";promo.textContent="إعلانات وعروض كلشي يمك";
  const admob=document.createElement("div");admob.className="kulshi-v2-admob";admob.textContent="مساحة إعلانات Google AdMob";
  const member=document.createElement("div");member.className="kulshi-v2-member-ads";member.textContent="إعلانات الأعضاء والمشتركين";
  main.insertBefore(member,home);main.insertBefore(admob,member);main.insertBefore(promo,admob);
 }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",apply,{once:true});else apply();
})();