const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const html=fs.readFileSync('index.html','utf8'),backend=fs.readFileSync('backend/Code.gs','utf8'),sign=fs.readFileSync('sign.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
test('syntax and no embedded production data',()=>{new vm.Script(script);new vm.Script(backend);assert.ok(!html.includes('DEFAULT_HR_PIN'));assert.ok(!fs.existsSync('.github/workflows/index.html'));assert.match(sign,/url=\.\/index\.html/);});
test('frontend accepts an unconfigured portal or a deployed Apps Script web app', () => {
  const context = vm.createContext({URL});
  vm.runInContext(script.slice(0, script.indexOf('async function api(')), context);
  const {defaultEndpoint, endpointOK} = vm.runInContext(
    '({defaultEndpoint: DEFAULT_ENDPOINT, endpointOK})', context
  );
  assert.equal(typeof defaultEndpoint, 'string');
  assert.ok(defaultEndpoint === '' || endpointOK(defaultEndpoint), 'Invalid default Apps Script Web App URL');
  const sample = 'https://script.google.com/macros/s/test-deployment/exec';
  assert.equal(endpointOK(sample), true);
  assert.equal(endpointOK(sample.replace('/exec', '/dev')), false);
  assert.equal(endpointOK(sample.replace('script.google.com', 'example.com')), false);
});
const ui=vm.createContext({});vm.runInContext(script.slice(script.indexOf('function todayBangkok'),script.indexOf('const statusLabel')),ui);
test('Thai date and payroll boundaries',()=>{assert.equal(ui.todayBangkok(new Date('2026-12-03T18:00:00Z')),'2026-12-04');const p=(d,t)=>ui.getPayrollPeriod(d,t).key;assert.equal(p('2026-12-10','daily'),'daily-2026-12-1');assert.equal(p('2026-12-11','daily'),'daily-2026-12-2');assert.equal(p('2026-12-25','daily'),'daily-2026-12-2');assert.equal(p('2026-12-26','daily'),'daily-2027-01-1');assert.equal(p('2026-12-26','monthly'),'monthly-2027-01-M');assert.equal(p('2027-01-25','monthly'),'monthly-2027-01-M');assert.equal(ui.calcHours('17:15','20:15'),3);assert.equal(ui.calcHours('17:15','22:15'),5);assert.equal(ui.calcHours('99:15','22:15'),0);});
function harness(){
 const data=new Map(),properties=new Map([['OT_DB_ID','mock'],['OT_AUTH_SECRET','test-secret']]),cached=new Map();
 const ctx=vm.createContext({Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,v)=>[...crypto.createHash('sha256').update(v).digest()]},PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v)})},CacheService:{getScriptCache:()=>({get:k=>cached.get(k)||null,put:(k,v)=>cached.set(k,v),remove:k=>cached.delete(k)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},SpreadsheetApp:{openById:()=>({getSheetByName:n=>{if(!data.has(n))data.set(n,[['Key','Timestamp','Actor','JSON']]);const rows=data.get(n);return {getLastRow:()=>rows.length,getRange:(r,c,n)=>({getValues:()=>rows.slice(r-1,r-1+n)}),appendRow:r=>rows.push(r)};}}),flush:()=>{}},ContentService:{MimeType:{JSON:'JSON'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}});
 vm.runInContext(backend,ctx);
 const mk=(user,role,dept='',empId='')=>{const salt='salt',password='testing-only',a={user,role,dept,empId,salt,digest:crypto.createHash('sha256').update(salt+password+'test-secret').digest('hex'),version:'v1',enabled:true};properties.set('account:'+crypto.createHash('sha256').update(user).digest('hex'),JSON.stringify(a));return ctx.route({action:'login',user,password}).token;};
 const hr=mk('hr','hr'),a=mk('sup-a','supervisor','A'),b=mk('sup-b','supervisor','B');
 const send=(token,action,p={})=>ctx.route({token,action,...p});
 for(const [id,dept,payType] of [['E1','A','daily'],['E2','B','monthly'],['E3','A','daily']])send(hr,'save_employee',{employee:{id,name:'Test '+id,dept,payType,active:true},version:0});
 const employee=mk('emp1','employee','','E1');
 const sheet=(id='E1',date='2026-12-04')=>({sheetId:'OT-'+crypto.randomUUID(),date,dept:'A',otRate:'1.5x',rows:[{id,doOT:true,start:'17:15',end:'20:15',hours:999,job:'test'}]});
 return {ctx,send,hr,a,b,employee,sheet,data};
}
test('authentication and role-scoped access',()=>{const h=harness();assert.throws(()=>h.ctx.route({action:'bootstrap'}));assert.throws(()=>h.ctx.route({action:'login',user:'hr',password:'wrong'}));assert.equal(h.send(h.a,'bootstrap').employees.length,2);assert.equal(h.send(h.b,'bootstrap').employees.length,1);assert.equal(h.send(h.employee,'bootstrap').employees.length,1);assert.throws(()=>h.send(h.a,'save_employee',{employee:{}}));assert.throws(()=>h.send(h.employee,'lookup',{id:'E2'}));const x=h.send(h.a,'submit',{sheet:h.sheet()}).sheet;assert.equal(h.send(h.b,'bootstrap').sheets.length,0);assert.equal(h.send(h.employee,'bootstrap').sheets[0].rows.length,1);assert.throws(()=>h.send(h.b,'approve',{sheetId:x.sheetId,revision:1,reason:'x'}));assert.throws(()=>h.send(h.employee,'submit',{sheet:h.sheet()}));});
test('server calculates hours, idempotent retries and cross-department duplicate guard',()=>{const h=harness(),d=h.sheet();d.dept='B';const s=h.send(h.a,'submit',{sheet:d}).sheet;assert.equal(s.dept,'A');assert.equal(s.rows[0].hours,3);assert.equal(h.send(h.a,'submit',{sheet:d}).replayed,true);assert.throws(()=>h.send(h.b,'submit',{sheet:h.sheet('E1')}));const dup=h.sheet('E3');dup.rows.push({...dup.rows[0]});assert.throws(()=>h.send(h.a,'submit',{sheet:dup}));const bad=h.sheet('E3');bad.rows[0].end='09:00';assert.throws(()=>h.send(h.a,'submit',{sheet:bad}));assert.equal(h.data.get('OT_Records_v2').length,2);});
test('HR revisions, approval guard, employee acknowledgement and cancellation audit',()=>{const h=harness(),s=h.send(h.a,'submit',{sheet:h.sheet()}).sheet;assert.throws(()=>h.send(h.hr,'approve',{sheetId:s.sheetId,revision:1,reason:'check'}));const ack=h.send(h.employee,'acknowledge',{sheetId:s.sheetId,contentRevision:1,consent:true});assert.ok(ack.at);assert.equal(h.send(h.employee,'acknowledge',{sheetId:s.sheetId,contentRevision:1,consent:true}).at,ack.at);const u=h.send(h.hr,'update',{sheetId:s.sheetId,revision:1,reason:'checked scans',sheet:{...s,rows:s.rows.map(r=>({...r,actualVerified:true}))}}).sheet;assert.equal(u.revision,2);assert.throws(()=>h.send(h.hr,'update',{sheetId:s.sheetId,revision:1,reason:'stale',sheet:s}));assert.equal(h.send(h.employee,'bootstrap').sheets[0].rows[0].acknowledgedAt,null);const approved=h.send(h.hr,'approve',{sheetId:s.sheetId,revision:2,reason:'checked'}).sheet;assert.equal(approved.status,'approved');assert.equal(h.send(h.hr,'cancel',{sheetId:s.sheetId,revision:3,reason:'test'}).sheet.status,'cancelled');assert.equal(h.data.get('OT_Records_v2').length,5);});
test('employee edits use versions and historical pay type is stable',()=>{const h=harness(),s=h.send(h.a,'submit',{sheet:h.sheet()}).sheet,e=h.send(h.hr,'bootstrap').employees.find(x=>x.id==='E1');assert.equal(e.version,1);h.send(h.hr,'save_employee',{employee:{...e,payType:'monthly'},version:e.version});assert.throws(()=>h.send(h.hr,'save_employee',{employee:e,version:1}));assert.equal(h.send(h.hr,'bootstrap').sheets[0].rows[0].payType,'daily');});

test('HR registration submits even when the employee id field shadows form.id', async () => {
  let submit, pending, saved;
  const fields = new Map(Object.entries({id:'UAT01', name:'Sample Employee', dept:'UAT', payType:'daily', active:'on'}));
  const form = {id:{name:'id'}, getAttribute:key => key === 'id' ? 'emp-form' : null};
  const context = vm.createContext({
    document:{addEventListener:(name,handler) => { if (name==='submit') submit=handler; }},
    S:{busy:false,user:{role:'hr'},empEdit:null},
    FormData:class { constructor(target) { assert.equal(target,form); return fields; } },
    run:task => { pending=task(); },
    api:async (action,payload) => { saved={action,payload}; },
    refreshData:async () => {}, notify:() => {}
  });
  const start=script.indexOf("document.addEventListener('submit'");
  const end=script.indexOf("document.addEventListener('input'",start);
  vm.runInContext(script.slice(start,end),context);
  submit({target:form,preventDefault(){}});
  await pending;
  assert.equal(saved?.action,'save_employee');
  assert.equal(saved.payload.employee.id,'UAT01');
  assert.equal(saved.payload.employee.active,true);
  assert.equal(saved.payload.version,0);
});
