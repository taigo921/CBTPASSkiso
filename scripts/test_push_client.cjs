// Daily reminders: manifest, service-worker push display and app wiring (no network).
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),swSource=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./');
const pages=fs.readFileSync(path.join(root,'.github/workflows/pages.yml'),'utf8');
const archiveLine=pages.match(/git archive HEAD (.+?) \|/);
assert.ok(archiveLine,'Missing Pages archive command');
const archive=archiveLine[1].trim().split(/\s+/);
const site=new URL('https://taigo921.github.io/CBTPASSkiso/');
const markup=html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi,'$1</script>');
function checkSiteFile(url){
  assert.ok(url.origin===site.origin&&url.pathname.startsWith(site.pathname),`Outside Pages site: ${url.href}`);
  const file=decodeURIComponent(url.pathname.slice(site.pathname.length)).replace(/\/$/,'')||'index.html';
  assert.ok(fs.existsSync(path.join(root,file)),`Missing site file: ${file}`);
  assert.ok(archive.some(entry=>file===entry||file.startsWith(entry.replace(/\/$/,'')+'/')),`Missing from Pages archive: ${file}`);
}
for(const entry of ['index.html','sw.js','data','guide','assets']){
  assert.ok(archive.includes(entry),`Missing from Pages archive: ${entry}`);
  assert.ok(fs.existsSync(path.join(root,entry)),`Missing site file: ${entry}`);
}
for(const {src} of manifest.icons){
  assert.ok(typeof src==='string'&&src.trim(),'Manifest icon requires a src');
  checkSiteFile(new URL(src,site));
}
const refs=[];
for(const [tag] of markup.matchAll(/<[a-z][^<>]*>/gi)){
  for(const [, , ref] of tag.matchAll(/\s(?:href|src)\s*=\s*(["'])(.*?)\1/gi))refs.push(ref);
}
for(const ref of refs){
  if(!ref||ref.startsWith('#'))continue;
  const url=new URL(ref,site);
  if(url.origin===site.origin)checkSiteFile(url);
}
assert.match(html,/<link rel="manifest" href="manifest\.webmanifest">/);
assert.match(html,/firebase-messaging-compat\.js/);
assert.match(html,/id="pushBtn"/);
assert.match(html,/window\.cbtPush\?\.statusChanged\?\.\(\);\n\}\n\/\* 夜の通知用/,'route screen reports the status');
assert.match(html,/updateStudyPlan\(qkey\(q\),correct\);\n  window\.cbtPush\?\.statusChanged\?\.\(\);/,'answers report the status');
assert.match(html,/window\.cbtPush\?\.onLogin\?\.\(\);/);
assert.match(html,/window\.cbtPush\?\.beforeLogout\?\.\(\)/);

// First-run suggestion: shown once after login, again 3 days after "あとで", never once enabled/denied.
const promptStart=html.indexOf('const PUSH_PROMPT_KEY'),promptEnd=html.indexOf('window.cbtPush = {');
assert.ok(promptStart>0&&promptEnd>promptStart);
const promptCode=html.slice(promptStart,promptEnd);
const modal={shown:false,classList:{add(){modal.shown=true;},remove(){modal.shown=false;}}};
const nodes={pushPromptModal:modal,pushPromptText:{textContent:''},pushPromptYes:{textContent:''},pushPromptLater:{textContent:'',hidden:false}};
const store={},toasts=[],enabled=[];
const pctx={PUSH_VAPID_KEY:'key',auth:{currentUser:{uid:'u'}},apple:false,standalone:true,permission:'default',enabledHere:false,now:1_000_000,
  document:{getElementById:id=>nodes[id],querySelector:()=>null},
  localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}},
  toast:m=>toasts.push(m)};
pctx.Date={now:()=>pctx.now};
vm.createContext(pctx);
vm.runInContext(`
  function pushIsAppleMobile(){return apple;}
  function pushStandalone(){return standalone;}
  function pushBrowserReady(){return true;}
  function pushEnabledHere(){return enabledHere;}
  var Notification={get permission(){return permission;}};
  function enablePush(){enabledCalls.push(1);}
  ${promptCode}`,Object.assign(pctx,{enabledCalls:enabled}));
const run=()=>vm.runInContext('maybePromptPush()',pctx);
run();assert.equal(modal.shown,true,'first login shows the suggestion');
nodes.pushPromptLater.onclick();assert.equal(modal.shown,false);assert.equal(toasts.length,1);
pctx.now+=3*24*3600*1000-1;run();assert.equal(modal.shown,false,'not again within 3 days');
pctx.now+=2;run();assert.equal(modal.shown,true,'again after 3 days');
nodes.pushPromptYes.onclick();assert.equal(enabled.length,1,'"オンにする" asks for permission from the tap');
pctx.now+=4*24*3600*1000;pctx.enabledHere=true;pctx.permission='granted';run();assert.equal(modal.shown,false,'never once enabled');
pctx.enabledHere=false;pctx.permission='denied';run();assert.equal(modal.shown,false,'never once denied');
// Safari (not on the home screen): one install hint only.
for(const k of Object.keys(store))delete store[k];
pctx.apple=true;pctx.standalone=false;pctx.permission='default';run();
assert.equal(modal.shown,true);assert.match(nodes.pushPromptText.textContent,/ホーム画面に追加/);assert.equal(nodes.pushPromptLater.hidden,true);
nodes.pushPromptYes.onclick();run();assert.equal(modal.shown,false,'install hint only once');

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
const appShell=vm.runInNewContext(swSource+'\nAPP_SHELL',{self,caches:{},fetch:async()=>{},Request:class{},URL,console,Promise});
for(const ref of appShell)checkSiteFile(new URL(ref,site));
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
