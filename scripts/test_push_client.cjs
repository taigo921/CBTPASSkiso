// Daily reminders: manifest, service-worker push display and app wiring (no network).
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),swSource=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./');
for(const icon of manifest.icons)assert.ok(fs.existsSync(path.join(root,icon.src)),icon.src);
assert.match(html,/<link rel="manifest" href="manifest\.webmanifest">/);
assert.match(html,/firebase-messaging-compat\.js/);
assert.match(html,/id="pushBtn"/);
assert.match(html,/window\.cbtPush\?\.statusChanged\?\.\(\);\n\}\n\/\* 夜の通知用/,'route screen reports the status');
assert.match(html,/updateStudyPlan\(qkey\(q\),correct\);\n  window\.cbtPush\?\.statusChanged\?\.\(\);/,'answers report the status');
assert.match(html,/window\.cbtPush\?\.onLogin\?\.\(\);/);
assert.match(html,/window\.cbtPush\?\.beforeLogout\?\.\(\)/);

// pushPlanStatus: done flag and day-off list come from the shared route.
const start=html.indexOf('function pushPlanStatus(){'),end=html.indexOf('window.cbtPushPlanStatus=pushPlanStatus;');
const ctx={plan:null,today:'2026-12-05'};vm.createContext(ctx);
vm.runInContext(`
  function planFor(){return plan;}
  function dateKey(){return today;}
  function addPlanDays(key,days){const d=new Date(key+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
  function isPlanStudyDay(key,p){return !p.unavailable[key];}
  function planAssignmentProgress(a){return {done:a.completed>=a.assigned};}
  ${html.slice(start,end)}`,ctx);
ctx.plan={active:true,unavailable:{'2026-12-06':true},assignments:{'2026-12-05':{assigned:30,completed:12}}};
let status=vm.runInContext('pushPlanStatus()',ctx);
assert.deepEqual(JSON.parse(JSON.stringify(status)),{date:'2026-12-05',active:true,done:false,restDates:['2026-12-06']});
ctx.plan.assignments['2026-12-05'].completed=30;assert.equal(vm.runInContext('pushPlanStatus().done',ctx),true);
ctx.plan.assignments={};assert.equal(vm.runInContext('pushPlanStatus().done',ctx),false,'no set created yet = not finished');
assert.equal(vm.runInContext('pushPlanStatus().restDates.length<=14',ctx),true);

// Service worker shows every push, even an unreadable one (iOS revokes silent pushes).
const listeners={},shown=[],opened=[];
const self={location:{href:'https://example.test/app/sw.js',origin:'https://example.test'},
  registration:{scope:'https://example.test/app/',showNotification:(title,options)=>{shown.push({title,options});return Promise.resolve();}},
  clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url),claim:async()=>{}},
  addEventListener:(type,fn)=>{listeners[type]=fn;},skipWaiting:async()=>{}};
vm.runInNewContext(swSource,{self,caches:{},fetch:async()=>{},Request:class{},URL,console,Promise});
const waits=[];
const push=data=>listeners.push({data,waitUntil:p=>waits.push(p)});
push({json:()=>({data:{title:'toGO',body:'今日のノルマがまだ終わってないよ',url:'https://example.test/app/',tag:'togo-evening'},from:'x'})});
push({json:()=>{throw Error('bad');}});
push(null);
(async()=>{
  await Promise.all(waits);
  assert.equal(shown.length,3);
  assert.equal(shown[0].title,'toGO');assert.equal(shown[0].options.body,'今日のノルマがまだ終わってないよ');assert.equal(shown[0].options.tag,'togo-evening');
  assert.equal(shown[1].options.body,'今日の学習を始めよう');assert.equal(shown[2].title,'toGO');
  const clickWaits=[];
  listeners.notificationclick({notification:{close(){},data:{url:'https://example.test/app/'}},waitUntil:p=>clickWaits.push(p)});
  listeners.notificationclick({notification:{close(){},data:{url:'https://evil.test/'}},waitUntil:p=>clickWaits.push(p)});
  await Promise.all(clickWaits);
  assert.deepEqual(opened,['https://example.test/app/']);
  console.log('PASS push client: manifest, status hooks, plan status, service worker display and safe click');
})().catch(e=>{console.error(e);process.exitCode=1;});
