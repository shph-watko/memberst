const $ = (s,root=document) => root.querySelector(s);
const $$ = (s,root=document) => Array.from(root.querySelectorAll(s));
const state = {user:window.MEMBERST_BOOT?.user||null,config:null,page:"home",products:[],categories:[],announcements:[],uploadFiles:[],editingAnnouncement:null,htmlMode:false};
const money = v => Number(v||0).toLocaleString("th-TH",{maximumFractionDigits:0})+" บาท";
const esc = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date = v => v ? new Date(v).toLocaleString("th-TH",{dateStyle:"medium",timeStyle:"short"}) : "-";
const roleName = v => ({member:"สมาชิก",agent:"ตัวแทน",admin:"แอดมิน",super_admin:"เจ้าของร้าน"}[v]||v);
const statusName = v => ({pending:"รอชำระเงิน",review:"รอตรวจสอบสลิป",paid:"ชำระเงินแล้ว",rejected:"สลิปไม่ผ่าน",cancelled:"ยกเลิก",refunded:"คืนเงินแล้ว",waiting:"รอดำเนินการ",processing:"กำลังดำเนินการ",need_info:"รอข้อมูลเพิ่มเติม",game_done:"เติมเกมสำเร็จ",email_done:"ดึงอีเมลแล้ว",delivered:"ส่งมอบแล้ว",completed:"เสร็จสมบูรณ์",failed:"ไม่สามารถดำเนินการได้",active:"ใช้งาน",suspended:"ระงับ",draft:"ฉบับร่าง",published:"เผยแพร่",archived:"เก็บถาวร",pending_agent:"รอตรวจสอบ",available:"พร้อมถอน",approved:"อนุมัติแล้ว",paid_agent:"จ่ายแล้ว"}[v]||v);
async function api(path,options={}) {
  const headers={...(options.headers||{})};
  if(options.body && !(options.body instanceof FormData) && typeof options.body!=="string") {headers["content-type"]="application/json";options.body=JSON.stringify(options.body);}
  const response=await fetch(path,{credentials:"same-origin",...options,headers});
  if(response.headers.get("content-type")?.includes("application/json")) {
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"เกิดข้อผิดพลาด ไม่สามารถทำรายการได้");
    return data;
  }
  if(!response.ok)throw new Error("เกิดข้อผิดพลาด ไม่สามารถทำรายการได้");
  return response;
}
function toast(message,type="success"){
  const wrap=$("#toasts"),item=document.createElement("div");item.className="toast "+type;item.innerHTML='<i data-lucide="'+(type==="error"?"alert-circle":"check-circle")+'"></i><span>'+esc(message)+'</span>';wrap.append(item);icons();setTimeout(()=>item.remove(),3600);
}
function icons(){if(window.lucide?.createIcons)window.lucide.createIcons();}
function modal(content,wide=false){
  const back=$("#modalBackdrop"),box=$("#modalContent");box.className="modal"+(wide?" wide":"");box.innerHTML=content;back.classList.add("show");back.setAttribute("aria-hidden","false");icons();
}
function closeModal(){const back=$("#modalBackdrop");back.classList.remove("show");back.setAttribute("aria-hidden","true");}
function btn(text,action,kind="primary",extra=""){return '<button class="btn '+(kind==="primary"?"":kind)+'" data-action="'+action+'" '+extra+'>'+text+'</button>';}
function pageTitle(title,sub=""){return '<h1 class="page-title">'+esc(title)+'</h1><p class="page-subtitle">'+esc(sub)+'</p>';}
function empty(label="ยังไม่มีรายการ"){return '<div class="empty"><i data-lucide="inbox" width="30" height="30"></i>'+esc(label)+'</div>';}
function badge(text,kind=""){return '<span class="badge '+kind+'">'+esc(text)+'</span>';}
function nav(){
  const guest=[["home","house","หน้าแรก"],["products","shopping-bag","สินค้า"],["announcements","megaphone","ประกาศ"],["contact","message-circle","ติดต่อ"],["login","user-round","บัญชี"]];
  const member=[["home","house","หน้าแรก"],["products","shopping-bag","สินค้า"],["orders","receipt","คำสั่งซื้อ"],["account","user-round","บัญชี"],["more","menu","เพิ่มเติม"]];
  const items=state.user?member:guest;
  $("#bottomNav").innerHTML=items.map(x=>'<button class="nav-item '+(state.page===x[0]?'active':'')+'" data-action="page" data-page="'+x[0]+'"><i data-lucide="'+x[1]+'"></i><span>'+x[2]+'</span></button>').join("");
  const top=$("#topActions");
  if(state.user){
    top.innerHTML='<button class="icon-btn" data-action="page" data-page="notifications" aria-label="การแจ้งเตือน"><i data-lucide="bell"></i></button><div class="user-chip">'+(state.user.avatar_url?'<img class="avatar" src="'+esc(state.user.avatar_url)+'">':'<span class="avatar"></span>')+'<span>'+esc(state.user.name)+'</span></div>';
  }else top.innerHTML='<button class="btn secondary small" data-action="page" data-page="login"><i data-lucide="log-in"></i> เข้าสู่ระบบ</button>';
  $("#brandName").textContent=state.config?.store_name||"ormorstore";
  icons();
}
async function initialize(){
  try{state.config=await api("/api/config");if(state.config.user)state.user=state.config.user;}
  catch{state.config={ready:false,store_name:"ormorstore"};}
  nav();
  if(!state.config.ready){state.page="setup";await renderSetup();return;}
  if(location.search.includes("ref="))localStorage.setItem("memberst_ref",new URLSearchParams(location.search).get("ref")||"");
  await renderPage("home");
}
async function go(page){state.page=page;nav();closeModal();await renderPage(page);window.scrollTo({top:0,behavior:"smooth"});}
async function renderPage(page){
  const app=$("#app");app.innerHTML='<div class="empty"><i data-lucide="loader-circle"></i>กำลังโหลด...</div>';icons();
  try{
    const pages={home:renderHome,products:renderProducts,announcements:renderAnnouncements,login:renderLogin,orders:renderOrders,account:renderAccount,more:renderMore,agent:renderAgent,notifications:renderNotifications,contact:renderContact,"admin-dashboard":renderAdminDashboard,"admin-orders":renderAdminOrders,"admin-payments":renderAdminOrders,"admin-products":renderAdminProducts,"admin-categories":renderAdminCategories,"admin-members":renderAdminMembers,"admin-agents":renderAdminAgents,"admin-withdrawals":renderAdminWithdrawals,"admin-promotions":renderAdminPromotions,"admin-announcements":renderAdminAnnouncements,"admin-contact":renderAdminContact,"admin-reports":renderAdminReports,"admin-settings":renderAdminSettings,"admin-audit":renderAdminAudit};
    if(!pages[page]){app.innerHTML=empty("ไม่พบหน้าที่ต้องการ");return;}
    if(page.startsWith("admin-")&&!["admin-dashboard"].includes(page)&&!["admin","super_admin"].includes(state.user?.role)){app.innerHTML=empty("คุณไม่มีสิทธิ์เข้าถึงเมนูนี้");return;}
    if(page==="admin-dashboard"&&!["admin","super_admin"].includes(state.user?.role)){app.innerHTML=empty("คุณไม่มีสิทธิ์เข้าถึงเมนูนี้");return;}
    await pages[page]();
  }catch(e){app.innerHTML='<div class="card">'+empty(e.message||"เกิดข้อผิดพลาด ไม่สามารถทำรายการได้")+'</div>';icons();}
}
async function renderSetup(){
  $("#bottomNav").innerHTML="";$("#topActions").innerHTML="";
  $("#app").innerHTML='<section class="card login-card"><div class="login-logo"><i data-lucide="settings-2" width="28"></i></div><h1 class="page-title">ตั้งค่า ormorstore</h1><p class="page-subtitle">กรอกข้อมูลเริ่มต้นของร้านเพื่อเปิดใช้ระบบสมาชิก</p><form id="setupForm"><div class="field"><label>รหัสเปิดใช้งานครั้งแรก</label><input class="input" name="setup_token" type="password" required></div><div class="field"><label>อีเมล Google ของเจ้าของร้าน</label><input class="input" name="owner_email" type="email" required></div><div class="field"><label>Google OAuth Client ID</label><input class="input" name="google_client_id" placeholder="xxxxxxxx.apps.googleusercontent.com" required></div><div class="field"><label>หมายเลขพร้อมเพย์</label><input class="input" name="promptpay_id" required></div><div class="field"><label>ประเภทพร้อมเพย์</label><select class="select" name="promptpay_type"><option value="phone">เบอร์โทรศัพท์</option><option value="national_id">เลขประจำตัวประชาชน</option></select></div><div class="field"><label>ชื่อบัญชีพร้อมเพย์</label><input class="input" name="promptpay_name" required></div><button class="btn block">บันทึกและเปิดใช้งาน</button></form><p class="small muted">หน้านี้ใช้สำหรับตั้งค่าครั้งแรกของเจ้าของร้านเท่านั้น</p></section>';
  icons();
}
async function renderHome(){
  const [p,c,a]=await Promise.all([api("/api/products"),api("/api/categories"),api("/api/announcements")]);
  state.products=p.products;state.categories=c.categories;state.announcements=a.announcements;
  const first=state.announcements.find(x=>x.homepage_first)||state.announcements[0];
  $("#app").innerHTML='<section class="hero"><div><span class="badge">WELCOME TO ORMORSTORE</span><h1>สินค้าดิจิทัล<br>เลือกง่าย สั่งซื้อสบาย</h1><p>รวมแอปพรีเมียม บริการเติมเกม และฟอนต์ไว้ในที่เดียว พร้อมติดตามทุกคำสั่งซื้อได้จากบัญชีสมาชิก</p><div class="row wrap">'+'<button class="btn" data-action="page" data-page="products"><i data-lucide="shopping-bag"></i> เลือกซื้อสินค้า</button>'+'<button class="btn cream" data-action="page" data-page="announcements"><i data-lucide="megaphone"></i> ข่าวสารร้านค้า</button></div></div><div class="hero-art"><span>ormorstore</span></div></section>'+
  (first?'<section class="section"><div class="section-head"><h2>ประกาศจากร้าน</h2>'+btn("ดูทั้งหมด","page","ghost",'data-page="announcements"')+'</div><div class="announcement '+(first.important?"important":"")+'"><div class="announce-icon"><i data-lucide="'+(first.important?"badge-alert":"megaphone")+'"></i></div><div style="flex:1"><div class="row wrap">'+(first.important?badge("สำคัญ","amber"):"")+(first.homepage_first?badge("ประกาศหน้าแรก"):"")+'</div><h3>'+esc(first.title)+'</h3><p>'+esc(first.excerpt||first.content_text||"")+'</p><button class="btn ghost small" data-action="announcement-detail" data-id="'+first.id+'">อ่านประกาศ <i data-lucide="arrow-right"></i></button></div></div></section>':'')+
  '<section class="section"><div class="section-head"><h2>เลือกหมวดหมู่</h2></div><div class="grid two">'+state.categories.map(x=>'<button class="card row" data-action="category" data-id="'+x.id+'" style="text-align:left"><div class="announce-icon"><i data-lucide="'+(x.slug==="games"?"gamepad-2":x.slug==="fonts"?"type":x.slug==="apps"?"app-window":"layers")+'"></i></div><div><b>'+esc(x.name)+'</b><div class="small muted">'+esc(x.description||"ดูรายการสินค้า")+'</div></div><i data-lucide="chevron-right"></i></button>').join("")+'</div></section>'+
  '<section class="section"><div class="section-head"><h2>สินค้าแนะนำ</h2>'+btn("ดูสินค้าทั้งหมด","page","ghost",'data-page="products"')+'</div><div class="grid">'+productCards(state.products.filter(x=>x.featured||x.bestseller).slice(0,3).length?state.products.filter(x=>x.featured||x.bestseller).slice(0,3):state.products.slice(0,3))+'</div></section>';
  icons();
}
function productCards(products){
  if(!products.length)return empty("ยังไม่มีสินค้า");
  return products.map(p=>'<article class="card product-card"><div class="product-img">'+(p.image_key?'<img src="/api/files/'+encodeURIComponent(p.image_key)+'" alt="">':'<div class="placeholder"><i data-lucide="package" width="38" height="38"></i></div>')+'</div><div class="product-info"><div class="row between">'+badge(p.category_name||p.product_type)+(p.stock_status==="out_of_stock"?badge("สินค้าหมด","red"):"")+'</div><h3>'+esc(p.name)+'</h3><p>'+esc(p.short_description||"รายละเอียดสินค้า")+'</p><div class="product-foot"><span class="price">'+money(p.price)+'</span><button class="btn small" data-action="product-detail" data-id="'+p.id+'">ดูสินค้า</button></div></div></article>').join("");
}
async function renderProducts(){
  const [p,c]=await Promise.all([api("/api/products"),api("/api/categories")]);state.products=p.products;state.categories=c.categories;
  $("#app").innerHTML=pageTitle("สินค้าทั้งหมด","เลือกดูแอปพรีเมียม บริการเติมเกม และฟอนต์")+
  '<div class="filter-bar"><input class="input" id="productSearch" placeholder="ค้นหาสินค้า..." style="flex:1"><select class="select" id="categoryFilter" style="max-width:220px"><option value="">ทุกหมวดหมู่</option>'+state.categories.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("")+'</select><select class="select" id="sortProducts" style="max-width:160px"><option value="featured">แนะนำ</option><option value="low">ราคาต่ำไปสูง</option><option value="high">ราคาสูงไปต่ำ</option><option value="new">สินค้าใหม่</option></select></div><div class="grid" id="productGrid">'+productCards(state.products)+'</div>';
  $("#productSearch").addEventListener("input",filterProducts);$("#categoryFilter").addEventListener("change",filterProducts);$("#sortProducts").addEventListener("change",filterProducts);icons();
}
function filterProducts(){
  const q=$("#productSearch").value.toLowerCase(),cat=$("#categoryFilter").value,sort=$("#sortProducts").value;
  let rows=state.products.filter(p=>(!q||(p.name+" "+(p.short_description||"")).toLowerCase().includes(q))&&(!cat||p.category_id===cat));
  if(sort==="low")rows.sort((a,b)=>a.price-b.price);if(sort==="high")rows.sort((a,b)=>b.price-a.price);
  $("#productGrid").innerHTML=productCards(rows);icons();
}
async function productDetail(pid){
  const p=state.products.find(x=>x.id===pid)|| (await api("/api/products")).products.find(x=>x.id===pid);if(!p)return;
  let fields=[];try{fields=JSON.parse(p.buyer_fields_json||"[]");}catch{}
  modal('<div class="row between"><span class="badge">'+esc(p.category_name||p.product_type)+'</span><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2 style="margin-top:12px">'+esc(p.name)+'</h2><p>'+esc(p.description||p.short_description||"")+'</p><div class="row between"><span class="price">'+money(p.price)+'</span>'+badge(statusName(p.stock_status),p.stock_status==="available"?"green":"red")+'</div><div class="divider"></div><div class="notice">เมื่อสั่งซื้อแล้ว กรุณาชำระเงินและแนบสลิป จากนั้นแอดมินจะตรวจสอบและดำเนินการให้</div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">ปิด</button><button class="btn" data-action="start-order" data-id="'+p.id+'">สั่งซื้อสินค้า</button></div>');
}
async function startOrder(pid){
  if(!state.user){closeModal();return go("login");}
  const p=state.products.find(x=>x.id===pid)||(await api("/api/products")).products.find(x=>x.id===pid);if(!p)return;
  let fields=[];try{fields=JSON.parse(p.buyer_fields_json||"[]");}catch{}
  modal('<h2>ยืนยันคำสั่งซื้อ</h2><p>'+esc(p.name)+'</p><form id="orderForm" data-product="'+p.id+'">'+fields.map(f=>'<div class="field"><label>'+esc(f.label||f.name)+(f.required?" *":"")+'</label><input class="input" name="'+esc(f.name)+'" '+(f.required?"required":"")+' placeholder="'+esc(f.placeholder||"กรอกข้อมูล")+'"></div>').join("")+'<div class="field"><label>จำนวน</label><input class="input" name="quantity" type="number" min="1" max="10" value="1" required></div><div class="field"><label>คูปองส่วนลด (ถ้ามี)</label><input class="input" name="coupon_code" placeholder="กรอกรหัสคูปอง"></div><div class="field"><label>หมายเหตุถึงร้านค้า</label><textarea class="textarea" name="customer_note" rows="2"></textarea></div><div class="row between"><span class="muted">ราคาต่อชิ้น</span><b>'+money(p.price)+'</b></div><button class="btn block" style="margin-top:15px">ยืนยันและสร้าง QR ชำระเงิน</button></form>');
}
async function showPayment(order){
  closeModal();modal('<div class="row between"><span class="badge green">สร้างคำสั่งซื้อแล้ว</span><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2>ชำระเงินผ่านพร้อมเพย์</h2><p>หมายเลขคำสั่งซื้อ '+esc(order.order_code)+'</p><div class="card" style="text-align:center;background:#fbfcfd"><div id="qrBox" style="display:inline-block;background:#fff;padding:14px;border-radius:16px;margin:8px auto"></div><div class="price">'+money(order.total)+'</div><div class="muted small">'+esc(order.promptpay_name||"พร้อมเพย์")+'</div></div><div class="notice" style="margin-top:13px">โอนเงินตามยอดที่แสดง จากนั้นกลับไปที่คำสั่งซื้อและอัปโหลดสลิป รอแอดมินตรวจสอบ</div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">ปิด</button><button class="btn" data-action="open-order" data-id="'+order.id+'">ดูคำสั่งซื้อ</button></div>');
  if(order.promptpay_payload&&window.QRCode)new QRCode($("#qrBox"),{text:order.promptpay_payload,width:210,height:210,colorDark:"#253448",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});
}
async function renderOrders(){
  const d=await api("/api/orders");
  $("#app").innerHTML=pageTitle("คำสั่งซื้อของฉัน","ติดตามการชำระเงินและการดำเนินการทั้งหมด")+(d.orders.length?'<div class="table-wrap"><table class="table"><thead><tr><th>เลขคำสั่งซื้อ</th><th>วันที่</th><th>ยอดรวม</th><th>ชำระเงิน</th><th>ดำเนินการ</th><th></th></tr></thead><tbody>'+d.orders.map(o=>'<tr><td><b>'+esc(o.order_code)+'</b></td><td>'+date(o.created_at)+'</td><td>'+money(o.total)+'</td><td>'+badge(statusName(o.payment_status),o.payment_status==="paid"?"green":o.payment_status==="review"?"amber":"")+'</td><td>'+esc(statusName(o.fulfillment_status))+'</td><td><button class="btn secondary small" data-action="open-order" data-id="'+o.id+'">รายละเอียด</button></td></tr>').join("")+'</tbody></table></div>':empty("ยังไม่มีคำสั่งซื้อ"));
  icons();
}
async function orderDetail(oid){
  const d=await api("/api/orders/"+oid),o=d.order;
  modal('<div class="row between"><span class="badge">'+esc(o.order_code)+'</span><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2 style="margin-top:12px">รายละเอียดคำสั่งซื้อ</h2><div class="row between"><span class="muted small">ยอดชำระ</span><b class="price">'+money(o.total)+'</b></div><div class="row wrap" style="margin:12px 0">'+badge("การชำระ: "+statusName(o.payment_status),o.payment_status==="paid"?"green":"amber")+badge(statusName(o.fulfillment_status))+'</div><div class="divider"></div>'+d.items.map(x=>'<div class="row between" style="padding:6px 0"><div><b>'+esc(x.product_name)+'</b><div class="small muted">จำนวน '+x.quantity+'</div></div><b>'+money(x.line_total)+'</b></div>').join("")+'<div class="divider"></div>'+d.events.map(e=>'<div class="small muted" style="margin:7px 0">'+date(e.created_at)+' · '+esc(e.note||statusName(e.event_type))+'</div>').join("")+
  (o.payment_status==="pending"?'<div class="card" style="text-align:center;margin:12px 0"><div id="orderQr" style="display:inline-block;background:#fff;padding:12px"></div><div class="price">'+money(o.total)+'</div><div class="small muted">สแกนเพื่อชำระเงิน</div></div>':"")+
  (["pending","rejected"].includes(o.payment_status)?'<form id="slipForm" data-order="'+o.id+'"><div class="field"><label>แนบสลิปการชำระเงิน</label><input class="input" type="file" name="file" accept="image/*" required></div><button class="btn block">ส่งสลิปให้แอดมินตรวจสอบ</button></form>':'<div class="notice">ระบบจะแจ้งสถานะให้ทราบเมื่อแอดมินตรวจสอบและดำเนินการเรียบร้อย</div>'));
  if(o.payment_status==="pending"&&d.qr&&window.QRCode)new QRCode($("#orderQr"),{text:d.qr,width:190,height:190});
}
async function renderLogin(){
  $("#app").innerHTML='<section class="card login-card"><div class="login-logo"><i data-lucide="user-round" width="28"></i></div><h1 class="page-title">ยินดีต้อนรับ</h1><p class="page-subtitle">เข้าสู่ระบบ ormorstore ด้วยบัญชี Google ของคุณ</p><div id="googleButton" style="display:flex;justify-content:center;margin:22px 0"></div><div class="notice">ระบบใช้บัญชี Google สำหรับเข้าสู่ระบบและสร้างบัญชีสมาชิกเท่านั้น โดยดึงชื่อและอีเมลจากโปรไฟล์ Google</div><p class="small muted">เมื่อเข้าสู่ระบบ ถือว่ายอมรับเงื่อนไขการใช้บริการและนโยบายความเป็นส่วนตัว</p></section>';
  icons();
  if(!state.config?.google_client_id){toast("กรุณาตั้งค่า Google สำหรับร้านก่อน","error");return;}
  const wait=()=>{if(window.google?.accounts?.id){google.accounts.id.initialize({client_id:state.config.google_client_id,callback:async res=>{try{const d=await api("/api/auth/google",{method:"POST",body:{credential:res.credential,ref:localStorage.getItem("memberst_ref")||""}});state.user=d.user;localStorage.removeItem("memberst_ref");toast("เข้าสู่ระบบสำเร็จ");nav();go("home");}catch(e){toast(e.message,"error");}}});google.accounts.id.renderButton($("#googleButton"),{theme:"outline",size:"large",shape:"pill",width:280,text:"continue_with",locale:"th"});}else setTimeout(wait,250);};wait();
}
async function renderAccount(){
  const u=state.user;$("#app").innerHTML=pageTitle("บัญชีของฉัน","จัดการข้อมูลสมาชิกและการตั้งค่าบัญชี")+'<div class="grid two"><div class="card"><div class="row"><img class="avatar" src="'+esc(u.avatar_url||"")+'" onerror="this.style.display=\'none\'"><div><b>'+esc(u.name)+'</b><div class="small muted">'+esc(u.email)+'</div>'+badge(roleName(u.role))+'</div></div><form id="profileForm" style="margin-top:18px"><div class="field"><label>ชื่อที่แสดง</label><input class="input" name="name" value="'+esc(u.name)+'" required></div><div class="field"><label>อีเมล Google</label><input class="input" value="'+esc(u.email)+'" disabled></div><div class="field"><label>เบอร์โทรศัพท์</label><input class="input" name="phone" value="'+esc(u.phone||"")+'"></div><button class="btn block">บันทึกข้อมูล</button></form></div><div class="card"><h3>บัญชีสมาชิก</h3><p class="muted small">วันที่สมัคร '+date(u.created_at)+'</p><div class="divider"></div><button class="btn secondary block" data-action="page" data-page="orders"><i data-lucide="receipt"></i> ประวัติคำสั่งซื้อ</button><button class="btn secondary block" data-action="page" data-page="notifications" style="margin-top:8px"><i data-lucide="bell"></i> การแจ้งเตือน</button><button class="btn danger block" data-action="logout" style="margin-top:8px"><i data-lucide="log-out"></i> ออกจากระบบ</button></div></div>';
  icons();
}
async function renderMore(){
  const admin=["admin","super_admin"].includes(state.user?.role),agent=state.user?.role==="agent";
  const items=[["orders","receipt","คำสั่งซื้อของฉัน"],["notifications","bell","การแจ้งเตือน"],["agent","users","ระบบตัวแทนจำหน่าย"],["contact","message-circle","ติดต่อร้านค้า"]];
  if(agent)items.push(["agent","chart-no-axes-combined","แดชบอร์ดตัวแทน"]);
  if(admin)items.push(["admin-dashboard","layout-dashboard","ภาพรวมหลังบ้าน"],["admin-orders","clipboard-list","จัดการคำสั่งซื้อ"],["admin-payments","badge-check","ตรวจสอบสลิป"],["admin-products","package","จัดการสินค้า"],["admin-categories","folder","หมวดหมู่สินค้า"],["admin-members","users","จัดการสมาชิก"],["admin-agents","user-round-check","จัดการตัวแทน"],["admin-withdrawals","wallet","ถอนเงินตัวแทน"],["admin-promotions","ticket-percent","โปรโมชั่นและคูปอง"],["admin-announcements","megaphone","ประกาศร้านค้า"],["admin-contact","messages-square","ข้อความติดต่อ"],["admin-reports","chart-column","รายงาน"],["admin-settings","sliders-horizontal","ตั้งค่าร้านค้า"],["admin-audit","history","ประวัติการดำเนินงาน"]);
  $("#app").innerHTML=pageTitle("เมนูทั้งหมด","เข้าถึงบริการสมาชิกและเครื่องมือจัดการร้าน")+'<div class="grid two">'+items.map(x=>'<button class="card row" style="text-align:left" data-action="page" data-page="'+x[0]+'"><span class="announce-icon"><i data-lucide="'+x[1]+'"></i></span><span style="flex:1"><b>'+x[2]+'</b></span><i data-lucide="chevron-right"></i></button>').join("")+'</div><div class="card" style="margin-top:16px"><div class="row between"><span><b>'+esc(state.user.name)+'</b><div class="small muted">'+esc(state.user.email)+'</div></span>'+btn("ออกจากระบบ","logout","danger")+'</div></div>';
  icons();
}
async function renderAnnouncements(){
  const d=await api("/api/announcements");state.announcements=d.announcements;
  $("#app").innerHTML=pageTitle("ประกาศและข่าวสาร","ติดตามข่าวสาร โปรโมชั่น และข้อมูลสำคัญจากร้าน")+(d.announcements.length?'<div class="grid two">'+d.announcements.map(a=>'<article class="announcement '+(a.important?"important":"")+'"><div class="announce-icon"><i data-lucide="'+(a.important?"badge-alert":"megaphone")+'"></i></div><div style="flex:1"><div class="row wrap">'+(a.important?badge("สำคัญ","amber"):"")+(a.homepage_first?badge("ประกาศหน้าแรก"):"")+'</div><h3>'+esc(a.title)+'</h3><p>'+esc(a.excerpt||a.content_text||"")+'</p><div class="small muted" style="margin:8px 0">'+date(a.published_at||a.created_at)+'</div><button class="btn secondary small" data-action="announcement-detail" data-id="'+a.id+'">อ่านรายละเอียด <i data-lucide="arrow-right"></i></button></div></article>').join("")+'</div>':empty());
  icons();
}
async function announcementDetail(aid){
  const d=await api("/api/announcements/"+aid),a=d.announcement;
  modal('<div class="row between">'+(a.important?badge("ประกาศสำคัญ","amber"):"<span></span>")+'<button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2 style="margin-top:12px">'+esc(a.title)+'</h2><div class="small muted">'+date(a.published_at||a.created_at)+'</div><div class="divider"></div><div class="rich-content" id="announcementContent">'+a.content_html+'</div>'+(d.files.length?'<div class="divider"></div><h3>ไฟล์แนบ</h3>'+d.files.map(f=>'<div class="file-row"><span><i data-lucide="'+(f.mime_type==="application/pdf"?"file-pdf":"paperclip")+'"></i> '+esc(f.file_name)+'</span><span class="row">'+(f.mime_type==="application/pdf"?'<button class="btn secondary small" data-action="preview-file" data-id="'+f.upload_id+'">พรีวิว</button>':"")+'<a class="btn small" href="/api/files/'+f.upload_id+'?download=1">ดาวน์โหลด</a></span></div>').join(""):"")+'<div class="modal-actions"><button class="btn secondary" data-action="close-modal">ปิด</button></div>',true);
  sanitizeContent($("#announcementContent"));
}
function sanitizeContent(root){
  if(!root)return;const allowed=["P","H1","H2","H3","H4","B","STRONG","I","EM","U","S","UL","OL","LI","BLOCKQUOTE","PRE","CODE","A","SPAN","DIV","HR","BR","TABLE","THEAD","TBODY","TR","TH","TD","IMG"];
  const walk=node=>{Array.from(node.childNodes).forEach(child=>{if(child.nodeType===1){if(!allowed.includes(child.tagName)){child.replaceWith(...child.childNodes);return;}Array.from(child.attributes).forEach(attr=>{if(child.tagName==="A"&&["href","title","target","rel"].includes(attr.name))return;if(child.tagName==="IMG"&&["src","alt","title"].includes(attr.name))return;if(attr.name==="style"&&/^(color|background-color|text-align|font-weight|font-style|text-decoration)$/.test(attr.name))return;child.removeAttribute(attr.name);});if(child.tagName==="A"){child.setAttribute("rel","noopener noreferrer");child.setAttribute("target","_blank");if(!/^https?:|^mailto:|^\//.test(child.getAttribute("href")||""))child.removeAttribute("href");}if(child.tagName==="IMG"&&!/^\/api\/files\//.test(child.getAttribute("src")||""))child.remove();else walk(child);}});};
  walk(root);
}
async function previewFile(fid){
  const url="/api/files/"+fid;modal('<div class="row between"><h2>ตัวอย่างไฟล์ PDF</h2><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><iframe class="pdf-frame" src="'+url+'"></iframe><div class="modal-actions"><a class="btn" href="'+url+'?download=1">ดาวน์โหลด PDF</a></div>',true);
}
async function renderNotifications(){
  const d=await api("/api/notifications");$("#app").innerHTML=pageTitle("การแจ้งเตือน","ข้อความสถานะและข่าวสารจากร้าน")+'<div class="row between" style="margin-bottom:14px"><span class="muted small">ยังไม่อ่าน '+d.unread+' รายการ</span><button class="btn secondary small" data-action="read-all">ทำเครื่องหมายอ่านทั้งหมด</button></div>'+(d.notifications.length?d.notifications.map(n=>'<div class="announcement" style="margin-bottom:10px"><div class="announce-icon"><i data-lucide="'+(n.type==="order"?"receipt":n.type==="agent"?"users":"bell")+'"></i></div><div style="flex:1"><div class="row between"><b>'+esc(n.title)+'</b>'+(!n.read_at?badge("ใหม่","green"):"")+'</div><p>'+esc(n.message)+'</p><div class="small muted">'+date(n.created_at)+'</div></div></div>').join(""):empty());
  icons();
}
async function renderContact(){
  $("#app").innerHTML=pageTitle("ติดต่อร้านค้า","ส่งข้อความถึงทีมงาน ormorstore")+'<div class="card" style="max-width:650px"><form id="contactForm"><div class="field"><label>ชื่อ</label><input class="input" name="name" value="'+esc(state.user?.name||"")+'" required></div><div class="field"><label>อีเมล</label><input class="input" name="email" type="email" value="'+esc(state.user?.email||"")+'" required></div><div class="field"><label>หัวข้อ</label><input class="input" name="subject" required></div><div class="field"><label>รายละเอียด</label><textarea class="textarea" name="message" required></textarea></div><button class="btn">ส่งข้อความ</button></form></div>';
}
async function renderAdminDashboard(){
  const d=await api("/api/admin/metrics");const stats=[["ยอดขายวันนี้",money(d.today_sales),"wallet"],["ยอดขายเดือนนี้",money(d.month_sales),"chart-column"],["ออเดอร์วันนี้",d.today_orders+" รายการ","receipt"],["สมาชิกทั้งหมด",d.members+" คน","users"],["ตัวแทนที่เปิดใช้งาน",d.agents+" คน","user-round-check"],["สลิปรอตรวจสอบ",d.pending_slips+" รายการ","file-check"],["งานรอดำเนินการ",d.waiting_fulfillment+" รายการ","clipboard-list"]];
  $("#app").innerHTML=pageTitle("ภาพรวมร้านค้า","สรุปยอดขายและรายการที่ต้องดูแล")+'<div class="stat-grid">'+stats.map(s=>'<div class="stat"><div class="row between"><span class="label">'+s[0]+'</span><i data-lucide="'+s[2]+'" class="muted"></i></div><div class="value">'+s[1]+'</div></div>').join("")+'</div><section class="section"><div class="section-head"><h2>รายการด่วน</h2></div><div class="grid two">'+[["admin-payments","file-check","ตรวจสอบสลิป"],["admin-orders","clipboard-list","จัดการคำสั่งซื้อ"],["admin-products","package","จัดการสินค้า"],["admin-announcements","megaphone","เขียนประกาศ"]].map(x=>'<button class="card row" data-action="page" data-page="'+x[0]+'"><span class="announce-icon"><i data-lucide="'+x[1]+'"></i></span><b>'+x[2]+'</b><i data-lucide="chevron-right"></i></button>').join("")+'</div></section><section class="section"><h2>สินค้าขายดี</h2><div class="table-wrap"><table class="table"><thead><tr><th>สินค้า</th><th>จำนวน</th><th>ยอดขาย</th></tr></thead><tbody>'+d.top_products.map(x=>'<tr><td>'+esc(x.product_name)+'</td><td>'+x.qty+'</td><td>'+money(x.sales)+'</td></tr>').join("")+'</tbody></table></div></section>';
  icons();
}
async function renderAdminOrders(){
  const d=await api("/api/admin/orders"),slip=state.page==="admin-payments";let rows=d.orders;
  if(slip)rows=rows.filter(o=>o.payment_status==="review");
  $("#app").innerHTML=pageTitle(slip?"ตรวจสอบการชำระเงิน":"จัดการคำสั่งซื้อ",slip?"ตรวจสอบหลักฐานและยืนยันการชำระเงินจริง":"จัดการสถานะการชำระเงินและงานส่งมอบ")+'<div class="filter-bar"><input class="input" id="orderSearch" placeholder="ค้นหาเลขออเดอร์หรือชื่อลูกค้า"><select class="select" id="orderStatusFilter"><option value="">ทุกสถานะ</option><option value="review">รอตรวจสอบสลิป</option><option value="paid">ชำระเงินแล้ว</option><option value="waiting">รอดำเนินการ</option><option value="processing">กำลังดำเนินการ</option><option value="completed">เสร็จสมบูรณ์</option></select></div><div class="table-wrap"><table class="table"><thead><tr><th>คำสั่งซื้อ</th><th>ลูกค้า</th><th>วันที่</th><th>ยอด</th><th>ชำระเงิน</th><th>งาน</th><th></th></tr></thead><tbody id="adminOrderRows">'+rows.map(orderRow).join("")+'</tbody></table></div>';
  $("#orderSearch").addEventListener("input",()=>filterAdminOrders(d.orders));$("#orderStatusFilter").addEventListener("change",()=>filterAdminOrders(d.orders));icons();
}
function orderRow(o){return '<tr><td><b>'+esc(o.order_code)+'</b></td><td>'+esc(o.customer_name||"")+'<div class="small muted">'+esc(o.customer_email||"")+'</div></td><td>'+date(o.created_at)+'</td><td>'+money(o.total)+'</td><td>'+badge(statusName(o.payment_status),o.payment_status==="paid"?"green":o.payment_status==="review"?"amber":"")+'</td><td>'+esc(statusName(o.fulfillment_status))+'</td><td><button class="btn secondary small" data-action="admin-order" data-id="'+o.id+'">เปิดรายการ</button></td></tr>';}
function filterAdminOrders(rows){const q=$("#orderSearch").value.toLowerCase(),s=$("#orderStatusFilter").value;rows=rows.filter(o=>(!q||(o.order_code+" "+(o.customer_name||"")+" "+(o.customer_email||"")).toLowerCase().includes(q))&&(!s||o.payment_status===s||o.fulfillment_status===s));$("#adminOrderRows").innerHTML=rows.map(orderRow).join("");}
async function adminOrder(oid){
  const d=await api("/api/orders/"+oid),o=d.order;
  const payOptions=["pending","review","paid","rejected","cancelled","refunded"],fulOptions=["waiting","processing","need_info","game_done","email_done","delivered","completed","failed","cancelled"];
  const slip=o.slip_file_id?'<a class="btn secondary small" href="/api/files/'+o.slip_file_id+'" target="_blank">เปิดสลิป</a>':(o.slip_key?"มีไฟล์สลิป":"ยังไม่มีสลิป");
  modal('<div class="row between"><span class="badge">'+esc(o.order_code)+'</span><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2 style="margin-top:12px">'+esc(o.customer_name||"คำสั่งซื้อ")+'</h2><p>'+esc(o.customer_email||"")+'</p><div class="row between"><b>ยอดรวม</b><span class="price">'+money(o.total)+'</span></div><div class="row between"><span>หลักฐานการชำระเงิน</span>'+slip+'</div><div class="divider"></div>'+d.items.map(x=>'<div class="row between"><span>'+esc(x.product_name)+' × '+x.quantity+'</span><b>'+money(x.line_total)+'</b></div>').join("")+'<div class="divider"></div><form id="adminOrderForm" data-order="'+o.id+'"><div class="field"><label>สถานะการชำระเงิน</label><select class="select" name="payment_status">'+payOptions.map(x=>'<option value="'+x+'" '+(o.payment_status===x?"selected":"")+'>'+statusName(x)+'</option>').join("")+'</select></div><div class="field"><label>สถานะการดำเนินการ</label><select class="select" name="fulfillment_status">'+fulOptions.map(x=>'<option value="'+x+'" '+(o.fulfillment_status===x?"selected":"")+'>'+statusName(x)+'</option>').join("")+'</select></div><div class="field"><label>หมายเหตุถึงลูกค้า / บันทึกการทำงาน</label><textarea class="textarea" name="note">'+esc(o.admin_note||"")+'</textarea></div><button class="btn block">บันทึกสถานะและแจ้งลูกค้า</button></form>');
}
async function renderAdminProducts(){
  const d=await api("/api/admin/products"),c=await api("/api/admin/categories");
  $("#app").innerHTML=pageTitle("จัดการสินค้า","เพิ่ม แก้ไข ราคา และสถานะสินค้าทุกหมวด")+'<div class="row between" style="margin-bottom:14px"><span class="muted small">'+d.products.length+' รายการ</span>'+btn('<i data-lucide="plus"></i> เพิ่มสินค้า',"new-product")+'</div><div class="table-wrap"><table class="table"><thead><tr><th>สินค้า</th><th>หมวดหมู่</th><th>ราคา</th><th>ตัวแทน</th><th>สถานะ</th><th></th></tr></thead><tbody>'+d.products.map(p=>'<tr><td><b>'+esc(p.name)+'</b><div class="small muted">'+esc(p.sku)+'</div></td><td>'+esc(c.categories.find(x=>x.id===p.category_id)?.name||"-")+'</td><td>'+money(p.price)+'</td><td>'+money(p.agent_price)+'</td><td>'+badge(p.active?"เปิดขาย":"ปิดขาย",p.active?"green":"red")+'</td><td><button class="btn secondary small" data-action="edit-product" data-id="'+p.id+'">แก้ไข</button></td></tr>').join("")+'</tbody></table></div>';
  state.adminProducts=d.products;state.adminCategories=c.categories;icons();
}
function productForm(p={}){
  const cats=state.adminCategories||[];
  modal('<div class="row between"><h2>'+((p.id)?"แก้ไขสินค้า":"เพิ่มสินค้า")+'</h2><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><form id="productForm" data-id="'+(p.id||"")+'"><div class="field"><label>ชื่อสินค้า</label><input class="input" name="name" value="'+esc(p.name||"")+'" required></div><div class="grid two"><div class="field"><label>รหัสสินค้า</label><input class="input" name="sku" value="'+esc(p.sku||"")+'"></div><div class="field"><label>หมวดหมู่</label><select class="select" name="category_id">'+cats.map(c=>'<option value="'+c.id+'" '+(p.category_id===c.id?"selected":"")+'>'+esc(c.name)+'</option>').join("")+'</select></div></div><div class="grid two"><div class="field"><label>ราคาขาย (บาท)</label><input class="input" name="price" type="number" min="0" value="'+(p.price??0)+'" required></div><div class="field"><label>ราคาตัวแทน (บาท)</label><input class="input" name="agent_price" type="number" min="0" value="'+(p.agent_price??"")+'"></div></div><div class="grid two"><div class="field"><label>ต้นทุน (แอดมินเห็นเท่านั้น)</label><input class="input" name="cost" type="number" min="0" value="'+(p.cost??"")+'"></div><div class="field"><label>ประเภทสินค้า</label><select class="select" name="product_type">'+["app","game","font","digital","other"].map(x=>'<option value="'+x+'" '+((p.product_type||"digital")===x?"selected":"")+'>'+({app:"แอปพรีเมียม",game:"เติมเกม",font:"ฟอนต์",digital:"ดิจิทัล",other:"อื่น ๆ"}[x])+'</option>').join("")+'</select></div></div><div class="field"><label>คำอธิบายสั้น</label><input class="input" name="short_description" value="'+esc(p.short_description||"")+'"></div><div class="field"><label>รายละเอียดสินค้า</label><textarea class="textarea" name="description">'+esc(p.description||"")+'</textarea></div><div class="field"><label>รูปภาพสินค้า</label><input class="input" name="image" type="file" accept="image/*"></div><div class="field"><label>ข้อมูลที่ลูกค้าต้องกรอก (JSON)</label><textarea class="textarea" name="buyer_fields" placeholder=\'[{"name":"uid","label":"UID","required":true}]\'> '+esc(p.buyer_fields_json||"[]")+'</textarea></div><div class="field"><label>วิธีรับสินค้า / หมายเหตุ</label><textarea class="textarea" name="delivery_notes">'+esc(p.delivery_notes||"")+'</textarea></div><div class="row wrap"><label><input type="checkbox" name="active" '+(p.active===0?"":"checked")+'> เปิดขาย</label><label><input type="checkbox" name="featured" '+(p.featured?"checked":"")+'> สินค้าแนะนำ</label><label><input type="checkbox" name="bestseller" '+(p.bestseller?"checked":"")+'> ขายดี</label></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">ยกเลิก</button><button class="btn">บันทึกสินค้า</button></div></form>',true);
}
async function renderAdminCategories(){
  const d=await api("/api/admin/categories");$("#app").innerHTML=pageTitle("หมวดหมู่สินค้า","จัดเรียงและเปิดปิดหมวดหมู่หน้าร้าน")+'<div class="card"><form id="categoryForm" class="row wrap"><input class="input" name="name" placeholder="ชื่อหมวดหมู่ใหม่" required style="flex:1"><input class="input" name="description" placeholder="คำอธิบาย" style="flex:1"><button class="btn">เพิ่มหมวดหมู่</button></form></div><div class="section grid two">'+d.categories.map(c=>'<div class="card row between"><div><b>'+esc(c.name)+'</b><div class="small muted">'+esc(c.description||"")+'</div><div class="small muted">ลำดับ '+c.sort_order+' · '+(c.active?"เปิด":"ปิด")+'</div></div><button class="btn secondary small" data-action="toggle-category" data-id="'+c.id+'" data-active="'+c.active+'">'+(c.active?"ปิด":"เปิด")+'</button></div>').join("")+'</div>';icons();
}
async function renderAdminMembers(){
  const d=await api("/api/admin/members");$("#app").innerHTML=pageTitle("จัดการสมาชิก","ค้นหา ดูข้อมูล และจัดการสิทธิ์บัญชี")+'<div class="filter-bar"><input class="input" id="memberSearch" placeholder="ค้นหาชื่อหรืออีเมล"></div><div class="table-wrap"><table class="table"><thead><tr><th>สมาชิก</th><th>สิทธิ์</th><th>สถานะ</th><th>สมัครเมื่อ</th><th></th></tr></thead><tbody id="memberRows">'+d.members.map(memberRow).join("")+'</tbody></table></div>';$("#memberSearch").addEventListener("input",async e=>{const m=await api("/api/admin/members?q="+encodeURIComponent(e.target.value));$("#memberRows").innerHTML=m.members.map(memberRow).join("");});icons();
}
function memberRow(m){return '<tr><td><b>'+esc(m.name)+'</b><div class="small muted">'+esc(m.email)+'</div></td><td>'+roleName(m.role)+'</td><td>'+badge(statusName(m.status),m.status==="active"?"green":"red")+'</td><td>'+date(m.created_at)+'</td><td><button class="btn secondary small" data-action="edit-member" data-id="'+m.id+'" data-role="'+m.role+'" data-status="'+m.status+'">จัดการ</button></td></tr>';}
function editMember(id,role,status){
  modal('<h2>จัดการสิทธิ์สมาชิก</h2><form id="memberForm" data-id="'+id+'"><div class="field"><label>สิทธิ์</label><select class="select" name="role">'+["member","agent","admin","super_admin"].map(r=>'<option value="'+r+'" '+(r===role?"selected":"")+'>'+roleName(r)+'</option>').join("")+'</select></div><div class="field"><label>สถานะบัญชี</label><select class="select" name="status"><option value="active" '+(status==="active"?"selected":"")+'>ใช้งาน</option><option value="suspended" '+(status==="suspended"?"selected":"")+'>ระงับ</option></select></div><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">ยกเลิก</button><button class="btn">บันทึก</button></div></form>');
}
async function renderAdminAgents(){
  const d=await api("/api/admin/agents");$("#app").innerHTML=pageTitle("จัดการตัวแทน","ตรวจสอบคำขอ อนุมัติ และกำหนดค่าคอมมิชชัน")+(d.agents.length?'<div class="table-wrap"><table class="table"><thead><tr><th>ตัวแทน</th><th>รหัส</th><th>สถานะ</th><th>ค่าคอมมิชชัน</th><th></th></tr></thead><tbody>'+d.agents.map(a=>'<tr><td><b>'+esc(a.name)+'</b><div class="small muted">'+esc(a.email)+'</div></td><td>'+esc(a.agent_code)+'</td><td>'+badge(statusName(a.status),a.status==="active"?"green":"amber")+'</td><td>'+a.commission_value+(a.commission_type==="percent"?"%":" บาท")+'</td><td><button class="btn secondary small" data-action="edit-agent" data-id="'+a.user_id+'" data-status="'+a.status+'" data-type="'+a.commission_type+'" data-commission="'+a.commission_value+'" data-min="'+a.minimum_withdrawal+'">จัดการ</button></td></tr>').join("")+'</tbody></table></div>':empty());icons();
}
function editAgent(id,status,type,value,min){
  modal('<h2>จัดการตัวแทน</h2><form id="agentForm" data-id="'+id+'"><div class="field"><label>สถานะ</label><select class="select" name="status">'+["pending","active","rejected","suspended"].map(x=>'<option value="'+x+'" '+(status===x?"selected":"")+'>'+statusName(x)+'</option>').join("")+'</select></div><div class="grid two"><div class="field"><label>รูปแบบค่าคอมมิชชัน</label><select class="select" name="commission_type"><option value="percent" '+(type==="percent"?"selected":"")+'>เปอร์เซ็นต์</option><option value="fixed" '+(type==="fixed"?"selected":"")+'>จำนวนเงินต่อออเดอร์</option></select></div><div class="field"><label>ค่าคอมมิชชัน</label><input class="input" name="commission_value" type="number" min="0" value="'+value+'"></div></div><div class="field"><label>ยอดถอนขั้นต่ำ</label><input class="input" name="minimum_withdrawal" type="number" min="0" value="'+min+'"></div><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">ยกเลิก</button><button class="btn">บันทึก</button></div></form>');
}
async function renderAdminWithdrawals(){
  const d=await api("/api/admin/withdrawals");$("#app").innerHTML=pageTitle("คำขอถอนเงิน","ตรวจสอบและบันทึกการจ่ายเงินตัวแทน")+(d.withdrawals.length?'<div class="table-wrap"><table class="table"><thead><tr><th>ตัวแทน</th><th>ยอดถอน</th><th>บัญชีรับเงิน</th><th>สถานะ</th><th></th></tr></thead><tbody>'+d.withdrawals.map(w=>'<tr><td><b>'+esc(w.name)+'</b><div class="small muted">'+esc(w.email)+'</div></td><td>'+money(w.amount)+'</td><td class="small">'+esc(JSON.parse(w.bank_info_json||"{}").bank_name||"")+'<br>'+esc(JSON.parse(w.bank_info_json||"{}").account_no||"")+'</td><td>'+badge(statusName(w.status),w.status==="paid"?"green":"amber")+'</td><td><button class="btn secondary small" data-action="withdrawal" data-id="'+w.id+'">จัดการ</button></td></tr>').join("")+'</tbody></table></div>':empty());icons();
}
function withdrawalDialog(id){modal('<h2>อัปเดตคำขอถอนเงิน</h2><form id="withdrawForm" data-id="'+id+'"><div class="field"><label>สถานะ</label><select class="select" name="status"><option value="approved">อนุมัติ</option><option value="rejected">ปฏิเสธ</option><option value="paid">โอนเงินแล้ว</option></select></div><div class="field"><label>หมายเหตุ</label><textarea class="textarea" name="note"></textarea></div><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">ยกเลิก</button><button class="btn">บันทึก</button></div></form>');}
async function renderAgent(){
  const d=await api("/api/agent/dashboard");
  if(!d.profile){$("#app").innerHTML=pageTitle("ระบบตัวแทนจำหน่าย","สมัครเป็นตัวแทนและเริ่มแนะนำสินค้าให้ลูกค้า")+'<div class="card" style="max-width:640px"><h2>สมัครตัวแทน ormorstore</h2><p class="muted small">ส่งข้อมูลให้เจ้าของร้านตรวจสอบก่อนเปิดใช้งานบัญชีตัวแทน</p><form id="agentApplyForm"><div class="field"><label>เหตุผลหรือช่องทางการจำหน่าย</label><textarea class="textarea" name="reason"></textarea></div><div class="field"><label>ธนาคาร</label><input class="input" name="bank_name"></div><div class="field"><label>ชื่อบัญชี</label><input class="input" name="bank_account_name"></div><div class="field"><label>เลขบัญชี</label><input class="input" name="bank_account_no"></div><button class="btn">ส่งคำขอสมัครตัวแทน</button></form></div>';return;}
  if(d.profile.status!=="active"){$("#app").innerHTML=pageTitle("ระบบตัวแทนจำหน่าย","สถานะคำขอของคุณ")+ '<div class="card"><h2>'+statusName(d.profile.status)+'</h2><p class="muted">รอเจ้าของร้านตรวจสอบและอนุมัติคำขอ</p></div>';return;}
  $("#app").innerHTML=pageTitle("แดชบอร์ดตัวแทน","ภาพรวมยอดขายและรายได้จากการแนะนำ")+'<div class="stat-grid"><div class="stat"><div class="label">ยอดขายที่แนะนำ</div><div class="value">'+money(d.sales?.total)+'</div></div><div class="stat"><div class="label">ลูกค้าที่แนะนำ</div><div class="value">'+(d.customers||0)+'</div></div><div class="stat"><div class="label">รายได้ถอนได้</div><div class="value">'+money(d.available)+'</div></div><div class="stat"><div class="label">รหัสตัวแทน</div><div class="value" style="font-size:18px">'+esc(d.profile.agent_code)+'</div></div></div><div class="card section"><b>ลิงก์แนะนำลูกค้า</b><div class="row" style="margin-top:10px"><input class="input" id="agentLink" readonly value="'+esc(location.origin+"/?ref="+d.profile.agent_code)+'"><button class="btn secondary" data-action="copy-agent">คัดลอก</button></div></div><div class="grid two section"><div class="card"><h3>ขอถอนรายได้</h3><form id="withdrawRequest"><div class="field"><label>จำนวนเงิน</label><input class="input" name="amount" type="number" min="'+d.profile.minimum_withdrawal+'" max="'+d.available+'" required></div><div class="field"><label>ธนาคาร</label><input class="input" name="bank_name" value="'+esc(d.profile.bank_name||"")+'"></div><div class="field"><label>ชื่อบัญชี</label><input class="input" name="account_name" value="'+esc(d.profile.bank_account_name||"")+'" required></div><div class="field"><label>เลขบัญชี</label><input class="input" name="account_no" value="'+esc(d.profile.bank_account_no||"")+'" required></div><button class="btn block">ส่งคำขอถอนเงิน</button></form></div><div class="card"><h3>ประวัติรายได้</h3>'+(d.earnings||[]).slice(0,6).map(e=>'<div class="row between small" style="padding:8px 0;border-bottom:1px solid #eef1f4"><span>'+esc(e.order_code)+'<div class="muted">'+statusName(e.status)+'</div></span><b>'+money(e.amount)+'</b></div>').join("")||empty("ยังไม่มีรายได้")+'</div></div>';
  icons();
}
async function renderAdminPromotions(){
  const d=await api("/api/admin/promotions");$("#app").innerHTML=pageTitle("โปรโมชั่นและคูปอง","สร้างส่วนลด กำหนดช่วงเวลา และจำกัดจำนวนใช้")+'<div class="card"><form id="promotionForm"><div class="grid two"><div class="field"><label>รหัสคูปอง</label><input class="input" name="code" required></div><div class="field"><label>ชื่อโปรโมชั่น</label><input class="input" name="title" required></div><div class="field"><label>รูปแบบส่วนลด</label><select class="select" name="discount_type"><option value="fixed">จำนวนบาท</option><option value="percent">เปอร์เซ็นต์</option></select></div><div class="field"><label>มูลค่าส่วนลด</label><input class="input" name="discount_value" type="number" min="0" required></div><div class="field"><label>ยอดซื้อขั้นต่ำ</label><input class="input" name="min_amount" type="number" min="0" value="0"></div><div class="field"><label>ส่วนลดสูงสุด (บาท)</label><input class="input" name="max_discount" type="number" min="0"></div><div class="field"><label>จำนวนครั้งสูงสุด</label><input class="input" name="usage_limit" type="number" min="1"></div><div class="field"><label>จำนวนครั้งต่อสมาชิก</label><input class="input" name="per_user_limit" type="number" min="1" value="1"></div><div class="field"><label>เริ่มใช้</label><input class="input" name="starts_at" type="datetime-local"></div><div class="field"><label>หมดอายุ</label><input class="input" name="ends_at" type="datetime-local"></div></div><button class="btn">สร้างคูปอง</button></form></div><section class="section"><div class="table-wrap"><table class="table"><thead><tr><th>รหัส</th><th>ชื่อ</th><th>ส่วนลด</th><th>ใช้แล้ว</th><th>สถานะ</th></tr></thead><tbody>'+d.promotions.map(p=>'<tr><td><b>'+esc(p.code)+'</b></td><td>'+esc(p.title)+'</td><td>'+p.discount_value+(p.discount_type==="percent"?"%":" บาท")+'</td><td>'+p.used_count+'/'+(p.usage_limit||"∞")+'</td><td>'+badge(p.active?"เปิด":"ปิด",p.active?"green":"red")+'</td></tr>').join("")+'</tbody></table></div></section>';icons();
}
async function renderAdminAnnouncements(){
  const d=await api("/api/admin/announcements");$("#app").innerHTML=pageTitle("ประกาศร้านค้า","เขียนประกาศด้วยตัวแก้ไขแบบเอกสาร แนบไฟล์ และพรีวิวก่อนเผยแพร่")+'<div class="row between" style="margin-bottom:14px"><span class="muted small">ประกาศทั้งหมด '+d.announcements.length+' รายการ</span>'+btn('<i data-lucide="plus"></i> เขียนประกาศใหม่',"new-announcement")+'</div>'+(d.announcements.length?'<div class="grid two">'+d.announcements.map(a=>'<div class="card"><div class="row wrap">'+(a.homepage_first?badge("ประกาศแรกหน้าแรก","green"):"")+(a.important?badge("สำคัญ","amber"):"")+badge(statusName(a.status))+'</div><h3>'+esc(a.title)+'</h3><p class="small muted">'+esc(a.excerpt||"")+'</p><div class="row between"><span class="small muted">'+date(a.updated_at)+'</span><div class="row"><button class="btn secondary small" data-action="edit-announcement" data-id="'+a.id+'">แก้ไข</button><button class="btn ghost small" data-action="delete-announcement" data-id="'+a.id+'"><i data-lucide="trash-2"></i></button></div></div></div>').join("")+'</div>':empty());icons();
}
function newAnnouncement(a=null){
  state.editingAnnouncement=a;state.uploadFiles=[];
  const form=a||{title:"",excerpt:"",content_html:"",content_text:"",important:0,homepage_first:0,status:"draft"};
  const source=esc(form.content_html||"");
  modal('<div class="row between"><h2>'+ (a?"แก้ไขประกาศ":"เขียนประกาศใหม่")+'</h2><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><form id="announcementForm" data-id="'+(a?.id||"")+'"><div class="field"><label>หัวข้อประกาศ</label><input class="input" name="title" value="'+esc(form.title)+'" required></div><div class="field"><label>ข้อความสั้นสำหรับหน้าแรก</label><input class="input" name="excerpt" value="'+esc(form.excerpt||"")+'" placeholder="สรุปประกาศแบบสั้น"></div><div class="row wrap" style="margin:8px 0 14px"><label class="small"><input type="checkbox" name="important" '+(form.important?"checked":"")+'> ประกาศสำคัญ</label><label class="small"><input type="checkbox" name="homepage_first" '+(form.homepage_first?"checked":"")+'> แสดงเป็นประกาศแรกหน้าแรก</label><select class="select" name="status" style="max-width:180px"><option value="draft" '+(form.status==="draft"?"selected":"")+'>ฉบับร่าง</option><option value="published" '+(form.status==="published"?"selected":"")+'>เผยแพร่</option><option value="archived" '+(form.status==="archived"?"selected":"")+'>เก็บถาวร</option></select></div><div class="editor-toolbar"><button type="button" data-cmd="bold"><i data-lucide="bold"></i></button><button type="button" data-cmd="italic"><i data-lucide="italic"></i></button><button type="button" data-cmd="underline"><i data-lucide="underline"></i></button><button type="button" data-cmd="strikeThrough"><i data-lucide="strikethrough"></i></button><button type="button" data-cmd="insertUnorderedList"><i data-lucide="list"></i></button><button type="button" data-cmd="insertOrderedList"><i data-lucide="list-ordered"></i></button><button type="button" data-cmd="justifyLeft"><i data-lucide="align-left"></i></button><button type="button" data-cmd="justifyCenter"><i data-lucide="align-center"></i></button><button type="button" data-cmd="justifyRight"><i data-lucide="align-right"></i></button><button type="button" data-action="editor-link"><i data-lucide="link"></i></button><button type="button" data-action="editor-clear"><i data-lucide="eraser"></i></button><button type="button" data-action="toggle-html">HTML</button><select class="select" id="editorBlock" style="width:130px;padding:6px"><option value="p">ข้อความปกติ</option><option value="h1">หัวข้อใหญ่</option><option value="h2">หัวข้อ</option><option value="h3">หัวข้อย่อย</option><option value="blockquote">ข้อความอ้างอิง</option></select><select class="select" id="editorFont" style="width:115px;padding:6px"><option value="3">ขนาดปกติ</option><option value="4">ใหญ่</option><option value="5">ใหญ่มาก</option><option value="2">เล็ก</option></select></div><div id="visualEditor" class="editor" contenteditable="true">'+cleanClientHtml(form.content_html||"<p>เริ่มเขียนประกาศของคุณที่นี่...</p>")+'</div><textarea id="htmlEditor" class="textarea hidden" style="border-radius:0 0 13px 13px;min-height:240px">'+source+'</textarea><div class="row between" style="margin-top:12px"><b class="small">ไฟล์แนบ</b><label class="btn secondary small"><i data-lucide="paperclip"></i> แนบไฟล์ทุกชนิด<input id="announcementFiles" type="file" multiple hidden></label></div><div id="announcementFileList">'+(a?.files||[]).map(f=>'<div class="file-row"><span>'+esc(f.file_name)+'</span><span class="row">'+(f.mime_type==="application/pdf"?'<button class="btn secondary small" type="button" data-action="preview-file" data-id="'+f.upload_id+'">พรีวิว</button>':"")+'<a class="btn small" href="/api/files/'+f.upload_id+'?download=1">ดาวน์โหลด</a></span></div>').join("")+'</div><div class="modal-actions"><button type="button" class="btn secondary" data-action="preview-announcement">พรีวิวประกาศ</button><button type="button" class="btn cream" data-action="close-modal">ยกเลิก</button><button class="btn">บันทึกประกาศ</button></div></form>',true);
  if(a?.files)state.uploadFiles=a.files.map(f=>({id:f.upload_id,file_name:f.file_name,mime_type:f.mime_type,size_bytes:f.size_bytes}));
  icons();
}
function cleanClientHtml(html){const box=document.createElement("div");box.innerHTML=html;sanitizeContent(box);return box.innerHTML;}
function editorHtml(){return state.htmlMode?$("#htmlEditor").value:$("#visualEditor").innerHTML;}
function toggleHtml(){
  const visual=$("#visualEditor"),raw=$("#htmlEditor");if(!visual||!raw)return;
  if(!state.htmlMode){raw.value=visual.innerHTML;visual.classList.add("hidden");raw.classList.remove("hidden");state.htmlMode=true;}
  else{visual.innerHTML=cleanClientHtml(raw.value);raw.classList.add("hidden");visual.classList.remove("hidden");state.htmlMode=false;}
}
async function renderAdminContact(){
  const d=await api("/api/admin/contact");$("#app").innerHTML=pageTitle("ข้อความติดต่อ","อ่านข้อความและตอบกลับลูกค้าทางอีเมล")+(d.messages.length?'<div class="grid two">'+d.messages.map(m=>'<div class="card"><div class="row between">'+badge(statusName(m.status),m.status==="closed"?"green":"amber")+'<span class="small muted">'+date(m.created_at)+'</span></div><h3>'+esc(m.subject)+'</h3><div class="small muted">'+esc(m.name)+' · '+esc(m.email)+'</div><p>'+esc(m.message)+'</p><button class="btn secondary small" data-action="reply-contact" data-id="'+m.id+'">ตอบกลับ</button></div>').join("")+'</div>':empty());icons();
}
function replyContact(id){modal('<h2>ตอบกลับลูกค้า</h2><form id="replyContactForm" data-id="'+id+'"><div class="field"><label>ข้อความตอบกลับ</label><textarea class="textarea" name="reply" required></textarea></div><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">ยกเลิก</button><button class="btn">ส่งอีเมลตอบกลับ</button></div></form>');}
async function renderAdminReports(){
  $("#app").innerHTML=pageTitle("รายงาน","สรุปยอดขาย รายการสินค้า และรายได้ตัวแทน")+'<div class="card"><form id="reportForm" class="row wrap"><div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" name="from" required></div><div class="field"><label>ถึงวันที่</label><input class="input" type="date" name="to" required></div><button class="btn" style="margin-top:8px">ดูรายงาน</button></form></div><div id="reportResult" class="section">'+empty("เลือกช่วงวันที่เพื่อดูรายงาน")+'</div>';
}
async function loadReport(from,to){
  const d=await api("/api/admin/reports?from="+from+"&to="+to);
  $("#reportResult").innerHTML='<div class="stat-grid"><div class="stat"><div class="label">จำนวนออเดอร์</div><div class="value">'+d.totals.orders+'</div></div><div class="stat"><div class="label">ยอดรับชำระ</div><div class="value">'+money(d.totals.paid_sales)+'</div></div><div class="stat"><div class="label">ยอดคืนเงิน</div><div class="value">'+money(d.totals.refunded)+'</div></div></div><div class="grid two section"><div class="card"><h3>ยอดขายตามสินค้า</h3>'+d.by_product.map(x=>'<div class="row between small" style="padding:8px 0"><span>'+esc(x.product_name)+' · '+x.quantity+' ชิ้น</span><b>'+money(x.sales)+'</b></div>').join("")+'</div><div class="card"><h3>รายได้ตัวแทน</h3>'+d.agents.map(x=>'<div class="row between small" style="padding:8px 0"><span>'+esc(x.name)+'</span><b>'+money(x.earnings)+'</b></div>').join("")+'</div></div>';
}
async function renderAdminSettings(){
  if(state.user?.role!=="super_admin"){$("#app").innerHTML=empty("เมนูนี้สำหรับเจ้าของร้านเท่านั้น");return;}
  const d=await api("/api/admin/settings"),s=d.settings;$("#app").innerHTML=pageTitle("ตั้งค่าร้านค้า","กำหนดข้อมูลร้าน การชำระเงิน อีเมล และเงื่อนไขบริการ")+'<div class="card"><form id="settingsForm"><h3>ข้อมูลร้านค้า</h3><div class="grid two">'+settingField("ชื่อร้าน","store_name",s.store_name)+settingField("ข้อความแนะนำ","store_tagline",s.store_tagline)+settingField("อีเมลร้าน","store_email",s.store_email,"email")+settingField("เบอร์ติดต่อ","store_phone",s.store_phone)+settingField("ลิงก์ติดต่อ","store_contact_url",s.store_contact_url)+'</div><div class="divider"></div><h3>พร้อมเพย์</h3><div class="grid two">'+settingField("หมายเลขพร้อมเพย์","promptpay_id",s.promptpay_id)+settingField("ชื่อบัญชี","promptpay_name",s.promptpay_name)+'</div><div class="field"><label>ประเภทพร้อมเพย์</label><select class="select" name="promptpay_type"><option value="phone" '+(s.promptpay_type==="phone"?"selected":"")+'>เบอร์โทรศัพท์</option><option value="national_id" '+(s.promptpay_type==="national_id"?"selected":"")+'>เลขประจำตัวประชาชน</option></select></div><div class="divider"></div><h3>การแจ้งเตือน Gmail</h3><div class="notice">ใช้ Gmail และรหัสผ่านสำหรับแอปของ Gmail รหัสผ่านจะถูกเก็บแบบเข้ารหัสและไม่แสดงกลับบนหน้าจอ</div><div class="grid two">'+settingField("Gmail ผู้ส่ง","smtp_email",s.smtp_email,"email")+settingField("อีเมลผู้รับแจ้งเตือนแอดมิน","smtp_admin_recipients",s.smtp_admin_recipients,"text")+'</div><div class="field"><label>รหัสผ่านสำหรับแอปของ Gmail</label><input class="input" name="smtp_app_password" type="password" placeholder="'+(s.smtp_password_set?"ตั้งค่าแล้ว · กรอกใหม่เมื่อต้องการเปลี่ยน":"กรอก App Password")+'"></div><label><input type="checkbox" name="smtp_enabled" '+(s.smtp_enabled==="true"?"checked":"")+'> เปิดใช้งานอีเมลแจ้งเตือน</label><div class="divider"></div><h3>การทำงานของร้าน</h3><div class="grid two">'+settingField("เวลารอชำระเงิน (นาที)","order_payment_minutes",s.order_payment_minutes,"number")+settingField("ยอดถอนขั้นต่ำตัวแทน","agent_withdraw_minimum",s.agent_withdraw_minimum,"number")+'</div><div class="field"><label>ประกาศสั้นหน้าแรก</label><textarea class="textarea" name="store_notice">'+esc(s.store_notice||"")+'</textarea></div><div class="divider"></div><h3>เงื่อนไขและนโยบาย</h3>'+settingField("เงื่อนไขการใช้บริการ","terms_of_service",s.terms_of_service,"textarea")+settingField("นโยบายความเป็นส่วนตัว","privacy_policy",s.privacy_policy,"textarea")+settingField("นโยบายคืนเงิน","refund_policy",s.refund_policy,"textarea")+'<div class="modal-actions"><button class="btn">บันทึกการตั้งค่า</button><button type="button" class="btn secondary" data-action="test-email">ส่งอีเมลทดสอบ</button></div></form></div>';icons();
}
function settingField(label,name,value,type="text"){return '<div class="field"><label>'+label+'</label>'+(type==="textarea"?'<textarea class="textarea" name="'+name+'">'+esc(value||"")+'</textarea>':'<input class="input" name="'+name+'" type="'+type+'" value="'+esc(value||"")+'">')+'</div>';}
async function renderAdminAudit(){
  const d=await api("/api/admin/audit");$("#app").innerHTML=pageTitle("ประวัติการดำเนินงาน","ตรวจสอบการเปลี่ยนแปลงที่เกิดขึ้นในหลังบ้าน")+(d.logs.length?'<div class="table-wrap"><table class="table"><thead><tr><th>ผู้ดำเนินการ</th><th>รายการ</th><th>ประเภท</th><th>เวลา</th></tr></thead><tbody>'+d.logs.map(l=>'<tr><td>'+esc(l.actor_name||"ระบบ")+'</td><td>'+esc(l.action)+'</td><td>'+esc(l.entity_type)+'</td><td>'+date(l.created_at)+'</td></tr>').join("")+'</tbody></table></div>':empty());icons();
}
function pdfModal(id){modal('<div class="row between"><h2>พรีวิว PDF</h2><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><iframe class="pdf-frame" src="/api/files/'+id+'"></iframe><div class="modal-actions"><a class="btn" href="/api/files/'+id+'?download=1">ดาวน์โหลดไฟล์</a></div>',true);}
async function uploadAnnouncementFiles(files){
  for(const file of files){
    const form=new FormData();form.append("file",file);form.append("purpose","announcement_attachment");
    const d=await api("/api/admin/uploads",{method:"POST",body:form});state.uploadFiles.push(d.file);
  }
  renderAnnouncementFileList();
}
function renderAnnouncementFileList(){
  const el=$("#announcementFileList");if(!el)return;
  el.innerHTML=state.uploadFiles.map((f,i)=>'<div class="file-row"><span><i data-lucide="'+(f.mime_type==="application/pdf"?"file-pdf":"paperclip")+'"></i> '+esc(f.file_name)+' <span class="muted">('+Math.max(1,Math.round(f.size_bytes/1024))+' KB)</span></span><span class="row">'+(f.mime_type==="application/pdf"?'<button class="btn secondary small" type="button" data-action="preview-file" data-id="'+f.id+'">พรีวิว</button>':"")+'<button class="btn ghost small" type="button" data-action="remove-ann-file" data-index="'+i+'"><i data-lucide="x"></i></button></span></div>').join("");icons();
}
function previewAnnouncement(){
  const title=$("#announcementForm [name=title]").value,excerpt=$("#announcementForm [name=excerpt]").value,html=state.htmlMode?$("#htmlEditor").value:$("#visualEditor").innerHTML;
  const files=state.uploadFiles;
  modal('<div class="row between"><span class="badge">ตัวอย่างก่อนเผยแพร่</span><button class="icon-btn" data-action="close-modal"><i data-lucide="x"></i></button></div><h2 style="margin-top:12px">'+esc(title||"หัวข้อประกาศ")+'</h2><p>'+esc(excerpt)+'</p><div class="preview-box rich-content" id="announcePreviewContent">'+html+'</div>'+(files.length?'<div class="divider"></div><h3>ไฟล์แนบ</h3>'+files.map(f=>'<div class="file-row"><span>'+esc(f.file_name)+'</span>'+(f.mime_type==="application/pdf"?'<button class="btn secondary small" data-action="preview-file" data-id="'+f.id+'">พรีวิว PDF</button>':"")+'</div>').join(""):""),true);
  sanitizeContent($("#announcePreviewContent"));
}
async function handleSubmit(e){
  const f=e.target;if(!f.matches("form"))return;
  const type=f.id;if(!type)return;
  e.preventDefault();const fd=new FormData(f);
  try{
    if(type==="setupForm"){
      await api("/api/setup",{method:"POST",body:Object.fromEntries(fd.entries())});toast("บันทึกการตั้งค่าเรียบร้อย");location.reload();return;
    }
    if(type==="orderForm"){
      const pid=f.dataset.product,product=state.products.find(p=>p.id===pid)|| (await api("/api/products")).products.find(p=>p.id===pid);
      const fields={};let required=[];try{required=JSON.parse(product.buyer_fields_json||"[]");}catch{}
      required.forEach(x=>fields[x.name]=fd.get(x.name)||"");
      const d=await api("/api/orders",{method:"POST",body:{items:[{product_id:pid,quantity:Number(fd.get("quantity")||1),buyer_fields:fields}],coupon_code:fd.get("coupon_code"),customer_note:fd.get("customer_note")}});
      await showPayment(d.order);toast("สร้างคำสั่งซื้อแล้ว");return;
    }
    if(type==="slipForm"){
      const data=new FormData(f);await api("/api/orders/"+f.dataset.order+"/slip",{method:"POST",body:data});toast("ส่งสลิปเรียบร้อยแล้ว");closeModal();await renderOrders();return;
    }
    if(type==="profileForm"){
      const d=await api("/api/profile",{method:"PUT",body:Object.fromEntries(fd.entries())});state.user=d.user;nav();toast("บันทึกข้อมูลแล้ว");return;
    }
    if(type==="contactForm"){
      await api("/api/contact",{method:"POST",body:Object.fromEntries(fd.entries())});f.reset();toast("ส่งข้อความเรียบร้อยแล้ว");return;
    }
    if(type==="adminOrderForm"){
      await api("/api/admin/orders/"+f.dataset.order+"/status",{method:"POST",body:Object.fromEntries(fd.entries())});toast("อัปเดตสถานะและแจ้งลูกค้าแล้ว");closeModal();await renderAdminOrders();return;
    }
    if(type==="productForm"){
      let imageKey=f.dataset.imageKey||"";
      const img=f.querySelector('[name="image"]').files[0];if(img){const data=new FormData();data.append("file",img);data.append("purpose","product_image");const up=await api("/api/admin/uploads",{method:"POST",body:data});imageKey=up.file.id;}
      let buyer=[];try{buyer=JSON.parse(fd.get("buyer_fields")||"[]");if(!Array.isArray(buyer))throw 0;}catch{toast("รูปแบบข้อมูลที่ลูกค้าต้องกรอกไม่ถูกต้อง","error");return;}
      const p={id:f.dataset.id||undefined,name:fd.get("name"),sku:fd.get("sku"),category_id:fd.get("category_id"),price:fd.get("price"),agent_price:fd.get("agent_price"),cost:fd.get("cost"),product_type:fd.get("product_type"),short_description:fd.get("short_description"),description:fd.get("description"),image_key:imageKey,delivery_notes:fd.get("delivery_notes"),buyer_fields:buyer,active:fd.has("active"),featured:fd.has("featured"),bestseller:fd.has("bestseller")};
      await api("/api/admin/products",{method:"POST",body:p});toast("บันทึกสินค้าแล้ว");closeModal();await renderAdminProducts();return;
    }
    if(type==="categoryForm"){await api("/api/admin/categories",{method:"POST",body:Object.fromEntries(fd.entries())});toast("เพิ่มหมวดหมู่แล้ว");await renderAdminCategories();return;}
    if(type==="memberForm"){await api("/api/admin/members/"+f.dataset.id,{method:"POST",body:Object.fromEntries(fd.entries())});toast("อัปเดตสมาชิกแล้ว");closeModal();await renderAdminMembers();return;}
    if(type==="agentForm"){await api("/api/admin/agents/"+f.dataset.id,{method:"POST",body:Object.fromEntries(fd.entries())});toast("บันทึกข้อมูลตัวแทนแล้ว");closeModal();await renderAdminAgents();return;}
    if(type==="withdrawForm"){await api("/api/admin/withdrawals/"+f.dataset.id,{method:"POST",body:Object.fromEntries(fd.entries())});toast("อัปเดตคำขอถอนเงินแล้ว");closeModal();await renderAdminWithdrawals();return;}
    if(type==="agentApplyForm"){await api("/api/agent/apply",{method:"POST",body:Object.fromEntries(fd.entries())});toast("ส่งคำขอสมัครแล้ว");await renderAgent();return;}
    if(type==="withdrawRequest"){await api("/api/agent/withdrawals",{method:"POST",body:Object.fromEntries(fd.entries())});toast("ส่งคำขอถอนเงินแล้ว");await renderAgent();return;}
    if(type==="promotionForm"){await api("/api/admin/promotions",{method:"POST",body:Object.fromEntries(fd.entries())});toast("สร้างคูปองแล้ว");await renderAdminPromotions();return;}
    if(type==="announcementForm"){
      const html=state.htmlMode?$("#htmlEditor").value:$("#visualEditor").innerHTML;
      const textBox=document.createElement("div");textBox.innerHTML=cleanClientHtml(html);
      await api("/api/admin/announcements",{method:"POST",body:{id:f.dataset.id||undefined,title:fd.get("title"),excerpt:fd.get("excerpt"),content_html:html,content_text:textBox.textContent||"",important:fd.has("important"),homepage_first:fd.has("homepage_first"),status:fd.get("status"),file_ids:state.uploadFiles.map(x=>x.id)}});
      toast("บันทึกประกาศแล้ว");closeModal();await renderAdminAnnouncements();return;
    }
    if(type==="settingsForm"){
      const body={};["store_name","store_tagline","store_email","store_phone","store_contact_url","promptpay_id","promptpay_name","promptpay_type","smtp_email","smtp_admin_recipients","agent_withdraw_minimum","order_payment_minutes","store_notice","terms_of_service","privacy_policy","refund_policy"].forEach(k=>body[k]=fd.get(k));
      body.smtp_enabled=fd.has("smtp_enabled");if(fd.get("smtp_app_password"))body.smtp_app_password=fd.get("smtp_app_password");
      await api("/api/admin/settings",{method:"POST",body});toast("บันทึกการตั้งค่าแล้ว");await renderAdminSettings();return;
    }
    if(type==="replyContactForm"){await api("/api/admin/contact/"+f.dataset.id,{method:"POST",body:Object.fromEntries(fd.entries())});toast("ส่งอีเมลตอบกลับแล้ว");closeModal();await renderAdminContact();return;}
    if(type==="reportForm"){await loadReport(fd.get("from"),fd.get("to"));return;}
  }catch(err){toast(err.message||"เกิดข้อผิดพลาด ไม่สามารถทำรายการได้","error");}
}
document.addEventListener("submit",handleSubmit);
document.addEventListener("click",async e=>{
  const cmd=e.target.closest("[data-cmd]");if(cmd){e.preventDefault();$("#visualEditor")?.focus();document.execCommand(cmd.dataset.cmd,false,null);return;}
  const el=e.target.closest("[data-action]");if(!el)return;
  const a=el.dataset.action,id=el.dataset.id;
  try{
    if(a==="page")return go(el.dataset.page);
    if(a==="close-modal")return closeModal();
    if(a==="product-detail")return productDetail(id);
    if(a==="start-order")return startOrder(id);
    if(a==="open-order")return orderDetail(id);
    if(a==="announcement-detail")return announcementDetail(id);
    if(a==="preview-file")return pdfModal(id);
    if(a==="logout"){await api("/api/auth/logout",{method:"POST"});state.user=null;nav();toast("ออกจากระบบแล้ว");return go("home");}
    if(a==="read-all"){await api("/api/notifications/read-all",{method:"POST"});toast("ทำเครื่องหมายอ่านแล้ว");return renderNotifications();}
    if(a==="category"){const target=el.dataset.id;await go("products");$("#categoryFilter").value=target;filterProducts();return;}
    if(a==="admin-order")return adminOrder(id);
    if(a==="new-product")return productForm();
    if(a==="edit-product"){const p=state.adminProducts.find(x=>x.id===id);return productForm(p||{});}
    if(a==="toggle-category"){await api("/api/admin/categories/"+id,{method:"DELETE"});toast("อัปเดตหมวดหมู่แล้ว");return renderAdminCategories();}
    if(a==="edit-member")return editMember(id,el.dataset.role,el.dataset.status);
    if(a==="edit-agent")return editAgent(id,el.dataset.status,el.dataset.type,el.dataset.commission,el.dataset.min);
    if(a==="withdrawal")return withdrawalDialog(id);
    if(a==="new-announcement")return newAnnouncement();
    if(a==="edit-announcement"){
      const d=await api("/api/announcements/"+id);const files=d.files.map(f=>({id:f.upload_id,file_name:f.file_name,mime_type:f.mime_type,size_bytes:f.size_bytes}));const ann={...d.announcement,files};return newAnnouncement(ann);
    }
    if(a==="delete-announcement"){modal('<h2>ลบประกาศนี้?</h2><p>การลบประกาศจะไม่สามารถกู้คืนได้</p><div class="modal-actions"><button class="btn secondary" data-action="close-modal">ยกเลิก</button><button class="btn danger" data-action="confirm-delete-announcement" data-id="'+id+'">ลบประกาศ</button></div>');return;}
    if(a==="confirm-delete-announcement"){await api("/api/admin/announcements/"+id,{method:"DELETE"});toast("ลบประกาศแล้ว");closeModal();return renderAdminAnnouncements();}
    if(a==="editor-link"){const url=prompt("ใส่ลิงก์ URL");if(url)document.execCommand("createLink",false,url);return;}
    if(a==="editor-clear"){document.execCommand("removeFormat",false,null);return;}
    if(a==="toggle-html"){return toggleHtml();}
    if(a==="preview-announcement")return previewAnnouncement();
    if(a==="remove-ann-file"){state.uploadFiles.splice(Number(el.dataset.index),1);return renderAnnouncementFileList();}
    if(a==="test-email"){const d=await api("/api/admin/email-test",{method:"POST",body:{}});toast(d.ok?"ส่งอีเมลทดสอบแล้ว":"กรุณาตั้งค่า Gmail ให้ครบ","error");return;}
    if(a==="copy-agent"){await navigator.clipboard.writeText($("#agentLink").value);toast("คัดลอกลิงก์แล้ว");return;}
    if(a==="reply-contact")return replyContact(id);
  }catch(err){toast(err.message||"เกิดข้อผิดพลาด ไม่สามารถทำรายการได้","error");}
});
document.addEventListener("change",async e=>{
  if(e.target.id==="announcementFiles"){try{await uploadAnnouncementFiles(Array.from(e.target.files||[]));toast("อัปโหลดไฟล์แนบแล้ว");}catch(err){toast(err.message,"error");}}
  if(e.target.id==="editorBlock"){document.execCommand("formatBlock",false,e.target.value);}
  if(e.target.id==="editorFont"){document.execCommand("fontSize",false,e.target.value);}
});
$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal();});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();});
initialize();
