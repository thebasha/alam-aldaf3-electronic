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
  // The inline canonical header arranger owns the drawer's placement.
  // Keep this script limited to header actions; moving the drawer here would
  // compete with the home-frame and canonical header observers.
  const menu=$("bashaSideTools");
  if(menu){
   menu.classList.add("kulshi-header-menu");
   const toggle=$("bashaMenuToggle");if(toggle)toggle.classList.add("kulshi-header-menu-button");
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
  let messenger=$("kulshiMessengerEntry");
  if(!messenger){
   messenger=document.createElement("button");messenger.type="button";messenger.id="kulshiMessengerEntry";messenger.className="kulshi-messenger-entry";messenger.textContent="💬 المراسلات";
   messenger.setAttribute("aria-label","دخول المراسلات والاتصال");messenger.title="المراسلات والاتصال";
   messenger.addEventListener("click",openMessenger);
  }
  if(messenger.parentElement!==actions)actions.appendChild(messenger);
  updateBackVisibility();
  return !!menu;
 }
 async function openMessenger(){
  const user=(typeof auth!=="undefined"&&auth&&auth.currentUser)||(window.auth&&window.auth.currentUser);
  if(!user){
   if(typeof window.presentLoginScreen==="function")window.presentLoginScreen();
   const message=$("authMessage");if(message)message.textContent="سجّل الدخول أو أنشئ حساباً موثقاً أولاً لاستخدام المراسلات.";
   const sign=$("signInPanel");if(sign)sign.classList.remove("hidden");
   const signup=$("signUpPanel");if(signup)signup.classList.add("hidden");
   return;
  }
  const button=$("kulshiMessengerEntry");if(button)button.disabled=true;
  try{
   await user.reload();
   const fresh=(typeof auth!=="undefined"&&auth&&auth.currentUser)||user;
   const store=(typeof db!=="undefined"&&db)||window.db;
   const snap=await store.collection("users").doc(fresh.uid).get();
   const profile=snap.exists?snap.data():{};
   const state=String(profile.accountStatus||"active").toLowerCase();
   const approved=["active","approved","verified"].includes(state);
   const verified=!!fresh.phoneNumber||fresh.emailVerified===true||profile.phoneVerified===true||profile.emailVerified===true||profile.verified===true;
   if(!verified||!approved){
    if(typeof window.presentLoginScreen==="function")window.presentLoginScreen();
    const message=$("authMessage");if(message)message.textContent=!verified?"أكمل التحقق من رقم الهاتف أو البريد الإلكتروني أولاً.":"حسابك بانتظار الاعتماد ولا يمكنه دخول المراسلات بعد.";
    return;
   }
   if(typeof window.showPage==="function")window.showPage("fridayMarketPage");
   const chat=$("friday-group-chat-v1");if(chat)setTimeout(()=>chat.scrollIntoView({behavior:"smooth",block:"start"}),120);
  }catch(error){console.error("[Kulshi messenger] access check failed",error);const message=$("authMessage");if(message)message.textContent="تعذر التحقق من الحساب. تحقق من الإنترنت وحاول مجدداً.";}
  finally{if(button)button.disabled=false;}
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
