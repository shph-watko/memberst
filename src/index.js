import { connect } from "cloudflare:sockets";
import { HTML_SHELL } from "./ui.js";
import { CLIENT_JS } from "./client.js";

const COOKIE = "memberst_session";
const MAX_UPLOAD = 25 * 1024 * 1024;
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const clean = v => String(v ?? "").trim();
const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...extra}});
const fail = (status=400) => json({error:"เกิดข้อผิดพลาด ไม่สามารถทำรายการได้"},status);
const parse = async req => { try { return await req.json(); } catch { return {}; } };
const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const one = async (env,sql,...args) => env.DB.prepare(sql).bind(...args).first();
const many = async (env,sql,...args) => (await env.DB.prepare(sql).bind(...args).all()).results || [];
const run = async (env,sql,...args) => env.DB.prepare(sql).bind(...args).run();
const setting = async (env,key,def="") => (await one(env,"SELECT value FROM store_settings WHERE key=?",key))?.value ?? def;
const putSetting = async (env,key,value,userId=null) => run(env,"INSERT INTO store_settings(key,value,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at",key,String(value),userId,now());
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const hash = async s => b64url(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const publicUser = u => u ? {id:u.id,email:u.email,name:u.name,avatar_url:u.avatar_url,role:u.role,status:u.status,phone:u.phone,created_at:u.created_at} : null;
const roles = u => !!u && ["admin","super_admin"].includes(u.role);
const cookie = (token,age) => COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age;
const getCookie = (req,name) => (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1)||"";
async function currentUser(req,env) {
  const token=getCookie(req,COOKIE); if(!token) return null;
  const s=await one(env,"SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?",await hash(token),now());
  if(!s) return null;
  return await one(env,"SELECT * FROM users WHERE id=? AND status='active'",s.user_id);
}
async function audit(env,user,action,type,entity,meta={}) {
  await run(env,"INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)",uid(),user?.id||null,action,type,entity||null,JSON.stringify(meta),now());
}
async function notify(env,userId,title,message,type="info",target=null) {
  if(userId) await run(env,"INSERT INTO notifications(id,user_id,title,message,type,target_url,created_at) VALUES(?,?,?,?,?,?,?)",uid(),userId,title,message,type,target,now());
}
async function notifyAdmins(env,title,message,target) {
  const admins=await many(env,"SELECT id,email FROM users WHERE role IN ('admin','super_admin') AND status='active'");
  const recipients=new Set(admins.map(a=>a.email).filter(Boolean));
  const configured=(await setting(env,"smtp_admin_recipients","")).split(/[;,\s]+/).map(x=>x.trim()).filter(x=>x.includes("@"));
  configured.forEach(x=>recipients.add(x));
  for(const a of admins)await notify(env,a.id,title,message,"admin",target);
  for(const email of recipients)sendEmail(env,email,title,"<p>"+escapeHtml(message)+"</p>").catch(()=>{});
}
function tlv(tag,value){const s=String(value);return tag+String(s.length).padStart(2,"0")+s;}
function crc16(s){let crc=65535;for(let i=0;i<s.length;i++){crc^=s.charCodeAt(i)<<8;for(let j=0;j<8;j++)crc=(crc&32768)?((crc<<1)^0x1021):(crc<<1);crc&=65535;}return crc.toString(16).toUpperCase().padStart(4,"0");}
function promptpay(number,type,amount) {
  const raw=String(number||"").replace(/\D/g,"");if(!raw)return "";
  let idType=type==="national_id"?"02":"01",target=raw;
  if(idType==="01"&&raw.length===10&&raw.startsWith("0"))target="0066"+raw.slice(1);
  const account=tlv("29",tlv("00","A000000677010111")+tlv(idType,target));
  let payload=tlv("00","01")+tlv("01","12")+account+tlv("53","764")+tlv("54",Number(amount).toFixed(2))+tlv("58","TH")+"6304";
  return payload+crc16(payload);
}
let jwks=null,jwksExpiry=0;
async function googleClaims(token,clientId) {
  const parts=String(token||"").split(".");if(parts.length!==3)throw new Error("token");
  const header=JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
  const claims=JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
  if(header.alg!=="RS256"||!header.kid)throw new Error("alg");
  if(!["accounts.google.com","https://accounts.google.com"].includes(claims.iss)||claims.aud!==clientId||!claims.sub||!claims.email||claims.email_verified!==true||claims.exp<Date.now()/1000)throw new Error("claims");
  if(!jwks||Date.now()>jwksExpiry){
    const r=await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if(!r.ok)throw new Error("keys");jwks=await r.json();
    const age=Number((r.headers.get("cache-control")||"").match(/max-age=(\d+)/)?.[1]||3600);
    jwksExpiry=Date.now()+Math.min(age,21600)*1000;
  }
  const keyData=jwks.keys.find(k=>k.kid===header.kid);if(!keyData)throw new Error("kid");
  const key=await crypto.subtle.importKey("jwk",keyData,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const ok=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,fromB64url(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
  if(!ok)throw new Error("signature");return claims;
}
function safeName(v){return String(v||"file").replace(/[\\/\r\n\0]/g,"_").replace(/[^\p{L}\p{N}._ -]/gu,"_").slice(0,120)||"file";}
function cleanHtml(v){
  let s=String(v||"").slice(0,500000);
  s=s.replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|video|audio|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,"");
  s=s.replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|video|audio|svg|math)[^>]*\/?\s*>/gi,"");
  s=s.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"");
  s=s.replace(/\s+(href|src)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,(all,attr,value)=>{
    const url=value.replace(/^["']|["']$/g,"").trim();
    if(/^(javascript|vbscript|data):/i.test(url))return "";
    if(attr.toLowerCase()==="src" && !(/^(https?:|\/|\.\/|\.\.\/)/i.test(url)))return "";
    return " "+attr+"="+value;
  });
  s=s.replace(/data:text\/html/gi,"");
  return s;
}
function disposition(name,inline){const n=safeName(name);return (inline?"inline":"attachment")+"; filename=\""+n.replace(/[";]/g,"_")+"\"; filename*=UTF-8''"+encodeURIComponent(n);}
function b64(bytes){let bin="";for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(bin);}
function b64Text(s){return b64(new TextEncoder().encode(s));}
async function encrypt(env,value){
  if(!env.APP_ENCRYPTION_KEY)throw new Error("encryption");
  const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.APP_ENCRYPTION_KEY));
  const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const out=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(value));
  return "v1."+b64url(iv)+"."+b64url(out);
}
async function decrypt(env,value){
  if(!env.APP_ENCRYPTION_KEY||!value)return "";
  const p=value.split("."),raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.APP_ENCRYPTION_KEY));
  const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
  const out=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64url(p[1])},key,fromB64url(p[2]));
  return new TextDecoder().decode(out);
}
async function smtpSend(env,to,subject,html) {
  const enabled=await setting(env,"smtp_enabled","false"),email=await setting(env,"smtp_email",""),pw=await setting(env,"smtp_password_encrypted","");
  if(enabled!=="true"||!email||!pw||!env.APP_ENCRYPTION_KEY)return false;
  const password=await decrypt(env,pw),socket=connect({hostname:"smtp.gmail.com",port:465},{secureTransport:"on"});
  const reader=socket.readable.getReader(),writer=socket.writable.getWriter(),decoder=new TextDecoder();let buffer="";
  async function response(expected){
    let lines=[],code=0;
    while(true){
      while(buffer.includes("\n")){
        const pos=buffer.indexOf("\n"),line=buffer.slice(0,pos).replace(/\r$/,"");buffer=buffer.slice(pos+1);
        if(!line)continue;lines.push(line);const m=line.match(/^(\d{3})([ -])/);
        if(m){code=Number(m[1]);if(m[2]===" "){if(expected.indexOf(code)===-1)throw new Error("smtp");return lines.join("\n");}}
      }
      const part=await reader.read();if(part.done)throw new Error("smtp");buffer+=decoder.decode(part.value);
    }
  }
  async function command(cmd,expected){if(cmd)await writer.write(new TextEncoder().encode(cmd+"\r\n"));return response(expected);}
  try{
    await response([220]);await command("EHLO memberst.local",[250]);await command("AUTH LOGIN",[334]);
    await command(btoa(email),[334]);await command(btoa(password),[235]);
    await command("MAIL FROM:<"+email+">",[250]);await command("RCPT TO:<"+to+">",[250,251]);await command("DATA",[354]);
    const boundary="memberst_"+uid().replace(/-/g,"");
    const msg=["From: ormorstore <"+email+">","To: <"+to+">","Subject: =?UTF-8?B?"+b64Text(subject)+"?=","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"","--"+boundary,'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: base64","","","--"+boundary,'Content-Type: text/html; charset="UTF-8"',"Content-Transfer-Encoding: base64","",b64Text(html),"--"+boundary+"--","."].join("\r\n");
    await writer.write(new TextEncoder().encode(msg+"\r\n"));await response([250]);await command("QUIT",[221]);return true;
  }finally{try{reader.releaseLock();writer.releaseLock();await socket.close();}catch{}}
}
async function emailStatus(env,order,user){
  const labels={pending:"กรุณาชำระเงิน",review:"กำลังตรวจสอบการชำระเงิน",paid:"ชำระเงินเรียบร้อยแล้ว",rejected:"ไม่สามารถยืนยันการชำระเงินได้",cancelled:"คำสั่งซื้อถูกยกเลิก",refunded:"ดำเนินการคืนเงินแล้ว"};
  const work={waiting:"รอร้านค้าดำเนินการ",processing:"กำลังดำเนินการให้คุณ",need_info:"กรุณาติดต่อร้านค้าเพื่อให้ข้อมูลเพิ่มเติม",game_done:"เติมเกมเสร็จแล้ว",email_done:"ดึงอีเมลแล้ว",delivered:"ส่งมอบสินค้าเรียบร้อยแล้ว",completed:"คำสั่งซื้อเสร็จสมบูรณ์",failed:"ไม่สามารถดำเนินการได้",cancelled:"คำสั่งซื้อถูกยกเลิก"};
  const message=(labels[order.payment_status]||"")+ " • "+(work[order.fulfillment_status]||"");
  await notify(env,user.id,"อัปเดตคำสั่งซื้อ "+order.order_code,message,"order","/?page=orders");
  await smtpSend(env,user.email,"อัปเดตคำสั่งซื้อ "+order.order_code,"<h2>อัปเดตคำสั่งซื้อ ormorstore</h2><p>หมายเลข "+escapeHtml(order.order_code)+"</p><p>"+escapeHtml(message)+"</p>");
}
async function upload(env,user,file,purpose){
  if(!file||typeof file.arrayBuffer!=="function"||file.size<=0||file.size>MAX_UPLOAD)throw new Error("file");
  const name=safeName(file.name),mime=clean(file.type)||"application/octet-stream",key=purpose+"/"+user.id+"/"+uid()+"-"+name;
  await env.FILES.put(key,file.stream(),{httpMetadata:{contentType:mime,cacheControl:"private, no-store"},customMetadata:{owner:user.id,purpose}});
  const fileId=uid();
  await run(env,"INSERT INTO uploads(id,owner_id,object_key,file_name,mime_type,size_bytes,purpose,created_at) VALUES(?,?,?,?,?,?,?,?)",fileId,user.id,key,name,mime,file.size,purpose,now());
  return {id:fileId,file_name:name,mime_type:mime,size_bytes:file.size,object_key:key};
}
async function fileResponse(req,env,user,fileId){
  const f=await one(env,"SELECT * FROM uploads WHERE id=?",fileId);if(!f)return fail(404);
  const admin=roles(user),product=f.purpose==="product_image";
  const announcement=await one(env,"SELECT a.status FROM announcement_files af JOIN announcements a ON a.id=af.announcement_id WHERE af.upload_id=? OR af.object_key=? LIMIT 1",fileId,f.object_key);
  const order=await one(env,"SELECT user_id FROM orders WHERE slip_key=?",f.object_key);
  const owner=user&&(user.id===f.owner_id||user.id===order?.user_id);
  if(!(admin||product||announcement?.status==="published"||owner))return fail(403);
  const obj=await env.FILES.get(f.object_key);if(!obj)return fail(404);
  const inline=new URL(req.url).searchParams.get("download")!=="1"&&(f.mime_type==="application/pdf"||f.mime_type.startsWith("image/"));
  const headers=new Headers();obj.writeHttpMetadata(headers);headers.set("content-type",f.mime_type);headers.set("content-disposition",disposition(f.file_name,inline));headers.set("x-content-type-options","nosniff");headers.set("cache-control","private, no-store");
  return new Response(obj.body,{headers});
}
async function createOrder(req,env,user,ctx){
  const b=await parse(req),items=Array.isArray(b.items)?b.items:[];
  if(!items.length||items.length>20||!(await setting(env,"promptpay_id","")))return fail(400);
  const agent=user.role==="agent"?await one(env,"SELECT status FROM agent_profiles WHERE user_id=?",user.id):null;
  let subtotal=0,lines=[];
  for(const item of items){
    const p=await one(env,"SELECT * FROM products WHERE id=? AND active=1 AND stock_status='available'",clean(item.product_id));
    const qty=Math.max(1,Math.min(10,Number(item.quantity)||1));if(!p)return fail(400);
    const price=agent?.status==="active"&&p.agent_price!==null?p.agent_price:p.price;
    const fields={};let required=[];try{required=JSON.parse(p.buyer_fields_json||"[]");}catch{}
    const provided=item.buyer_fields||{};
    for(const f of required){const v=clean(provided[f.name]);if(f.required&&!v)return fail(400);if(v)fields[f.name]=v.slice(0,250);}
    subtotal+=price*qty;lines.push({p,qty,price,total:price*qty,fields});
  }
  let discount=0,promo=null;const code=clean(b.coupon_code).toUpperCase();
  if(code){
    promo=await one(env,"SELECT * FROM promotions WHERE code=? COLLATE NOCASE AND active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)",code,now(),now());
    if(!promo||subtotal<promo.min_amount||(promo.usage_limit&&promo.used_count>=promo.usage_limit))return fail(400);
    const used=await one(env,"SELECT COUNT(*) AS n FROM coupon_uses WHERE promotion_id=? AND user_id=?",promo.id,user.id);
    if(used.n>=promo.per_user_limit)return fail(400);
    discount=promo.discount_type==="percent"?Math.round(subtotal*promo.discount_value/100):Math.round(promo.discount_value);
    if(promo.max_discount)discount=Math.min(discount,promo.max_discount);discount=Math.min(discount,subtotal);
  }
  const total=subtotal-discount,minutes=Math.max(5,Math.min(1440,Number(await setting(env,"order_payment_minutes","30"))||30));
  const orderId=uid(),orderCode="OM"+new Date().toISOString().slice(2,10).replace(/-/g,"")+Math.random().toString(36).slice(2,7).toUpperCase(),deadline=new Date(Date.now()+minutes*60000).toISOString();
  const referral=await one(env,"SELECT agent_user_id FROM agent_referrals WHERE referred_user_id=? LIMIT 1",user.id);
  const stmts=[env.DB.prepare("INSERT INTO orders(id,order_code,user_id,agent_user_id,subtotal,discount,total,promotion_id,payment_deadline,customer_note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(orderId,orderCode,user.id,referral?.agent_user_id||null,subtotal,discount,total,promo?.id||null,deadline,clean(b.customer_note).slice(0,500),now(),now())];
  for(const x of lines)stmts.push(env.DB.prepare("INSERT INTO order_items(id,order_id,product_id,product_name,product_type,quantity,unit_price,line_total,buyer_fields_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(uid(),orderId,x.p.id,x.p.name,x.p.product_type,x.qty,x.price,x.total,JSON.stringify(x.fields),now()));
  stmts.push(env.DB.prepare("INSERT INTO order_events(id,order_id,actor_user_id,event_type,note,created_at) VALUES(?,?,?,?,?,?)").bind(uid(),orderId,user.id,"created","สร้างคำสั่งซื้อ",now()));
  if(promo)stmts.push(env.DB.prepare("INSERT INTO coupon_uses(id,promotion_id,user_id,order_id,created_at) VALUES(?,?,?,?,?)").bind(uid(),promo.id,user.id,orderId,now()),env.DB.prepare("UPDATE promotions SET used_count=used_count+1 WHERE id=?").bind(promo.id));
  await env.DB.batch(stmts);
  const qr=promptpay(await setting(env,"promptpay_id",""),await setting(env,"promptpay_type","phone"),total);
  await notify(env,user.id,"ได้รับคำสั่งซื้อแล้ว","คำสั่งซื้อ "+orderCode+" กรุณาชำระเงินและแนบสลิป","order","/?page=orders");
  ctx.waitUntil(smtpSend(env,user.email,"ได้รับคำสั่งซื้อ "+orderCode,"<h2>ได้รับคำสั่งซื้อแล้ว</h2><p>หมายเลข "+orderCode+"</p><p>ยอดชำระ "+total.toLocaleString("th-TH")+" บาท</p><p>กรุณาชำระเงินและอัปโหลดสลิปในหน้าคำสั่งซื้อ</p>"));
  ctx.waitUntil(notifyAdmins(env,"มีคำสั่งซื้อใหม่","มีคำสั่งซื้อ "+orderCode+" ยอด "+total+" บาท","/?page=admin-orders"));
  return json({order:{id:orderId,order_code:orderCode,total:total,subtotal:subtotal,discount:discount,payment_deadline:deadline,promptpay_payload:qr,promptpay_name:await setting(env,"promptpay_name","")}},201);
}
async function changeOrder(env,actor,orderId,b,ctx){
  const o=await one(env,"SELECT * FROM orders WHERE id=?",orderId);if(!o)return fail(404);
  const pay=b.payment_status??o.payment_status,ful=b.fulfillment_status??o.fulfillment_status;
  if(!["pending","review","paid","rejected","cancelled","refunded"].includes(pay)||!["waiting","processing","need_info","game_done","email_done","delivered","completed","failed","cancelled"].includes(ful))return fail(400);
  const paidAt=pay==="paid"?(o.paid_at||now()):o.paid_at,done=["game_done","email_done","delivered","completed"].includes(ful)?(o.completed_at||now()):o.completed_at,note=clean(b.note).slice(0,1000);
  await run(env,"UPDATE orders SET payment_status=?,fulfillment_status=?,admin_note=CASE WHEN ?='' THEN admin_note ELSE ? END,assigned_admin=COALESCE(assigned_admin,?),paid_at=?,completed_at=?,updated_at=? WHERE id=?",pay,ful,note,note,actor.id,paidAt,done,now(),orderId);
  await run(env,"INSERT INTO order_events(id,order_id,actor_user_id,event_type,note,created_at) VALUES(?,?,?,?,?,?)",uid(),orderId,actor.id,"status_updated",note||("payment:"+pay+"; fulfillment:"+ful),now());
  if(o.payment_status!=="paid"&&pay==="paid"&&o.agent_user_id){
    const a=await one(env,"SELECT commission_type,commission_value FROM agent_profiles WHERE user_id=? AND status='active'",o.agent_user_id);
    if(a&&Number(a.commission_value)>0){
      const value=a.commission_type==="percent"?Math.round(o.total*a.commission_value/100):Math.round(a.commission_value);
      await run(env,"INSERT OR IGNORE INTO agent_earnings(id,agent_user_id,order_id,amount,status,created_at) VALUES(?,?,?,?,?,?)",uid(),o.agent_user_id,orderId,value,"available",now());
      await notify(env,o.agent_user_id,"มีรายได้จากคำแนะนำ","ได้รับรายได้จากคำสั่งซื้อ "+o.order_code,"agent","/?page=agent");
    }
  }
  const updated=await one(env,"SELECT * FROM orders WHERE id=?",orderId),customer=await one(env,"SELECT * FROM users WHERE id=?",o.user_id);
  if(customer)ctx.waitUntil(emailStatus(env,updated,customer));
  await audit(env,actor,"update_order_status","order",orderId,{payment_status:pay,fulfillment_status:ful});
  return json({order:updated});
}

async function api(req,env,ctx){
  const url=new URL(req.url),path=url.pathname,method=req.method,user=await currentUser(req,env);
  if(method==="GET"&&path==="/api/config")return json({ready:(await setting(env,"setup_completed","false"))==="true",google_client_id:await setting(env,"google_client_id",""),store_name:await setting(env,"store_name","ormorstore"),tagline:await setting(env,"store_tagline",""),store_phone:await setting(env,"store_phone",""),contact_url:await setting(env,"store_contact_url",""),user:publicUser(user)});
  if(method==="POST"&&path==="/api/setup"){
    if((await setting(env,"setup_completed","false"))==="true"||!env.APP_SETUP_TOKEN)return fail(403);
    const b=await parse(req),email=clean(b.owner_email).toLowerCase(),client=clean(b.google_client_id),pp=clean(b.promptpay_id);
    if(clean(b.setup_token)!==env.APP_SETUP_TOKEN||!email.includes("@")||!client.endsWith(".apps.googleusercontent.com")||!pp)return fail(403);
    await putSetting(env,"owner_email",email);await putSetting(env,"google_client_id",client);await putSetting(env,"promptpay_id",pp);await putSetting(env,"promptpay_type",b.promptpay_type==="national_id"?"national_id":"phone");await putSetting(env,"promptpay_name",clean(b.promptpay_name));await putSetting(env,"setup_completed","true");
    return json({ok:true});
  }
  if(method==="POST"&&path==="/api/auth/google"){
    if((await setting(env,"setup_completed","false"))!=="true")return fail(403);
    const b=await parse(req);
    try{
      const c=await googleClaims(b.credential,await setting(env,"google_client_id","")),email=c.email.toLowerCase(),owner=email===String(await setting(env,"owner_email","")).toLowerCase();
      const existing=await one(env,"SELECT * FROM users WHERE google_sub=?",c.sub),userId=existing?.id||uid(),name=clean(c.name||email.split("@")[0]).slice(0,100),role=owner?"super_admin":(existing?.role||"member");
      if(existing)await run(env,"UPDATE users SET email=?,name=?,avatar_url=?,role=?,last_login_at=?,updated_at=? WHERE id=?",email,name,c.picture||null,role,now(),now(),userId);
      else{
        await run(env,"INSERT INTO users(id,google_sub,email,name,avatar_url,role,status,created_at,updated_at,last_login_at) VALUES(?,?,?,?,?,?,'active',?,?,?)",userId,c.sub,email,name,c.picture||null,role,now(),now(),now());
        await run(env,"INSERT OR IGNORE INTO member_points(user_id,points_total) VALUES(?,0)",userId);
        const ref=clean(b.ref).toUpperCase(),agent=ref?await one(env,"SELECT user_id FROM agent_profiles WHERE agent_code=? AND status='active'",ref):null;
        if(agent&&agent.user_id!==userId)await run(env,"INSERT OR IGNORE INTO agent_referrals(id,agent_user_id,referred_user_id,created_at) VALUES(?,?,?,?)",uid(),agent.user_id,userId,now());
        ctx.waitUntil(notifyAdmins(env,"สมาชิกใหม่",name+" สมัครสมาชิกแล้ว","/?page=admin-members"));
      }
      const token=b64url(crypto.getRandomValues(new Uint8Array(32))),expiry=new Date(Date.now()+30*86400000).toISOString();
      await run(env,"INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)",await hash(token),userId,expiry,now());
      return json({user:publicUser(await one(env,"SELECT * FROM users WHERE id=?",userId))},200,{"set-cookie":cookie(token,30*86400)});
    }catch{return fail(401);}
  }
  if(method==="POST"&&path==="/api/auth/logout"){
    const token=getCookie(req,COOKIE);if(token)await run(env,"DELETE FROM sessions WHERE token_hash=?",await hash(token));
    return json({ok:true},200,{"set-cookie":cookie("",0)});
  }
  if(method==="GET"&&path==="/api/me")return json({user:publicUser(user)});
  if(!path.startsWith("/api/"))return fail(404);
  if(method==="GET"&&path==="/api/categories")return json({categories:await many(env,"SELECT id,name,slug,description,image_key,sort_order FROM categories WHERE active=1 ORDER BY sort_order,name")});
  if(method==="GET"&&path==="/api/products"){
    let rows=await many(env,"SELECT p.id,p.sku,p.category_id,p.name,p.short_description,p.description,p.image_key,p.price,p.agent_price,p.product_type,p.stock_status,p.buyer_fields_json,p.delivery_notes,p.featured,p.bestseller,c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND p.stock_status!='paused' ORDER BY p.featured DESC,p.bestseller DESC,p.created_at DESC");
    const cat=url.searchParams.get("category"),q=clean(url.searchParams.get("q"));
    if(cat)rows=rows.filter(x=>x.category_id===cat||x.category_name===cat);
    if(q)rows=rows.filter(x=>(x.name+" "+(x.short_description||"")).toLowerCase().includes(q.toLowerCase()));
    const a=user?.role==="agent"?await one(env,"SELECT status FROM agent_profiles WHERE user_id=?",user.id):null;
    return json({products:rows.map(p=>({...p,price:a?.status==="active"&&p.agent_price!==null?p.agent_price:p.price}))});
  }
  if(method==="GET"&&path==="/api/announcements"){
    const rows=roles(user)?await many(env,"SELECT * FROM announcements ORDER BY homepage_first DESC,important DESC,created_at DESC"):await many(env,"SELECT id,title,excerpt,content_text,important,homepage_first,status,published_at,created_at FROM announcements WHERE status='published' ORDER BY homepage_first DESC,important DESC,published_at DESC LIMIT 30");
    return json({announcements:rows});
  }
  if(method==="GET"&&path.startsWith("/api/announcements/")){
    const a=await one(env,"SELECT * FROM announcements WHERE id=?",path.split("/").pop());if(!a||(a.status!=="published"&&!roles(user)))return fail(404);
    const files=await many(env,"SELECT f.id,f.file_name,f.mime_type,f.size_bytes,u.id AS upload_id FROM announcement_files f LEFT JOIN uploads u ON u.id=f.upload_id WHERE f.announcement_id=? ORDER BY f.created_at",a.id);
    return json({announcement:a,files});
  }
  if(method==="GET"&&path==="/api/promotions")return json({promotions:await many(env,"SELECT code,title,discount_type,discount_value,min_amount,max_discount,starts_at,ends_at FROM promotions WHERE active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)",now(),now())});
  if(method==="POST"&&path==="/api/contact"){
    const b=await parse(req);if(!clean(b.name)||!clean(b.email)||!clean(b.subject)||!clean(b.message))return fail(400);
    await run(env,"INSERT INTO contact_messages(id,user_id,name,email,subject,message,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",uid(),user?.id||null,clean(b.name).slice(0,120),clean(b.email).slice(0,160),clean(b.subject).slice(0,200),clean(b.message).slice(0,5000),now(),now());
    ctx.waitUntil(notifyAdmins(env,"มีข้อความติดต่อใหม่",clean(b.subject),"/?page=admin-contact"));return json({ok:true},201);
  }
  if(method==="GET"&&path.startsWith("/api/files/"))return fileResponse(req,env,user,path.split("/").pop());
  if(!user)return fail(401);
  if(method==="PUT"&&path==="/api/profile"){
    const b=await parse(req),name=clean(b.name).slice(0,100);if(!name)return fail(400);
    await run(env,"UPDATE users SET name=?,phone=?,updated_at=? WHERE id=?",name,clean(b.phone).slice(0,30),now(),user.id);
    return json({user:publicUser(await one(env,"SELECT * FROM users WHERE id=?",user.id))});
  }
  if(method==="GET"&&path==="/api/orders")return json({orders:await many(env,"SELECT id,order_code,total,payment_status,fulfillment_status,created_at,updated_at FROM orders WHERE user_id=? ORDER BY created_at DESC",user.id)});
  if(method==="POST"&&path==="/api/orders")return createOrder(req,env,user,ctx);
  if(method==="GET"&&path.startsWith("/api/orders/")){
    const oid=path.split("/").pop(),o=await one(env,"SELECT * FROM orders WHERE id=?",oid);if(!o||(o.user_id!==user.id&&!roles(user)))return fail(404);
    if(roles(user)){
      const customer=await one(env,"SELECT name AS customer_name,email AS customer_email FROM users WHERE id=?",o.user_id);
      Object.assign(o,customer||{});
    } else {
      delete o.slip_key;
      delete o.assigned_admin;
      delete o.agent_user_id;
    }
    const slip=o.slip_key?await one(env,"SELECT id FROM uploads WHERE object_key=?",o.slip_key):null;
    o.slip_file_id=slip?.id||null;
    const items=await many(env,"SELECT * FROM order_items WHERE order_id=?",oid),events=await many(env,"SELECT e.*,u.name AS actor_name FROM order_events e LEFT JOIN users u ON u.id=e.actor_user_id WHERE e.order_id=? ORDER BY e.created_at",oid);
    return json({order:o,items,events,qr:o.payment_status==="pending"?promptpay(await setting(env,"promptpay_id",""),await setting(env,"promptpay_type","phone"),o.total):""});
  }
  if(method==="POST"&&path.match(/^\/api\/orders\/[^/]+\/slip$/)){
    const oid=path.split("/")[3],o=await one(env,"SELECT * FROM orders WHERE id=?",oid);if(!o||o.user_id!==user.id||!["pending","rejected"].includes(o.payment_status))return fail(400);
    const form=await req.formData(),file=form.get("file");if(!file||!String(file.type).startsWith("image/"))return fail(400);
    const saved=await upload(env,user,file,"slips");await run(env,"UPDATE orders SET slip_key=?,slip_file_name=?,payment_status='review',updated_at=? WHERE id=?",saved.object_key,saved.file_name,now(),oid);
    await run(env,"INSERT INTO order_events(id,order_id,actor_user_id,event_type,note,created_at) VALUES(?,?,?,?,?,?)",uid(),oid,user.id,"slip_uploaded","ลูกค้าอัปโหลดสลิปแล้ว",now());
    ctx.waitUntil(notifyAdmins(env,"มีสลิปรอตรวจสอบ","คำสั่งซื้อ "+o.order_code+" ส่งสลิปแล้ว","/?page=admin-payments"));
    ctx.waitUntil(smtpSend(env,user.email,"ได้รับหลักฐานการชำระเงินแล้ว","<p>ได้รับสลิปสำหรับคำสั่งซื้อ "+escapeHtml(o.order_code)+" แล้ว กรุณารอการตรวจสอบ</p>"));
    return json({ok:true});
  }
  if(method==="GET"&&path==="/api/notifications"){
    const rows=await many(env,"SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100",user.id);return json({notifications:rows,unread:rows.filter(x=>!x.read_at).length});
  }
  if(method==="POST"&&path==="/api/notifications/read-all"){await run(env,"UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL",now(),user.id);return json({ok:true});}
  if(method==="POST"&&path.match(/^\/api\/notifications\/[^/]+\/read$/)){await run(env,"UPDATE notifications SET read_at=? WHERE id=? AND user_id=?",now(),path.split("/")[3],user.id);return json({ok:true});}
  if(method==="GET"&&path==="/api/agent/dashboard"){
    const profile=await one(env,"SELECT * FROM agent_profiles WHERE user_id=?",user.id);if(!profile)return json({profile:null,earnings:[],withdrawals:[]});
    const earnings=await many(env,"SELECT e.*,o.order_code FROM agent_earnings e JOIN orders o ON o.id=e.order_id WHERE e.agent_user_id=? ORDER BY e.created_at DESC",user.id),withdrawals=await many(env,"SELECT * FROM withdrawals WHERE agent_user_id=? ORDER BY created_at DESC",user.id);
    const customers=await one(env,"SELECT COUNT(*) AS n FROM agent_referrals WHERE agent_user_id=?",user.id),sales=await one(env,"SELECT COALESCE(SUM(o.total),0) AS total,COUNT(*) AS count FROM orders o JOIN agent_referrals r ON r.referred_user_id=o.user_id WHERE r.agent_user_id=? AND o.payment_status='paid'",user.id);
    const alloc=await one(env,"SELECT COALESCE(SUM(a.amount),0) AS n FROM withdrawal_earning_allocations a JOIN withdrawals w ON w.id=a.withdrawal_id WHERE w.agent_user_id=? AND w.status!='rejected'",user.id);
    const earned=earnings.filter(e=>["available","approved","paid"].includes(e.status)).reduce((a,e)=>a+e.amount,0);
    const available=Math.max(0,earned-(alloc?.n||0));
    return json({profile,earnings,withdrawals,customers:customers.n,sales,available});
  }
  if(method==="POST"&&path==="/api/agent/apply"){
    const b=await parse(req);if(await one(env,"SELECT user_id FROM agent_profiles WHERE user_id=?",user.id))return fail(400);
    const code=("AG"+user.id.replace(/-/g,"").slice(0,8)).toUpperCase();
    await run(env,"INSERT INTO agent_profiles(user_id,agent_code,status,reason,bank_name,bank_account_name,bank_account_no,commission_type,commission_value,minimum_withdrawal,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",user.id,code,"pending",clean(b.reason),clean(b.bank_name),clean(b.bank_account_name),clean(b.bank_account_no),"percent",0,Math.max(1,Number(await setting(env,"agent_withdraw_minimum","100"))||100),now());
    ctx.waitUntil(notifyAdmins(env,"มีคำขอสมัครตัวแทนใหม่",user.name+" ส่งคำขอสมัครตัวแทน","/?page=admin-agents"));return json({ok:true},201);
  }
  if(method==="POST"&&path==="/api/agent/withdrawals"){
    const b=await parse(req),amount=Math.floor(Number(b.amount)),profile=await one(env,"SELECT * FROM agent_profiles WHERE user_id=? AND status='active'",user.id);
    if(!profile||!Number.isFinite(amount)||amount<profile.minimum_withdrawal)return fail(400);
    const bank={bank_name:clean(b.bank_name||profile.bank_name),account_name:clean(b.account_name||profile.bank_account_name),account_no:clean(b.account_no||profile.bank_account_no)};
    if(!bank.account_no||!bank.account_name)return fail(400);
    const eligible=await many(env,"SELECT e.id,e.amount,COALESCE((SELECT SUM(a.amount) FROM withdrawal_earning_allocations a JOIN withdrawals w ON w.id=a.withdrawal_id WHERE a.earning_id=e.id AND w.status!='rejected'),0) AS allocated FROM agent_earnings e WHERE e.agent_user_id=? AND e.status IN ('available','approved','paid') ORDER BY e.created_at,e.id",user.id);
    let remaining=amount;
    const allocations=[];
    for(const e of eligible){const free=Math.max(0,e.amount-e.allocated);if(free<=0)continue;const take=Math.min(free,remaining);allocations.push({earning_id:e.id,amount:take});remaining-=take;if(remaining===0)break;}
    if(remaining>0)return fail(400);
    const wid=uid(),stamp=now();
    const statements=[env.DB.prepare("INSERT INTO withdrawals(id,agent_user_id,amount,status,bank_info_json,created_at,updated_at) VALUES(?,?,?,'pending',?,?,?)").bind(wid,user.id,amount,JSON.stringify(bank),stamp,stamp)];
    for(const item of allocations)statements.push(env.DB.prepare("INSERT INTO withdrawal_earning_allocations(id,withdrawal_id,earning_id,amount,created_at) VALUES(?,?,?,?,?)").bind(uid(),wid,item.earning_id,item.amount,stamp));
    await env.DB.batch(statements);
    ctx.waitUntil(notifyAdmins(env,"มีคำขอถอนเงินตัวแทน",user.name+" ขอถอนเงิน "+amount+" บาท","/?page=admin-withdrawals"));return json({ok:true},201);
  }
  if(path.startsWith("/api/admin/")&&!roles(user))return fail(403);
  if(method==="GET"&&path==="/api/admin/metrics"){
    const [todayOrders,todaySales,monthSales,members,agents,slips,work,top]=await Promise.all([
      one(env,"SELECT COUNT(*) AS n FROM orders WHERE date(created_at)=date('now')"),
      one(env,"SELECT COALESCE(SUM(total),0) AS n FROM orders WHERE payment_status='paid' AND date(paid_at)=date('now')"),
      one(env,"SELECT COALESCE(SUM(total),0) AS n FROM orders WHERE payment_status='paid' AND strftime('%Y-%m',paid_at)=strftime('%Y-%m','now')"),
      one(env,"SELECT COUNT(*) AS n FROM users"),one(env,"SELECT COUNT(*) AS n FROM agent_profiles WHERE status='active'"),
      one(env,"SELECT COUNT(*) AS n FROM orders WHERE payment_status='review'"),
      one(env,"SELECT COUNT(*) AS n FROM orders WHERE payment_status='paid' AND fulfillment_status IN ('waiting','processing','need_info')"),
      many(env,"SELECT product_name,SUM(quantity) AS qty,SUM(line_total) AS sales FROM order_items GROUP BY product_name ORDER BY qty DESC LIMIT 5")
    ]);
    return json({today_orders:todayOrders.n,today_sales:todaySales.n,month_sales:monthSales.n,members:members.n,agents:agents.n,pending_slips:slips.n,waiting_fulfillment:work.n,top_products:top});
  }
  if(method==="GET"&&path==="/api/admin/orders"){
    const s=clean(url.searchParams.get("status"));let rows=await many(env,"SELECT o.*,u.name AS customer_name,u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 300");
    if(s)rows=rows.filter(x=>x.payment_status===s||x.fulfillment_status===s);return json({orders:rows});
  }
  if(method==="POST"&&path.match(/^\/api\/admin\/orders\/[^/]+\/status$/))return changeOrder(env,user,path.split("/")[4],await parse(req),ctx);
  if(method==="GET"&&path==="/api/admin/members"){
    const q=clean(url.searchParams.get("q"));const rows=q?await many(env,"SELECT id,email,name,role,status,phone,created_at FROM users WHERE email LIKE ? OR name LIKE ? ORDER BY created_at DESC LIMIT 300","%"+q+"%","%"+q+"%"):await many(env,"SELECT id,email,name,role,status,phone,created_at FROM users ORDER BY created_at DESC LIMIT 300");return json({members:rows});
  }
  if(method==="POST"&&path.match(/^\/api\/admin\/members\/[^/]+$/)){
    const mid=path.split("/").pop(),b=await parse(req);
    const role=["member","agent","admin","super_admin"].includes(b.role)?b.role:null,status=["active","suspended"].includes(b.status)?b.status:null;
    if(role!==null&&user.role!=="super_admin")return fail(403);
    if(mid===user.id&&status==="suspended")return fail(400);
    if(mid===user.id&&role!==null&&role!=="super_admin")return fail(400);
    const target=await one(env,"SELECT role FROM users WHERE id=?",mid);
    if(!target)return fail(404);
    if(target.role==="super_admin"&&user.role!=="super_admin")return fail(403);
    await run(env,"UPDATE users SET role=COALESCE(?,role),status=COALESCE(?,status),updated_at=? WHERE id=?",role,status,now(),mid);
    await audit(env,user,"update_member","user",mid,{role,status});return json({ok:true});
  }
  if(method==="GET"&&path==="/api/admin/products")return json({products:await many(env,"SELECT * FROM products ORDER BY created_at DESC")});
  if(method==="POST"&&path==="/api/admin/products"){
    const b=await parse(req),pid=clean(b.id)||uid();if(!clean(b.name)||Number(b.price)<0)return fail(400);
    const exists=await one(env,"SELECT id FROM products WHERE id=?",pid),vals=[clean(b.sku)||("SKU-"+pid.slice(0,8)),clean(b.category_id)||null,clean(b.name),clean(b.short_description),clean(b.description),clean(b.image_key),Math.round(Number(b.price)||0),b.agent_price===""||b.agent_price===null?null:Math.round(Number(b.agent_price)||0),b.cost===""||b.cost===null?null:Math.round(Number(b.cost)||0),["app","game","font","digital","other"].includes(b.product_type)?b.product_type:"digital",["available","out_of_stock","paused"].includes(b.stock_status)?b.stock_status:"available",JSON.stringify(Array.isArray(b.buyer_fields)?b.buyer_fields:[]),clean(b.delivery_notes),b.active===false?0:1,b.featured?1:0,b.bestseller?1:0];
    if(exists)await run(env,"UPDATE products SET sku=?,category_id=?,name=?,short_description=?,description=?,image_key=?,price=?,agent_price=?,cost=?,product_type=?,stock_status=?,buyer_fields_json=?,delivery_notes=?,active=?,featured=?,bestseller=?,updated_at=? WHERE id=?",...vals,now(),pid);
    else await run(env,"INSERT INTO products(id,sku,category_id,name,short_description,description,image_key,price,agent_price,cost,product_type,stock_status,buyer_fields_json,delivery_notes,active,featured,bestseller,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",pid,...vals,now(),now());
    await audit(env,user,exists?"update_product":"create_product","product",pid);return json({ok:true,id:pid});
  }
  if(method==="DELETE"&&path.match(/^\/api\/admin\/products\/[^/]+$/)){await run(env,"UPDATE products SET active=0,updated_at=? WHERE id=?",now(),path.split("/").pop());return json({ok:true});}
  if(method==="GET"&&path==="/api/admin/categories")return json({categories:await many(env,"SELECT * FROM categories ORDER BY sort_order,name")});
  if(method==="POST"&&path==="/api/admin/categories"){
    const b=await parse(req),cid=clean(b.id)||uid(),slug=clean(b.slug)||("category-"+cid.slice(0,8));
    if(!clean(b.name))return fail(400);const exists=await one(env,"SELECT id FROM categories WHERE id=?",cid);
    if(exists)await run(env,"UPDATE categories SET name=?,slug=?,description=?,sort_order=?,active=?,image_key=? WHERE id=?",clean(b.name),slug,clean(b.description),Number(b.sort_order)||0,b.active===false?0:1,clean(b.image_key),cid);
    else await run(env,"INSERT INTO categories(id,name,slug,description,sort_order,active,image_key) VALUES(?,?,?,?,?,?,?)",cid,clean(b.name),slug,clean(b.description),Number(b.sort_order)||0,b.active===false?0:1,clean(b.image_key));
    return json({ok:true,id:cid});
  }
  if(method==="DELETE"&&path.match(/^\/api\/admin\/categories\/[^/]+$/)){await run(env,"UPDATE categories SET active=0 WHERE id=?",path.split("/").pop());return json({ok:true});}
  if(method==="GET"&&path==="/api/admin/agents")return json({agents:await many(env,"SELECT a.*,u.name,u.email,u.phone FROM agent_profiles a JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC")});
  if(method==="POST"&&path.match(/^\/api\/admin\/agents\/[^/]+$/)){
    const aid=path.split("/").pop(),b=await parse(req);if(!["pending","active","rejected","suspended"].includes(b.status))return fail(400);
    await run(env,"UPDATE agent_profiles SET status=?,commission_type=?,commission_value=?,minimum_withdrawal=?,approved_by=?,approved_at=? WHERE user_id=?",b.status,["fixed","percent"].includes(b.commission_type)?b.commission_type:"percent",Math.max(0,Number(b.commission_value)||0),Math.max(0,Number(b.minimum_withdrawal)||100),user.id,b.status==="active"?now():null,aid);
    if(b.status==="active")await run(env,"UPDATE users SET role='agent',updated_at=? WHERE id=?",now(),aid);
    if(["rejected","suspended"].includes(b.status))await run(env,"UPDATE users SET role='member',updated_at=? WHERE id=? AND role='agent'",now(),aid);
    await notify(env,aid,"อัปเดตสถานะตัวแทน","สถานะตัวแทนของคุณ: "+b.status,"agent");return json({ok:true});
  }
  if(method==="GET"&&path==="/api/admin/withdrawals")return json({withdrawals:await many(env,"SELECT w.*,u.name,u.email FROM withdrawals w JOIN users u ON u.id=w.agent_user_id ORDER BY w.created_at DESC")});
  if(method==="POST"&&path.match(/^\/api\/admin\/withdrawals\/[^/]+$/)){
    const wid=path.split("/").pop(),b=await parse(req),w=await one(env,"SELECT * FROM withdrawals WHERE id=?",wid);
    if(!w||!["approved","rejected","paid"].includes(b.status)||["paid","rejected"].includes(w.status))return fail(400);
    await run(env,"UPDATE withdrawals SET status=?,admin_note=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=?",b.status,clean(b.note),user.id,now(),now(),wid);
    if(b.status==="paid")await run(env,"UPDATE agent_earnings SET status='paid' WHERE id IN (SELECT e.id FROM agent_earnings e LEFT JOIN withdrawal_earning_allocations a ON a.earning_id=e.id LEFT JOIN withdrawals w ON w.id=a.withdrawal_id AND w.status='paid' WHERE e.agent_user_id=? GROUP BY e.id,e.amount HAVING COALESCE(SUM(CASE WHEN w.status='paid' THEN a.amount ELSE 0 END),0)>=e.amount)",w.agent_user_id);
    await notify(env,w.agent_user_id,"อัปเดตคำขอถอนเงิน","คำขอถอนเงิน "+w.amount+" บาท: "+b.status,"agent","/?page=agent");await audit(env,user,"update_withdrawal","withdrawal",wid,{status:b.status});return json({ok:true});
  }
  if(method==="GET"&&path==="/api/admin/announcements")return json({announcements:await many(env,"SELECT * FROM announcements ORDER BY homepage_first DESC,created_at DESC")});
  if(method==="POST"&&path==="/api/admin/uploads"){
    const form=await req.formData(),file=form.get("file"),purpose=clean(form.get("purpose"))==="product_image"?"product_image":"announcement_attachment";
    try{const saved=await upload(env,user,file,purpose);return json({file:saved},201);}catch{return fail(400);}
  }
  if(method==="POST"&&path==="/api/admin/announcements"){
    const b=await parse(req),aid=clean(b.id)||uid(),title=clean(b.title),status=["draft","published","archived"].includes(b.status)?b.status:"draft";if(!title)return fail(400);
    if(b.homepage_first)await run(env,"UPDATE announcements SET homepage_first=0 WHERE homepage_first=1");
    const html=cleanHtml(b.content_html),exists=await one(env,"SELECT id FROM announcements WHERE id=?",aid);
    if(exists)await run(env,"UPDATE announcements SET title=?,excerpt=?,content_html=?,content_text=?,important=?,homepage_first=?,status=?,published_at=?,updated_at=? WHERE id=?",title,clean(b.excerpt),html,clean(b.content_text),b.important?1:0,b.homepage_first?1:0,status,status==="published"?(b.published_at||now()):null,now(),aid);
    else await run(env,"INSERT INTO announcements(id,title,excerpt,content_html,content_text,important,homepage_first,status,published_at,author_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",aid,title,clean(b.excerpt),html,clean(b.content_text),b.important?1:0,b.homepage_first?1:0,status,status==="published"?(b.published_at||now()):null,user.id,now(),now());
    await run(env,"DELETE FROM announcement_files WHERE announcement_id=?",aid);
    for(const fid of (Array.isArray(b.file_ids)?b.file_ids:[])){const f=await one(env,"SELECT * FROM uploads WHERE id=? AND owner_id=?",fid,user.id);if(f)await run(env,"INSERT INTO announcement_files(id,announcement_id,upload_id,object_key,file_name,mime_type,size_bytes,created_at) VALUES(?,?,?,?,?,?,?,?)",uid(),aid,f.id,f.object_key,f.file_name,f.mime_type,f.size_bytes,now());}
    await audit(env,user,exists?"update_announcement":"create_announcement","announcement",aid,{status,important:!!b.important,homepage_first:!!b.homepage_first});return json({ok:true,id:aid});
  }
  if(method==="DELETE"&&path.match(/^\/api\/admin\/announcements\/[^/]+$/)){await run(env,"DELETE FROM announcements WHERE id=?",path.split("/").pop());return json({ok:true});}
  if(method==="GET"&&path==="/api/admin/settings"){
    if(user.role!=="super_admin")return fail(403);
    const keys=["store_name","store_tagline","store_email","store_phone","store_contact_url","promptpay_id","promptpay_type","promptpay_name","smtp_email","smtp_enabled","smtp_admin_recipients","agent_withdraw_minimum","order_payment_minutes","member_points_enabled","member_points_rate","store_notice","privacy_policy","terms_of_service","refund_policy","owner_email"];
    const out={};for(const k of keys)out[k]=await setting(env,k,"");out.smtp_password_set=!!(await setting(env,"smtp_password_encrypted",""));out.google_client_id_set=!!(await setting(env,"google_client_id",""));return json({settings:out});
  }
  if(method==="POST"&&path==="/api/admin/settings"){
    if(user.role!=="super_admin")return fail(403);
    const b=await parse(req),keys=["store_name","store_tagline","store_email","store_phone","store_contact_url","promptpay_id","promptpay_type","promptpay_name","smtp_email","smtp_enabled","smtp_admin_recipients","agent_withdraw_minimum","order_payment_minutes","member_points_enabled","member_points_rate","store_notice","privacy_policy","terms_of_service","refund_policy"];
    for(const k of keys)if(Object.hasOwn(b,k))await putSetting(env,k,typeof b[k]==="boolean"?String(b[k]):clean(b[k]),user.id);
    if(b.smtp_app_password)await putSetting(env,"smtp_password_encrypted",await encrypt(env,String(b.smtp_app_password).replace(/\s/g,"")),user.id);
    await audit(env,user,"update_settings","settings","store");return json({ok:true});
  }
  if(method==="POST"&&path==="/api/admin/email-test"){
    const to=clean((await parse(req)).to)||user.email;try{return json({ok:await smtpSend(env,to,"ทดสอบอีเมล ormorstore","<p>ระบบอีเมลของ ormorstore พร้อมใช้งานแล้ว</p>")});}catch{return fail(400);}
  }
  if(method==="GET"&&path==="/api/admin/contact")return json({messages:await many(env,"SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200")});
  if(method==="POST"&&path.match(/^\/api\/admin\/contact\/[^/]+$/)){
    const mid=path.split("/").pop(),b=await parse(req),m=await one(env,"SELECT * FROM contact_messages WHERE id=?",mid);if(!m)return fail(404);
    await run(env,"UPDATE contact_messages SET status='replied',admin_reply=?,updated_at=? WHERE id=?",clean(b.reply),now(),mid);
    if(clean(b.reply))ctx.waitUntil(smtpSend(env,m.email,"ตอบกลับจาก ormorstore","<p>"+escapeHtml(b.reply)+"</p>"));return json({ok:true});
  }
  if(method==="GET"&&path==="/api/admin/promotions")return json({promotions:await many(env,"SELECT * FROM promotions ORDER BY created_at DESC")});
  if(method==="POST"&&path==="/api/admin/promotions"){
    const b=await parse(req),pid=clean(b.id)||uid(),code=clean(b.code).toUpperCase();if(!code||!clean(b.title)||!["fixed","percent"].includes(b.discount_type)||Number(b.discount_value)<0)return fail(400);
    const exists=await one(env,"SELECT id FROM promotions WHERE id=?",pid),v=[code,clean(b.title),b.discount_type,Number(b.discount_value),Math.max(0,Number(b.min_amount)||0),b.max_discount?Number(b.max_discount):null,b.usage_limit?Number(b.usage_limit):null,Math.max(1,Number(b.per_user_limit)||1),JSON.stringify(Array.isArray(b.product_ids)?b.product_ids:[]),b.starts_at||null,b.ends_at||null,b.active===false?0:1];
    if(exists)await run(env,"UPDATE promotions SET code=?,title=?,discount_type=?,discount_value=?,min_amount=?,max_discount=?,usage_limit=?,per_user_limit=?,product_ids_json=?,starts_at=?,ends_at=?,active=? WHERE id=?",...v,pid);
    else await run(env,"INSERT INTO promotions(id,code,title,discount_type,discount_value,min_amount,max_discount,usage_limit,per_user_limit,product_ids_json,starts_at,ends_at,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",pid,...v);
    return json({ok:true,id:pid});
  }
  if(method==="GET"&&path==="/api/admin/reports"){
    const from=url.searchParams.get("from")||"2000-01-01",to=url.searchParams.get("to")||"2999-12-31";
    const totals=await one(env,"SELECT COUNT(*) AS orders,COALESCE(SUM(CASE WHEN payment_status='paid' THEN total ELSE 0 END),0) AS paid_sales,COALESCE(SUM(CASE WHEN payment_status='refunded' THEN total ELSE 0 END),0) AS refunded FROM orders WHERE date(created_at)>=date(?) AND date(created_at)<=date(?)",from,to);
    const byProduct=await many(env,"SELECT product_name,SUM(quantity) AS quantity,SUM(line_total) AS sales FROM order_items i JOIN orders o ON o.id=i.order_id WHERE date(o.created_at)>=date(?) AND date(o.created_at)<=date(?) AND o.payment_status='paid' GROUP BY product_name ORDER BY sales DESC",from,to);
    const agents=await many(env,"SELECT u.name,COALESCE(SUM(e.amount),0) AS earnings FROM agent_earnings e JOIN users u ON u.id=e.agent_user_id WHERE date(e.created_at)>=date(?) AND date(e.created_at)<=date(?) GROUP BY e.agent_user_id ORDER BY earnings DESC",from,to);
    return json({totals,by_product:byProduct,agents});
  }
  if(method==="GET"&&path==="/api/admin/audit")return json({logs:await many(env,"SELECT a.*,u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 200")});
  return fail(404);
}
export default {
  async fetch(request,env,ctx){
    try{
      const url=new URL(request.url);
      if(url.pathname==="/app.js")return new Response(CLIENT_JS,{headers:{"content-type":"text/javascript; charset=utf-8","cache-control":"public,max-age=60"}});
      if(url.pathname.startsWith("/api/"))return await api(request,env,ctx);
      if(url.pathname==="/health")return json({ok:true});
      const user=await currentUser(request,env);
      const html=HTML_SHELL.replace("__BOOT__",JSON.stringify({user:publicUser(user),brand:await setting(env,"store_name","ormorstore")}).replace(/</g,"\\u003c"));
      return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"strict-origin-when-cross-origin"}});
    }catch{
      if(new URL(request.url).pathname.startsWith("/api/"))return fail(500);
      return new Response("เกิดข้อผิดพลาด ไม่สามารถทำรายการได้",{status:500,headers:{"content-type":"text/plain; charset=utf-8"}});
    }
  }
};
