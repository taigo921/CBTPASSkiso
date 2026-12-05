const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dep=n=>require(process.env.FIREBASE_TEST_MODULES?path.join(process.env.FIREBASE_TEST_MODULES,n):n);
const {initializeTestEnvironment,assertSucceeds:ok,assertFails:no}=dep('@firebase/rules-unit-testing');
const {doc,getDoc,getDocs,collection,setDoc,deleteDoc,serverTimestamp}=dep('firebase/firestore');
(async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST);const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
 const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
 const env=await initializeTestEnvironment({projectId:'demo-cbtpass-push',firestore:{host,port:+port,rules}});
 const id='a'.repeat(40),otherId='b'.repeat(40);
 const device=uid=>({uid,token:'token-'+uid,platform:'ios',updatedAt:serverTimestamp()});
 const status=extra=>({date:'2026-12-05',active:true,done:false,restDates:['2026-12-06'],updatedAt:serverTimestamp(),...extra});
 try{
  // Class hours must not block the reminder status (schoolOpen is not part of these rules).
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'schoolAccess','settings'),{enabled:true,exemptDates:[]});});
  const member=env.authenticatedContext('member',{email:'i.taigo921+member@gmail.com',email_verified:true}).firestore();
  const second=env.authenticatedContext('second',{email:'itaigo921@gmail.com',email_verified:true}).firestore();
  const outsider=env.authenticatedContext('outside',{email:'no@example.test',email_verified:true}).firestore();

  await ok(setDoc(doc(member,'pushDevices',id),device('member')));
  await no(getDoc(doc(member,'pushDevices',id)));await no(getDocs(collection(member,'pushDevices')));
  await no(setDoc(doc(member,'pushDevices',otherId),device('second')));
  await no(setDoc(doc(member,'pushDevices','short'),device('member')));
  await no(setDoc(doc(member,'pushDevices',otherId),{...device('member'),email:'x@test'}));
  await no(setDoc(doc(member,'pushDevices',otherId),{...device('member'),platform:'android'}));
  await no(setDoc(doc(outsider,'pushDevices',otherId),device('outside')));
  // The same phone signed in by another approved account takes the registration over.
  await ok(setDoc(doc(second,'pushDevices',id),device('second')));
  await no(deleteDoc(doc(member,'pushDevices',id)));await ok(deleteDoc(doc(second,'pushDevices',id)));

  await ok(setDoc(doc(member,'pushStatus','member'),status()));await ok(getDoc(doc(member,'pushStatus','member')));
  await no(getDoc(doc(second,'pushStatus','member')));await no(getDocs(collection(member,'pushStatus')));
  await no(setDoc(doc(second,'pushStatus','member'),status()));
  await no(setDoc(doc(member,'pushStatus','member'),status({date:'2026-12-5'})));
  await no(setDoc(doc(member,'pushStatus','member'),status({done:'yes'})));
  await no(setDoc(doc(member,'pushStatus','member'),status({restDates:Array(15).fill('2026-12-06')})));
  await no(setDoc(doc(member,'pushStatus','member'),status({note:'x'})));
  await no(setDoc(doc(outsider,'pushStatus','outside'),status()));

  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'accessControl','member'),{blocked:true,updatedBy:'owner',updatedAt:new Date()});});
  await no(setDoc(doc(member,'pushStatus','member'),status()));await no(setDoc(doc(member,'pushDevices',otherId),device('member')));
  console.log('PASS push rules: own device/status only, approved members only, no reads of tokens, blocked users denied');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
