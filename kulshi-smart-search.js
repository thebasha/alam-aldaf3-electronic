/* Universal cross-category search over the live approved listing snapshot. */
(function(){
"use strict";
if(window.__kulshiSmartSearchInstalled)return;
window.__kulshiSmartSearchInstalled=true;
const $=id=>document.getElementById(id);
const state={query:"",imageHash:null,searchToken:0};
const hashCache=new Map();
function norm(value){
 return String(value??"").toLocaleLowerCase("ar").normalize("NFD")
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي")
  .replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
  .replace(/[^a-z0-9\u0621-\u064A\s]/gi," ").replace(/\s+/g," ").trim();
}
function products(){
 return (Array.isArray(window.__approvedListings)?window.__approvedListings:[])
  .filter(p=>p&&p.id&&["approved","sold_out","sold"].includes(p.status));
}
function searchableFields(p){
 return [p.title,p.description,p.category,p.listingSubcategory,p.listingCategories,p.sparePartCategory,
  p.phoneModel,p.brand,p.model,p.manufacturer,p.partNumber,p.productCode,p.sku,p.tags,p.keywords,
  p.sellerName,p.sellerUsername,p.city].map(norm).filter(Boolean);
}
function textScore(p,query){
 const q=norm(query);if(!q)return 0;
 const fields=searchableFields(p),tokens=q.split(" ");
 if(fields.some(f=>f===q))return 100;
 if(fields.some(f=>f.includes(q)))return 96;
 let total=0;
 for(const token of tokens){
  let best=0;
  for(let i=0;i<fields.length;i++){
   const field=fields[i];
   if(field===token)best=Math.max(best,i===0?1:.9);
   else if(field.startsWith(token))best=Math.max(best,i===0?.94:.78);
   else if(field.includes(token))best=Math.max(best,i===0?.88:.62);
  }
  total+=best;
 }
 return Math.round(total/tokens.length*100);
}
async function imageHash(blob){
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();img.src=url;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("تعذر فتح الصورة"));});
  const canvas=document.createElement("canvas");canvas.width=9;canvas.height=8;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,9,8);
  const data=ctx.getImageData(0,0,9,8).data;let bits="";
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
   const a=data[(y*9+x)*4]*.299+data[(y*9+x)*4+1]*.587+data[(y*9+x)*4+2]*.114;
   const b=data[(y*9+x+1)*4]*.299+data[(y*9+x+1)*4+1]*.587+data[(y*9+x+1)*4+2]*.114;
   bits+=a>b?"1":"0";
  }
  return bits;
 }finally{URL.revokeObjectURL(url);}
}
function hamming(a,b){
 if(!a||!b||a.length!==64||b.length!==64)return 0;
 let same=0;for(let i=0;i<64;i++)if(a[i]===b[i])same++;
 return Math.round(same/64*100);
}
function productImageSources(p){
 const list=Array.isArray(p.images)?p.images:[];
 const candidates=[...list,p.image,p.imageData].filter(v=>typeof v==="string"&&v.trim());
 return [...new Set(candidates)].slice(0,3);
}
async function sourceHash(src){
 const cached=hashCache.get(src);if(cached)return cached;
 const response=await fetch(src,{mode:"cors",credentials:"omit"});
 if(!response.ok)throw Error("image fetch failed");
 const hash=await imageHash(await response.blob());
 hashCache.set(src,hash);
 if(hashCache.size>600)hashCache.delete(hashCache.keys().next().value);
 return hash;
}
async function bestProductImageScore(p,target){
 let best=0;
 for(const src of productImageSources(p)){
  try{best=Math.max(best,hamming(target,await sourceHash(src)));}catch(_){}
  if(best===100)break;
 }
 return best;
}
function status(message){
 const root=$("kulshiSmartSearchResults");if(!root)return;
 root.innerHTML="";const note=document.createElement("p");note.className="kos-status";
 note.setAttribute("role","status");note.textContent=message;root.append(note);
}
function openProduct(id){
 const productId=String(id);
 if(typeof window.showProductDetails==="function"){window.showProductDetails(productId);return;}
 const card=Array.from(document.querySelectorAll("[data-product-id]")).find(el=>String(el.dataset.productId)===productId);
 if(card)card.click();
 else status("تعذر فتح صفحة المنتج حالياً. أعد المحاولة بعد تحديث قائمة المنتجات.");
}
function render(rows,kind){
 const root=$("kulshiSmartSearchResults");if(!root)return;
 root.innerHTML="";
 if(!rows.length){const empty=document.createElement("p");empty.className="kos-status";
  empty.textContent="لا توجد نتائج مناسبة حالياً. جرّب اسماً أو موديلًا آخر أو صورة أوضح.";root.append(empty);return;}
 const summary=document.createElement("p");summary.className="kss-disclaimer";
 summary.textContent=kind==="image"&&rows[0].score<60?"هذه أقرب النتائج المتاحة، ولم يظهر تطابق بصري قوي. جرّب صورة أوضح أو زاوية أخرى.":"عدد النتائج المعروضة: "+rows.length;root.append(summary);
 rows.slice(0,30).forEach(({p,score})=>{
  const card=document.createElement("button");card.type="button";card.className="kss-result";
  const img=document.createElement("img");img.alt="";img.loading="lazy";
  img.src=productImageSources(p)[0]||"";
  img.onerror=()=>{img.hidden=true;};
  const info=document.createElement("span");info.className="kss-info";
  const name=document.createElement("b");name.textContent=p.title||"منتج بدون اسم";
  const meta=document.createElement("small");meta.textContent=[p.category,p.listingSubcategory,p.sparePartCategory,p.phoneModel].filter(Boolean).join(" · ");
  const seller=document.createElement("small");seller.textContent="البائع: "+(p.sellerName||"غير محدد")+" · "+Math.max(0,Number(p.price)||0).toLocaleString("en-US")+" د.ع";
  const match=document.createElement("strong");match.className="kss-match";
  match.textContent=(kind==="image"?"تشابه بصري تقريبي ":"تطابق نصي تقريبي ")+score+"%";
  info.append(name,meta,seller,match);card.append(img,info);card.addEventListener("click",()=>openProduct(p.id));root.append(card);
 });
}
async function searchText(){
 const query=$("kulshiSmartSearchInput")?.value||"";state.searchToken++;state.query=query;state.imageHash=null;
 if(!norm(query)){status("اكتب اسم المنتج أو الشركة أو الموديل أو رقم القطعة للبحث.");return;}
 const all=products();
 if(!all.length){status("قائمة المنتجات غير متاحة الآن. سجّل الدخول وانتظر اكتمال مزامنة المنتجات ثم أعد المحاولة.");return;}
 const rows=all.map(p=>({p,score:textScore(p,query)})).filter(x=>x.score>=35)
  .sort((a,b)=>b.score-a.score||Number(b.p.createdAtMs||0)-Number(a.p.createdAtMs||0));
 render(rows,"text");
}
async function searchImage(file){
 if(!file)return;
 if(!file.type.startsWith("image/")){status("اختر ملف صورة صالحاً.");return;}
 const token=++state.searchToken;
 try{
  const target=await imageHash(file),all=products();
  if(!all.length){status("قائمة المنتجات غير متاحة الآن. سجّل الدخول وانتظر اكتمال مزامنة المنتجات ثم أعد المحاولة.");return;}
  status("جارٍ مقارنة الصورة مع صور المنتجات في جميع الأقسام…");
  const rows=new Array(all.length);let next=0,done=0;
  async function worker(){
   while(true){
    const index=next++;if(index>=all.length||token!==state.searchToken)return;
    const p=all[index];const score=await bestProductImageScore(p,target);
    if(score)rows[index]={p,score};
    done++;
    if(done%40===0&&token===state.searchToken)status("جارٍ فحص الصور: "+done+" من "+all.length+"…");
   }
  }
  await Promise.all(Array.from({length:Math.min(4,all.length)},worker));
  if(token!==state.searchToken)return;
  const matches=rows.filter(Boolean).sort((a,b)=>b.score-a.score||Number(b.p.createdAtMs||0)-Number(a.p.createdAtMs||0));
  state.imageHash=target;
  render(matches.slice(0,18),"image");
  if(!matches.length)status("لم تتوفر صور منتجات قابلة للمقارنة. قد تكون بعض الصور غير قابلة للقراءة بسبب إعدادات المصدر؛ جرّب البحث النصي.");
 }catch(error){if(token===state.searchToken)status("تعذرت قراءة الصورة أو مقارنتها. اختر صورة JPG أو PNG وحاول مجدداً.");}
}
function open(query){
 if(typeof window.showPage==="function")window.showPage("kulshiSmartSearchPage");
 else document.querySelectorAll("#appView .page").forEach(p=>p.classList.toggle("active",p.id==="kulshiSmartSearchPage"));
 $("bashaDrawer")?.classList.remove("open");$("bashaDrawerBackdrop")?.classList.remove("open");
 const input=$("kulshiSmartSearchInput");
 if(input&&typeof query==="string"&&query.trim()){input.value=query;searchText();}
 else input?.focus();
}
function goHome(){if(typeof window.showPage==="function")window.showPage("home");}
function init(){
 const app=$("appView");if(!app||$("kulshiSmartSearchPage"))return;
 const page=document.createElement("section");page.id="kulshiSmartSearchPage";page.className="page";
 page.innerHTML='<div class="kss-wrap" dir="rtl"><header class="kos-panel"><button type="button" class="kos-btn alt" data-kss-home>← رجوع</button><b>🔎 البحث الذكي السريع</b><p class="kos-muted">ابحث في المنتجات بجميع الأقسام بالاسم أو الوصف أو الشركة أو الموديل أو رقم القطعة، أو التقط صورة أو ارفعها.</p></header><div class="kos-panel"><label class="kos-muted">اسم المنتج أو الموديل أو رقم القطعة<input id="kulshiSmartSearchInput" class="kos-input" type="search" placeholder="مثال: iPhone 15 Pro أو شاشة سامسونگ أو رقم قطعة"></label><div class="kos-actions"><button id="kulshiSmartSearchButton" class="kos-btn">بحث نصي</button><label class="kos-btn alt">تصوير / رفع صورة<input id="kulshiSmartSearchImage" type="file" accept="image/*" capture="environment" hidden></label></div><p class="kss-disclaimer">نسبة الصورة مؤشر تشابه بصري تقريبي وليست نسبة يقين أو تعرّفاً دلالياً بالذكاء الاصطناعي. قد لا تُقرأ بعض الصور إذا منع مصدرها الوصول إليها.</p></div><div id="kulshiSmartSearchResults" class="kss-results"></div></div>';
 app.append(page);
 const grid=$("kulshiHomeCategoryGrid");
 if(grid&&!$("kulshiSmartSearchLauncher")){
  const bar=document.createElement("form");bar.id="kulshiSmartSearchLauncher";bar.className="kss-home-search";bar.dir="rtl";
  bar.innerHTML='<input id="kulshiHomeSmartSearchInput" type="search" aria-label="ابحث عن منتج" placeholder="ابحث عن منتج أو موديل أو رقم قطعة"><button type="submit">بحث</button><label>📷 صورة<input id="kulshiHomeSmartSearchImage" type="file" accept="image/*" capture="environment" hidden></label>';
  bar.addEventListener("submit",event=>{event.preventDefault();open($("kulshiHomeSmartSearchInput")?.value||"");});
  $("kulshiHomeSmartSearchImage").onchange=event=>{const file=event.target.files?.[0];event.target.value="";if(file){open();searchImage(file);}};
  grid.parentNode.insertBefore(bar,grid);
 }
 const drawer=$("bashaDrawer")?.querySelector(".kulshi-drawer-scroll");
 if(drawer&&!$("kssDrawerEntry")){
  const button=document.createElement("button");button.id="kssDrawerEntry";button.type="button";
  button.textContent="🔎 البحث الذكي السريع";button.dataset.kssOpen="1";
  const group=document.createElement("section");group.className="kulshi-drawer-group";
  group.innerHTML="<h3>🔎 البحث في المنتجات</h3>";group.append(button);drawer.append(group);
 }
 document.addEventListener("click",event=>{
  if(event.target.closest("[data-kss-open]"))open();
  if(event.target.closest("[data-kss-home]"))goHome();
 });
 $("kulshiSmartSearchButton").onclick=searchText;
 $("kulshiSmartSearchInput").addEventListener("keydown",event=>{if(event.key==="Enter")searchText();});
 $("kulshiSmartSearchImage").onchange=event=>{const file=event.target.files?.[0];if(file)searchImage(file);event.target.value="";};
 document.addEventListener("alam:listings-live-updated",()=>{
  if($("kulshiSmartSearchPage")?.classList.contains("active")&&$("kulshiSmartSearchInput")?.value)searchText();
 });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
window.KulshiSmartSearch={searchText,searchImage,open,textScore,hamming};
})();