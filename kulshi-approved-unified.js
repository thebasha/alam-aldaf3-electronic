(function(){
"use strict";
function byId(id){return document.getElementById(id)}
function ensureAds(home){
 let promo=home.querySelector(".kulshi-app-promo-banner");
 if(!promo){promo=document.createElement("div");promo.className="kulshi-app-promo-banner";promo.setAttribute("aria-label","إعلانات وعروض التطبيق");promo.innerHTML="<span>إعلانات وعروض كلشي يمك</span>";}
 const google=home.querySelector(".alam-ad-google-slot")||document.querySelector(".alam-ad-google-slot");
 let ad=home.querySelector(".alam-ad-banner")||document.querySelector(".alam-ad-banner");
 if(!ad){ad=document.createElement("section");ad.className="alam-ad-banner";ad.setAttribute("aria-label","إعلانات Google AdMob");}
 if(google&&google.parentElement!==ad)ad.appendChild(google);
 if(!google){const slot=document.createElement("div");slot.className="alam-ad-google-slot";slot.innerHTML="<span>مساحة إعلانات Google AdMob</span>";ad.appendChild(slot);}
 if(promo.parentElement!==home){const frame=home.querySelector(".kulshi-home-frame");home.insertBefore(promo,frame?frame.nextSibling:home.firstElementChild);}
 if(ad.parentElement!==home)home.insertBefore(ad,promo.nextSibling);
 const ticker=byId("bashaNewsTicker");
 let member=home.querySelector(".kulshi-member-ads");
 if(!member){member=document.createElement("section");member.className="kulshi-member-ads";member.setAttribute("aria-label","إعلانات الإدارة للأعضاء والمشتركين");member.innerHTML='<span class="kulshi-member-ads-label">إعلانات الأعضاء والمشتركين</span>';}
 if(ticker&&ticker.parentElement!==member)member.appendChild(ticker);
 if(member.parentElement!==home)home.insertBefore(member,ad.nextSibling);
}
function ensureStore(){
 const store=byId("store"), source=byId("customer-ads");
 if(!store||!source)return;
 let head=store.querySelector(".store-head");
 if(!head){head=document.createElement("div");head.className="store-head";head.dir="rtl";head.innerHTML="<h2>🛍️ المتجر</h2><p>تصفح منتجات وإعلانات المتاجر والمشتركين حسب التصنيف.</p>";store.insertBefore(head,store.firstChild);}
 const tabs=byId("homeListingTabs"),list=byId("homeCustomerListings");
 let search=byId("homeListingSearch");
 if(search&&search.parentElement&&search.parentElement.hidden){const wrap=document.createElement("div");wrap.className="kulshi-store-catalog-search";wrap.appendChild(search);head.after(wrap);search.placeholder="ابحث عن منتج أو متجر";search.setAttribute("aria-label","البحث في المتجر");search.hidden=false;}
 if(tabs&&tabs.parentElement!==store)store.appendChild(tabs);
 if(list&&list.parentElement!==store)store.appendChild(list);
 const cart=byId("openCustomerCart");if(cart&&cart.parentElement&&cart.parentElement.hidden){cart.parentElement.removeAttribute("hidden");cart.parentElement.classList.remove("hidden");cart.parentElement.style.display="none";}
}
function apply(){
 const home=byId("home");if(!home)return false;
 const rail=byId("kulshiHomeSubcategoryRail");if(rail){rail.hidden=true;rail.setAttribute("aria-hidden","true");}
 ensureAds(home);ensureStore();
 const grid=byId("kulshiHomeCategoryGrid");if(grid)grid.setAttribute("data-kulshi-approved-layout","four-columns");
 const login=byId("loginView");if(login&&!login.classList.contains("hidden")){const shell=document.querySelector(".shell");if(shell)shell.classList.add("kulshi-login-clean");}
 return true;
}
if(!apply()){document.addEventListener("DOMContentLoaded",apply,{once:true});}
const observer=new MutationObserver(()=>apply());
document.addEventListener("DOMContentLoaded",()=>observer.observe(document.body,{childList:true,subtree:true}),{once:true});
window.addEventListener("pageshow",apply);
window.addEventListener("load",apply,{once:true});
function loadPointsCardAdmin(){
 if(document.querySelector('script[data-kulshi-points-admin="1"]'))return;
 const s=document.createElement("script");s.src="./points-cards-admin.js";s.defer=true;s.dataset.kulshiPointsAdmin="1";
 s.onerror=()=>console.warn("تعذر تحميل واجهة بطاقات النقاط حالياً.");
 document.head.appendChild(s);
}
loadPointsCardAdmin();
})();