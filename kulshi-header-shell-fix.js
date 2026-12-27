/* Stable top header controls for the existing Kulshi app shell. */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 function install(){
  const app=$("appView"),top=document.querySelector(".shell>.top"),row=top&&top.querySelector(".toprow");
  if(!app||!top||!row)return false;
  let brand=row.querySelector(".brand");
  if(!brand)return false;
  let cluster=row.querySelector(".kulshi-brand-cluster");
  if(!cluster){cluster=document.createElement("div");cluster.className="kulshi-brand-cluster";row.insertBefore(cluster,brand);cluster.appendChild(brand);}
  let name=cluster.querySelector(".kulshi-brand-name");
  if(!name){name=document.createElement("span");name.className="kulshi-brand-name";name.textContent="كلشي يمك";cluster.appendChild(name);}
  const social=$("kulshiSocialMenuToggle");
  if(social&&social.parentElement!==cluster)cluster.appendChild(social);
  let actions=row.querySelector(".kulshi-header-actions");
  if(!actions){actions=document.createElement("div");actions.className="kulshi-header-actions";row.appendChild(actions);}
  const menu=$("bashaSideTools");
  if(menu){
   menu.classList.add("kulshi-header-menu");
   const toggle=$("bashaMenuToggle");if(toggle)toggle.classList.add("kulshi-header-menu-button");
   if(menu.parentElement!==actions)actions.appendChild(menu);
  }
  let back=$("kulshiHeaderBack");
  if(!back){back=document.createElement("button");back.type="button";back.id="kulshiHeaderBack";back.textContent="→";back.setAttribute("aria-label","رجوع إلى الصفحة السابقة");back.title="رجوع";actions.appendChild(back);
   back.addEventListener("click",function(){
    if(typeof window.goBackPage==="function")window.goBackPage();
    else if(window.history.length>1)window.history.back();
    else if(typeof window.showPage==="function")window.showPage("home");
    updateBackVisibility();
   });
  }
  updateBackVisibility();
  return !!menu;
 }
 function updateBackVisibility(){
  const back=$("kulshiHeaderBack");if(!back)return;
  const active=document.querySelector("#appView .page.active");
  back.hidden=!active||active.id==="home";
 }
 function start(){
  install();
  const observer=new MutationObserver(()=>{install();updateBackVisibility();});
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  document.addEventListener("click",e=>{
   if(e.target.closest(".page,.nav,#kulshiOfficialDock,[data-go],[data-kulshi-page]"))setTimeout(updateBackVisibility,0);
  });
  window.addEventListener("popstate",()=>setTimeout(updateBackVisibility,0));
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
