(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const esc=value=>window.KulshiData.escapeHtml(value);
  const money=value=>new Intl.NumberFormat("ar-IQ").format(Number(value||0))+" د.ع";
  const newId=()=>crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"book"+Date.now()+Math.random().toString(36).slice(2);
  async function renderCustomer(rootId,user,stadiums) {
    const root=$(rootId),db=window.KulshiFirebase.db;
    if(!stadiums.length){root.innerHTML='<div class="data-note">لا توجد ملاعب منشورة ومتاحة للحجز حالياً.</div>';return;}
    const options=stadiums.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.data.name||"ملعب")+' · '+money(s.data.pricePerHourIQD)+'/ساعة</option>').join("");
    root.innerHTML='<section class="data-card"><strong>حجز ملعب</strong><p>أرسل طلب الحجز إلى صاحب الملعب. بعد موافقته يمكنك دفع الأجرة ورسوم الحجز 500 د.ع من المحفظة.</p><div class="auth-grid"><label>الملعب<select id="bookingStadium">'+options+'</select></label><label>التاريخ<input id="bookingDate" type="date" min="'+new Date().toISOString().slice(0,10)+'"></label><label>الوقت<input id="bookingTime" type="time"></label><label>مدة الحجز<select id="bookingDuration"><option value="1">ساعة واحدة</option><option value="2">ساعتان</option><option value="3">3 ساعات</option><option value="4">4 ساعات</option></select></label><label>من يتحمل رسم التطبيق 500 د.ع؟<select id="bookingFeePayer"><option value="customer">الزبون</option><option value="owner">صاحب الملعب</option></select></label></div><p id="bookingQuote" class="muted"></p><button id="bookingSubmit" class="auth-actions-button">إرسال طلب الحجز</button><p id="bookingMessage" class="muted"></p></section><section class="data-list"><strong>حجوزاتي</strong><div id="bookingHistory">جارٍ التحميل…</div></section>';
    const byId=new Map(stadiums.map(s=>[s.id,s.data]));
    const quote=()=>{const s=byId.get($("bookingStadium").value),hours=Number($("bookingDuration").value),price=Number(s?.pricePerHourIQD||0)*hours,payer=$("bookingFeePayer").value,customerTotal=price+(payer==="customer"?500:0);$("bookingQuote").textContent="أجرة الملعب: "+money(price)+" · رسم التطبيق: 500 د.ع على "+(payer==="customer"?"الزبون":"صاحب الملعب")+" · إجمالي ما يدفعه الزبون: "+money(customerTotal)+". سيظهر الرسم للطرفين قبل التأكيد.";};
    async function history(){
      const snap=await db.collection("stadiumBookings").where("customerUid","==",user.uid).limit(30).get();
      $("bookingHistory").innerHTML=snap.empty?'<div class="data-note">لا توجد حجوزات سابقة.</div>':snap.docs.map(doc=>{
        const d=doc.data(),pay=d.status==="accepted"&&d.paymentStatus==="unpaid";
        return '<article class="data-card"><strong>'+esc(d.stadiumName||"ملعب")+' · '+esc(d.date||"")+' '+esc(d.time||"")+'</strong><p>الأجرة: '+money(d.totalIQD)+' · الحالة: '+esc(d.status||"")+'</p><p>رسم التطبيق 500 د.ع على: '+(d.feePayerRole==="owner"?"صاحب الملعب":"الزبون")+' · ما تدفعه أنت: '+money(Number(d.totalIQD||0)+(d.feePayerRole==="owner"?0:500))+'</p>'+(pay?'<button class="booking-pay" data-id="'+esc(doc.id)+'">دفع من المحفظة</button>':"")+'</article>';
      }).join("");
    }
    $("bookingStadium").addEventListener("change",quote);$("bookingDuration").addEventListener("change",quote);$("bookingFeePayer").addEventListener("change",quote);quote();
    await history().catch(e=>{$("bookingHistory").textContent=e.message;});
    root.onclick=async event=>{
      if(event.target.closest("#bookingSubmit")){
        const button=event.target.closest("#bookingSubmit");button.disabled=true;
        try{
          const stadiumId=$("bookingStadium").value,s=byId.get(stadiumId),date=$("bookingDate").value,time=$("bookingTime").value,durationHours=Number($("bookingDuration").value);
          if(!s||!date||!time)throw new Error("اختر الملعب والتاريخ والوقت.");
          const totalIQD=Number(s.pricePerHourIQD)*durationHours;
          if(!Number.isSafeInteger(totalIQD)||totalIQD<1000)throw new Error("سعر الحجز غير صالح.");
          await db.collection("stadiumBookings").add({
            customerUid:user.uid,ownerUid:s.ownerUid,stadiumId,stadiumName:s.name,
            feePayerRole:$("bookingFeePayer").value,feePayerUid:$("bookingFeePayer").value==="owner"?s.ownerUid:user.uid,
            date,time,durationHours,totalIQD,status:"requested",paymentStatus:"unpaid",
            createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()
          });
          $("bookingMessage").textContent="تم إرسال طلب الحجز. انتظر موافقة صاحب الملعب قبل الدفع.";
          await history();
        }catch(error){$("bookingMessage").textContent=error.message||"تعذر إرسال طلب الحجز.";}
        finally{button.disabled=false;}
      }
      const pay=event.target.closest(".booking-pay");
      if(pay){
        pay.disabled=true;
        try{
          const result=await window.KulshiFirebase.callable("payStadiumBooking",{bookingId:pay.dataset.id,requestId:newId()});
          $("bookingMessage").textContent="تم الدفع. رسوم الحجز: "+money(result.bookingFeeIQD||500)+".";
          await history();
        }catch(error){$("bookingMessage").textContent=error.message||"تعذر الدفع. تحقق من قبول الحجز ورصيد المحفظة.";}
        finally{pay.disabled=false;}
      }
    };
  }
  async function renderOwner(rootId,user,stadiums) {
    const root=$(rootId),db=window.KulshiFirebase.db;
    const snap=await db.collection("stadiumBookings").where("ownerUid","==",user.uid).where("status","==","requested").limit(40).get();
    root.innerHTML='<section class="data-card"><strong>طلبات حجز ملاعبك</strong><p>وافق على الطلب أو ارفضه. الدفع يتم من الزبون بعد الموافقة.</p></section><section class="data-list">'+(snap.empty?'<div class="data-note">لا توجد طلبات معلقة.</div>':snap.docs.map(doc=>{
      const d=doc.data();return '<article class="data-card"><strong>'+esc(d.stadiumName||"ملعب")+' · '+esc(d.date||"")+' '+esc(d.time||"")+'</strong><p>الأجرة: '+money(d.totalIQD)+' · رسم التطبيق 500 د.ع على: '+(d.feePayerRole==="owner"?"صاحب الملعب":"الزبون")+'</p><button class="booking-owner-action" data-id="'+esc(doc.id)+'" data-status="accepted">قبول</button><button class="booking-owner-action" data-id="'+esc(doc.id)+'" data-status="rejected">رفض</button></article>';
    }).join(""))+'</section>';
    root.onclick=async event=>{
      const button=event.target.closest(".booking-owner-action");if(!button)return;button.disabled=true;
      try{
        await db.collection("stadiumBookings").doc(button.dataset.id).update({status:button.dataset.status,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        await renderOwner(rootId,user,stadiums);
      }catch(error){button.disabled=false;const note=document.createElement("p");note.className="data-note";note.textContent=error.message||"تعذر تحديث الحجز.";root.prepend(note);}
    };
  }
  async function render(rootId,user) {
    const db=window.KulshiFirebase.db,root=$(rootId);
    root.innerHTML='<div class="data-note">جارٍ تحميل الملاعب والحجوزات…</div>';
    try{
      const owned=await db.collection("stadiums").where("ownerUid","==",user.uid).limit(20).get();
      if(!owned.empty){await renderOwner(rootId,user,owned.docs.map(d=>({id:d.id,data:d.data()})));return;}
      const available=await db.collection("stadiums").where("published","==",true).limit(50).get();
      await renderCustomer(rootId,user,available.docs.map(d=>({id:d.id,data:d.data()})));
    }catch(error){root.innerHTML='<div class="data-note">'+esc(error.message||"تعذر تحميل الملاعب. تحقق من صلاحيات الحساب.")+'</div>';}
  }
  window.KulshiBookings={render};
})();
