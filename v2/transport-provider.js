(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => window.KulshiData.escapeHtml(value);
  const money = value => new Intl.NumberFormat("ar-IQ").format(Number(value || 0)) + " د.ع";
  const requestId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g,"") : "req" + Date.now() + Math.random().toString(36).slice(2));
  function distanceKm(a,b) {
    if (!a || !b) return null;
    const rad=n=>n*Math.PI/180, dLat=rad(b.lat-a.lat), dLng=rad(b.lng-a.lng);
    const x=Math.sin(dLat/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;
    return 6371*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
  }
  async function loadProviderRequests(profile) {
    const db=window.KulshiFirebase.db;
    let driverPosition=null;
    try {
      if(navigator.geolocation) driverPosition=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lng:p.coords.longitude}),reject,{enableHighAccuracy:true,timeout:8000,maximumAge:60000}));
    } catch (_) {}
    const governorate=profile.taxiGovernorate||profile.governorate||"";
    let query=db.collection("transportRequests").where("status","==","pending");
    if(governorate) query=query.where("governorate","==",governorate);
    const snap=await query.limit(60).get();
    return snap.docs.map(doc=>{
      const data=doc.data();
      return {id:doc.id,collection:"transportRequests",data,distanceKm:driverPosition?distanceKm(driverPosition,data.pickup):null};
    }).sort((a,b)=>{
      if(a.distanceKm===null)return 1;
      if(b.distanceKm===null)return -1;
      return a.distanceKm-b.distanceKm;
    });
  }
  function requestMarkup(item) {
    const d=item.data;
    const from=d.pickupText||"موقع الانطلاق";
    const to=d.destinationText||d.destination||"الوجهة";
    const distance=item.distanceKm===null?"المسافة غير متاحة":("يبعد عنك "+item.distanceKm.toFixed(1)+" كم");
    return '<article class="data-card"><strong>طلب '+esc(d.kind||"نقل")+' · '+esc(item.id.slice(0,8))+'</strong><p>من: '+esc(from)+'</p><p>إلى: '+esc(to)+'</p><p>'+distance+'</p><label>أجرة الرحلة بالدينار<input class="provider-offer-fare" data-request="'+esc(item.id)+'" type="number" min="1000" max="50000000" step="500" value="5000"></label><button class="send-provider-offer" data-request="'+esc(item.id)+'">إرسال عرض الأجرة للزبون</button><p class="muted">لن تُخصم عمولة التطبيق إلا بعد موافقة الزبون على أجرتك.</p></article>';
  }
  async function renderCustomer(rootId,user) {
    const root=$(rootId), db=window.KulshiFirebase.db;
    root.innerHTML='<section class="data-card"><strong>طلب تكسي أو توصيل أو نقل أغراض</strong><p>حدد الانطلاق والوجهة على الخريطة، واكتب وصفاً واضحاً لكل موقع. لا يُرسل الطلب قبل اكتمال النقطتين.</p><div class="auth-grid"><label>نوع الخدمة<select id="transportKind"><option value="taxi">تكسي أشخاص</option><option value="delivery">توصيل طلبات</option><option value="cargo">نقل أغراض/حمولة</option></select></label><label>رقم التواصل<input id="transportContact" type="tel" maxlength="40" placeholder="07xxxxxxxxx"></label><label>المحافظة<input id="transportGovernorate" maxlength="50" placeholder="مثال: الأنبار"></label></div><div class="transport-map-controls"><button id="transportChoosePickup" type="button" class="secondary">تحديد نقطة الانطلاق</button><button id="transportChooseDestination" type="button" class="secondary">تحديد الوجهة</button><button id="transportGetLocation" type="button" class="secondary">استخدم موقعي للانطلاق</button></div><p id="transportMapHint" class="transport-map-hint">اختر نقطة الانطلاق أو الوجهة ثم اضغط على الخريطة. يمكنك استخدام GPS للانطلاق.</p><div id="transportMap" role="application" aria-label="خريطة تحديد الانطلاق والوجهة"></div><div class="auth-grid"><label>وصف موقع الانطلاق<input id="transportPickupText" maxlength="250" placeholder="المحافظة، القضاء، الحي، أقرب نقطة"></label><label>وصف الوجهة بالتفصيل<input id="transportDestination" maxlength="250" placeholder="المحافظة، القضاء، الحي، الشارع"></label><label style="grid-column:1/-1">ملاحظات إضافية<textarea id="transportNotes" maxlength="500"></textarea></label></div><p id="transportLocationStatus" class="muted">لم يتم تحديد النقطتين بعد.</p><button id="transportSubmit" class="auth-actions-button">إرسال طلب النقل</button><p id="transportMessage" class="muted" aria-live="polite"></p></section><section class="data-list"><strong>طلباتي السابقة</strong><div id="transportHistory">جارٍ التحميل…</div></section>';
    let pickup=null,destinationCoords=null,selectionMode="pickup",map=null,pickupMarker=null,destinationMarker=null;
    const setStatus=()=>{$("transportLocationStatus").textContent=(pickup?"تم تحديد الانطلاق":"الانطلاق غير محدد")+" · "+(destinationCoords?"تم تحديد الوجهة":"الوجهة غير محددة");};
    function markerIcon(label,color){
      return L.divIcon({className:"transport-map-marker",html:'<div style="background:'+color+';color:white;border:2px solid white;border-radius:20px;padding:6px 9px;box-shadow:0 2px 8px #0005;white-space:nowrap">'+label+'</div>',iconSize:null,iconAnchor:[28,18]});
    }
    function setPoint(which,point){
      const valid=point&&Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&Math.abs(point.lat)<=90&&Math.abs(point.lng)<=180;
      if(!valid)throw new Error("إحداثيات الموقع غير صالحة.");
      if(which==="pickup"){
        pickup={lat:point.lat,lng:point.lng,updatedAt:Date.now(),source:"user_selection"};
        if(pickupMarker)pickupMarker.remove();
        pickupMarker=L.marker([point.lat,point.lng],{icon:markerIcon("الانطلاق","#1769aa")}).addTo(map);
      }else{
        destinationCoords={lat:point.lat,lng:point.lng,updatedAt:Date.now(),source:"user_selection"};
        if(destinationMarker)destinationMarker.remove();
        destinationMarker=L.marker([point.lat,point.lng],{icon:markerIcon("الوجهة","#b45309")}).addTo(map);
      }
      setStatus();
    }
    if(window.L){
      map=L.map("transportMap",{scrollWheelZoom:false}).setView([33.3152,44.3661],6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);
      map.on("click",event=>{try{setPoint(selectionMode,event.latlng);$("transportMapHint").textContent=selectionMode==="pickup"?"تم تحديد الانطلاق. اختر الوجهة لتحديد النقطة الثانية.":"تم تحديد الوجهة. راجع الوصف النصي قبل الإرسال.";}catch(error){$("transportMapHint").textContent=error.message;}});
      setTimeout(()=>map.invalidateSize(),120);
    }else{
      $("transportMapHint").textContent="تعذر تحميل الخريطة. تحقق من الاتصال ثم أعد فتح القسم؛ لن يتم إرسال طلب بإحداثيات غير محددة.";
    }
    $("transportChoosePickup").addEventListener("click",()=>{selectionMode="pickup";$("transportMapHint").textContent="اضغط على الخريطة لتحديد نقطة الانطلاق.";});
    $("transportChooseDestination").addEventListener("click",()=>{selectionMode="destination";$("transportMapHint").textContent="اضغط على الخريطة لتحديد الوجهة.";});
    const offerSubscriptions=new Map();
    async function history(){
      const snap=await db.collection("transportRequests").where("customerUid","==",user.uid).limit(30).get();
      if(snap.empty){$("transportHistory").innerHTML='<div class="data-note">لا توجد طلبات نقل سابقة.</div>';return;}
      const cards=await Promise.all(snap.docs.map(async doc=>{
        const x=doc.data();
        if(x.status==="pending"&&!offerSubscriptions.has(doc.id)){
          const stop=doc.ref.collection("offers").onSnapshot(()=>history().catch(()=>{}));
          offerSubscriptions.set(doc.id,stop);
        }else if(x.status!=="pending"&&offerSubscriptions.has(doc.id)){
          offerSubscriptions.get(doc.id)();offerSubscriptions.delete(doc.id);
        }
        let offers=[];
        if(x.status==="pending"){
          try{
            const offerSnap=await doc.ref.collection("offers").get();
            offers=offerSnap.docs.map(o=>({id:o.id,...o.data()}));
          }catch(_){}
        }
        const offerHtml=offers.length?offers.map(o=>'<div class="data-note"><b>'+esc(o.providerName||"مقدم خدمة")+'</b> · الأجرة المقترحة: '+money(o.fareIQD)+' <button class="approve-provider-offer" data-request="'+esc(doc.id)+'" data-provider="'+esc(o.providerUid)+'">أوافق على الأجرة وأثبت الرحلة</button></div>').join(""):'<p class="muted">'+(x.status==="pending"?"بانتظار عروض السائقين.":"الحالة: "+esc(x.status||"غير محددة"))+'</p>';
        return '<article class="data-card"><strong>'+esc(x.kind||"طلب نقل")+'</strong><p>من: '+esc(x.pickupText||"")+'</p><p>إلى: '+esc(x.destinationText||x.destination||"")+'</p>'+offerHtml+'</article>';
      }));
      $("transportHistory").innerHTML=cards.join("");
    }
    await history().catch(e=>{$("transportHistory").textContent=e.message;});
    root.onclick=async event=>{
      if(event.target.closest("#transportGetLocation")){
        const button=event.target.closest("#transportGetLocation");button.disabled=true;
        try{
          if(!navigator.geolocation)throw new Error("خدمة GPS غير متاحة على هذا الجهاز.");
          if(!map)throw new Error("الخريطة غير متاحة حالياً.");
          const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}));
          const point={lat:pos.coords.latitude,lng:pos.coords.longitude};
          setPoint("pickup",point);map.setView([point.lat,point.lng],16);
          $("transportMapHint").textContent="تم تحديد موقعك الحالي كنقطة انطلاق. حدّد الوجهة على الخريطة.";
        }catch(error){$("transportMapHint").textContent=error.message||"تعذر تحديد الموقع.";}
        finally{button.disabled=false;}
      }
      const approve=event.target.closest(".approve-provider-offer");
      if(approve){
        approve.disabled=true;
        try{
          const result=await window.KulshiFirebase.callable("acceptTransportProviderOffer",{requestId:approve.dataset.request,providerUid:approve.dataset.provider});
          $("transportMessage").textContent="تم تثبيت الرحلة بعد موافقتك. الأجرة: "+money(result.fareIQD)+" · رسم التطبيق على مقدم الخدمة: "+money(result.feeIQD)+".";
          await history();
        }catch(error){$("transportMessage").textContent=error.message||"تعذر اعتماد عرض الأجرة.";approve.disabled=false;}
      }
      if(event.target.closest("#transportSubmit")){
        const button=event.target.closest("#transportSubmit");button.disabled=true;
        try{
          const contact=$("transportContact").value.trim(),governorate=$("transportGovernorate").value.trim(),pickupText=$("transportPickupText").value.trim(),destination=$("transportDestination").value.trim(),notes=$("transportNotes").value.trim();
          if(!pickup||!destinationCoords)throw new Error("حدد الانطلاق والوجهة على الخريطة أولاً.");
          if(contact.length<7||!governorate||pickupText.length<4||destination.length<4)throw new Error("أكمل رقم التواصل والمحافظة ووصف الانطلاق والوجهة.");
          await db.collection("transportRequests").add({
            customerUid:user.uid,contact,kind:$("transportKind").value,
            pickup:{lat:pickup.lat,lng:pickup.lng},pickupText,governorate,
            destination,destinationText:destination,
            destinationCoords:{lat:destinationCoords.lat,lng:destinationCoords.lng},
            notes,status:"pending",createdAt:firebase.firestore.FieldValue.serverTimestamp()
          });
          $("transportMessage").textContent="تم إرسال طلبك. سيظهر لمقدمي الخدمة ضمن نطاقهم؛ لم يتم تحديد أجرة أو تحصيل رسم في هذه المرحلة.";
          pickup=null;destinationCoords=null;
          if(pickupMarker)pickupMarker.remove();if(destinationMarker)destinationMarker.remove();
          setStatus();await history();
        }catch(error){$("transportMessage").textContent=error.message||"تعذر إرسال الطلب.";}
        finally{button.disabled=false;}
      }
    };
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
    try {
      const wallets=await db.collection("providerWallets").limit(40).get();
      $("providerWalletsList").innerHTML=wallets.empty?'<div class="data-note">لا توجد محافظ مقدمي نقل بعد.</div>':wallets.docs.map(doc=>{
        const d=doc.data();
        return '<article class="data-card"><strong>مقدم خدمة: '+esc(doc.id)+'</strong><p>الرصيد: '+money(d.balanceIQD)+' · الطريقة: '+esc(d.billingMode||"per_order")+'</p><p>الاشتراك: '+esc(d.subscriptionStatus||"inactive")+'</p></article>';
      }).join("");
    } catch(error) { $("providerWalletsList").textContent=error.message||"تعذر تحميل الأرصدة."; }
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
    if(token.claims.admin===true) return renderManager(rootId);
    if(!["taxi","delivery","cargo"].includes(profile.accountType) || !["taxi","delivery","cargo"].includes(profile.requestedRole)) return renderCustomer(rootId,user);
    root.innerHTML='<div class="empty-card"><span>⏳</span><b>جارٍ تحميل محفظة مقدم الخدمة…</b></div>';
    try {
      const result=await window.KulshiFirebase.callable("ensureTransportProviderWallet",{});
      const wallet=result.wallet||{}, fee=result.feeIQD||500;
      let requests=[];
      try { requests=await loadProviderRequests(profile); } catch(e) { console.warn("Provider requests are not readable for this account:",e); }
      const reqHtml=requests.length?requests.map(requestMarkup).join(""):'<div class="data-note">لا توجد طلبات جديدة متاحة لهذا الحساب أو لا تتوفر صلاحية عرضها حالياً.</div>';
      root.innerHTML='<section class="data-card"><strong>محفظة مقدم النقل</strong><p>حالة استقبال الطلبات: '+(profile.driverOnline===true?'مفعّل':'متوقف')+'</p><button id="toggleDriverOnline" class="auth-actions-button">'+(profile.driverOnline===true?'إيقاف استقبال الطلبات':'تفعيل استقبال الطلبات')+'</button><p>الرصيد الحالي: <b>'+money(wallet.balanceIQD)+'</b></p><p>عمولة قبول الطلب: <b>'+money(fee)+'</b> · طريقة الاحتساب: '+(wallet.billingMode==="subscription"?"اشتراك مسبق":"خصم لكل طلب")+'</p><p>حالة الاشتراك: '+esc(wallet.subscriptionStatus||"غير مشترك")+'</p><p>لا يتم خصم أي مبلغ إلا داخل عملية قبول الطلب الخادمية.</p></section>'+
      '<section class="data-card"><strong>شحن رصيد مقدم الخدمة</strong><div class="auth-grid"><label>المبلغ بالدينار<input id="providerTopupAmount" type="number" min="1000" step="1000" value="10000"></label><label>طريقة الدفع<select id="providerTopupMethod"><option value="zaincash">زين كاش</option><option value="superqi">سوبر كي</option><option value="qi_card">بطاقة Qi</option><option value="bank_transfer">تحويل مصرفي</option><option value="other">أخرى</option></select></label><label style="grid-column:1/-1">رقم/مرجع العملية<input id="providerTopupReference" maxlength="120" placeholder="أدخل مرجع الدفع"></label></div><button id="providerTopupSubmit" class="auth-actions-button">إرسال طلب الشحن للمراجعة</button><p id="providerWalletMessage" class="muted"></p></section>'+
      '<section class="data-list"><strong>طلبات النقل المتاحة</strong>'+reqHtml+'</section>';
      root.onclick=async event=>{
        if(event.target.closest("#toggleDriverOnline")){
          const next=profile.driverOnline!==true;
          try{await window.KulshiFirebase.db.collection("users").doc(user.uid).update({driverOnline:next,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});profile.driverOnline=next;await render(rootId,user,profile);}
          catch(error){$("providerWalletMessage").textContent=error.message||"تعذر تحديث حالة استقبال الطلبات.";}
        }
        const offerButton=event.target.closest(".send-provider-offer");
        if(offerButton){
          offerButton.disabled=true;
          try{
            const fareInput=root.querySelector('.provider-offer-fare[data-request="'+offerButton.dataset.request+'"]');
            const result=await window.KulshiFirebase.callable("submitTransportProviderOffer",{requestId:offerButton.dataset.request,fareIQD:Number(fareInput&&fareInput.value)});
            $("providerWalletMessage").textContent="تم إرسال عرض الأجرة للزبون: "+money(result.fareIQD)+". بانتظار موافقته؛ لم تُخصم العمولة بعد.";
            await render(rootId,user,profile);
          }catch(error){$("providerWalletMessage").textContent=error.message||"تعذر إرسال عرض الأجرة.";offerButton.disabled=false;}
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
