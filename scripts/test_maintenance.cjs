const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));
const owner={uid:'owner',emailVerified:true},learner={uid:'learner'};
const nodes=new Map();
function el(id){
 if(!nodes.has(id))nodes.set(id,{hidden:true,dataset:{},querySelectorAll(){return [];},focus(){},getAttribute(name){return this[name]||null;},removeAttribute(name){delete this[name];}});
 return nodes.get(id);
}
let stored,reads=0,writes=0,pauses=0,resumes=0,syncs=0,schoolPolicyListener;
const ctx={
 Date,el,document:{hidden:false,body:{children:[]}},window:{cbtSyncNow(){syncs++;}},auth:{currentUser:owner},
 canManageUsers(user=ctx.window.cbtUser){return user?.uid==='owner'&&user.emailVerified===true;},
 firebase:{firestore:{FieldValue:{serverTimestamp:()=>42}}},
 db:{
  collection(name){
   assert.equal(name,'schoolAccess');
   return {doc(id){
    assert.equal(id,'settings');
    return {onSnapshot(fn){schoolPolicyListener=fn;return ()=>{};}};
   }};
  },
  async runTransaction(fn){
   return fn({
    async get(){reads++;return {exists:!!stored,data:()=>stored};},
    set(ref,data,options){writes++;stored=options?.merge?{...stored,...data}:data;}
   });
  }
 },
 refreshScreenTimer(){},pauseQuestionTimer(){pauses++;},pauseExplanationTimer(){},schoolTick(){},accessEpoch:0,
 resumeQuestionTimer(){resumes++;},resumeExplanationTimer(){},startCloudSubscription(){},
 gate:{classList:{contains:name=>name==='ok'}},
 clearRestrictionImage(image){image.removeAttribute('src');},showRestrictionImage(image){image.src='./assets/blocked-login.gif';}
};
vm.createContext(ctx);
vm.runInContext(slice('const SCHOOL_HOLIDAYS=','async function renderSchoolSettings()')+
 slice('  let stopSchoolSubscription=','  function schoolTick')+
 'let schoolAccessUid="learner",classCoverActive=false;const CLASS_COVER_USER={uid:"class-cover"};',ctx);
const api=vm.runInContext('({'+slice('    releaseSchoolClass:async function','    save: async function')+'})',ctx);
const run=code=>vm.runInContext(code,ctx);
ctx.learner=learner;
const setTime=time=>run(`schoolClockEpoch=Date.parse('${time}+09:00');schoolClockMonotonic=performance.now();`);
ctx.performance={now:()=>0};

(async()=>{
 assert.equal(ctx.normalizeSchoolPolicy().maintenance,false);
 assert.equal(ctx.normalizeSchoolPolicy({maintenance:'true'}).maintenance,false);
 assert.equal(ctx.normalizeSchoolPolicy({maintenance:true}).maintenance,true);
 const invalid=ctx.normalizeSchoolPolicy({maintenanceSelected:'true',maintenanceTargets:['learner',false,'learner',42,'other']});
 assert.equal(invalid.maintenanceSelected,false);
 assert.deepEqual(Array.from(invalid.maintenanceTargets),['learner','other']);
 const selected=ctx.normalizeSchoolPolicy({maintenanceSelected:true,maintenanceTargets:['learner','owner']});
 assert.equal(ctx.maintenanceRestricted(learner,selected),true);
 assert.equal(ctx.maintenanceRestricted({uid:'other'},selected),false);
 assert.equal(ctx.maintenanceRestricted(owner,selected),false);
 assert.equal(ctx.maintenanceRestricted(learner,selected,true),false);
 const image=el('schoolGateImage');
 assert.match(source,/<img id="schoolGateImage" hidden alt=/,'the initial gate image has no src');
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),/maintenance\.webp/,'maintenance art is not precached');
 ctx.window.cbtUser=learner;
 for(const [time,policy] of [
  ['2026-10-19T09:00:00',{}],
  ['2026-10-18T09:00:00',{}],
  ['2026-11-03T09:00:00',{}],
  ['2026-10-19T09:00:00',{enabled:false}],
  ['2026-10-19T09:00:00',{exemptDates:[20261019]}],
  ['2026-10-19T09:00:00',{releasedPeriod:202610191}],
  ['2026-10-19T02:00:00',{}]
 ]){
  setTime(time);ctx.policy=policy;
  run('schoolPolicy=normalizeSchoolPolicy({...policy,maintenance:true})');
  assert.equal(ctx.updateSchoolGate(learner),true,time);
  assert.equal(el('schoolGateTitle').textContent,'大型アップデート中です');
  assert.equal(el('schoolGateMessage').textContent,'ごめんなさい！いまアプリを大きく更新しています。終わるまで少しお待ちください。');
  assert.equal(el('schoolGateResume').textContent,'終わると自動で使えるようになります。学習記録は消えません。');
  assert.equal(image.hidden,false);
  assert.equal(image.getAttribute('src'),'./assets/maintenance.webp');
  assert.equal(image.alt,'おじぎをして謝る歯のキャラクター');
  assert.equal(el('schoolLogout').hidden,false);
 }
 assert.equal(pauses,1,'maintaining a visible lock pauses the timer once');
 setTime('2026-10-19T09:00:00');
 run('schoolPolicy=normalizeSchoolPolicy()');
 assert.equal(ctx.updateSchoolGate(learner),true);
 assert.equal(el('schoolGateTitle').textContent,'授業中のため利用を制限しています');
 assert.match(el('schoolGateMessage').textContent,/10:10/);
 assert.match(el('schoolGateResume').textContent,/休み時間/);
 assert.match(el('schoolGateImage').src,/blocked-login\.gif$/);
 run('schoolPolicy.maintenance=true');
 ctx.updateSchoolGate(learner);
 assert.equal(image.getAttribute('src'),'./assets/maintenance.webp','maintenance replaces the class GIF');
 image.onerror();
 assert.equal(image.hidden,true);
 assert.equal(image.getAttribute('src'),null);
 assert.equal(el('schoolGate').hidden,false,'the text stays visible after an image failure');
 ctx.updateSchoolGate(learner);
 assert.equal(image.getAttribute('src'),null,'policy polling does not retry failed artwork');
 run('schoolPolicy.maintenance=false');
 ctx.updateSchoolGate(learner);
 assert.equal(image.hidden,false);
 assert.match(image.src,/blocked-login\.gif$/);
 assert.equal(image.onerror,null);
 run('schoolPolicy.maintenance=true');
 ctx.updateSchoolGate(learner);
 assert.equal(image.hidden,false);
 assert.equal(image.src,'./assets/maintenance.webp');
 assert.equal(ctx.updateSchoolGate(owner),false);
 assert.equal(resumes,1);
 assert.equal(syncs,1);
 run('classCoverActive=true');
 assert.equal(ctx.updateSchoolGate(learner),true);
 assert.equal(el('schoolGateTitle').textContent,'授業中のため利用を制限しています');
 setTime('2026-10-18T09:00:00');
 assert.equal(ctx.updateSchoolGate(learner),false,'blocked, quiet and inactive users keep their existing cover behavior');
 run('classCoverActive=false');
 ctx.window.cbtUser=owner;
 ctx.renderMaintenanceSettings();
 assert.equal(el('maintenanceToggle').disabled,true,'cloud API may be unavailable');
 const syncsBeforePreview=syncs;
 api.previewMaintenance();
 assert.equal(el('schoolGateTitle').textContent,'大型アップデート中です');
 assert.equal(el('schoolLogout').hidden,true);
 run('maintenancePreview=false;updateSchoolGate()');
 assert.equal(syncs,syncsBeforePreview,'preview does not initiate sync');
 assert.equal(writes,0);
 run('maintenancePolicyReady=true;schoolPolicy.maintenance=false');
 let confirmations=0,attempts=0;
 ctx.confirm=message=>{assert.match(message,/管理者以外の全員が使えなくなります/);return ++confirmations>1;};
 ctx.window.cbtCloud={async setMaintenance(){attempts++;throw Error('offline');}};
 await ctx.toggleMaintenance();
 assert.equal(attempts,0,'cancelling confirmation avoids a write');
 await ctx.toggleMaintenance();
 assert.equal(attempts,1);
 assert.equal(el('maintenanceState').textContent,'オフ');
 assert.equal(el('maintenanceToggle').disabled,false);
 assert.match(el('maintenanceStatus').textContent,/保存できませんでした/);

 ctx.watchSchoolPolicy(owner,0);
 const notifyPolicy=(policy,metadata={})=>schoolPolicyListener({exists:true,data:()=>typeof policy==='boolean'?{maintenance:policy}:policy,metadata});
 let finishSave;
 ctx.window.cbtCloud={setMaintenance(enabled){
  assert.equal(enabled,true);
  return new Promise(resolve=>{finishSave=resolve;});
 }};
 const saveBeforeSnapshot=ctx.toggleMaintenance();
 assert.equal(el('maintenanceToggle').disabled,true);
 notifyPolicy(false,{hasPendingWrites:true});
 finishSave({maintenance:true,maintenanceSelected:false,maintenanceTargets:[]});
 await saveBeforeSnapshot;
 assert.equal(el('maintenanceState').textContent,'オン（全員）','committed value appears before the server snapshot');
 assert.equal(el('maintenanceToggle').textContent,'オフにする');
 assert.equal(el('maintenanceToggle').disabled,false);
 assert.equal(el('maintenanceHomeNotice').hidden,false);
 notifyPolicy(false);
 const saveAfterSnapshot=ctx.toggleMaintenance();
 notifyPolicy(true);
 notifyPolicy(false);
 finishSave({maintenance:true,maintenanceSelected:false,maintenanceTargets:[]});
 await saveAfterSnapshot;
 assert.equal(el('maintenanceState').textContent,'オフ','save completion preserves the latest server snapshot');
 assert.equal(el('maintenanceToggle').textContent,'オンにする');
 assert.equal(el('maintenanceToggle').disabled,false);
 assert.equal(el('maintenanceHomeNotice').hidden,true);

 ctx.window.cbtCloud=api;
 ctx.confirm=()=>assert.fail('zero targets must not prompt');
 run('editMaintenanceAudience(true,[])');
 await ctx.toggleMaintenance();
 assert.equal(el('maintenanceStatus').textContent,'出す人を選んでください');
 assert.equal(writes,0);
 run("maintenanceUsers=[{uid:'learner',username:'学習者'},{uid:'a',username:'A'},{uid:'b',username:'B'}];editMaintenanceAudience(true,['learner','a','b','deleted'])");
 notifyPolicy({maintenance:true,maintenanceTargets:['old']});
 assert.equal(el('maintenanceUnsaved').hidden,false,'snapshot preserves the draft');
 assert.match(el('maintenanceTargetCount').textContent,/選択中 4人.*一覧にいないユーザー 1人/);
 ctx.confirm=message=>{assert.match(message,/選んだ4人（学習者、A、B＋ほか1人）が使えなくなります/);return true;};
 await ctx.toggleMaintenance(true);
 assert.equal(stored.maintenance,false);
 assert.equal(stored.maintenanceSelected,true);
 assert.equal(el('maintenanceState').textContent,'オン（4人）');
 assert.equal(el('maintenanceHomeNotice').textContent,'メンテナンス中（選んだ4人は使えません）');
 assert.equal(el('maintenanceUnsaved').hidden,true);

 stored={...stored,enabled:false,exemptDates:[20261020],releasedPeriod:202610192};
 await api.setSchoolPolicy({enabled:true,exemptDates:[20261021],releasedPeriod:0,maintenance:true,maintenanceSelected:false,maintenanceTargets:[]});
 assert.deepEqual(JSON.parse(JSON.stringify(stored)),{enabled:true,exemptDates:[20261021],releasedPeriod:202610192,maintenance:false,maintenanceSelected:true,maintenanceTargets:['learner','a','b','deleted'],updatedBy:'owner',updatedAt:42});
 setTime('2026-10-19T14:41:00');
 await api.releaseSchoolClass();
 assert.equal(stored.maintenanceSelected,true);
 assert.equal(stored.releasedPeriod,202610194);
 const latest={...stored,enabled:false,exemptDates:[20261022]};
 stored=latest;
 await api.setMaintenance(false);
 assert.deepEqual({...stored},{...latest,maintenanceSelected:false});
 await api.setMaintenance(true);
 assert.deepEqual({...stored},{...latest,maintenance:true,maintenanceSelected:false});
 const beforeInvalid=writes;
 for(const args of [['true'],[true,[]],[true,['a','a']],[true,[1]],[true,Array.from({length:201},(_,i)=>String(i))]]){
  await assert.rejects(api.setMaintenance(...args));
 }
 ctx.auth.currentUser=learner;
 await assert.rejects(api.setMaintenance(true));
 assert.equal(writes,beforeInvalid);
 assert.equal(reads,writes);
 ctx.auth.currentUser=owner;stored=undefined;
 await api.setMaintenance(true);
 assert.equal(stored.maintenance,true);
 assert.equal(stored.enabled,true);
 assert.equal(stored.exemptDates.length,0);

 // A competing server snapshot wins over the local transaction response.
 notifyPolicy({enabled:false,maintenanceSelected:true,maintenanceTargets:['learner']});
 run("editMaintenanceAudience(true,['a'])");
 ctx.confirm=()=>true;
 ctx.window.cbtCloud={setMaintenance(){return new Promise(resolve=>{finishSave=resolve;});}};
 const update=ctx.toggleMaintenance(true);
 notifyPolicy({enabled:false,maintenanceSelected:true,maintenanceTargets:['learner','b']});
 finishSave({maintenance:false,maintenanceSelected:true,maintenanceTargets:['a']});
 await update;
 assert.equal(el('maintenanceState').textContent,'オン（2人）');
 assert.equal(ctx.maintenanceRestricted(learner),true);
 assert.equal(ctx.maintenanceRestricted({uid:'a'}),false);
 run('applySchoolSettings({enabled:true,exemptDates:[20261019],releasedPeriod:202610191},schoolPolicySnapshotVersion-1)');
 assert.equal(run('schoolPolicy.enabled'),false);

 setTime('2026-10-19T09:00:00');
 ctx.window.cbtUser=learner;
 notifyPolicy({enabled:false,maintenanceSelected:true,maintenanceTargets:['b']});
 assert.equal(ctx.updateSchoolGate(learner),false);
 notifyPolicy({enabled:false,maintenanceSelected:true,maintenanceTargets:['learner','b']});
 assert.equal(ctx.updateSchoolGate(learner),true);
 notifyPolicy({enabled:false,maintenanceSelected:true,maintenanceTargets:['b']});
 assert.equal(ctx.updateSchoolGate(learner),false);
 console.log('PASS maintenance audiences, gate and preview, selection persistence, and concurrent policy updates');
})().catch(error=>{console.error(error);process.exitCode=1;});
