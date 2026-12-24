(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => window.KulshiData.escapeHtml(value);
  const money = value => new Intl.NumberFormat("ar-IQ").format(Number(value || 0)) + " د.ع";
  const requestId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g,"") : "req" + Date.now() + Math.random().toString(36).slice(2));
  async function loadProviderRequests(profile) {
    const db = window.KulshiFirebase.db;
    const taxi = await db.collection("taxiRequests").where("status","==","pending").limit(40).get();
    let transport = { docs: [] };
    if (profile.taxiGovernorate) transport = await db.collection("transportRequests").where("status","==","pending").where("governorate","==",profile.taxiGovernorate).limit(40).get();
    return [
      ...taxi.docs.map(d => ({id:d.id,collection:"taxiRequests",data:d.data()})),
      ...transport.docs.map(d => ({id:d.id,collection:"transportRequests",data:d.data()}))
    ];
  }
  function requestMarkup(item) {
    const d=item.data;
    const from=d.pickupText || (d.pickup && [d.pickup.lat,d.pickup.lng].join(", ")) || "موقع الاستلام";
    const to=d.destinationText || d.destination || "الوجهة";
    return '<article class="data-card"><strong>طلب '+(item.collection==="taxiRequests"?"تكسي":"نقل/توصيل")+' · '+esc(item.id.slice(0,8))+'</strong><p>من: '+esc(from)+'</p><p>إلى: '+esc(to)+'</p><p>نوع الطلب: '+esc(d.kind || d.serviceType || "خدمة نقل")+'</p><button class="accept-provider-request" data-collection="'+esc(item.collection)+'" data-request="'+esc(item.id)+'">قبول الطلب واحتساب العمولة</button></article>';
  }
  async function renderManager(rootId) {
    const root=$(rootId), db=window.KulshiFirebase.db;
    root.innerHTML='<section class="data-card"><strong>غرفة إدارة محافظ مقدمي النقل</strong><p>المدير يستطيع ضبط طريقة الاحتساب، إدارة الباقات، ومراجعة طلبات الشحن.</p><div class="auth-grid"><label>UID مقدم الخدمة<input id="providerAdminUid" placeholder="معرّف المستخدم"></label><label>طريقة الاحتساب<select id="providerBillingMode"><option value="per_order">خصم 500 د.ع لكل طلب</option><option value="subscription">اشتراك مسبق</option></select></label><label>معرّف الباقة<input id="providerPackageId" placeholder="monthly"></label><label>مدة الاشتراك بالأيام<input id="providerPackageDays" type="number" min="1" max="365" value="30"></label><label>اسم الباقة<input id="providerPackageTitle" placeholder="اشتراك شهري"></label><label>عمولة قبول الطلب بالدينار<input id="providerFeeIQD" type="number" min="0" max="50000" step="100" value="500"></label><label>سعر الباقة بالدينار<input id="providerPackagePrice" type="number" min="1000" step="1000" value="10000"></label></div><button id="providerEnsureWallet" class="auth-actions-button">تهيئة محفظة مقدم الخدمة</button><button id="providerSetBilling" class="auth-actions-button">حفظ طريقة الاحتساب</button><button id="providerGrantSubscription" class="auth-actions-button">تفعيل الاشتراك لمقدم الخدمة</button><button id="providerSavePackage" class="auth-actions-button">حفظ/تحديث الباقة</button><button id="providerSaveFee" class="auth-actions-button">حفظ عمولة الطلب</button><p id="providerAdminMessage" class="muted"></p></section><section class="data-list"><strong>طلبات شحن بانتظار المراجعة</strong><div id="providerTopupQueue">جارٍ تحميل الطلبات…</div></section>';
    try {
      const snap=await db.collection("transportProviderTopUpRequests").where("status","==","pending_review").limit(30).get();
      $("providerTopupQueue").innerHTML=snap.empty?'<div class="data-note">لا توجد طلبات شحن معلقة.</div>':snap.docs.map(doc=>{
        const d=doc.data();
        return '<article class="data-card"><strong>'+money(d.amountIQD)+' · '+esc(d.method||"")+'</strong><p>UID: '+esc(d.uid||"")+' · المرجع: '+esc(d.reference||"")+'</p><button class="review-provider-topup" data-id="'+esc(doc.id)+'" data-decision="approve">اعتماد الشحن</button> <button class="review-provider-topup" data-id="'+esc(doc.id)+'" data-decision="reject">رفض الطلب</button></article>';
      }).join("");
    } catch(error) { $("providerTopupQueue").textContent=error.message||"تعذر تحميل قائمة الشحن."; }
    root.onclick=async event=>{
      const message=$("providerAdminMessage");
      const review=event.target.closest(".review-provider-topup");
      if(review){
        review.disabled=true;
        try{await window.KulshiFirebase.callable("reviewTransportProviderTopUp",{topUpId:review.dataset.id,decision:review.dataset.decision});message.textContent="تمت مراجعة طلب الشحن.";await renderManager(rootId);}
        catch(error){message.textContent=error.message||"تعذرت مراجعة الطلب.";review.disabled=false;}
      }
      if(event.target.closest("#providerEnsureWallet")){
        try{await window.KulshiFirebase.callable("ensureTransportProviderWalletForUser",{uid:$("providerAdminUid").value.trim()});message.textContent="تمت تهيئة محفظة مقدم الخدمة.";await renderManager(rootId);}
        catch(error){message.textContent=error.message||"تعذرت تهيئة المحفظة.";}
      }
      if(event.target.closest("#providerSetBilling")){
        try{await window.KulshiFirebase.callable("setTransportProviderBillingMode",{uid:$("providerAdminUid").value.trim(),billingMode:$("providerBillingMode").value});message.textContent="تم حفظ طريقة الاحتساب.";}
        catch(error){message.textContent=error.message||"تعذر الحفظ.";}
      }
      if(event.target.closest("#providerGrantSubscription")){
        try{await window.KulshiFirebase.callable("grantTransportProviderSubscription",{uid:$("providerAdminUid").value.trim(),packageId:$("providerPackageId").value.trim(),durationDays:Number($("providerPackageDays").value)});message.textContent="تم تفعيل الاشتراك المسبق.";}
        catch(error){message.textContent=error.message||"تعذر تفعيل الاشتراك.";}
      }
      if(event.target.closest("#providerSaveFee")){
        try{const result=await window.KulshiFirebase.callable("setTransportProviderFee",{feeIQD:Number($("providerFeeIQD").value)});message.textContent="تم تحديث عمولة قبول الطلب إلى "+money(result.feeIQD)+".";}
        catch(error){message.textContent=error.message||"تعذر تحديث العمولة.";}
      }
      if(event.target.closest("#providerSavePackage")){
        try{await window.KulshiFirebase.callable("upsertTransportProviderPackage",{packageId:$("providerPackageId").value.trim(),title:$("providerPackageTitle").value.trim(),priceIQD:Number($("providerPackagePrice").value),durationDays:Number($("providerPackageDays").value),enabled:true});message.textContent="تم حفظ الباقة.";}
        catch(error){message.textContent=error.message||"تعذر حفظ الباقة.";}
      }
    };
  }
  async function render(rootId, user, profile) {
    const root=$(rootId);
    if(!root) return;
    const token=await user.getIdTokenResult();
    if(token.claims.admin===true && profile.accountType!=="taxi") return renderManager(rootId);
    if(profile.accountType!=="taxi") {
      root.innerHTML='<div class="data-note">محفظة مقدم النقل مخصصة لحسابات التكسي المعتمدة. سجّل الدخول بحساب مقدم خدمة معتمد للوصول إلى الرصيد واستقبال الطلبات.</div>';
      return;
    }
    root.innerHTML='<div class="empty-card"><span>⏳</span><b>جارٍ تحميل محفظة مقدم الخدمة…</b></div>';
    try {
      const result=await window.KulshiFirebase.callable("ensureTransportProviderWallet",{});
      const wallet=result.wallet||{}, fee=result.feeIQD||500;
      let requests=[];
      try { requests=await loadProviderRequests(profile); } catch(e) { console.warn("Provider requests are not readable for this account:",e); }
      const reqHtml=requests.length?requests.map(requestMarkup).join(""):'<div class="data-note">لا توجد طلبات جديدة متاحة لهذا الحساب أو لا تتوفر صلاحية عرضها حالياً.</div>';
      root.innerHTML='<section class="data-card"><strong>محفظة مقدم النقل</strong><p>الرصيد الحالي: <b>'+money(wallet.balanceIQD)+'</b></p><p>عمولة قبول الطلب: <b>'+money(fee)+'</b> · طريقة الاحتساب: '+(wallet.billingMode==="subscription"?"اشتراك مسبق":"خصم لكل طلب")+'</p><p>حالة الاشتراك: '+esc(wallet.subscriptionStatus||"غير مشترك")+'</p><p>لا يتم خصم أي مبلغ إلا داخل عملية قبول الطلب الخادمية.</p></section>'+
      '<section class="data-card"><strong>شحن رصيد مقدم الخدمة</strong><div class="auth-grid"><label>المبلغ بالدينار<input id="providerTopupAmount" type="number" min="1000" step="1000" value="10000"></label><label>طريقة الدفع<select id="providerTopupMethod"><option value="zaincash">زين كاش</option><option value="superqi">سوبر كي</option><option value="qi_card">بطاقة Qi</option><option value="bank_transfer">تحويل مصرفي</option><option value="other">أخرى</option></select></label><label style="grid-column:1/-1">رقم/مرجع العملية<input id="providerTopupReference" maxlength="120" placeholder="أدخل مرجع الدفع"></label></div><button id="providerTopupSubmit" class="auth-actions-button">إرسال طلب الشحن للمراجعة</button><p id="providerWalletMessage" class="muted"></p></section>'+
      '<section class="data-list"><strong>طلبات النقل المتاحة</strong>'+reqHtml+'</section>';
      root.onclick=async event=>{
        const accept=event.target.closest(".accept-provider-request");
        if(accept){
          accept.disabled=true;
          try {
            const outcome=await window.KulshiFirebase.callable("acceptTransportProviderRequest",{requestCollection:accept.dataset.collection,requestId:accept.dataset.request,taxiPhone:profile.phone||""});
            $("providerWalletMessage").textContent=outcome.duplicate?"هذا الطلب سبق احتسابه، لم يتكرر الخصم.":"تم قبول الطلب. العمولة: "+money(outcome.feeIQD)+" · الرصيد المتبقي: "+money(outcome.balanceIQD);
            await render(rootId,user,profile);
          } catch(e) { $("providerWalletMessage").textContent=e.message||"تعذر قبول الطلب.";accept.disabled=false; }
        }
        if(event.target.closest("#providerTopupSubmit")){
          const button=event.target.closest("#providerTopupSubmit");button.disabled=true;
          try{
            const data=await window.KulshiFirebase.callable("requestTransportProviderTopUp",{amountIQD:Number($("providerTopupAmount").value),method:$("providerTopupMethod").value,reference:$("providerTopupReference").value.trim(),requestId:requestId()});
            $("providerWalletMessage").textContent="تم إرسال طلب الشحن للمراجعة: "+money(data.amountIQD);
          }catch(e){$("providerWalletMessage").textContent=e.message||"تعذر إرسال طلب الشحن.";}
          finally{button.disabled=false;}
        }
      };
    } catch(error) {
      root.innerHTML='<div class="data-note">'+esc(error.message||"خدمة محفظة مقدم النقل غير متاحة حالياً. يجب نشر الدوال الخادمية أولاً.")+'</div>';
    }
  }
  window.KulshiTransportProvider={render};
})();
