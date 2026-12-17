(function(){
"use strict";
const $=id=>document.getElementById(id);
const DOC="visualEditorConfig";
const defaults={primary:"#1E40AF",secondary:"#0F766E",accent:"#FACC15",background:"#F4F6FA",surface:"#FFFFFF",text:"#0F172A",muted:"#475569",font:"Tajawal, Tahoma, Arial, sans-serif",fontSize:16,backgroundImage:"",categoryOrder:[],hiddenCategories:[]};
let current={...defaults},isAdmin=false,stop=null,dirty=false;
const esc=s=>String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function status(t,bad){const e=$("kulshiVisualEditorState");if(e){e.textContent=t;e.style.color=bad?"#b42318":"";}}
function categories(){const grid=$("kulshiHomeCategoryGrid");return grid?[...grid.querySelectorAll("[data-kulshi-category]")].map((n,i)=>({id:n.dataset.kulshiCategory,label:n.innerText.trim().replace(/\s+/g," ")||n.dataset.kulshiCategory,node:n,index:i})):[];}
function apply(c){
 current={...defaults,...c};
 const root=document.documentElement;
 [["--kulshi-primary",current.primary],["--kulshi-secondary",current.secondary],["--kulshi-accent",current.accent],["--kulshi-page-bg",current.background],["--kulshi-surface",current.surface],["--kulshi-text",current.text],["--kulshi-muted",current.muted],["--kulshi-font",current.font],["--kulshi-font-size",String(current.fontSize)+"px"],["--navy",current.primary],["--navy2",current.secondary],["--blue",current.primary],["--cyan",current.secondary],["--gold",current.accent],["--bg",current.background],["--ink",current.text],["--muted",current.muted],["--line","#E2E8F0"]].forEach(([k,v])=>root.style.setProperty(k,v));
 let style=$("kulshi-visual-editor-live-style");
 if(!style){style=document.createElement("style");style.id="kulshi-visual-editor-live-style";(document.body||document.head).appendChild(style);}
 const font=String(current.font).replace(/["<>;]/g,"");
 const bgImage=current.backgroundImage?"background-image:url('"+String(current.backgroundImage).replace(/['()\\]/g,"")+"')!important;background-size:cover!important;background-position:center!important;background-attachment:fixed!important;":"";
 style.textContent=`
 html,body,#appView,#loginView,#appView .page,#appView .content{font-family:${font}!important;color:${current.text}!important}
 body,#appView{background-color:${current.background}!important;${bgImage}}
 #appView .top,#appView .auth-hero,#loginView .auth-hero{background:linear-gradient(135deg,${current.primary},${current.secondary})!important;color:#fff!important}
 #appView .auth-card,#loginView .auth-card{background:${current.surface}!important;color:${current.text}!important;border:1px solid #E2E8F0!important}
 #appView .panel,#appView .service,#appView .order,#appView .profile,#appView .formbox,#appView .store-item,#appView .home-category-panel,#appView .fm-card,#appView .listing-card,#appView .modal-content,#loginView .loginbox{background:${current.surface}!important;color:${current.text}!important;border-color:#E2E8F0!important}
 #appView .primary,#appView .nav button.active,#appView .admin-toolbar button.active{background:${current.primary}!important;border-color:${current.primary}!important;color:#fff!important}
 #appView .secondary{background:${current.secondary}!important;border-color:${current.secondary}!important;color:#fff!important}
 #appView .danger{background:#FEE2E2!important;color:#991B1B!important}
 #appView .badge,#appView .pill{background:${current.accent}!important;color:#172554!important}
 #appView .service-icon{background:#EFF6FF!important;color:${current.primary}!important}
 #appView .nav{background:${current.surface}!important;border-color:#E2E8F0!important}
 #appView .nav button{color:${current.muted}!important}
 #appView .nav button.active{color:${current.primary}!important;background:transparent!important}
 #appView input,#appView select,#appView textarea{font-family:${font}!important;color:${current.text}!important;border-color:#CBD5E1!important}
 #appView h1,#appView h2,#appView h3,#appView h4,#appView strong,#appView label{font-family:${font}!important}
 #appView{font-size:${Number(current.fontSize)||16}px!important}
 #appView .page,#appView .content{background:transparent!important}
 `;
 const grid=$("kulshiHomeCategoryGrid");
 if(grid){
  const map=new Map(categories().map(x=>[x.id,x.node]));
  const order=[...(current.categoryOrder||[])];
  [...map.keys()].forEach(id=>{if(!order.includes(id))order.push(id)});
  order.forEach(id=>{const n=map.get(id);if(!n)return;n.style.display=(current.hiddenCategories||[]).includes(id)?"none":"flex";grid.appendChild(n);});
 }
}
function renderCategoryEditor(){
 const root=$("kulshiVisualCategories"),rows=categories();if(!root)return;
 if(!rows.length){root.innerHTML='<p class="muted">تعذر قراءة الأقسام المثبتة حالياً.</p>';return;}
 let order=[...(current.categoryOrder||[])];rows.forEach(x=>{if(!order.includes(x.id))order.push(x.id)});current.categoryOrder=order;
 root.innerHTML=order.map((id,i)=>{const x=rows.find(y=>y.id===id);if(!x)return "";return '<div class="rowitem" style="border-bottom:1px solid #e2e8f0;padding:7px 0"><label style="display:flex;gap:8px;align-items:center;flex:1"><input type="checkbox" data-cat-visible="'+esc(id)+'" '+((current.hiddenCategories||[]).includes(id)?"":"checked")+'><span>'+esc(x.label)+'</span></label><button type="button" class="secondary" data-move="'+esc(id)+'" data-dir="-1" '+(i===0?"disabled":"")+'>↑</button><button type="button" class="secondary" data-move="'+esc(id)+'" data-dir="1" '+(i===order.length-1?"disabled":"")+'>↓</button></div>';}).join("");
}
function readForm(){
 return {...current,primary:$("#kvePrimary").value,secondary:$("#kveSecondary").value,accent:$("#kveAccent").value,background:$("#kveBackground").value,surface:$("#kveSurface").value,text:$("#kveText").value,font:$("#kveFont").value,fontSize:Number($("#kveFontSize").value),backgroundImage:$("#kveBackgroundImage").value.trim()};
}
function preview(){
 const c=readForm();apply(c);
 const p=$("kulshiVisualPhone");if(!p)return;
 p.style.background=c.background;p.style.color=c.text;p.style.fontFamily=c.font;
 p.innerHTML='<div style="background:'+c.primary+';color:white;padding:12px;border-radius:14px 14px 0 0;text-align:center;font-weight:bold">كلشي يمك</div><div style="padding:10px"><div style="background:'+c.surface+';padding:9px;border-radius:8px;margin-bottom:8px">📢 شريط الإعلانات</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px">'+categories().filter(x=>!(current.hiddenCategories||[]).includes(x.id)).slice(0,12).map(x=>'<div style="background:'+c.surface+';border:1px solid #d9e2ec;border-radius:7px;padding:9px 2px;text-align:center;font-size:10px">'+esc(x.label)+'</div>').join("")+'</div><div style="margin-top:9px;background:'+c.surface+';padding:10px;border-radius:8px"><b>المنشورات</b><p style="font-size:11px;margin:6px 0">تظهر منشورات المشتركين هنا مباشرة</p><div style="height:45px;background:#e5edf5;border-radius:6px"></div></div></div>';
}
function mount(){
 const dash=$("adminDashboard");if(!dash||$("kulshiVisualEditorPanel"))return;
 const panel=document.createElement("section");panel.id="kulshiVisualEditorPanel";panel.className="admin-panel-section hidden";panel.dataset.adminPanel="";
 panel.innerHTML='<section class="panel" dir="rtl"><h3>🎨 محرر التطبيق المباشر</h3><p class="muted">عدّل التصميم والأقسام وشاهد النتيجة في هاتف الاختبار قبل النشر. تُحفظ الإعدادات في Firebase وتصل للأجهزة المتصلة فوراً.</p><div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"><div class="field"><label>اللون الرئيسي</label><input id="kvePrimary" type="color" value="#1E40AF"></div><div class="field"><label>خلفية التطبيق</label><input id="kveBackground" type="color" value="#F4F6FA"></div><div class="field"><label>اللون الثانوي</label><input id="kveSecondary" type="color" value="#0F766E"></div><div class="field"><label>لون الأزرار والعلامات</label><input id="kveAccent" type="color" value="#FACC15"></div><div class="field"><label>لون البطاقات</label><input id="kveSurface" type="color" value="#FFFFFF"></div><div class="field"><label>لون النص</label><input id="kveText" type="color" value="#0F172A"></div></div><div class="field"><label>نوع الخط</label><select id="kveFont"><option value="Tajawal, Tahoma, Arial, sans-serif">Tajawal</option><option value="Tahoma, Arial, sans-serif">Tahoma</option><option value="Arial, sans-serif">Arial</option><option value="system-ui, sans-serif">System</option><option value="Georgia, serif">Georgia</option></select></div><div class="field"><label>حجم الخط</label><input id="kveFontSize" type="range" min="12" max="20" value="16"></div><div class="field"><label>رابط صورة الخلفية (اختياري)</label><input id="kveBackgroundImage" type="url" placeholder="https://..."></div><h4>ترتيب وإظهار الأقسام المثبتة</h4><div id="kulshiVisualCategories"></div><h4>📱 هاتف الاختبار – معاينة مباشرة</h4><div style="max-width:310px;margin:10px auto;padding:9px;border:5px solid #1f2937;border-radius:28px;background:#111"><div id="kulshiVisualPhone" style="min-height:390px;border-radius:17px;overflow:hidden;background:#edf6fc"></div></div><div class="rowitem"><button type="button" class="secondary" id="kveReload">إعادة تحميل المحفوظ</button><button type="button" class="primary" id="kveSave">حفظ ونشر التعديلات</button></div><p id="kulshiVisualEditorState" class="muted" aria-live="polite">جارٍ التحقق من صلاحية المدير…</p></section>';
 const remote=$("remoteAppConfigPanel");if(remote&&remote.parentNode)remote.parentNode.insertBefore(panel,remote.nextSibling);else dash.appendChild(panel);
 const toolbar=dash.querySelector(".admin-toolbar");
 if(toolbar&&!toolbar.querySelector('[data-admin-tab="kulshiVisualEditorPanel"]')){const b=document.createElement("button");b.type="button";b.dataset.adminTab="kulshiVisualEditorPanel";b.textContent="🎨 محرر التصميم";toolbar.appendChild(b);}
}
async function load(){
 const d=await db.collection("appSettings").doc(DOC).get();current={...defaults,...(d.exists?d.data():{})};fill();apply(current);renderCategoryEditor();preview();status("تم تحميل التصميم المحفوظ.",false);
}
function fill(){const vals={kvePrimary:current.primary,kveSecondary:current.secondary,kveAccent:current.accent,kveBackground:current.background,kveSurface:current.surface,kveText:current.text,kveFont:current.font,kveFontSize:current.fontSize,kveBackgroundImage:current.backgroundImage};Object.entries(vals).forEach(([id,v])=>{const e=$(id);if(e)e.value=v;});}
async function save(){
 const user=auth.currentUser;if(!user)throw Error("سجّل الدخول بحساب المدير.");
 const token=await user.getIdTokenResult(true);if(token.claims.admin!==true)throw Error("هذه الميزة للمدير المعتمد فقط.");
 const c=readForm(),rows=categories(),old=[...(current.categoryOrder||[])],order=[...old];rows.forEach(x=>{if(!order.includes(x.id))order.push(x.id)});
 const hidden=[...$("kulshiVisualCategories").querySelectorAll("[data-cat-visible]:not(:checked)")].map(x=>x.dataset.catVisible);
 const payload={...c,categoryOrder:order,hiddenCategories:hidden,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:user.uid};
 await db.collection("appSettings").doc(DOC).set(payload,{merge:true});current=payload;status("تم حفظ ونشر التعديلات. ستصل للأجهزة المتصلة مباشرة.",false);
}
function bind(){
 ["kvePrimary","kveSecondary","kveAccent","kveBackground","kveSurface","kveText","kveFont","kveFontSize","kveBackgroundImage"].forEach(id=>$(id)?.addEventListener("input",preview));
 $("kulshiVisualCategories")?.addEventListener("change",e=>{if(e.target.matches("[data-cat-visible]")){const id=e.target.dataset.catVisible;current.hiddenCategories=current.hiddenCategories||[];current.hiddenCategories=e.target.checked?current.hiddenCategories.filter(x=>x!==id):[...current.hiddenCategories,id];preview();}});
 $("kulshiVisualCategories")?.addEventListener("click",e=>{const b=e.target.closest("[data-move]");if(!b)return;const order=[...(current.categoryOrder&&current.categoryOrder.length?current.categoryOrder:categories().map(x=>x.id))],i=order.indexOf(b.dataset.move),j=i+Number(b.dataset.dir);if(i<0||j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];current.categoryOrder=order;apply(current);renderCategoryEditor();preview();});
 $("kveSave")?.addEventListener("click",async()=>{const b=$("kveSave");b.disabled=true;try{await save();}catch(e){status(e.message||"تعذر الحفظ؛ تحقق من صلاحية المدير وقواعد Firestore.",true);}finally{b.disabled=false;}});
 $("kveReload")?.addEventListener("click",()=>load().catch(e=>status(e.message,true)));
}
function init(){
 apply(defaults);
 mount();if(typeof auth==="undefined"||typeof db==="undefined")return;
 bind();
 auth.onAuthStateChanged(async u=>{
  if(stop){stop();stop=null;}isAdmin=false;
  if(!u){apply(defaults);return;}
  try{
   const token=await u.getIdTokenResult(true);isAdmin=token.claims.admin===true;
   stop=db.collection("appSettings").doc(DOC).onSnapshot(s=>{
    current={...defaults,...(s.exists?s.data():{})};apply(current);
    if(isAdmin&&$("kulshiVisualEditorPanel")){
     if(!document.activeElement||!$("kulshiVisualEditorPanel").contains(document.activeElement)){fill();renderCategoryEditor();preview();}
    }
   },err=>{if(isAdmin)status("تعذر مزامنة التصميم: "+err.message,true);});
   if(isAdmin){await load();}else{status("تم تطبيق تصميم التطبيق المعتمد.");}
  }catch(err){if(isAdmin)status(err.message||"تعذر تحميل إعدادات التصميم.",true);}
 });
 document.addEventListener("click",e=>{const b=e.target.closest('[data-admin-tab="kulshiVisualEditorPanel"]');if(b){setTimeout(()=>{renderCategoryEditor();preview();},0);}});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();