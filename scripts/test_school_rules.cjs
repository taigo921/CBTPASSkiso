const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dependency=n=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,n):n);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dependency('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,serverTimestamp}=dependency('firebase/firestore');
(async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST,'Local emulator required');
 const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
 const base=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
 // Replace only the clock source, preserving the production authorization and timestamp validations.
 const cases=[['2026-10-19T08:39:59',true],['2026-10-19T08:40:00',false],['2026-10-19T10:09:59',false],['2026-10-19T10:10:00',true],['2026-10-19T10:25:00',false],['2026-10-19T11:55:00',true],['2026-10-19T12:55:00',false],['2026-10-19T14:25:00',true],['2026-10-19T14:40:00',false],['2026-10-19T16:10:00',true],['2026-10-18T09:00:00',true],['2026-11-03T09:00:00',true],['2027-03-22T09:00:00',true]];
 for(const [time,allowed] of cases){
  const stamp=Date.parse(time+'+09:00');
  const env=await initializeTestEnvironment({projectId:'demo-cbtpass-access',firestore:{host,port:+port,rules:base.replace('let local = request.time +',`let local = timestamp.value(${stamp}) +`)}});
  try{
   await env.clearFirestore();
   const admin=env.authenticatedContext('owner',{email:'itaigo921@gmail.com',email_verified:true}).firestore();
   const learner=env.authenticatedContext('learner',{email:'i.taigo921+school@gmail.com',email_verified:true}).firestore();
   const anonymous=env.unauthenticatedContext().firestore();
   await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'users','learner'),{progressDataV1:'retained'}));
   const check=allowed?ok:no;
   await check(getDoc(doc(learner,'users','learner')));
   await check(setDoc(doc(learner,'users','learner'),{progressDataV1:'retained'}));
   await check(getDoc(doc(learner,'leaderboard','learner')));
   await ok(getDoc(doc(admin,'users','learner')));
   await ok(getDoc(doc(learner,'schoolAccess','settings')));
   await no(getDoc(doc(anonymous,'schoolAccess','settings')));
   const config={enabled:true,exemptDates:[],updatedBy:'owner',updatedAt:serverTimestamp()};
   await no(setDoc(doc(learner,'schoolAccess','settings'),{...config,updatedBy:'learner'}));
   if(!allowed){
    const minutes=Number(time.slice(11,13))*60+Number(time.slice(14,16)),period=minutes<610?1:minutes<715?2:minutes<865?3:4;
    const key=Number(time.slice(0,10).replaceAll('-',''))*10+period;
    await no(setDoc(doc(learner,'schoolAccess','settings'),{...config,releasedPeriod:key,updatedBy:'learner'}));
    await no(setDoc(doc(admin,'schoolAccess','settings'),{...config,releasedPeriod:'invalid'}));
    await ok(setDoc(doc(admin,'schoolAccess','settings'),{...config,releasedPeriod:key}));
    await ok(getDoc(doc(learner,'users','learner')));
    await ok(getDoc(doc(learner,'leaderboard','learner')));
    await ok(setDoc(doc(admin,'schoolAccess','settings'),{...config,releasedPeriod:key-10}));
    await no(getDoc(doc(learner,'users','learner')));
    await ok(setDoc(doc(admin,'schoolAccess','settings'),{...config,releasedPeriod:period===1?key+1:key-1}));
    await no(getDoc(doc(learner,'users','learner')));
   }
   await ok(setDoc(doc(admin,'schoolAccess','settings'),{...config,exemptDates:[Number(time.slice(0,10).replaceAll('-',''))]}));
   await ok(getDoc(doc(learner,'users','learner')));
   await ok(setDoc(doc(admin,'schoolAccess','settings'),{...config,enabled:false}));
   await ok(getDoc(doc(learner,'users','learner')));
   if(time==='2026-10-19T08:40:00'){
    const settings=db=>doc(db,'schoolAccess','settings');
    const score={username:'Test',avatar:'',answered:0,correct:0,accuracy:0,bestStreak:0,dayStreak:0,lastDay:null,game:{xp:0},updatedAt:serverTimestamp()};
    const off={...config,enabled:false,exemptDates:[20261019],releasedPeriod:202610191};
    await no(setDoc(settings(admin),{...off,maintenance:'true'}));
    await no(setDoc(settings(learner),{...off,maintenance:true,updatedBy:'learner'}));
    await ok(setDoc(settings(admin),{...off,maintenance:true}));
    await no(setDoc(settings(admin),off));
    await ok(setDoc(settings(admin),{...off,maintenance:true}));
    await ok(getDoc(settings(learner)));
    await no(getDoc(doc(learner,'users','learner')));
    await no(setDoc(doc(learner,'users','learner'),{progressDataV1:'retained'}));
    await no(getDoc(doc(learner,'leaderboard','learner')));
    await no(setDoc(doc(learner,'leaderboard','learner'),score));
    await ok(getDoc(doc(admin,'users','learner')));
    await ok(setDoc(doc(admin,'users','owner'),{progressDataV1:'admin'}));
    await ok(getDoc(doc(admin,'leaderboard','owner')));
    await ok(setDoc(doc(admin,'leaderboard','owner'),score));
    await ok(setDoc(doc(learner,'activity','learner'),{lastSeenAt:serverTimestamp()}));
    for(const policy of [{...off,maintenance:false},off]){
     await ok(setDoc(settings(admin),policy));
     await ok(getDoc(doc(learner,'users','learner')));
     await ok(setDoc(doc(learner,'users','learner'),{progressDataV1:'retained'}));
     await ok(getDoc(doc(learner,'leaderboard','learner')));
     await ok(setDoc(doc(learner,'leaderboard','learner'),score));
    }
    const other=env.authenticatedContext('other',{email:'i.taigo921+school@gmail.com',email_verified:true}).firestore();
    const selected={...off,maintenance:false,maintenanceSelected:true,maintenanceTargets:['learner','owner']};
    for(const invalid of [
     {...selected,maintenanceSelected:'true'},{...selected,maintenanceTargets:'learner'},
     {...selected,maintenanceTargets:['learner','learner']},{...selected,maintenance:true},
     {...selected,maintenanceTargets:Array.from({length:201},(_,i)=>String(i))}
    ])await no(setDoc(settings(admin),invalid));
    await ok(setDoc(settings(admin),{...selected,maintenanceTargets:Array.from({length:200},(_,i)=>String(i))}));
    await ok(setDoc(settings(admin),selected));
    await no(setDoc(settings(admin),off));
    const {maintenanceSelected,maintenanceTargets,...old}=selected;
    await no(setDoc(settings(admin),{...old,maintenanceSelected}));
    await no(setDoc(settings(admin),{...old,maintenanceTargets}));
    await no(setDoc(settings(learner),{...selected,updatedBy:'learner'}));
    await no(getDoc(doc(anonymous,'leaderboard','learner')));
    for(const [member,uid,check] of [[learner,'learner',no],[other,'other',ok],[admin,'owner',ok]]){
     await check(getDoc(doc(member,'users',uid)));
     await check(setDoc(doc(member,'users',uid),{progressDataV1:'retained'}));
     await check(getDoc(doc(member,'leaderboard',uid)));
     await check(setDoc(doc(member,'leaderboard',uid),score));
    }
    await ok(setDoc(settings(admin),{...selected,maintenanceTargets:['other']}));
    await ok(getDoc(doc(learner,'users','learner')));
    await no(getDoc(doc(other,'users','other')));
    await ok(setDoc(settings(admin),{...selected,maintenanceSelected:false}));
    await no(setDoc(settings(admin),off));
    await no(setDoc(settings(admin),{...off,maintenanceSelected:false}));
    await ok(setDoc(settings(admin),{...off,exemptDates:[]},{merge:true}));
    assert.deepEqual((await getDoc(settings(admin))).data().maintenanceTargets,selected.maintenanceTargets);
    await ok(setDoc(settings(admin),{...off,maintenanceTargets:[]}));
    await no(setDoc(settings(admin),off));
   }
   assert.equal((await getDoc(doc(admin,'users','learner'))).data().progressDataV1,'retained');
  }finally{await env.cleanup();}
 }
 console.log('PASS server class access: 13 times/dates, owner bypass, policy permissions, overrides, maintenance, records retained');
})().catch(e=>{console.error(e);process.exitCode=1;});
