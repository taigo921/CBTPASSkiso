const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const dependency=name=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,name):name);
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
const slice=(from,to)=>{
  const start=html.indexOf(from),end=html.indexOf(to,start+from.length);
  assert.ok(start>=0&&end>start,`Missing app source: ${from}`);
  return html.slice(start,end);
};
const createApi=vm.runInThisContext(`(({db,firebase,auth,window,crypto,askUsername,canViewLeaderboard,mergeCloudPayloads})=>{
  let leaderboardUsersCache=null;
  ${slice('  const ALLOW = [','  // ================')}
  ${slice('  async function sha256(','  window.cbtHash =')}
  ${slice('function encodeCloudProgress(payload)','function cloudErrorDetail(')}
  ${slice('function safeAvatar(value)','function fileAsDataUrl(')}
  ${slice('  window.cbtRename =','  const privateMockDocuments=')}
  ${slice('function recordText(','function leaderboardProfile(')}
  ${slice('  async function readLeaderboardMembers(','  async function writeQuestionAccuracy(')}
  window.cbtCloud={${slice('    save: async function(payload)','    // cache ではなく')}};
  return {save:window.cbtCloud.save,rename:window.cbtRename,avatar:window.cbtSetAvatar,
    readLeaderboardMembers,isAllowedEmail,transactionCloudProgress,readCloudProgress,encodeCloudProgressV2};
})`);
const mergeCloudPayloads=(remote,local)=>({...remote,...local});
const approvedEmail='i.taigo921+member@gmail.com',aliasEmail='i.taigo921+member+school@gmail.com';
const adminEmail=rules.match(/request\.auth\.token\.email == '([^']+)'/)[1];
const makeApi=(uid,token,db,firebase)=>createApi({db,firebase,crypto:webcrypto,mergeCloudPayloads,
  auth:{currentUser:{getIdTokenResult:async()=>({claims:token})}},
  window:{cbtUser:{uid,email:token.email.toLowerCase(),emailVerified:true,username:'Initial'},cbtMergePayloads:mergeCloudPayloads},
  askUsername:async()=>`Renamed ${uid}`,canViewLeaderboard:()=>false});

async function verifyExtraction(){
  const api=makeApi('member',{email:approvedEmail,email_verified:true});
  for(const name of ['save','rename','avatar','readLeaderboardMembers','isAllowedEmail','transactionCloudProgress','readCloudProgress','encodeCloudProgressV2']){
    assert.equal(typeof api[name],'function',name);
  }
  for(const email of [approvedEmail,aliasEmail,adminEmail])assert.equal(await api.isAllowedEmail(email),true);
  assert.equal(await api.isAllowedEmail('outsider@example.test'),false);
  assert.equal(api.encodeCloudProgressV2({}).chunks.length,1);
  console.log('PASS member email app source extraction');
}

async function verifyRules(){
  const [host,port]=(process.env.FIRESTORE_EMULATOR_HOST||'').split(':');
  assert.ok(['localhost','127.0.0.1'].includes(host)&&port,'Local emulator required');
  const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dependency('@firebase/rules-unit-testing');
  const {serverTimestamp,deleteField,arrayUnion}=dependency('firebase/firestore');
  const firebase={firestore:{FieldValue:{serverTimestamp,delete:deleteField}}};
  const env=await initializeTestEnvironment({projectId:'demo-cbtpass-access',firestore:{host,port:Number(port),rules}});
  try{
    await env.clearFirestore();
    const member=(uid,email=approvedEmail,verified=true)=>{
      const token={email,email_verified:verified},db=env.authenticatedContext(uid,token).firestore();
      return {...makeApi(uid,token,db,firebase),ref:db.collection('users').doc(uid),uid};
    };
    const root=async account=>(await ok(account.ref.get({source:'server'}))).data();
    const payload={answered:2,correct:1,studyPlans:{shared:{items:{fixture:{correctStreak:1}}}}};
    const avatar='data:image/png;base64,AAAA';
    const save=async account=>{
      await ok(account.save(payload));
      const {progressDataV2}=await root(account);
      const chunk=(await ok(account.ref.collection('progressChunks').doc('chunk0').get({source:'server'}))).data();
      assert.equal(progressDataV2.chunkCount,1);
      assert.equal(chunk.generation,progressDataV2.generation);
      assert.deepEqual(JSON.parse(chunk.data).data.studyPlans,payload.studyPlans);
    };
    const rename=async account=>{
      await ok(account.rename());
      assert.equal((await root(account)).username,`Renamed ${account.uid}`);
    };
    const setAvatar=async account=>{
      await ok(account.avatar(avatar));
      assert.equal((await root(account)).avatar,avatar);
    };
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      await db.collection('schoolAccess').doc('settings').set({enabled:false,exemptDates:[]});
      await db.collection('users').doc('legacy').set({email:approvedEmail});
      await db.collection('users').doc('no-email').set({username:'Old'});
    });
    const verified=member('verified',approvedEmail.toUpperCase());
    await save(verified);
    assert.equal((await root(verified)).email,approvedEmail);
    await no(verified.ref.update({email:approvedEmail.toUpperCase()}));
    await save(verified);
    await rename(verified);
    await setAvatar(verified);
    await save(verified);
    assert.equal((await root(verified)).username,'Renamed verified');
    assert.equal((await root(verified)).avatar,avatar);

    const legacy=member('legacy',approvedEmail,false);
    await save(legacy);
    assert.equal((await root(legacy)).email,approvedEmail);
    const oldBody={email:approvedEmail,updatedAt:serverTimestamp(),answered:3};
    await ok(legacy.ref.set(oldBody,{mergeFields:Object.keys(oldBody)}));
    assert.equal((await root(legacy)).answered,3);
    await rename(legacy);
    await setAvatar(legacy);
    await no(legacy.ref.update({email:aliasEmail}));
    assert.equal((await root(legacy)).email,approvedEmail);

    const pending=member('pending',approvedEmail,false);
    await save(pending);
    await rename(pending);
    await setAvatar(pending);
    assert.ok(!Object.hasOwn(await root(pending),'email'));
    const upgraded=member(pending.uid);
    await save(upgraded);
    assert.equal((await root(upgraded)).email,approvedEmail);

    const noEmail=member('no-email');
    await rename(noEmail);
    assert.ok(!Object.hasOwn(await root(noEmail),'email'));
    await save(noEmail);
    assert.equal((await root(noEmail)).email,approvedEmail);
    const admin=member('admin',adminEmail);
    await save(admin);
    assert.equal((await root(admin)).email,adminEmail);

    const outsiderEmail='outsider@example.test',outsider=member('outsider',outsiderEmail);
    await no(outsider.ref.set({email:approvedEmail}));
    await ok(outsider.ref.set({email:outsiderEmail}));
    for(const email of [approvedEmail,[approvedEmail],approvedEmail.toUpperCase()])await no(outsider.ref.update({email}));
    await no(outsider.ref.update({email:arrayUnion(approvedEmail)}));
    await ok(outsider.ref.delete());
    assert.equal(await root(outsider),undefined);
    await no(outsider.ref.set({email:approvedEmail}));
    await ok(outsider.ref.set({email:outsiderEmail}));

    const alias=member('alias',aliasEmail,false);
    await no(alias.ref.set({email:aliasEmail}));
    await ok(alias.ref.set({username:'Alias'}));
    await no(alias.ref.update({email:aliasEmail}));
    await save(alias);
    assert.ok(!Object.hasOwn(await root(alias),'email'));

    const {members,failed}=await ok(admin.readLeaderboardMembers(()=>{}));
    assert.equal(failed.size,0);
    assert.deepEqual([...members.keys()].sort(),['admin','legacy','no-email','pending','verified']);
    for(const data of members.values())assert.deepEqual(data.studyPlans,payload.studyPlans);
    console.log('PASS member email rules, profile and chunk sync, and admin member aggregation');
  }finally{await env.cleanup();}
}

(async()=>{
  await verifyExtraction();
  if(!process.argv.includes('--check-extraction'))await verifyRules();
})().catch(error=>{console.error(error);process.exitCode=1;});
