const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dependency=n=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,n):n);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dependency('@firebase/rules-unit-testing');
const {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc,runTransaction,serverTimestamp,Timestamp}=dependency('firebase/firestore');
(async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST,'Local emulator required');
 const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
 const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8')
  .replace('let local = request.time +',`let local = timestamp.value(${Date.parse('2026-10-19T09:00:00+09:00')}) +`);
 const env=await initializeTestEnvironment({projectId:'demo-cbtpass-access',firestore:{host,port:+port,rules}});
 try{
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'schoolAccess','settings'),{enabled:false,exemptDates:[]});});
  await env.withSecurityRulesDisabled(async c=>{for(const uid of ['owner','learner','other'])await setDoc(doc(c.firestore(),'users',uid),{progressDataV1:'untouched'});});
  const admin=env.authenticatedContext('owner',{email:'itaigo921@gmail.com',email_verified:true}).firestore();
  const learner=env.authenticatedContext('learner',{email:'learner@example.test',email_verified:true}).firestore();
  const unverified=env.authenticatedContext('owner',{email:'itaigo921@gmail.com',email_verified:false}).firestore();
  const anonymous=env.unauthenticatedContext().firestore();
  const approved=env.authenticatedContext('member',{email:'i.taigo921+member@gmail.com',email_verified:true}).firestore();
  const bank=(db,id='azabu2027')=>doc(db,'privateBanks',id);
  const question=(db,bankId='azabu2027',id='AZB1-001')=>doc(db,'privateBanks',bankId,'questions',id);
  const questions=db=>collection(db,'privateBanks','azabu2027','questions');
  const stamp=Timestamp.now();
  const metadata={title:'Test Bank',counts:{1:60,2:60,3:60,4:60,5:40,6:40},total:320,updatedAt:stamp};
  const item={block:1,no:1,data:'{"question":"Fictional"}',updatedAt:stamp};
  await ok(setDoc(bank(admin),metadata));
  await ok(setDoc(question(admin),item));
  await ok(getDoc(bank(admin)));await ok(getDoc(question(admin)));
  await ok(getDocs(collection(admin,'privateBanks')));await ok(getDocs(questions(admin)));
  await ok(updateDoc(bank(admin),{title:'Updated Test Bank'}));
  await ok(updateDoc(question(admin),{data:'{}'}));
  for(const db of [approved,learner,unverified,anonymous]){
    await no(getDocs(collection(db,'privateBanks')));await no(getDocs(questions(db)));
    for(const [ref,data] of [[bank(db),metadata],[question(db),item]]){
      await no(getDoc(ref));await no(setDoc(ref,data));await no(updateDoc(ref,{updatedAt:stamp}));await no(deleteDoc(ref));
    }
    await no(setDoc(bank(db,'another-bank'),metadata));
    await no(setDoc(question(db,'azabu2027','AZB1-002'),item));
  }
  for(const id of ['AZABU2027','x'.repeat(41)]){
    await no(setDoc(bank(admin,id),metadata));
    await no(setDoc(question(admin,id),item));
    await no(getDoc(bank(admin,id)));
    await no(getDocs(collection(admin,'privateBanks',id,'questions')));
  }
  for(const id of ['AZB7-001','AZB1-01','bad']){
    await no(setDoc(question(admin,'azabu2027',id),item));
    await no(getDoc(question(admin,'azabu2027',id)));
  }
  for(const invalid of [{block:7},{block:1.5},{no:'1'},{data:{}},{data:'x'.repeat(900001)},{updatedAt:0},{extra:true}]){
    await no(setDoc(question(admin),{...item,...invalid}));
  }
  for(const invalid of [{total:319},{counts:{...metadata.counts,6:41}},{updatedAt:0},{extra:true}]){
    await no(setDoc(bank(admin),{...metadata,...invalid}));
  }
  const schoolSettings=enabled=>setDoc(doc(admin,'schoolAccess','settings'),{
    enabled,exemptDates:[],updatedAt:serverTimestamp(),updatedBy:'owner'
  });
  const memberAccess=extra=>setDoc(doc(admin,'materialAccess','member'),{extra,updatedAt:serverTimestamp(),updatedBy:'owner'});
  const memberReads=async (check,db=approved)=>{
    await check(getDoc(bank(db)));await check(getDoc(question(db)));
    await check(getDocs(collection(db,'privateBanks')));await check(getDocs(questions(db)));
  };
  await env.withSecurityRulesDisabled(async c=>{
    await setDoc(doc(c.firestore(),'users','member'),{});
    await setDoc(doc(c.firestore(),'activity','member'),{lastSeenAt:stamp});
  });
  await memberAccess(false);await memberReads(no);
  await memberAccess(true);
  // Exercise all four lookup documents on a successful read.
  const memberBlocked=blocked=>setDoc(doc(admin,'accessControl','member'),{blocked,updatedAt:serverTimestamp(),updatedBy:'owner'});
  await memberBlocked(false);await memberReads(ok);
  for(const [ref,data] of [[bank(approved),metadata],[question(approved),item]]){
    await no(setDoc(ref,data));await no(updateDoc(ref,{updatedAt:stamp}));await no(deleteDoc(ref));
  }
  await no(setDoc(bank(approved,'another-bank'),metadata));
  await no(setDoc(question(approved,'azabu2027','AZB1-002'),item));
  await memberBlocked(true);await memberReads(no);
  await memberBlocked(false);
  await schoolSettings(true);await memberReads(no);
  await ok(getDoc(question(admin)));
  await schoolSettings(false);await memberReads(ok);
  await ok(setDoc(doc(admin,'materialAccess','learner'),{extra:true,updatedAt:serverTimestamp(),updatedBy:'owner'}));
  await memberReads(no,learner);
  await memberAccess(false);await memberReads(no);
  await ok(deleteDoc(question(admin)));await ok(deleteDoc(bank(admin)));
  const record=b=>({blocked:b,updatedBy:'owner',updatedAt:serverTimestamp()});
  const material=extra=>({extra,updatedBy:'owner',updatedAt:serverTimestamp()});
  await ok(getDoc(doc(learner,'accessControl','learner')));
  await ok(getDoc(doc(learner,'users','learner')));
  await ok(updateDoc(doc(learner,'users','learner'),{score:10}));
  await no(setDoc(doc(approved,'users','other-new'),{score:1}));
  await no(updateDoc(doc(approved,'users','other'),{score:1}));
  await no(deleteDoc(doc(approved,'users','other')));
  const chunk={version:2,generation:'v2-test',index:0,data:'{"version":1,"data":{}}'};
  await ok(setDoc(doc(learner,'users','learner','progressChunks','chunk0'),chunk));
  await ok(getDoc(doc(learner,'users','learner','progressChunks','chunk0')));
  await ok(getDoc(doc(admin,'users','learner','progressChunks','chunk0')));
  await no(getDocs(collection(learner,'users','learner','progressChunks')));
  await no(getDoc(doc(learner,'users','other','progressChunks','chunk0')));
  await no(setDoc(doc(learner,'users','other','progressChunks','chunk0'),chunk));
  await no(setDoc(doc(learner,'users','learner','progressChunks','invalid'),chunk));
  await no(setDoc(doc(learner,'users','learner','progressChunks','chunk1'),{...chunk,extra:true}));
  await ok(runTransaction(learner,async transaction=>{
    const root=doc(learner,'users','learner');await transaction.get(root);
    transaction.update(root,{progressDataV2:{version:2,generation:'v2-transaction',chunkCount:2,charLength:42}});
    transaction.set(doc(learner,'users','learner','progressChunks','chunk0'),{...chunk,generation:'v2-transaction'});
    transaction.set(doc(learner,'users','learner','progressChunks','chunk1'),{...chunk,generation:'v2-transaction',index:1});
  }));
  await ok(getDoc(doc(learner,'activity','learner')));
  await no(getDoc(doc(learner,'activity','other')));await no(getDocs(collection(learner,'activity')));
  await no(setDoc(doc(learner,'activity','learner'),{lastSeenAt:Timestamp.now()}));
  await no(setDoc(doc(learner,'activity','learner'),{lastSeenAt:serverTimestamp(),extra:true}));
  await ok(setDoc(doc(learner,'activity','learner'),{lastSeenAt:serverTimestamp()}));
  await no(deleteDoc(doc(learner,'activity','learner')));
  const old=Timestamp.fromMillis(Date.now()-8*24*60*60*1000);
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'activity','learner'),{lastSeenAt:old});});
  await no(getDoc(doc(learner,'users','learner')));await no(updateDoc(doc(learner,'users','learner'),{inactiveWrite:1}));
  await no(setDoc(doc(learner,'activity','learner'),{lastSeenAt:serverTimestamp()}));
  await ok(getDoc(doc(admin,'users','learner')));await ok(getDocs(collection(admin,'activity')));
  await ok(setDoc(doc(admin,'activity','learner'),{lastSeenAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'activity','learner'),{lastSeenAt:old});});
  await ok(setDoc(doc(admin,'accessControl','learner'),record(false)));
  await ok(getDoc(doc(learner,'users','learner')));await ok(setDoc(doc(learner,'activity','learner'),{lastSeenAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore();await setDoc(doc(db,'activity','learner'),{lastSeenAt:old});await setDoc(doc(db,'accessControl','learner'),{blocked:false,updatedBy:'owner',updatedAt:old});
  });
  await no(getDoc(doc(learner,'users','learner')));
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'activity','owner'),{lastSeenAt:old});});
  await ok(updateDoc(doc(admin,'users','owner'),{adminStillActive:true}));
  await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await deleteDoc(doc(db,'activity','learner'));await deleteDoc(doc(db,'accessControl','learner'));});
  await ok(getDoc(doc(learner,'users','learner')),'missing activity is allowed');
  for(const db of [learner,unverified,anonymous]){await no(getDocs(collection(db,'accessControl')));await no(setDoc(doc(db,'accessControl','learner'),record(true)));}
  await no(getDoc(doc(learner,'accessControl','other')));
  await no(setDoc(doc(admin,'accessControl','owner'),record(true)));
  await no(setDoc(doc(admin,'accessControl','missing'),record(true)));
  for(const extra of [{blocked:'true'},{updatedBy:'learner'},{updatedAt:0},{extra:'no'}])await no(setDoc(doc(admin,'accessControl','learner'),{...record(true),...extra}));
  // 目立たない停止：停止中のときだけ quiet:true を付けられ、停止の効果は通常の停止と同じ。
  await no(setDoc(doc(admin,'accessControl','learner'),{...record(false),quiet:true}));
  await no(setDoc(doc(admin,'accessControl','learner'),{...record(true),quiet:false}));
  await no(setDoc(doc(admin,'accessControl','learner'),{...record(true),quiet:'yes'}));
  await no(setDoc(doc(learner,'accessControl','learner'),{...record(true),quiet:true}));
  await ok(setDoc(doc(admin,'accessControl','learner'),{...record(true),quiet:true}));
  await no(getDoc(doc(learner,'users','learner')));await no(updateDoc(doc(learner,'users','learner'),{quietWrite:1}));
  await ok(getDoc(doc(learner,'accessControl','learner')));
  await ok(setDoc(doc(admin,'accessControl','learner'),record(false)));
  await ok(getDoc(doc(learner,'users','learner')));
  await ok(setDoc(doc(admin,'accessControl','learner'),record(true)));
  await ok(getDocs(collection(admin,'accessControl')));
  await ok(getDoc(doc(learner,'accessControl','learner')));
  await no(getDoc(doc(learner,'users','learner')));
  await no(updateDoc(doc(learner,'users','learner'),{score:999}));
  await no(deleteDoc(doc(learner,'users','learner')));
  await no(deleteDoc(doc(learner,'accessControl','learner')));
  await no(setDoc(doc(learner,'accessControl','learner'),{blocked:false}));
  await no(getDoc(doc(learner,'users','other')));await no(getDocs(collection(learner,'users')));
  assert.equal((await getDoc(doc(admin,'users','learner'))).data().progressDataV1,'untouched');
  await ok(setDoc(doc(admin,'accessControl','learner'),record(false)));
  await ok(getDoc(doc(learner,'users','learner')));await ok(updateDoc(doc(learner,'users','learner'),{score:11}));
  await ok(deleteDoc(doc(learner,'users','learner','progressChunks','chunk0')));
  await ok(deleteDoc(doc(learner,'users','learner','progressChunks','chunk1')));
  await no(deleteDoc(doc(admin,'accessControl','learner')));
  await ok(getDoc(doc(learner,'materialAccess','learner')));
  await no(getDoc(doc(learner,'materialAccess','other')));
  await no(getDocs(collection(learner,'materialAccess')));
  await no(setDoc(doc(learner,'materialAccess','learner'),material(true)));
  await no(setDoc(doc(admin,'materialAccess','missing'),material(true)));
  for(const invalid of [{extra:'true'},{updatedBy:'learner'},{updatedAt:0},{unexpected:true}])await no(setDoc(doc(admin,'materialAccess','learner'),{...material(true),...invalid}));
  await ok(setDoc(doc(admin,'materialAccess','learner'),material(true)));
  await ok(getDoc(doc(learner,'materialAccess','learner')));
  await ok(getDocs(collection(admin,'materialAccess')));
  await ok(setDoc(doc(admin,'materialAccess','learner'),material(false)));
  await no(deleteDoc(doc(admin,'materialAccess','learner')));
  // ログイン端末：本人だけが自分の端末を記録、管理者だけが一覧を読める。
  const dev='0123456789abcdef0123456789abcdef',device=(extra={})=>({kind:'iPhone',browser:'Safari',standalone:true,firstSeenAt:serverTimestamp(),lastSeenAt:serverTimestamp(),...extra});
  const deviceRef=db=>doc(db,'loginDevices','learner','devices',dev);
  await no(setDoc(doc(learner,'loginDevices','other','devices',dev),device()));
  await no(setDoc(doc(anonymous,'loginDevices','learner','devices',dev),device()));
  await no(setDoc(doc(learner,'loginDevices','learner','devices','bad-id'),device()));
  for(const invalid of [{kind:'Phone'},{browser:''},{browser:'x'.repeat(21)},{standalone:'yes'},{lastSeenAt:Timestamp.fromMillis(0)},{firstSeenAt:Timestamp.fromMillis(0)},{email:'x'}])await no(setDoc(deviceRef(learner),device(invalid)));
  for(const screen of ['390x844','390x844@5','12x844@3',390,'390x844@3; x'])await no(setDoc(deviceRef(learner),device({screen})));
  await ok(setDoc(deviceRef(learner),device()));
  await ok(setDoc(deviceRef(learner),{kind:'iPhone',browser:'Safari',standalone:true,screen:'390x844@3',lastSeenAt:serverTimestamp()},{merge:true}));
  await ok(getDoc(deviceRef(learner)));
  await ok(setDoc(deviceRef(learner),{kind:'iPhone',browser:'Chrome',standalone:false,lastSeenAt:serverTimestamp()},{merge:true}));
  await no(setDoc(deviceRef(learner),{firstSeenAt:Timestamp.fromMillis(1),lastSeenAt:serverTimestamp()},{merge:true}));
  await no(getDocs(collection(learner,'loginDevices','learner','devices')));
  await no(getDoc(doc(learner,'loginDevices','owner','devices',dev)));
  await ok(getDocs(collection(admin,'loginDevices','learner','devices')));
  await ok(getDoc(deviceRef(admin)));
  await no(deleteDoc(deviceRef(learner)));await no(deleteDoc(deviceRef(admin)));
  console.log('PASS access rules: verified admin, manual and seven-day inactivity lock, unlock grace/relock, missing activity allowed, activity schema protected, private data and progress preserved');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
