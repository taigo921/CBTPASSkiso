const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dep=n=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,n):n);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dep('@firebase/rules-unit-testing');
const {doc,getDoc,getDocs,collection,setDoc,deleteDoc,serverTimestamp,writeBatch}=dep('firebase/firestore');
(async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST);const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
 const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const hashes=s=>[...s.matchAll(/["']([a-f0-9]{64})["']/g)].map(m=>m[1]).sort();
 const ruleHashes=hashes(rules),clientHashes=hashes(html.slice(html.indexOf('const ALLOW ='),html.indexOf('// ================',html.indexOf('const ALLOW ='))));
 assert.deepEqual(ruleHashes,clientHashes);
 assert.equal(ruleHashes.length,19,'approved user count');
 for(const expected of ['3c6967cf79a525bf8767fdc601b8f4c17990633300f150a63e44b65798f377aa','1f98ff78c6738b7bf5c8ae34b1019f542619a29c6d3c489450d5120a7b7b8c06'])assert.ok(ruleHashes.includes(expected));
 const env=await initializeTestEnvironment({projectId:'demo-cbtpass-access',firestore:{host,port:+port,rules}});
 const summary=()=>({username:'Test',avatar:'',answered:40,correct:24,accuracy:60,bestStreak:0,dayStreak:0,lastDay:null,game:{xp:100},updatedAt:serverTimestamp()});
 try{
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'schoolAccess','settings'),{enabled:false,exemptDates:[]});});
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'users','member'),{leaderboardVisible:false,progressDataV1:'private'});await setDoc(doc(c.firestore(),'users','other'),{progressDataV1:'private'});});
  const admin=env.authenticatedContext('owner',{email:'itaigo921@gmail.com',email_verified:true}).firestore();
  const member=env.authenticatedContext('member',{email:'i.taigo921+member@gmail.com',email_verified:true}).firestore();
  await ok(getDocs(collection(member,'leaderboard')));await ok(setDoc(doc(member,'leaderboard','member'),summary()));
  // Reproduce the actual legacy date mismatch against the production rules.
  await no(setDoc(doc(member,'leaderboard','member'),{...summary(),lastDay:'2026-9-22'}));
  const vm=require('node:vm'),context={};vm.createContext(context);
  const extractionTargets=[
    ...['ROUTE_BOOK_KEYS','ANSWER_BOOK_KEYS','QUESTION_BOOK_KEYS'].map(name=>html.match(new RegExp(`const ${name}=.*;`))[0]),
    html.slice(html.indexOf('function latestQuestionOutcome('),html.indexOf('function statsSummary(){')),
    html.slice(html.indexOf('function safeAvatar('),html.indexOf('function fileAsDataUrl(')),
    html.slice(html.indexOf('function safeQuestionStatCount('),html.indexOf('function questionAccuracyText(')),
    html.slice(html.indexOf('function leaderboardDateKey('),html.indexOf('async function renderLeaderboard('))
  ];
  vm.runInContext(extractionTargets.join('\n'),context);
  const oldProgress={username:'Test',lastDay:'2026-9-22',answered:40,correct:24,game:{xp:100}};
  const normalized=JSON.parse(JSON.stringify(context.leaderboardPublicSummary(oldProgress)));
  assert.equal(normalized.lastDay,'2026-09-22');assert.equal(oldProgress.lastDay,'2026-9-22');
  const batch=writeBatch(admin);batch.set(doc(admin,'leaderboard','member'),{...normalized,updatedAt:serverTimestamp()});batch.set(doc(admin,'leaderboard','other'),{...summary(),lastDay:'2026-10-16'});await ok(batch.commit());

  await no(deleteDoc(doc(member,'leaderboard','member')));await no(setDoc(doc(member,'leaderboard','other'),summary()));
  await no(getDocs(collection(member,'users')));await no(getDoc(doc(member,'users','other')));await no(getDocs(collection(member,'accessControl')));
  await no(setDoc(doc(member,'leaderboard','member'),{...summary(),email:'private@test'}));
  await ok(setDoc(doc(admin,'leaderboard','other'),summary()));
  for(const [uid,email,verified] of [['outside','no@example.test',true],['unverified','itaigo921@gmail.com',false]]){
   const db=env.authenticatedContext(uid,{email,email_verified:verified}).firestore();await no(getDocs(collection(db,'leaderboard')));await no(setDoc(doc(db,'leaderboard',uid),summary()));
  }
  await no(getDocs(collection(env.unauthenticatedContext().firestore(),'leaderboard')));
  await ok(setDoc(doc(admin,'accessControl','member'),{blocked:true,updatedBy:'owner',updatedAt:serverTimestamp()}));
  await no(getDocs(collection(member,'leaderboard')));await no(setDoc(doc(member,'leaderboard','member'),summary()));await no(setDoc(doc(admin,'leaderboard','member'),summary()));
  await ok(deleteDoc(doc(admin,'leaderboard','member')));
  await ok(setDoc(doc(admin,'accessControl','member'),{blocked:false,updatedBy:'owner',updatedAt:serverTimestamp()}));await ok(getDocs(collection(member,'leaderboard')));
  assert.equal((await getDoc(doc(admin,'users','member'))).data().progressDataV1,'private');
  console.log('PASS rules: all approved verified members, no opt-out, admin backfill, blocked user denial, private progress/access management protected');

  const approvedEmail='i.taigo921+member@gmail.com';
  const memberIds=['member',...Array.from({length:29},(_,i)=>`ranking-member-${i+1}`)];
  const staleIds=['other','ranking-old-1','ranking-old-2'];
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore(),seed=writeBatch(db);
   seed.set(doc(db,'schoolAccess','settings'),{enabled:false,exemptDates:[]});
   for(const uid of memberIds){
    seed.set(doc(db,'users',uid),{email:approvedEmail,username:'Ranking member',answered:2,correct:1});
    seed.set(doc(db,'accessControl',uid),{blocked:false,updatedBy:'owner',updatedAt:serverTimestamp()});
    seed.set(doc(db,'activity',uid),{lastSeenAt:serverTimestamp()});
   }
   for(const uid of staleIds)seed.set(doc(db,'leaderboard',uid),summary());
   await seed.commit();
  });

  const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end));
  const refresh=slice('    refreshLeaderboardMembers:','    refreshQuestionAccuracy:');
  const batchRows=Number(refresh.match(/const batchRows\s*=\s*(\d+)\s*;/)?.[1]);
  let maxRows=0;
  for(let size=1;size<=memberIds.length;size++){
   const probe=writeBatch(admin);
   for(const uid of memberIds.slice(0,size))probe.set(doc(admin,'leaderboard',uid),summary());
   try{await probe.commit();maxRows=size;}
   catch(error){assert.equal(error.code,'permission-denied',`batch size ${size}`);}
  }
  console.log('Leaderboard batch maxRows:',maxRows);
  assert.ok(maxRows<30,'a single write batch for all members must be denied');
  assert.ok(maxRows>=2*batchRows,'the app batch size must leave at least half the capacity available');

  const owner={uid:'owner'};
  const totals={all:{'B3-001':[15,30,30]},extra:{}};
  // Keep writes in the SDK's realm so Firestore accepts the app's plain objects.
  const createApi=vm.runInThisContext(`(({db,firebase,auth,window,accessEpoch,canManageUsers,isAllowedEmail,decodeCloudProgress})=>{
   ${extractionTargets.join('\n')}
   ${slice('const MEMBER_PROGRESS_MAX_ENTRIES=','function progressEntryCount(')}
   ${slice('  function questionAccuracyRef(', '  window.cbtCloud = {')}
   return ({${refresh}});
  })`);
  const api=createApi({
   db:admin,firebase:{firestore:{FieldValue:{serverTimestamp}}},
   auth:{currentUser:owner},accessEpoch:0,
   canManageUsers:user=>user===owner,isAllowedEmail:async email=>email===approvedEmail,
   decodeCloudProgress:row=>row,
   window:{cbtUser:owner,questionAccuracy:{aggregate(rows){
    assert.equal(rows.length,memberIds.length);
    return totals;
   }}}
  });
  await api.refreshLeaderboardMembers();
  const ranking=await getDocs(collection(admin,'leaderboard'));
  assert.deepEqual(ranking.docs.map(row=>row.id).sort(),[...memberIds].sort());
  for(const row of ranking.docs){
   assert.equal(row.data().answered,2);
   assert.equal(row.data().correct,1);
  }
  for(const scope of ['all','extra']){
   const snap=await getDoc(doc(admin,'questionAccuracy',scope));
   assert.equal(snap.data()?.data,JSON.stringify(totals[scope]));
  }
  console.log('PASS app ranking refresh: 30 member rows, three stale rows removed, both accuracy scopes written');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
