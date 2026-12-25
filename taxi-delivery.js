(function(){
"use strict";
const $ = id => document.getElementById(id);
const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
let currentUser=null, profile={}, pickup=null, destination=null, taxiUnsub=null, customerUnsub=null, lastTaxiIds=new Set(), commissionRate=null;
function money(n){return new Intl.NumberFormat("ar-IQ").format(Math.round(Number(n)||0))+" د.ع";}
function page(){
 if($("taxiDeliveryPage"))return $("taxiDeliveryPage");
 const main=document.querySelector("#appView main")||document.querySelector("#appView .shell main")||document.querySelector("#appView");
 if(!main)return null;
 const section=document.createElement("section");section.id="taxiDeliveryPage";section.className="page";
 section.innerHTML='<div class="store-head"><h2>🚕 التكسي والتوصيل والنقل</h2><p>خدمة موحدة لطلب التكسي وتوصيل الطلبات ونقل الأغراض للأعضاء والزبائن، مع تحديد المسار على الخريطة واستقبال الطلبات من أصحاب التكسي المشتركين.</p></div>'+
 '<div class="field"><label>نوع الخدمة المطلوبة</label><select id="taxiServiceType"><option value="taxi">طلب تكسي للأشخاص</option><option value="delivery">توصيل طلب أو مشتريات</option><option value="transport">نقل أغراض أو حمولة</option></select></div>'+
 '<div class="panel"><div class="field"><label>رقم التواصل</label><input id="taxiCustomerPhone" type="tel" maxlength="40" placeholder="07xxxxxxxxx"></div>'+
 '<div class="field"><label>مكان الاستلام بالتفصيل</label><input id="taxiPickupText" maxlength="180" placeholder="المحافظة، القضاء، الحي، أقرب نقطة"></div>'+
 '<button class="secondary full" id="taxiPickupGps" type="button">📍 تحديد موقع الاستلام بدقة GPS</button><p class="muted" id="taxiPickupState">لم يتم تحديد الموقع.</p>'+
 '<div class="field"><label>مكان الوصول بالتفصيل</label><p class="muted">اكتب العنوان مثل: الأنبار، الفلوجة، حي المعلمين، شارع أربعين، قرب السوق.</p><div class="grid" style="grid-template-columns:1fr 1fr;gap:8px"><div class="field"><label for="taxiDestGovernorate">المحافظة</label><input id="taxiDestGovernorate" maxlength="60" placeholder="مثال: الأنبار"></div><div class="field"><label for="taxiDestCity">المدينة / القضاء</label><input id="taxiDestCity" maxlength="60" placeholder="مثال: الفلوجة"></div><div class="field"><label for="taxiDestDistrict">الحي / المنطقة</label><input id="taxiDestDistrict" maxlength="80" placeholder="مثال: حي المعلمين"></div><div class="field"><label for="taxiDestStreet">الشارع / الزقاق</label><input id="taxiDestStreet" maxlength="100" placeholder="مثال: شارع أربعين"></div><div class="field"><label for="taxiDestBuilding">رقم الدار أو البناية</label><input id="taxiDestBuilding" maxlength="50" placeholder="رقم الدار (اختياري)"></div><div class="field"><label for="taxiDestLandmark">أقرب نقطة دالة</label><input id="taxiDestLandmark" maxlength="100" placeholder="قرب جامع / مدرسة / سوق"></div></div><div class="field"><label for="taxiDestinationText">تفاصيل إضافية للوجهة (اختياري)</label><textarea id="taxiDestinationText" maxlength="220" rows="2" placeholder="أي وصف يساعد السائق في الوصول"></textarea></div><p class="muted" id="taxiDestAddressState">يمكنك تعبئة العنوان يدوياً أو اختيار نقطة الوصول من الخريطة.</p></div>'+
 '<button class="secondary full" id="taxiDestinationGps" type="button">🎯 تحديد موقع الوصول بدقة GPS</button><p class="muted" id="taxiDestinationState">لم يتم تحديد الموقع.</p><div class="panel taxi-map-panel"><div class="rowitem"><strong>🗺️ خريطة داخل التطبيق</strong><span class="muted" id="taxiMapStatus">اختر نقطة على الخريطة</span></div><div class="taxi-map-actions"><button class="secondary" id="taxiMapPickup" type="button">تحديد الاستلام على الخريطة</button><button class="secondary" id="taxiMapDestination" type="button">تحديد الوصول على الخريطة</button><button class="secondary" id="taxiMapLocate" type="button">موقعي الحالي</button><button class="primary" id="taxiOpenGoogleMaps" type="button">🧭 الملاحة عبر Google Maps</button></div><div id="taxiMap" role="application" aria-label="خريطة تحديد مواقع الاستلام والوصول"></div><p class="muted">الخريطة من OpenStreetMap. اضغط على أحد الزرين ثم اختر النقطة على الخريطة، أو استخدم GPS.</p></div>'+
 '<div class="field"><label>أجرة التوصيل المقترحة بالدينار العراقي</label><input id="taxiFare" type="number" min="0" step="250" placeholder="أدخل الأجرة المتفق عليها"></div>'+
 '<div class="notice" id="taxiCommissionPreview">يتم عرض عمولة المنصة وصافي مستحق صاحب التكسي قبل إرسال الطلب.</div>'+
 '<button class="primary full" id="taxiSubmit" type="button">إرسال طلب التكسي</button><p class="muted" id="taxiRequestState" aria-live="polite"></p></div>'+
 '<div class="section-head"><h3>طلباتي وحالة التوصيل</h3></div><div id="taxiMyRequests" class="list"><div class="panel empty">لا توجد طلبات بعد.</div></div>'+
 '<div id="taxiDriverPanel" class="hidden"><div class="section-head"><h3>طلبات التكسي الجديدة</h3><button class="secondary" id="taxiEnableNotifications" type="button">🔔 تفعيل التنبيهات</button></div><div id="taxiIncomingRequests" class="list"><div class="panel empty">لا توجد طلبات جديدة.</div></div></div>'+
 '<div id="taxiManagerPanel" class="hidden"><div class="section-head"><h3>إدارة طلبات التكسي والعمولة</h3></div><div class="panel"><div class="field"><label>نسبة عمولة المنصة (%)</label><input id="taxiCommissionRate" type="number" min="0" max="50" step="0.5" placeholder="يحددها المدير"></div><button class="primary full" id="taxiSaveCommission" type="button">حفظ نسبة العمولة</button><p class="muted" id="taxiCommissionState"></p></div><div id="taxiManagerRequests" class="list"></div></div>';
 const admin=$("adminDashboard");if(admin&&admin.parentNode)admin.parentNode.insertBefore(section,admin);else main.appendChild(section);
 return section;
}
function addTaxiDrawerItem(){
 const nav=document.querySelector(".basha-drawer nav");if(!nav||document.getElementById("openTaxiFromDrawer"))return;
 const btn=document.createElement("button");btn.id="openTaxiFromDrawer";btn.type="button";btn.textContent="🚕 التكسي والتوصيل والنقل";
 btn.addEventListener("click",()=>{if(window.showPage)window.showPage("taxiDeliveryPage");const drawer=document.querySelector(".basha-drawer");if(drawer)drawer.classList.remove("open");const backdrop=document.querySelector(".basha-drawer-backdrop");if(backdrop)backdrop.classList.remove("open");});nav.appendChild(btn);
}
function addHomeCard(){
 const grid=$("homeServices");if(!grid||$("openTaxiDelivery"))return;
 const btn=document.createElement("button");btn.id="openTaxiDelivery";btn.type="button";btn.className="service";
 btn.innerHTML='<span class="service-icon">🚕</span><strong>طلب تكسي لخدمة التوصيل</strong><small>تحديد الموقع ومتابعة السائق</small>';
 btn.addEventListener("click",()=>{if(window.showPage)window.showPage("taxiDeliveryPage");else{$("taxiDeliveryPage").classList.add("active");}});
 grid.appendChild(btn);
}
function getPosition(){
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(new Error("خدمة GPS غير متاحة على هذا الجهاز."));return;}
  navigator.geolocation.getCurrentPosition(pos=>resolve({lat:pos.coords.latitude,lng:pos.coords.longitude,accuracy:Math.round(pos.coords.accuracy||0),precision:"exact"}),err=>reject(new Error(err.code===1?"يرجى السماح بإذن الموقع الدقيق من إعدادات الجهاز.":err.code===2?"تعذر تحديد الموقع؛ تحقق من تشغيل GPS.":"انتهت مهلة تحديد الموقع، حاول مجدداً.")),{enableHighAccuracy:true,maximumAge:0,timeout:25000});
 });
}
async function capture(which){
 const btn=$(which==="pickup"?"taxiPickupGps":"taxiDestinationGps"),state=$(which==="pickup"?"taxiPickupState":"taxiDestinationState");
 btn.disabled=true;state.textContent="جارٍ طلب إذن GPS وتحديد الموقع الدقيق…";
 try{const point=await getPosition();if(which==="pickup")pickup=point;else{destination=point;reverseGeocodeDestination(point);}state.textContent="تم تحديد الموقع بدقة تقريبية "+point.accuracy+" متر.";state.dataset.ready="1";initTaxiMap();}
 catch(e){state.textContent=e.message;}finally{btn.disabled=false;}
}
let taxiMap=null,pickupMarker=null,destinationMarker=null,routeLayer=null,mapTarget="pickup";
function mapStatus(message){const el=$("taxiMapStatus");if(el)el.textContent=message;}
function destinationAddress(){const fields=[["المحافظة","taxiDestGovernorate"],["المدينة","taxiDestCity"],["الحي","taxiDestDistrict"],["الشارع","taxiDestStreet"],["رقم الدار","taxiDestBuilding"],["أقرب نقطة","taxiDestLandmark"]];const parts=fields.map(([label,id])=>{const v=($(id)?.value||"").trim();return v?label+": "+v:"";}).filter(Boolean);const extra=($( "taxiDestinationText")?.value||"").trim();if(extra)parts.push("تفاصيل إضافية: "+extra);return parts.join("، ");}
async function reverseGeocodeDestination(point){const state=$("taxiDestAddressState");if(state)state.textContent="جارٍ استخراج تفاصيل العنوان من الخريطة…";try{const url="https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat="+encodeURIComponent(point.lat)+"&lon="+encodeURIComponent(point.lng)+"&zoom=18&addressdetails=1";const response=await fetch(url,{headers:{Accept:"application/json"}});if(!response.ok)throw new Error("geocoding unavailable");const data=await response.json(),a=data.address||{};const set=(id,value)=>{const el=$(id);if(el&&value&&!el.value.trim())el.value=value;};set("taxiDestGovernorate",a.state||a.governorate||a.region||"");set("taxiDestCity",a.city||a.town||a.village||a.municipality||a.county||"");set("taxiDestDistrict",a.suburb||a.neighbourhood||a.quarter||a.city_district||"");set("taxiDestStreet",[a.road,a.pedestrian,a.residential,a.path].find(Boolean)||"");set("taxiDestBuilding",a.house_number||"");if(state)state.textContent=data.display_name?"تم جلب عنوان تقريبي من الخريطة؛ راجعه وأضف أقرب نقطة دالة.":"تم تحديد النقطة؛ أكمل تفاصيل العنوان يدوياً.";}catch(e){if(state)state.textContent="تم تحديد النقطة على الخريطة. أكمل تفاصيل المحافظة والمدينة والشارع يدوياً.";}}
function refreshMapMarkers(){
 if(!taxiMap||!window.L)return;
 if(pickupMarker){taxiMap.removeLayer(pickupMarker);pickupMarker=null;}
 if(destinationMarker){taxiMap.removeLayer(destinationMarker);destinationMarker=null;}
 if(pickup)pickupMarker=L.marker([pickup.lat,pickup.lng]).addTo(taxiMap).bindPopup("موقع الاستلام");
 if(destination)destinationMarker=L.marker([destination.lat,destination.lng]).addTo(taxiMap).bindPopup("موقع الوصول");
 if(pickup&&destination)drawTaxiRoute();
 else if(pickup)taxiMap.setView([pickup.lat,pickup.lng],14);
 else if(destination)taxiMap.setView([destination.lat,destination.lng],14);
}
function initTaxiMap(){
 const el=$("taxiMap");if(!el)return;
 if(!window.L){mapStatus("تعذر تحميل مكتبة الخريطة. تحقق من اتصال الإنترنت ثم أعد فتح الصفحة.");return;}
 if(!taxiMap){
  taxiMap=L.map(el,{zoomControl:true}).setView([33.3152,44.3661],6);
  const satellite=L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:'Tiles &copy; Esri'});
  const streets=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'});
  streets.addTo(taxiMap);
  L.control.layers({"خريطة الشوارع الواضحة":streets,"صور الأقمار الصناعية":satellite},null,{collapsed:true}).addTo(taxiMap);
  let tileErrors=0;
  [satellite,streets].forEach(layer=>layer.on("tileerror",()=>{tileErrors++;if(tileErrors>=2)mapStatus("تعذر تحميل صور الخريطة. تأكد من الإنترنت أو بدّل بين الأقمار الصناعية والشوارع.");}));
  taxiMap.on("click",e=>{
   const point={lat:Number(e.latlng.lat.toFixed(6)),lng:Number(e.latlng.lng.toFixed(6)),accuracy:0,precision:"map"};
   if(mapTarget==="pickup"){pickup=point;const st=$("taxiPickupState");if(st){st.textContent="تم اختيار موقع الاستلام من الخريطة.";st.dataset.ready="1";}}
   else{destination=point;const st=$("taxiDestinationState");if(st){st.textContent="تم اختيار موقع الوصول من الخريطة.";st.dataset.ready="1";}reverseGeocodeDestination(point);}
   refreshMapMarkers();mapStatus(mapTarget==="pickup"?"تم تحديد موقع الاستلام":"تم تحديد موقع الوصول");
  });
  taxiMap.whenReady(()=>mapStatus("الخريطة جاهزة — اختر صور الأقمار أو الشوارع"));
 }
 const resize=()=>{if(taxiMap&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0){taxiMap.invalidateSize(true);refreshMapMarkers();}};
 [150,500,1100,2000].forEach(ms=>setTimeout(resize,ms));
 if(!el.dataset.resizeBound){
  window.addEventListener("resize",resize);
  const pageEl=el.closest(".page");
  if(pageEl&&window.MutationObserver)new MutationObserver(resize).observe(pageEl,{attributes:true,attributeFilter:["class","style"]});
  el.dataset.resizeBound="1";
 }
 refreshMapMarkers();
}
async function drawTaxiRoute(){
 if(!pickup||!destination||!taxiMap||!window.L)return;
 mapStatus("جارٍ حساب مسار القيادة…");
 try{
  const url="https://router.project-osrm.org/route/v1/driving/"+pickup.lng+","+pickup.lat+";"+destination.lng+","+destination.lat+"?overview=full&geometries=geojson";
  const response=await fetch(url);if(!response.ok)throw new Error("route unavailable");
  const data=await response.json();if(!data.routes||!data.routes.length)throw new Error("no route");
  if(routeLayer)taxiMap.removeLayer(routeLayer);
  routeLayer=L.geoJSON(data.routes[0].geometry,{style:{color:"#16a5e5",weight:6,opacity:.9}}).addTo(taxiMap);
  taxiMap.fitBounds(routeLayer.getBounds(),{padding:[24,24]});
  const km=(data.routes[0].distance/1000).toFixed(1),mins=Math.round(data.routes[0].duration/60);
  mapStatus("المسافة التقريبية "+km+" كم · "+mins+" دقيقة");
 }catch(err){mapStatus("تعذر حساب المسار الآن؛ تظهر نقطتا الانطلاق والوصول على الخريطة.");console.warn("OSRM route unavailable",err);}
}
function showCommission(){
 const fare=Number($("taxiFare")&&$("taxiFare").value)||0,box=$("taxiCommissionPreview");
 if(!box)return;
 if(commissionRate===null){box.textContent="لم يحدد المدير نسبة العمولة بعد؛ لا يمكن إرسال طلب قبل اعتمادها.";return;}
 const fee=Math.round(fare*commissionRate/100);
 box.textContent="عمولة المنصة ("+commissionRate+"%): "+money(fee)+" · صافي صاحب التكسي: "+money(fare-fee);
}
async function loadCommission(){
 try{const snap=await db.collection("appSettings").doc("taxiDelivery").get();commissionRate=snap.exists?Number(snap.data().commissionPercent):null;if(!Number.isFinite(commissionRate)||commissionRate<0||commissionRate>50)commissionRate=null;}
 catch(e){console.warn("Taxi commission setting unavailable",e);commissionRate=null;}
 showCommission();
 if($("taxiCommissionRate")&&commissionRate!==null)$("taxiCommissionRate").value=commissionRate;
}
function statusText(status){return status==="accepted"?"تم تلبية الطلب":status==="completed"?"تم إكمال التوصيل":status==="cancelled"?"تم إلغاء الطلب":"بانتظار قبول صاحب التكسي";}
function requestCard(x,id,driver){
 const locationLink=x.pickupLocation?"<a target='_blank' rel='noopener noreferrer' href='https://www.google.com/maps?q="+encodeURIComponent(x.pickupLocation.lat+","+x.pickupLocation.lng)+"'>📍 موقع الاستلام</a>":"";
 const destLink=x.destinationLocation?"<a target='_blank' rel='noopener noreferrer' href='https://www.google.com/maps?q="+encodeURIComponent(x.destinationLocation.lat+","+x.destinationLocation.lng)+"'>🎯 موقع الوصول</a>":"";
 return '<article class="order"><div class="rowitem"><strong>طلب تكسي #'+esc(id.slice(0,7))+'</strong><span class="badge '+(x.status==="accepted"||x.status==="completed"?"ok":"")+'">'+esc(statusText(x.status))+'</span></div>'+
 '<p>الاستلام: '+esc(x.pickupText)+'<br>الوصول: '+esc(x.destinationText)+'</p><p class="muted">'+locationLink+' '+destLink+'</p>'+
 '<p class="muted">الأجرة: '+money(x.fareIQD)+' · العمولة: '+money(x.commissionIQD)+' · صافي السائق: '+money(x.taxiNetIQD)+'</p>'+
 (driver?'<p>هاتف طالب الخدمة: '+esc(x.customerPhone||"غير متاح")+'</p>':'')+
 (x.status==="accepted"&&x.taxiPhone?'<p>هاتف صاحب التكسي: '+esc(x.taxiPhone)+'</p>':'')+
 (driver&&x.status==="pending"?'<button class="primary full" type="button" data-taxi-accept="'+esc(id)+'">قبول الطلب الآن</button>':'')+
 '</article>';
}
function listenCustomer(){
 if(customerUnsub)customerUnsub();
 if(!currentUser)return;
 customerUnsub=db.collection("taxiRequests").where("customerUid","==",currentUser.uid).limit(30).onSnapshot(snap=>{
  const root=$("taxiMyRequests");if(!root)return;
  const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt&&b.createdAt.toMillis?b.createdAt.toMillis():0)-(a.createdAt&&a.createdAt.toMillis?a.createdAt.toMillis():0));
  root.innerHTML=rows.length?rows.map(x=>requestCard(x,x.id,false)).join(""):'<div class="panel empty">لا توجد طلبات بعد.</div>';
 },err=>{rootError("taxiMyRequests",err);});
}
function rootError(id,err){const root=$(id);if(root)root.innerHTML='<div class="panel empty">تعذر تحميل البيانات. تحقق من اتصال الإنترنت وصلاحيات الحساب.</div>';console.error(err);}
function listenTaxi(){
 if(taxiUnsub)taxiUnsub();taxiUnsub=null;
 if(!currentUser||profile.accountType!=="taxi"||profile.subscriptionStatus!=="active")return;
 const root=$("taxiIncomingRequests");if(!root)return;
 taxiUnsub=db.collection("taxiRequests").where("status","==","pending").limit(80).onSnapshot(snap=>{
  const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
  const fresh=rows.filter(x=>!lastTaxiIds.has(x.id));rows.forEach(x=>lastTaxiIds.add(x.id));
  if(fresh.length&&("Notification" in window)&&Notification.permission==="granted")fresh.forEach(x=>{try{new Notification("طلب تكسي جديد",{body:"من "+x.pickupText+" إلى "+x.destinationText});}catch(_){}});
  root.innerHTML=rows.length?rows.map(x=>requestCard(x,x.id,true)).join(""):'<div class="panel empty">لا توجد طلبات جديدة حالياً.</div>';
 },err=>rootError("taxiIncomingRequests",err));
}
async function submitRequest(){
 const btn=$("taxiSubmit"),state=$("taxiRequestState"),fare=Number($("taxiFare").value),phone=$("taxiCustomerPhone").value.trim(),pickupText=$("taxiPickupText").value.trim(),destinationText=destinationAddress();
 if(!currentUser){state.textContent="سجّل الدخول أولاً.";return;}
 if(!phone||!pickupText||!destinationText||!pickup||!destination||!Number.isFinite(fare)||fare<=0){state.textContent="أكمل رقم الهاتف وعنوان الاستلام وتفاصيل الوجهة (المحافظة والمدينة والشارع على الأقل)، وحدد الموقعين على الخريطة أو GPS وأدخل الأجرة.";return;}
 if(commissionRate===null){state.textContent="لم يحدد المدير نسبة العمولة بعد.";return;}
 const commission=Math.round(fare*commissionRate/100);
 btn.disabled=true;state.textContent="جارٍ إرسال الطلب إلى أصحاب التكسي…";
 try{
  const ref=db.collection("taxiRequests").doc();
  await ref.set({serviceType:$("taxiServiceType").value||"taxi",customerUid:currentUser.uid,customerPhone:phone.slice(0,40),pickupText:pickupText.slice(0,180),destinationText:destinationText.slice(0,500),destinationAddress:{governorate:($("taxiDestGovernorate").value||"").trim(),city:($("taxiDestCity").value||"").trim(),district:($("taxiDestDistrict").value||"").trim(),street:($("taxiDestStreet").value||"").trim(),building:($("taxiDestBuilding").value||"").trim(),landmark:($("taxiDestLandmark").value||"").trim(),extra:($("taxiDestinationText").value||"").trim()},pickupLocation:pickup,destinationLocation:destination,fareIQD:Math.round(fare),commissionPercent:commissionRate,commissionIQD:commission,taxiNetIQD:Math.round(fare)-commission,status:"pending",createdAt:stamp(),updatedAt:stamp()});
  state.textContent="تم إرسال الطلب. ستظهر حالة القبول هنا فور استجابة صاحب التكسي."; $("taxiFare").value="";["taxiDestGovernorate","taxiDestCity","taxiDestDistrict","taxiDestStreet","taxiDestBuilding","taxiDestLandmark","taxiDestinationText"].forEach(id=>{if($(id))$(id).value="";});pickup=null;destination=null;$("taxiPickupState").textContent="لم يتم تحديد الموقع.";$("taxiDestinationState").textContent="لم يتم تحديد الموقع.";listenCustomer();
 }catch(e){console.error(e);state.textContent="تعذر إرسال الطلب: "+(e.code==="permission-denied"?"تحقق من نشر قواعد Firestore أو تفعيل نسبة العمولة من المدير.":e.message);}
 finally{btn.disabled=false;}
}
async function acceptRequest(id,button){
 if(profile.accountType!=="taxi"||profile.subscriptionStatus!=="active"){alert("استقبال الطلبات متاح لحساب التكسي المعتمد والاشتراك الفعّال فقط.");return;}
 button.disabled=true;
 try{
  await db.runTransaction(async tx=>{
   const ref=db.collection("taxiRequests").doc(id),snap=await tx.get(ref);
   if(!snap.exists||snap.data().status!=="pending")throw new Error("تم قبول هذا الطلب من صاحب تكسي آخر أو لم يعد متاحاً.");
   tx.update(ref,{status:"accepted",acceptedBy:currentUser.uid,taxiPhone:profile.phone||"",acceptedAt:stamp(),updatedAt:stamp()});
  });
  alert("تم قبول الطلب بنجاح.");
 }catch(e){alert(e.message||"تعذر قبول الطلب.");}finally{button.disabled=false;}
}
async function managerLoad(){
 if(!currentUser)return;
 const ok=await currentUser.getIdTokenResult(true);if(ok.claims.admin!==true)return;
 const [usersSnap,reqSnap]=await Promise.all([db.collection("users").get(),db.collection("taxiRequests").orderBy("createdAt","desc").limit(100).get()]);
 const users=usersSnap.docs.map(d=>({id:d.id,...d.data()})),counts={trader:0,taxi:0,consumer:0};
 users.forEach(u=>{if(u.accountType==="trader"||u.accountType==="trader_pending")counts.trader++;else if(u.requestedRole==="taxi"||u.accountType==="taxi")counts.taxi++;else counts.consumer++;});
 const total=users.length||0;
 const admin=$("adminDashboard");if(!admin)return;
 let panel=$("taxiAdminStats");if(!panel){panel=document.createElement("div");panel.id="taxiAdminStats";panel.className="admin-panel-section";admin.insertBefore(panel,admin.querySelector(".admin-toolbar"));}
 panel.innerHTML='<div class="section-head"><h3>إحصائيات المشتركين والخصوصية</h3></div><div class="grid">'+
 [['جميع المشتركين',total],['التجار',counts.trader],['أصحاب التكسي',counts.taxi],['المستهلكون',counts.consumer]].map(([label,n])=>'<div class="panel"><small>'+label+'</small><h2>'+n+'</h2><small class="muted">'+(total?((n/total)*100).toFixed(1):"0.0")+'% من المشتركين</small></div>').join("")+'</div>'+
 '<div class="section-head"><h3>قائمة المشتركين · أرقام فقط</h3></div><div class="list">'+users.map(u=>'<div class="panel rowitem"><span>'+esc(u.phone||"رقم غير مسجل")+'</span><span class="badge">'+(u.accountType==="taxi"?"تكسي":u.accountType==="taxi_pending"?"تكسي بانتظار التفعيل":u.accountType==="trader"?"تاجر":u.accountType==="trader_pending"?"تاجر بانتظار التفعيل":"مستهلك")+'</span>'+(u.requestedRole==="taxi"&&u.accountType!=="taxi"?'<button class="primary" data-taxi-activate="'+esc(u.id)+'">تفعيل حساب التكسي</button>':"")+'</div>').join("")+'</div>'+
 '<div class="section-head"><h3>جميع طلبات التكسي</h3></div><div id="taxiAdminRequests" class="list">'+reqSnap.docs.map(d=>requestCard({id:d.id,...d.data()},d.id,false)).join("")+'</div>'+
 '<div class="panel"><div class="field"><label>نسبة عمولة المنصة (%)</label><input id="taxiCommissionRateAdmin" type="number" min="0" max="50" step="0.5" placeholder="حدد النسبة"></div><button class="primary full" id="taxiSaveCommissionAdmin" type="button">حفظ نسبة العمولة</button><p id="taxiCommissionStateAdmin" class="muted"></p></div>';
 if(commissionRate!==null&&$("taxiCommissionRateAdmin"))$("taxiCommissionRateAdmin").value=commissionRate;
}
async function saveCommission(){
 const rate=Number(($("taxiCommissionRateAdmin")||$("taxiCommissionRate"))?.value),state=$("taxiCommissionStateAdmin")||$("taxiCommissionState");
 if(!Number.isFinite(rate)||rate<0||rate>50){state.textContent="أدخل نسبة بين 0 و50.";return;}
 try{await db.collection("appSettings").doc("taxiDelivery").set({commissionPercent:rate,updatedAt:stamp(),updatedBy:currentUser.uid},{merge:true});commissionRate=rate;state.textContent="تم حفظ نسبة العمولة: "+rate+"%";showCommission();}
 catch(e){state.textContent="تعذر الحفظ. تأكد من صلاحية المدير.";console.error(e);}
}
document.addEventListener("click",async e=>{
 const gps=e.target.closest("#taxiPickupGps,#taxiDestinationGps");if(gps){capture(gps.id==="taxiPickupGps"?"pickup":"destination");return;}
 if(e.target.closest("#taxiMapPickup")){mapTarget="pickup";mapStatus("اضغط على الخريطة لتحديد الاستلام");return;}
 if(e.target.closest("#taxiMapDestination")){mapTarget="destination";mapStatus("اضغط على الخريطة لتحديد الوصول");return;}
 if(e.target.closest("#taxiMapLocate")){try{const p=await getPosition();taxiMap&&taxiMap.setView([p.lat,p.lng],16);mapStatus("موقعك الحالي محدد بدقة "+p.accuracy+" متر");}catch(err){mapStatus(err.message);}return;}
 if(e.target.closest("#taxiOpenGoogleMaps")){if(!pickup||!destination){mapStatus("حدد موقع الاستلام والوصول أولاً لفتح الملاحة.");return;}const url="https://www.google.com/maps/dir/?api=1&origin="+encodeURIComponent(pickup.lat+","+pickup.lng)+"&destination="+encodeURIComponent(destination.lat+","+destination.lng)+"&travelmode=driving";window.open(url,"_blank","noopener");return;}
 if(e.target.closest("#taxiSubmit")){submitRequest();return;}
 const accept=e.target.closest("[data-taxi-accept]");if(accept){acceptRequest(accept.dataset.taxiAccept,accept);return;}
 if(e.target.closest("#taxiEnableNotifications")){if(!("Notification" in window)){alert("الإشعارات غير مدعومة في هذا المتصفح.");return;}const p=await Notification.requestPermission();alert(p==="granted"?"تم تفعيل التنبيهات أثناء استخدام التطبيق.":"لم يتم السماح بالتنبيهات.");return;}
 if(e.target.closest("#taxiSaveCommission,#taxiSaveCommissionAdmin")){saveCommission();return;}
 const activate=e.target.closest("[data-taxi-activate]");if(activate){if(!confirm("تفعيل حساب التكسي والسماح له باستقبال الطلبات؟"))return;activate.disabled=true;try{await db.collection("users").doc(activate.dataset.taxiActivate).update({accountType:"taxi",subscriptionStatus:"active",updatedAt:stamp()});await managerLoad();}catch(err){alert("تعذر تفعيل حساب التكسي. "+err.message);activate.disabled=false;}return;}
});
document.addEventListener("input",e=>{if(e.target&&e.target.id==="taxiFare")showCommission();});
async function setup(user){
 currentUser=user||null;
 if(!user){profile={};if(taxiUnsub)taxiUnsub();if(customerUnsub)customerUnsub();taxiUnsub=customerUnsub=null;return;}
 try{const snap=await db.collection("users").doc(user.uid).get();profile=snap.exists?snap.data():{};}catch(e){console.warn(e);profile={};}
 page();addHomeCard();addTaxiDrawerItem();initTaxiMap();await loadCommission();listenCustomer();
 const driver=$("taxiDriverPanel");if(driver){driver.classList.toggle("hidden",profile.accountType!=="taxi");}
 if(profile.accountType==="taxi")listenTaxi();
 const manager=$("taxiManagerPanel");if(manager)manager.classList.toggle("hidden",!(await user.getIdTokenResult()).claims.admin===true);
 if((await user.getIdTokenResult()).claims.admin===true){managerLoad();}
}
function init(){
 page();addHomeCard();initTaxiMap();
 if(typeof auth!=="undefined"&&auth&&auth.onAuthStateChanged)auth.onAuthStateChanged(setup);
 const observer=new MutationObserver(()=>{addHomeCard();addTaxiDrawerItem();if(!$("taxiDeliveryPage"))page();});
 observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),30000);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();