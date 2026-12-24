const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};
let control=null,locks=[],signOuts=0,remembered=[];
const ctx={console,Object,Error,Promise,
  db:{collection:name=>({doc:()=>({get:async()=>({exists:name==='accessControl'?!!control:false,data:()=>control}),onSnapshot(fn){ctx.fire=fn;return()=>{};}})})},
  refreshSchoolClock:async()=>{},canManageUsers:()=>false,activityIsInactive:()=>false,window:{cbtCloud:{fetchSchoolPolicy:async()=>({})}},
  lockAccess:(m,b)=>locks.push([m,b]),auth:{signOut:async()=>{signOuts++;}},rememberBlockedLoginNotice:v=>remembered.push(v),
  clearAccessSubscription:()=>{},accessEpoch:1,inactivityLockedUid:null,recentlyUnblocked:()=>false};
vm.createContext(ctx);
vm.runInContext('var schoolPolicy,schoolPolicySnapshotVersion=0;'+slice('  async function requireAccess(user){','  function lockInactive(')+slice('  function watchAccess(user,epoch){','  function watchMaterialAccess('),ctx);
(async()=>{
  control={blocked:true};await assert.rejects(ctx.requireAccess({uid:'u'}),e=>e.code==='access-blocked');
  control={blocked:true,quiet:true};await assert.rejects(ctx.requireAccess({uid:'u'}),e=>e.code==='access-unavailable','quiet block looks like a generic access error');
  control={blocked:false};await ctx.requireAccess({uid:'u'});
  ctx.watchAccess({uid:'u'},1);
  ctx.fire({exists:true,metadata:{},data:()=>({blocked:true,quiet:true})});
  assert.equal(locks.length,1);assert.equal(locks[0][1],false,'no blocked overlay');assert.ok(!locks[0][0].includes('停止'),'message does not mention a stop');assert.deepEqual(remembered,[false]);assert.equal(signOuts,0);
  ctx.fire({exists:true,metadata:{},data:()=>({blocked:true})});
  assert.equal(locks[1][1],true);assert.ok(locks[1][0].includes('停止'));assert.equal(signOuts,1);
  // ログイン時の処理は access-blocked 以外を通信エラーと同じ文言で表示する
  const login=slice('    try{accessState=await requireAccess(user);}catch(error){','    if(epoch!==accessEpoch||auth.currentUser?.uid!==user.uid)return;\n    schoolAccessUid=user.uid');
  assert.match(login,/error\.code==='access-blocked'\?'管理者によりアクセスが停止されています。管理者に連絡してください。':'アクセス権を確認できません。インターネット接続を確認し、もう一度ログインしてください。'/);
  console.log('PASS quiet block: same messages as a connection error, no stop overlay, normal block unchanged');
})().catch(e=>{console.error(e);process.exitCode=1;});
// 授業中は停止中の人にも授業中の画面を出す
(async()=>{
  const gate={hidden:true,focus(){}},nodes={schoolGate:gate,schoolLogout:{},maintenancePreviewClose:{hidden:true},schoolGateMessage:{textContent:''}};
  const c={document:{getElementById:id=>nodes[id]},refreshScreenTimer(){},showRestrictionImage(){},clearRestrictionImage(){},setSchoolInert(){},
    schoolLocked:false,schoolLoginWaiting:false,schoolGateUserId:null,schoolAccessUid:null,maintenancePreview:false,window:{},
    el:id=>nodes[id],canManageUsers:()=>false,
    renderSchoolGateContent(gate,mode,end){nodes.schoolGateMessage.textContent=end?`${end}まで利用できません`:'';},
    schoolRestriction:user=>user&&user.uid==='class-cover'&&c.inClass?'10:10':null,inClass:true};
  vm.createContext(c);
  vm.runInContext('var classCoverActive=false;const CLASS_COVER_USER={uid:"class-cover"};'+slice('  function updateSchoolGate(','  function watchSchoolPolicy('),c);
  c.updateSchoolGate(null);assert.equal(gate.hidden,true,'no cover for ordinary logged-out screen');
  vm.runInContext('classCoverActive=true',c);
  c.updateSchoolGate(null);assert.equal(gate.hidden,false,'stopped user sees the class screen during class');
  assert.match(nodes.schoolGateMessage.textContent,/10:10まで利用できません/);
  c.inClass=false;c.updateSchoolGate(null);assert.equal(gate.hidden,true,'after class the stop/error screen is visible again');
  // requireAccess が停止中の人に授業中の画面を出す印を付ける
  let control={blocked:true,quiet:true},policyReads=0;
  const r={console,Object,Error,Promise,db:{collection:name=>({doc:()=>({get:async()=>({exists:name==='accessControl'&&!!control,data:()=>control})})})},
    refreshSchoolClock:async()=>{},canManageUsers:()=>false,activityIsInactive:()=>false,window:{cbtCloud:{fetchSchoolPolicy:async()=>{policyReads++;return {enabled:true};}}}};
  vm.createContext(r);vm.runInContext('var schoolPolicy,schoolPolicySnapshotVersion=0,accessEpoch=0,classCoverActive=false;'+slice('  async function requireAccess(user){','  function lockInactive('),r);
  await assert.rejects(r.requireAccess({uid:'u'}));assert.equal(vm.runInContext('classCoverActive',r),true);assert.ok(policyReads>=1);
  control=null;await r.requireAccess({uid:'u'});assert.equal(vm.runInContext('classCoverActive',r),false);
  console.log('PASS class cover: stopped/quiet users see the same class-time screen during class, normal screen after class');
})().catch(e=>{console.error(e);process.exitCode=1;});
