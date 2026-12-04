/**
 * Smart OT v2. Install in a NEW private Google Sheet bound Apps Script.
 * Run setupPortal() once as owner, then issueAccount() from the editor.
 * Deploy web app as owner; all HTTP operations enforce portal authentication.
 */
const TAB={employees:'OT_Employees_v2',sheets:'OT_Records_v2',signatures:'OT_Signatures_v2'};
const props=()=>PropertiesService.getScriptProperties();
const cache=()=>CacheService.getScriptCache();
const now=()=>new Date().toISOString();
const uuid=()=>Utilities.getUuid().replace(/-/g,'');
const hash=v=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,v,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
const fail=m=>{throw new Error(m);};
const clean=(v,n=120)=>String(v==null?'':v).trim().slice(0,n);
const validId=v=>/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(v);
const accountKey=u=>'account:'+hash(u);
function setupPortal(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss) fail('Open Apps Script from a private Google Sheet');
  const p=props(),old=p.getProperty('OT_DB_ID');
  if(old&&old!==ss.getId()) fail('Database already configured');
  p.setProperty('OT_DB_ID',ss.getId());
  ss.setSpreadsheetTimeZone('Asia/Bangkok');
  Object.values(TAB).forEach(name=>{
    let sh=ss.getSheetByName(name);
    if(!sh){sh=ss.insertSheet(name);sh.appendRow(['Key','Timestamp UTC','Actor','Event JSON']);sh.setFrozenRows(1);}
  });
  if(!p.getProperty('OT_AUTH_SECRET'))p.setProperty('OT_AUTH_SECRET',uuid()+uuid());
  SpreadsheetApp.getUi().alert('ฐานข้อมูลพร้อมแล้ว รัน issueAccount เพื่อสร้างบัญชี HR');
}
function issueAccount(){
  const ui=SpreadsheetApp.getUi();
  if(!props().getProperty('OT_AUTH_SECRET'))fail('Run setupPortal first');
  function ask(label){const a=ui.prompt(label,ui.ButtonSet.OK_CANCEL);if(a.getSelectedButton()!==ui.Button.OK)fail('Cancelled');return a.getResponseText().trim();}
  const user=ask('Username (A-Z, 0-9, . _ -)').toLowerCase();
  const role=ask('Role: hr / supervisor / employee').toLowerCase();
  if(!validId(user)||!['hr','supervisor','employee'].includes(role))fail('Invalid account');
  const dept=role==='supervisor'?ask('ชื่อแผนกตรงกับทะเบียนพนักงาน'):'';
  const empId=role==='employee'?ask('รหัสพนักงาน'):'';
  if(role==='supervisor'&&!dept||role==='employee'&&!validId(empId))fail('Missing account scope');
  if(role==='employee'&&!latest(TAB.employees)[empId])fail('Employee not found');
  const password=uuid()+uuid().slice(0,8),salt=uuid();
  const prior=props().getProperty(accountKey(user));
  if(prior&&ui.alert('บัญชีนี้มีอยู่แล้ว ต้องการเปลี่ยนรหัสและยกเลิก session เดิมหรือไม่?',ui.ButtonSet.YES_NO)!==ui.Button.YES)return;
  props().setProperty(accountKey(user),JSON.stringify({user,role,dept,empId,salt,digest:hash(salt+password+props().getProperty('OT_AUTH_SECRET')),version:uuid(),enabled:true}));
  ui.alert('Username: '+user+'\nPassword: '+password+'\nส่งรหัสเป็นการส่วนตัว ห้ามบันทึกใน GitHub');
}
function disableAccount(){
  const ui=SpreadsheetApp.getUi(),r=ui.prompt('Username to disable',ui.ButtonSet.OK_CANCEL);
  if(r.getSelectedButton()!==ui.Button.OK)return;
  const key=accountKey(r.getResponseText().trim().toLowerCase()),a=JSON.parse(props().getProperty(key)||'null');
  if(a){a.enabled=false;a.version=uuid();props().setProperty(key,JSON.stringify(a));}
}
function table(name){const id=props().getProperty('OT_DB_ID');if(!id)fail('ยังไม่ได้ตั้งค่าฐานข้อมูล');const sh=SpreadsheetApp.openById(id).getSheetByName(name);if(!sh)fail('Missing table');return sh;}
function latest(name){
  const sh=table(name),map=Object.create(null),n=sh.getLastRow();
  if(n>1)sh.getRange(2,1,n-1,4).getValues().forEach(row=>{map[String(row[0])]=JSON.parse(row[3]);});
  return map;
}
function append(name,id,actor,data){
  const json=JSON.stringify(data);
  if(json.length>45000)fail('ข้อมูลรายการใหญ่เกินกำหนด');
  table(name).appendRow([id,now(),actor,json]);SpreadsheetApp.flush();
}
function withLock(fn){const l=LockService.getScriptLock();if(!l.tryLock(15000))fail('ระบบกำลังบันทึก กรุณาลองใหม่');try{return fn();}finally{l.releaseLock();}}
function publicUser(a){return {user:a.user,role:a.role,dept:a.dept,empId:a.empId};}
function login(p){
  const user=clean(p.user,64).toLowerCase(),password=String(p.password||'');
  if(!validId(user)||password.length>128)fail('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  return withLock(()=>{
    const k='attempt:'+hash(user),c=cache(),attempts=Number(c.get(k)||0);
    if(attempts>=8)fail('ลองใหม่ในอีก 15 นาที');
    const a=JSON.parse(props().getProperty(accountKey(user))||'null');
    const digest=hash((a?a.salt:'dummy')+password+props().getProperty('OT_AUTH_SECRET'));
    if(!a||!a.enabled||digest!==a.digest){c.put(k,String(attempts+1),900);fail('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');}
    c.remove(k);const token=uuid()+uuid();
    c.put('session:'+hash(token),JSON.stringify({user,version:a.version}),21600);
    return {token,user:publicUser(a)};
  });
}
function auth(p){
  const token=String(p.token||'');if(!/^[a-f0-9]{64}$/i.test(token))fail('กรุณาเข้าสู่ระบบ');
  const s=JSON.parse(cache().get('session:'+hash(token))||'null');
  const a=s&&JSON.parse(props().getProperty(accountKey(s.user))||'null');
  if(!a||!a.enabled||a.version!==s.version)fail('SESSION_EXPIRED');
  return a;
}
function requireRole(a,...roles){if(!roles.includes(a.role))fail('ไม่มีสิทธิ์ดำเนินการ');}
function dateValid(v){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
function minutes(t){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))fail('เวลาไม่ถูกต้อง');const x=t.split(':').map(Number);return x[0]*60+x[1];}
function hours(start,end){let d=minutes(end)-minutes(start);if(d<=0)fail('เวลาสิ้นสุดต้องมากกว่าเวลาเริ่ม (กะข้ามวันต้องให้ HR แยกใบ)');if(d>12*60)fail('OT เกิน 12 ชั่วโมง กรุณาตรวจสอบ');return Math.round(d/60*100)/100;}
function employees(){return latest(TAB.employees);}
function records(){return latest(TAB.sheets);}
function signatureMap(){return latest(TAB.signatures);}
function visibleEmployee(e){return {id:e.id,name:e.name,dept:e.dept,payType:e.payType,defaultJob:e.defaultJob,active:e.active,version:e.version};}
function scopeSheet(a,s){return a.role==='hr'||a.role==='supervisor'&&s.dept===a.dept||a.role==='employee'&&s.rows.some(r=>r.id===a.empId&&r.doOT);}
function bootstrap(a){
  const em=Object.values(employees()), sig=signatureMap();
  const list=Object.values(records()).filter(s=>scopeSheet(a,s)).map(s=>{
    const rows=(a.role==='employee'?s.rows.filter(r=>r.id===a.empId&&r.doOT):s.rows).map(r=>{
      const k=s.sheetId+':'+r.id+':'+s.contentRevision,z=sig[k];
      return {...r,acknowledgedAt:z?z.at:null};
    });
    return {...s,rows};
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt.localeCompare(a.updatedAt));
  return {user:publicUser(a),employees:em.filter(e=>a.role==='hr'||a.role==='supervisor'&&e.active&&e.dept===a.dept||a.role==='employee'&&e.id===a.empId).map(visibleEmployee),sheets:list};
}
function saveEmployee(a,p){
  requireRole(a,'hr');const x=p.employee||{},id=clean(x.id,64),name=clean(x.name),dept=clean(x.dept),payType=x.payType;
  if(!validId(id)||!name||!dept||!['daily','monthly'].includes(payType))fail('ข้อมูลพนักงานไม่ครบ');
  const prior=employees()[id];
  if(prior&&Number(p.version)!==prior.version)fail('ข้อมูลถูกแก้ไขแล้ว กรุณารีเฟรช');
  const e={id,name,dept,payType,defaultJob:clean(x.defaultJob,200),active:x.active!==false,version:(prior?prior.version:0)+1,updatedBy:a.user,updatedAt:now()};
  append(TAB.employees,id,a.user,e);return {employee:e};
}
function normalizedRows(input,master,prior,a){
  if(!Array.isArray(input)||!input.length||input.length>150)fail('จำนวนพนักงานไม่ถูกต้อง');
  const ids=new Set(),old=new Map((prior?prior.rows:[]).map(r=>[r.id,r]));
  const rows=input.map(r=>{
    const id=clean(r.id,64),e=master[id],prev=old.get(id);
    if(!validId(id)||ids.has(id)||(!e&&!prev))fail('รหัสพนักงานไม่ถูกต้องหรือซ้ำ');
    ids.add(id);
    if((!e||!e.active)&&!prev)fail('พนักงานไม่อยู่ในทะเบียนที่ใช้งาน');
    const src=prev||e,doOT=r.doOT===true;
    const start=clean(r.start,5),end=clean(r.end,5),h=doOT?hours(start,end):0;
    return {id,name:src.name,homeDept:prev?prev.homeDept:e.dept,payType:src.payType,doOT,start,end,hours:h,job:clean(r.job,250),actualVerified:a.role==='hr'&&doOT&&r.actualVerified===true};
  });
  if(!rows.some(r=>r.doOT))fail('เลือกพนักงานทำ OT อย่างน้อยหนึ่งคน');
  return rows;
}
function duplicateCheck(all,s){
  const ids=new Set(s.rows.filter(r=>r.doOT).map(r=>r.id));
  if(Object.values(all).some(x=>x.sheetId!==s.sheetId&&x.status!=='cancelled'&&x.date===s.date&&x.rows.some(r=>r.doOT&&ids.has(r.id))))fail('มีพนักงานทำ OT ซ้ำวันเดียวกัน กรุณาให้ HR ตรวจสอบ');
}
function submit(a,p){
  requireRole(a,'hr','supervisor');const x=p.sheet||{},id=clean(x.sheetId,64),all=records(),prior=all[id];
  if(!/^OT-[a-f0-9-]{36}$/i.test(id))fail('Invalid request ID');
  if(prior){if(prior.createdBy!==a.user)fail('รายการซ้ำ');return {sheet:prior,replayed:true};}
  const date=clean(x.date,10),dept=a.role==='supervisor'?a.dept:clean(x.dept),rate=String(x.otRate);
  if(!dateValid(date)||!dept||!['1x','1.5x','2x','3x'].includes(rate))fail('วันที่ แผนก หรืออัตรา OT ไม่ถูกต้อง');
  const rows=normalizedRows(x.rows,employees(),null,a);
  rows.forEach(r=>r.actualVerified=false);
  const s={sheetId:id,date,dept,otRate:rate,rows,status:'submitted',revision:1,contentRevision:1,createdBy:a.user,submittedAt:now(),updatedBy:a.user,updatedAt:now(),reason:'ส่งใบโอที',attestation:'หัวหน้าผู้ส่งรับรองรายการ'};
  duplicateCheck(all,s);append(TAB.sheets,id,a.user,s);return {sheet:s};
}
function changeSheet(a,p,action){
  requireRole(a,'hr');const id=clean(p.sheetId,64),all=records(),old=all[id],reason=clean(p.reason,300);
  if(!old||old.status==='cancelled'||Number(p.revision)!==old.revision)fail('รายการถูกแก้ไขแล้วหรือไม่พบ กรุณารีเฟรช');
  if(!reason)fail('กรุณาระบุเหตุผล');
  let s={...old,revision:old.revision+1,updatedAt:now(),updatedBy:a.user,reason};
  if(action==='update'){
    const x=p.sheet||{};if(!dateValid(x.date)||!['1x','1.5x','2x','3x'].includes(x.otRate))fail('ข้อมูลไม่ถูกต้อง');
    s={...s,date:x.date,otRate:x.otRate,rows:normalizedRows(x.rows,employees(),old,a),status:'submitted',contentRevision:old.contentRevision+1,approvedAt:null,approvedBy:null};
    duplicateCheck(all,s);
  }else if(action==='approve'){
    if(old.status!=='submitted'||!old.rows.filter(r=>r.doOT).every(r=>r.actualVerified))fail('ต้องตรวจเวลาทำ OT จริงครบก่อนอนุมัติ');
    s.status='approved';s.approvedAt=now();s.approvedBy=a.user;
  }else if(action==='cancel')s.status='cancelled';
  append(TAB.sheets,id,a.user,s);return {sheet:s};
}
function acknowledge(a,p){
  requireRole(a,'employee');const s=records()[clean(p.sheetId,64)];
  if(!s||s.status==='cancelled'||!scopeSheet(a,s)||Number(p.contentRevision)!==s.contentRevision||p.consent!==true)fail('ไม่พบรายการหรือมีการแก้ไข กรุณารีเฟรช');
  const key=s.sheetId+':'+a.empId+':'+s.contentRevision,prior=signatureMap()[key];
  if(prior)return {at:prior.at};
  const z={sheetId:s.sheetId,empId:a.empId,contentRevision:s.contentRevision,actor:a.user,at:now(),consent:'ยืนยันรับทราบรายการ OT ผ่านบัญชีส่วนตัว'};
  append(TAB.signatures,key,a.user,z);return {at:z.at};
}
function route(p){
  if(p.action==='login')return login(p);
  const a=auth(p);
  if(p.action==='logout'){cache().remove('session:'+hash(p.token));return {};}
  if(p.action==='bootstrap')return bootstrap(a);
  if(p.action==='lookup'){requireRole(a,'hr','supervisor');const e=employees()[clean(p.id,64)];if(!e||!e.active)fail('ไม่พบพนักงาน');return {employee:visibleEmployee(e)};}
  if(p.action==='save_employee')return withLock(()=>saveEmployee(a,p));
  if(p.action==='submit')return withLock(()=>submit(a,p));
  if(['update','approve','cancel'].includes(p.action))return withLock(()=>changeSheet(a,p,p.action));
  if(p.action==='acknowledge')return withLock(()=>acknowledge(a,p));
  fail('Unknown action');
}
function response(data){return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);}
function doGet(){return response({ok:true,service:'SmartOT-v2',version:2});}
function doPost(e){
  try{const raw=e&&e.postData&&e.postData.contents;if(!raw||raw.length>250000)fail('Invalid request');const p=JSON.parse(raw);return response({ok:true,...route(p)});}
  catch(err){return response({ok:false,error:clean(err.message,200)});}
}
