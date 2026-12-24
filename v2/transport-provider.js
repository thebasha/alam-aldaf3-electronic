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
    if (profile.taxiGovernorate) {
      transport = await db.collection("transportRequests").where("status","==","pending").where("governorate","==",profile.taxiGovernorate).limit(40).get();
    }
    const list = [
      ...taxi.docs.map(d => ({id:d.id,collection:"taxiRequests",data:d.data()})),
      ...transport.docs.map(d => ({id:d.id,collection:"transportRequests",data:d.data()}))
    ];
    return list;
  }
  function requestMarkup(item) {
    const d=item.data;
    const from=d.pickupText || (d.pickup && [d.pickup.lat,d.pickup.lng].join(", ")) || "موقع الاستلام";
    const to=d.destinationText || d.destination || "الوجهة";
    return '<article class="data-card"><strong>طلب '+(item.collection==="taxiRequests"?"تكسي":"نقل/توصيل")+' · '+esc(item.id.slice(0,8))+'</strong><p>من: '+esc(from)+'</p><p>إلى: '+esc(to)+'</p><p>نوع الطلب: '+esc(d.kind || d.serviceType || "خدمة نقل")+'</p><button class="accept-provider-request" data-collection="'+esc(item.collection)+'" data-request="'+esc(item.id)+'">قبول الطلب واحتساب العمولة</button></article>';
  }
  async function render(rootId, user, profile) {
    const root=$(rootId);
    if(!root) return;
    if(profile.accountType!=="taxi") {
      root.innerHTML='<div class="data-note">ملف مقدم الخدمة المعتمد هو الذي يستطيع فتح محفظة السائق واستقبال الطلبات. يمكن للزبائن متابعة الطلبات الخاصة بحساباتهم من صفحة الطلبات بعد ربط نموذج الطلب.</div>';
      return;
    }
    root.innerHTML='<div class="empty-card"><span>⏳</span><b>جارٍ تحميل محفظة مقدم الخدمة…</b></div>';
    try {
      const result=await window.KulshiFirebase.callable("ensureTransportProviderWallet",{});
      const wallet=result.wallet||{}, fee=result.feeIQD||500;
      const token=await user.getIdTokenResult();
      const admin=token.claims.admin===true;
      let requests=[];
      try { requests=await loadProviderRequests(profile); } catch(e) { console.warn("Provider requests are not readable for this account:",e); }
      const reqHtml=requests.length?requests.map(requestMarkup).join(""):'<div class="data-note">لا توجد طلبات جديدة متاحة لهذا الحساب أو لا تتوفر صلاحية عرضها حالياً.</div>';
      root.innerHTML='<section class="data-card"><strong>محفظة مقدم النقل</strong><p>الرصيد الحالي: <b>'+money(wallet.balanceIQD)+'</b></p><p>عمولة قبول الطلب: <b>'+money(fee)+'</b> · طريقة الاحتساب: '+(wallet.billingMode==="subscription"?"اشتراك مسبق":"خصم لكل طلب")+'</p><p>حالة الاشتراك: '+esc(wallet.subscriptionStatus||"غير مشترك")+'</p><p>لا يتم خصم أي مبلغ إلا داخل عملية قبول الطلب الخادمية.</p></section>'+
      '<section class="data-card"><strong>شحن رصيد مقدم الخدمة</strong><div class="auth-grid"><label>المبلغ بالدينار<input id="providerTopupAmount" type="number" min="1000" step="1000" value="10000"></label><label>طريقة الدفع<select id="providerTopupMethod"><option value="zaincash">زين كاش</option><option value="superqi">سوبر كي</option><option value="qi_card">بطاقة Qi</option><option value="bank_transfer">تحويل مصرفي</option><option value="other">أخرى</option></select></label><label style="grid-column:1/-1">رقم/مرجع العملية<input id="providerTopupReference" maxlength="120" placeholder="أدخل مرجع الدفع"></label></div><button id="providerTopupSubmit" class="auth-actions-button">إرسال طلب الشحن للمراجعة</button><p id="providerWalletMessage" class="muted"></p></section>'+
      '<section class="data-list"><strong>طلبات النقل المتاحة</strong>'+reqHtml+'</section>'+
      (admin?'<section class="data-card"><strong>إدارة مقدم الخدمة</strong><div class="auth-grid"><label>UID مقدم الخدمة<input id="providerAdminUid" placeholder="معرّف المستخدم"></label><label>طريقة الاحتساب<select id="providerBillingMode"><option value="per_order">خصم 500 د.ع لكل طلب</option><option value="subscription">اشتراك مسبق</option></select></label><label>معرّف الباقة<input id="providerPackageId" placeholder="مثال: monthly"></label><label>مدة الاشتراك بالأيام<input id="providerPackageDays" type="number" min="1" max="365" value="30"></label></div><button id="providerSetBilling" class="auth-actions-button">حفظ طريقة الاحتساب</button><button id="providerGrantSubscription" class="auth-actions-button">تفعيل الاشتراك للمعرّف</button><p id="providerAdminMessage" class="muted"></p></section>':'');
      root.onclick=async event=>{
        const accept=event.target.closest(".accept-provider-request");
        if(accept){
          accept.disabled=true;
          try {
            const outcome=await window.KulshiFirebase.callable("acceptTransportProviderRequest",{
              requestCollection:accept.dataset.collection,requestId:accept.dataset.request,taxiPhone:profile.phone||""
            });
            $("providerWalletMessage").textContent=outcome.duplicate?"هذا الطلب سبق احتسابه، لم يتكرر الخصم.":"تم قبول الطلب. العمولة: "+money(outcome.feeIQD)+" · الرصيد المتبقي: "+money(outcome.balanceIQD);
            await render(rootId,user,profile);
          } catch(e) { $("providerWalletMessage").textContent=e.message||"تعذر قبول الطلب.";accept.disabled=false; }
        }
        if(event.target.closest("#providerTopupSubmit")){
          const button=event.target.closest("#providerTopupSubmit");button.disabled=true;
          try{
            const data=await window.KulshiFirebase.callable("requestTransportProviderTopUp",{
              amountIQD:Number($("providerTopupAmount").value),method:$("providerTopupMethod").value,
              reference:$("providerTopupReference").value.trim(),requestId:requestId()
            });
            $("providerWalletMessage").textContent="تم إرسال طلب الشحن للمراجعة: "+money(data.amountIQD);
          }catch(e){$("providerWalletMessage").textContent=e.message||"تعذر إرسال طلب الشحن.";}
          finally{button.disabled=false;}
        }
        if(event.target.closest("#providerSetBilling")){
          try{
            await window.KulshiFirebase.callable("setTransportProviderBillingMode",{uid:$("providerAdminUid").value.trim(),billingMode:$("providerBillingMode").value});
            $("providerAdminMessage").textContent="تم حفظ طريقة الاحتساب.";
          }catch(e){$("providerAdminMessage").textContent=e.message||"تعذر الحفظ.";}
        }
        if(event.target.closest("#providerGrantSubscription")){
          try{
            await window.KulshiFirebase.callable("grantTransportProviderSubscription",{uid:$("providerAdminUid").value.trim(),packageId:$("providerPackageId").value.trim(),durationDays:Number($("providerPackageDays").value)});
            $("providerAdminMessage").textContent="تم تفعيل الاشتراك المسبق.";
          }catch(e){$("providerAdminMessage").textContent=e.message||"تعذر تفعيل الاشتراك.";}
        }
      };
    } catch(error) {
      root.innerHTML='<div class="data-note">'+esc(error.message||"خدمة محفظة مقدم النقل غير متاحة حالياً. يجب نشر الدوال الخادمية أولاً.")+'</div>';
    }
  }
  window.KulshiTransportProvider={render};
})();
