const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dependency=name=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,name):name);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dependency('@firebase/rules-unit-testing');
const {collection,doc,getDoc,getDocs,setDoc,deleteDoc,updateDoc,serverTimestamp,writeBatch}=dependency('firebase/firestore');

(async()=>{
  const [host,port]=(process.env.FIRESTORE_EMULATOR_HOST||'').split(':');
  assert.ok(['localhost','127.0.0.1'].includes(host)&&port,'Local emulator required');
  const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
  const env=await initializeTestEnvironment({projectId:'demo-cbtpass-access',firestore:{host,port:Number(port),rules}});
  try{
    await env.clearFirestore();
    const member=(uid,email='i.taigo921+school@gmail.com',verified=true)=>
      env.authenticatedContext(uid,{email,email_verified:verified}).firestore();
    const admin=member('admin','itaigo921@gmail.com'),basic=member('basic'),extra=member('extra');
    const unverified=member('unverified',undefined,false),outsider=member('outsider','outsider@example.com');
    const blocked=member('blocked'),anon=env.unauthenticatedContext().firestore();
    const ref=(db,scope)=>doc(db,'questionAccuracy',scope);
    const data=()=>({data:'{}',updatedAt:serverTimestamp()});
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      await setDoc(doc(db,'schoolAccess','settings'),{enabled:false,exemptDates:[]});
      await setDoc(doc(db,'materialAccess','extra'),{extra:true});
      await setDoc(doc(db,'accessControl','blocked'),{blocked:true});
      for(const uid of ['unverified','outsider','blocked'])await setDoc(doc(db,'materialAccess',uid),{extra:true});
    });
    for(const db of [basic,extra,unverified,outsider,blocked,anon]){
      for(const scope of ['all','extra'])await no(setDoc(ref(db,scope),data()));
    }
    const batch=writeBatch(admin);
    batch.set(ref(admin,'all'),data());
    batch.set(ref(admin,'extra'),data());
    await ok(batch.commit());
    for(const db of [admin,basic,extra])await ok(getDoc(ref(db,'all')));
    for(const db of [admin,extra])await ok(getDoc(ref(db,'extra')));
    await no(getDoc(ref(basic,'extra')));
    for(const db of [unverified,outsider,blocked,anon]){
      for(const scope of ['all','extra'])await no(getDoc(ref(db,scope)));
    }
    for(const db of [admin,basic,extra,unverified,outsider,blocked,anon]){
      await no(getDocs(collection(db,'questionAccuracy')));
      for(const scope of ['all','extra']){
        await no(deleteDoc(ref(db,scope)));
        if(db!==admin)await no(updateDoc(ref(db,scope),data()));
      }
    }
    await ok(updateDoc(ref(admin,'all'),{data:'{"B3-001":[1,2,1]}',updatedAt:serverTimestamp()}));
    await ok(updateDoc(ref(admin,'extra'),{data:'x'.repeat(900000),updatedAt:serverTimestamp()}));
    await no(getDoc(ref(admin,'unknown')));
    await no(setDoc(ref(admin,'unknown'),data()));
    for(const invalid of [
      {},{data:'{}'},{updatedAt:serverTimestamp()},{...data(),uid:'admin'},
      {...data(),data:{}},{...data(),data:''},{...data(),data:'x'.repeat(900001)},
      {...data(),updatedAt:new Date(0)}
    ])await no(setDoc(ref(admin,'all'),invalid));
    console.log('PASS question accuracy document scopes, permissions and write shape');
  }finally{await env.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
