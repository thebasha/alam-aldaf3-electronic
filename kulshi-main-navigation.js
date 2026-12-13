(() => {
  'use strict';
  const categories = [
    {id:'medical',icon:'🩺',name:'الطبيب والصيدلي',desc:'الأطباء والصيدليات والحجوزات',items:[
      ['🩺','دليل الأطباء',()=>{window.showPage('doctorDirectoryPage');window.directory?.('doctor');}],
      ['💊','دليل الصيدليات',()=>{window.showPage('pharmacyDirectoryPage');window.directory?.('pharmacy');}],
      ['📋','الطلبات الطبية',()=>window.showPage('medicalRequestsPage')]
    ]},
    {id:'taxi',icon:'🚕',name:'التكسي والنقليات',desc:'طلبات التكسي والنقل والسائقون',items:[
      ['🚕','طلب تكسي أو نقليات',()=>window.showPage('transport')],
      ['📍','موقع الانطلاق والوجهة',()=>window.showPage('transport')],
      ['🧾','طلبات التكسي',()=>window.showPage('transport')]
    ]},
    {id:'traders',icon:'🏪',name:'التجار والمنتجات',desc:'المتاجر والبيع بالجملة والمنتجات',items:[
      ['🏪','قائمة التجار',()=>window.openCommunityListings('trader')],
      ['🛍️','المنتجات والعروض',()=>window.showPage('customer-ads')],
      ['➕','نشر منتج جديد',()=>window.openPublishPage()]
    ]},
    {id:'offices',icon:'🏢',name:'المكاتب والخدمات',desc:'المكاتب والخدمات والمعاملات',items:[
      ['🏢','قائمة المكاتب',()=>window.openCommunityListings('office')],
      ['📂','أقسام الخدمات',()=>window.showPage('services')],
      ['➕','نشر خدمة',()=>window.openPublishPage()]
    ]},
    {id:'shops',icon:'🏬',name:'المحال والمولات',desc:'المحال التجارية والبيع بالمفرد',items:[
      ['🏬','تصفح المحال والمنتجات',()=>window.showPage('customer-ads')],
      ['🔎','البحث عن منتج',()=>window.showPage('customer-ads')]
    ]},
    {id:'energy',icon:'⚡',name:'الطاقة والخدمات',desc:'الطاقة الشمسية والكهربائيات والخدمات',items:[
      ['☀️','الطاقة الشمسية',()=>window.showPage('services')],
      ['🔌','الكهربائيات',()=>window.showPage('services')],
      ['🧰','الخدمات الفنية',()=>window.showPage('services')]
    ]},
    {id:'property',icon:'🏠',name:'العقارات والبناء',desc:'العقارات ومواد البناء',items:[
      ['🏠','العقارات والمنازل',()=>window.showPage('customer-ads')],
      ['🧱','مواد البناء',()=>window.showPage('customer-ads')]
    ]},
    {id:'jobs',icon:'💼',name:'الوظائف والعمل',desc:'فرص العمل وطلبات التوظيف',items:[
      ['💼','الوظائف والعمل',()=>{window.showPage('alamWorkTransportPage');window.setTimeout(()=>document.querySelector('[data-aw-mode="jobs"]')?.click(),100);}]
    ]},
    {id:'sports',icon:'⚽',name:'الملاعب والرياضة',desc:'الملاعب والحجوزات الرياضية',items:[
      ['⚽','الملاعب والحجوزات',()=>{window.showPage('stadiumsPage');window.loadStadiumsPage?.();}]
    ]}
  ];
  const $ = (s,r=document)=>r.querySelector(s);
  const makeButton=(label,action,cls='')=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.addEventListener('click',action);return b;};
  function expandCategory(id,root){
    const c=categories.find(x=>x.id===id);if(!c)return;
    const panel=$('#kulshiCategoryDetails',root);if(!panel)return;
    const current=panel.dataset.active===id;
    panel.replaceChildren();panel.hidden=current;
    if(current){$('[data-kulshi-category="'+id+'"]',root)?.setAttribute('aria-expanded','false');panel.dataset.active='';return;}
    root.querySelectorAll('[data-kulshi-category]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.kulshiCategory===id)));
    panel.dataset.active=id;
    const head=document.createElement('div');head.className='kulshi-category-heading';
    const title=document.createElement('strong');title.textContent=c.icon+' '+c.name;head.append(title);
    head.append(makeButton('إغلاق ✕',()=>{panel.hidden=true;panel.dataset.active='';root.querySelectorAll('[data-kulshi-category]').forEach(b=>b.setAttribute('aria-expanded','false'));},'kulshi-close'));
    panel.append(head);
    const desc=document.createElement('p');desc.className='kulshi-category-description';desc.textContent=c.desc;panel.append(desc);
    const list=document.createElement('div');list.className='kulshi-subcategory-grid';
    c.items.forEach(([icon,label,fn])=>{const b=makeButton('',()=>fn());b.className='kulshi-subcategory';const i=document.createElement('span');i.textContent=icon;const t=document.createElement('b');t.textContent=label;b.append(i,t);list.append(b);});
    panel.append(list);
  }
  function install(){
    const home=$('#home'),hub=$('.community-hub',home||document),oldGrid=$('.community-grid',hub);
    if(!home||!hub||!oldGrid)return;
    let section=$('#kulshiMainCategoryNavigation',hub);
    if(!section){
      section=document.createElement('section');section.id='kulshiMainCategoryNavigation';section.dir='rtl';section.setAttribute('aria-label','التصنيفات الرئيسية');
      const heading=document.createElement('h3');heading.className='kulshi-main-heading';heading.textContent='الأقسام الرئيسية';section.append(heading);
      const grid=document.createElement('div');grid.className='kulshi-main-category-grid';
      categories.forEach(c=>{
        const b=makeButton('',()=>expandCategory(c.id,hub),'kulshi-main-category');
        b.dataset.kulshiCategory=c.id;b.setAttribute('aria-expanded','false');
        const icon=document.createElement('span');icon.className='kulshi-main-icon';icon.textContent=c.icon;
        const name=document.createElement('b');name.textContent=c.name;
        const desc=document.createElement('small');desc.textContent=c.desc;
        b.append(icon,name,desc);grid.append(b);
      });
      const panel=document.createElement('section');panel.id='kulshiCategoryDetails';panel.className='kulshi-category-details';panel.hidden=true;panel.dir='rtl';panel.setAttribute('aria-live','polite');
      section.append(grid,panel);
      hub.insertBefore(section,oldGrid);
    }
    installDrawer(home);
  }
  function installDrawer(home){
    const brand=$('.alam-home-brand',home);if(!brand||$('#kulshiMenuButton',brand))return;
    const menuBtn=makeButton('☰',()=>toggleDrawer(true),'kulshi-menu-button');menuBtn.id='kulshiMenuButton';menuBtn.setAttribute('aria-label','فتح القائمة الرئيسية');
    brand.prepend(menuBtn);
    const overlay=document.createElement('div');overlay.id='kulshiMenuOverlay';overlay.className='kulshi-menu-overlay';overlay.hidden=true;
    overlay.addEventListener('click',e=>{if(e.target===overlay)toggleDrawer(false);});
    const drawer=document.createElement('aside');drawer.className='kulshi-drawer';drawer.dir='rtl';drawer.setAttribute('aria-label','القائمة الرئيسية');
    const top=document.createElement('div');top.className='kulshi-drawer-top';
    const logo=document.createElement('img');logo.src='assets/kulshi-icon.svg';logo.alt='K';
    const brandName=document.createElement('strong');brandName.textContent='كلشي يمك';
    top.append(logo,brandName,makeButton('✕',()=>toggleDrawer(false),'kulshi-drawer-close'));drawer.append(top);
    const user=document.createElement('p');user.className='kulshi-drawer-caption';user.textContent='الأقسام الرئيسية';drawer.append(user);
    categories.forEach(c=>drawer.append(makeButton(c.icon+'  '+c.name+'  ﹀',()=>{toggleDrawer(false);expandCategory(c.id,home.querySelector('.community-hub'));},'kulshi-drawer-item')));
    const links=document.createElement('div');links.className='kulshi-drawer-links';
    [['💳','محفظتي','wallet'],['🧾','طلباتي','orders'],['👤','حسابي','profile']].forEach(([ic,label,page])=>links.append(makeButton(ic+'  '+label,()=>{toggleDrawer(false);window.showPage(page);},'kulshi-drawer-link')));
    drawer.append(links);overlay.append(drawer);document.body.append(overlay);
    function toggleDrawer(open){overlay.hidden=!open;document.body.classList.toggle('kulshi-menu-open',open);}
    window.kulshiToggleMenu=toggleDrawer;
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
  const observer=new MutationObserver(()=>{if(!$('#kulshiMainCategoryNavigation')||!$('#kulshiMenuButton'))install();});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  window.setTimeout(()=>observer.disconnect(),15000);
})();