const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dependency=name=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,name):name);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dependency('@firebase/rules-unit-testing');
const {collection,doc,getDoc,getDocs,setDoc,deleteDoc,updateDoc,query,orderBy,limit,serverTimestamp,writeBatch}=dependency('firebase/firestore');

(async()=>{
  const [host,port]=(process.env.FIRESTORE_EMULATOR_HOST||'').split(':');
  assert.ok(['localhost','127.0.0.1'].includes(host)&&port,'Local emulator required');
  const base=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
  const clock=Date.parse('2026-10-19T09:00:00+09:00');
  const env=await initializeTestEnvironment({
    projectId:'demo-cbtpass-access',
    firestore:{host,port:Number(port),rules:base.replace('let local = request.time +',`let local = timestamp.value(${clock}) +`)}
  });
  try{
    await env.clearFirestore();
    const member=(uid,email='i.taigo921+school@gmail.com',verified=true)=>
      env.authenticatedContext(uid,{email,email_verified:verified}).firestore();
    const admin=member('admin','itaigo921@gmail.com');
    const learner=member('learner');
    const other=member('other');
    const unverified=member('unverified','i.taigo921+school@gmail.com',false);
    const unknown=member('unknown','outsider@example.com');
    const blocked=member('blocked');
    const anon=env.unauthenticatedContext().firestore();
    const index=(db,id='all')=>doc(db,'questionCommentIndex',id);
    const extra=db=>index(db,'extra');
    const extraId='ANS6-2010-47-1';
    const thread=(db,id='B3-001')=>collection(db,'questionComments',id,'comments');
    const comment=(db,n=1,id)=>doc(thread(db,id),String(n).padStart(20,'0'));
    const data=(patch={})=>({
      uid:'learner',username:'学習者',kind:'question',text:'質問\nです',replyTo:'',createdAt:serverTimestamp(),...patch
    });
    const indexData=(counts,lastId='B3-001')=>({counts,lastId,updatedAt:serverTimestamp()});
    const config=enabled=>env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'schoolAccess','settings'),{enabled,exemptDates:[]}));
    const read=(db,id)=>getDocs(query(thread(db,id),orderBy('createdAt','desc'),limit(200)));

    await config(false);
    await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'accessControl','blocked'),{blocked:true}));
    const post=writeBatch(learner);
    post.set(comment(learner),data());
    post.set(index(learner),indexData({'B3-001':1}));
    await ok(post.commit());
    await ok(getDoc(index(learner)));
    await ok(read(learner));
    for(const db of [anon,unknown,unverified,blocked]){
      await no(read(db));
      await no(getDoc(index(db)));
    }
    await no(getDocs(thread(learner)));
    await no(getDocs(query(thread(learner),limit(201))));
    await no(getDocs(collection(learner,'questionCommentIndex')));
    await no(deleteDoc(index(admin)));
    await no(read(learner,'unknown-123'));
    await no(setDoc(comment(learner,2,'unknown-123'),data()));
    const catoIds=['ANS6-2007-04','ANS6-2009-35-2','ANS6-2010-47-1','ANS6-2010-59-4'];
    for(const id of ['ANS1-A-1-1-001','DICT2-E2027','DENTAL-MATERIALS-003','AZA-1-1','AZB1-001',...catoIds]){
      await no(read(learner,id));
      await no(setDoc(comment(learner,2,id),data()));
      await ok(read(admin,id));
    }
    const permit=(uid,allowed)=>env.withSecurityRulesDisabled(ctx=>
      setDoc(doc(ctx.firestore(),'materialAccess',uid),{extra:allowed}));
    const extraData=count=>indexData({[extraId]:count},extraId);
    await no(getDoc(extra(learner)));
    await no(setDoc(extra(learner),extraData(1)));
    await no(getDoc(index(admin,'other')));
    await no(setDoc(index(admin,'other'),extraData(1)));
    for(const db of [learner,admin]){
      await no(setDoc(index(db),indexData({'B3-001':1,[extraId]:1},extraId)));
    }
    await permit('learner',true);
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      await setDoc(doc(db,'accessControl','learner'),{blocked:false,updatedAt:new Date()});
      await setDoc(doc(db,'activity','learner'),{lastSeenAt:new Date()});
    });
    await ok(read(learner,extraId));
    for(const id of catoIds)await ok(read(learner,id));
    for(const id of ['ANS6-2008-04','ANS6-2010-4','ANS6-2010-004','ANS6-2010-47-0','ANS6-2010-47-5','ANS6-2010-47-1-2']){
      await no(read(admin,id));
      await no(setDoc(comment(learner,2,id),data()));
    }
    await ok(getDoc(extra(learner)));
    await ok(getDoc(extra(admin)));
    const extraPost=writeBatch(learner);
    extraPost.set(comment(learner,2,extraId),data());
    extraPost.set(extra(learner),extraData(1));
    await ok(extraPost.commit());
    await ok(setDoc(extra(admin),extraData(2)));
    await no(setDoc(extra(learner),extraData(1)));
    await ok(setDoc(extra(admin),extraData(1)));
    for(const db of [learner,admin]){
      await no(setDoc(extra(db),indexData({[extraId]:1,'B3-001':1})));
      await no(setDoc(index(db),indexData({'B3-001':1,[extraId]:1},extraId)));
    }
    for(const invalid of [
      extraData(3),extraData(1),
      indexData({[extraId]:2,'AZA-1-2':1},extraId),
      {...extraData(2),updatedAt:new Date(0)}
    ])await no(setDoc(extra(learner),invalid));
    await no(deleteDoc(extra(admin)));
    await no(getDocs(collection(admin,'questionCommentIndex')));
    await permit('learner',false);
    await no(getDoc(extra(learner)));
    await no(setDoc(extra(learner),extraData(2)));
    await ok(getDoc(index(learner)));
    for(const [uid,db] of [['blocked',blocked],['unverified',unverified],['unknown',unknown]]){
      await permit(uid,true);
      await no(getDoc(extra(db)));
      await no(setDoc(extra(db),extraData(2)));
    }
    await no(getDoc(extra(anon)));
    await no(setDoc(extra(anon),extraData(2)));
    await permit('learner',true);
    await config(true);
    await no(read(learner));
    await no(read(learner,extraId));
    await no(getDoc(index(learner)));
    await no(getDoc(extra(learner)));
    await no(setDoc(extra(learner),extraData(2)));
    await no(setDoc(comment(learner,3),data()));
    await ok(read(admin,extraId));
    await ok(getDoc(extra(admin)));
    await config(false);

    for(const patch of [
      {uid:'other'},{kind:'answer'},{text:'あ'.repeat(501)},{text:' 質問'},
      {text:'質問　'},{text:''},{extra:true},{username:''},{username:'あ'.repeat(17)},
      {replyTo:'../../other'},{createdAt:new Date(0)}
    ])await no(setDoc(comment(learner,3),data(patch)));
    await no(updateDoc(comment(learner),{text:'更新'}));
    await no(updateDoc(comment(admin),{text:'更新'}));
    await no(deleteDoc(comment(learner)));
    await no(deleteDoc(comment(other)));
    await no(deleteDoc(comment(admin,2,'unknown-123')));
    await no(deleteDoc(comment(blocked)));
    for(const invalid of [
      indexData({'B3-001':3}),
      indexData({'B3-001':1}),
      indexData({'B3-001':0,'B3-002':1}),
      indexData({'B3-002':1},'B3-002'),
      {...indexData({'B3-001':2}),extra:true},
      {...indexData({'B3-001':2}),updatedAt:new Date(0)}
    ])await no(setDoc(index(learner),invalid));
    const reply=writeBatch(learner);
    reply.set(comment(learner,3),data({replyTo:comment(learner).id}));
    reply.set(index(learner),indexData({'B3-001':2}));
    await ok(reply.commit());
    await no(setDoc(index(other),indexData({'B3-001':1})));
    const ownRemoval=writeBatch(learner);
    ownRemoval.delete(comment(learner,3));
    ownRemoval.set(index(learner),indexData({'B3-001':1}));
    await no(ownRemoval.commit());
    const remove=writeBatch(admin);
    remove.delete(comment(admin));
    remove.set(index(admin),indexData({'B3-001':1}));
    await ok(remove.commit());
    assert.equal((await ok(read(learner))).docs[0].data().replyTo,comment(learner).id);
    const removeExtra=writeBatch(admin);
    removeExtra.delete(comment(admin,2,extraId));
    removeExtra.set(extra(admin),extraData(0));
    await ok(removeExtra.commit());
    await no(setDoc(index(learner),indexData({'B3-001':-1})));
    console.log('PASS Firestore question comment permissions');
  }finally{await env.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
