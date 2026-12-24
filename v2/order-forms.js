(() => {
  "use strict";
  const esc = value => window.KulshiData.escapeHtml(value);
  const money = value => new Intl.NumberFormat("ar-IQ").format(Number(value || 0)) + " د.ع";
  async function renderDigitalTopup(rootId,user) {
    const root=document.getElementById(rootId), db=window.KulshiFirebase.db;
    root.innerHTML='<section class="data-card"><strong>طلب شحن البرامج والألعاب</strong><p>اختر الخدمة وأدخل معرّف الحساب أو اللاعب. يبقى الطلب قيد المراجعة ولا يتم خصم أي مبلغ تلقائياً في هذه الخطوة.</p><div class="auth-grid"><label>نوع الخدمة<select id="digitalServiceId"><option value="entertainment-games">شحن الألعاب</option><option value="digital-cards">البطاقات الرقمية</option><option value="digital-services">البرامج والخدمات الرقمية</option><option value="games">الألعاب</option><option value="apps">التطبيقات</option></select></label><label>التصنيف/اسم اللعبة<input id="digitalCategory" maxlength="60" placeholder="مثال: PUBG UC أو Google Play"></label><label>معرّف الحساب أو اللاعب<input id="digitalAccountInfo" maxlength="120" placeholder="Player ID / البريد / الحساب"></label><label>المبلغ بالدينار (اختياري)<input id="digitalAmount" type="number" min="0" max="50000000" step="250"></label><label style="grid-column:1/-1">ملاحظات إضافية<textarea id="digitalNotes" maxlength="500"></textarea></label></div><button id="digitalOrderSubmit" class="auth-actions-button">إرسال طلب الشحن</button><p id="digitalOrderMessage" class="muted"></p></section><section class="data-list"><strong>طلباتي السابقة</strong><div id="digitalOrderHistory">جارٍ التحميل…</div></section>';
    async function history(){
      const snap=await db.collection("orders").where("uid","==",user.uid).limit(30).get();
      $("digitalOrderHistory").innerHTML=snap.empty?'<div class="data-note">لا توجد طلبات سابقة.</div>':snap.docs.map(d=>{const x=d.data();return '<article class="data-card"><strong>'+esc(x.category||x.serviceId||"طلب")+'</strong><p>الحالة: '+esc(x.status||"")+' · المبلغ: '+money(x.amount||0)+'</p><p>'+esc(x.accountInfo||"")+'</p></article>';}).join("");
    }
    const $=id=>document.getElementById(id);
    await history().catch(e=>{$("digitalOrderHistory").textContent=e.message;});
    root.onclick=async event=>{
      if(!event.target.closest("#digitalOrderSubmit"))return;
      const button=event.target.closest("#digitalOrderSubmit");button.disabled=true;
      try{
        const serviceId=$("digitalServiceId").value, category=$("digitalCategory").value.trim(), accountInfo=$("digitalAccountInfo").value.trim(), amount=Number($("digitalAmount").value||0), notes=$("digitalNotes").value.trim();
        if(!category||!accountInfo)throw new Error("أدخل اسم الخدمة ومعرّف الحساب أو اللاعب.");
        if(!Number.isSafeInteger(amount)||amount<0||amount>50000000)throw new Error("المبلغ غير صالح.");
        await db.collection("orders").add({uid:user.uid,serviceId,category,accountInfo,amount,notes,status:"pending",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
        $("digitalOrderMessage").textContent="تم إرسال الطلب للمراجعة. لم يتم تنفيذ شحن أو خصم مالي تلقائي.";
        await history();
      }catch(error){$("digitalOrderMessage").textContent=error.message||"تعذر إرسال الطلب.";}
      finally{button.disabled=false;}
    };
  }
  async function renderPromotion(rootId,user) {
    const root=document.getElementById(rootId), db=window.KulshiFirebase.db;
    root.innerHTML='<section class="data-card"><strong>طلب ترويج وتسويق مشروعك</strong><p>خدمات تسويق مشروعة: حملات إعلانية، إدارة محتوى، تحسين الظهور، والوصول إلى جمهور حقيقي. لا نوفر متابعين أو إعجابات أو مشاهدات وهمية.</p><div class="auth-grid"><label>المنصة<select id="promotionPlatform"><option>Facebook</option><option>Instagram</option><option>TikTok</option><option>YouTube</option><option>Google</option><option>موقع إلكتروني</option><option>أخرى</option></select></label><label>نوع الخدمة<select id="promotionType"><option value="ads_campaign">حملة إعلانية</option><option value="content_management">إدارة محتوى</option><option value="seo">تحسين الظهور SEO</option><option value="real_reach">الوصول إلى جمهور حقيقي</option><option value="brand_strategy">استراتيجية علامة تجارية</option></select></label><label style="grid-column:1/-1">رابط الصفحة أو المشروع<input id="promotionTarget" maxlength="500" placeholder="https://..."></label><label>ميزانية تقريبية بالدينار<input id="promotionBudget" type="number" min="0" max="50000000" step="1000" value="0"></label><label style="grid-column:1/-1">تفاصيل الحملة والجمهور المستهدف<textarea id="promotionDetails" maxlength="1000"></textarea></label></div><button id="promotionSubmit" class="auth-actions-button">إرسال طلب الترويج</button><p id="promotionMessage" class="muted"></p></section><section class="data-list"><strong>طلبات الترويج السابقة</strong><div id="promotionHistory">جارٍ التحميل…</div></section>';
    const $=id=>document.getElementById(id);
    async function history(){
      const snap=await db.collection("promotionRequests").where("uid","==",user.uid).limit(30).get();
      $("promotionHistory").innerHTML=snap.empty?'<div class="data-note">لا توجد طلبات ترويج سابقة.</div>':snap.docs.map(d=>{const x=d.data();return '<article class="data-card"><strong>'+esc(x.platform||"")+' · '+esc(x.serviceType||"")+'</strong><p>الحالة: '+esc(x.status||"")+' · الميزانية: '+money(x.budgetIQD||0)+'</p><p>'+esc(x.details||"")+'</p></article>';}).join("");
    }
    await history().catch(e=>{$("promotionHistory").textContent=e.message;});
    root.onclick=async event=>{
      if(!event.target.closest("#promotionSubmit"))return;
      const button=event.target.closest("#promotionSubmit");button.disabled=true;
      try{
        const targetUrl=$("promotionTarget").value.trim(), budgetIQD=Number($("promotionBudget").value||0), details=$("promotionDetails").value.trim();
        if(!targetUrl||!details)throw new Error("أدخل رابط المشروع وتفاصيل الحملة.");
        if(!Number.isSafeInteger(budgetIQD)||budgetIQD<0||budgetIQD>50000000)throw new Error("الميزانية غير صالحة.");
        await db.collection("promotionRequests").add({
          uid:user.uid,platform:$("promotionPlatform").value,serviceType:$("promotionType").value,
          targetUrl,budgetIQD,details,status:"pending",createdAt:firebase.firestore.FieldValue.serverTimestamp()
        });
        $("promotionMessage").textContent="وصل طلبك إلى الإدارة للمراجعة وتحديد العرض. لا توجد خدمة تفاعل وهمي.";
        await history();
      }catch(error){$("promotionMessage").textContent=error.message||"تعذر إرسال الطلب.";}
      finally{button.disabled=false;}
    };
  }
  window.KulshiOrderForms={renderDigitalTopup,renderPromotion};
})();
