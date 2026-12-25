const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),root=path.resolve(__dirname,'..');
const fixture=`<script>
const nativeFetch=window.fetch.bind(window);window.fetch=(input,options)=>{const url=new URL(String(input),location.href);if(url.searchParams.has('school-clock'))return Promise.resolve(new Response(null,{status:200,headers:{Date:window.testServerDate||new Date(Date.now()).toUTCString()}}));return nativeFetch(input,options);};
window.testProfileReads=0;window.testActivityWrites=0;window.testSchoolPolicy={enabled:false,exemptDates:[]};window.testBlocked=true; // Intentionally no Google SDK: standalone login must work independently.
let authCallback;const fakeAuth={currentUser:null,onAuthStateChanged(fn){authCallback=fn;queueMicrotask(()=>fn(null));},async signInWithEmailAndPassword(email){if(window.testEmailSignInError)throw Object.assign(new Error('SDK detail'),{code:window.testEmailSignInError});const user={uid:email.includes('different')?'allowed-fixture':'blocked-fixture',email,emailVerified:true};this.currentUser=user;queueMicrotask(()=>authCallback(user));},async signOut(){this.currentUser=null;queueMicrotask(()=>authCallback(null));}};
const fakeDb={collection(name){return {doc(){return {async get(){if(name==='accessControl'&&window.testAccessDelay)await window.testAccessDelay;if(name==='users')window.testProfileReads++;return {exists:true,data:()=>name==='accessControl'?{blocked:window.testBlocked}:name==='schoolAccess'?window.testSchoolPolicy:{username:'Test',email:fakeAuth.currentUser?.email||'',books:{},game:{xp:0}},metadata:{fromCache:false,hasPendingWrites:false}};},async set(data,options){if(name==='activity')window.testActivityWrites++;if(name==='schoolAccess'){data=options?.merge?{...window.testSchoolPolicy,...data}:data;window.testSchoolPolicy=data;if(window.testSchoolListener)window.testSchoolListener({exists:true,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}});}},onSnapshot(fn){if(name==='schoolAccess')window.testSchoolListener=fn;return ()=>{if(name==='schoolAccess'&&window.testSchoolListener===fn)window.testSchoolListener=null;};}};}};},async runTransaction(fn){return await fn({get:async ref=>ref.get(),set(ref,data,options){ref.set(data,options);},delete(){}});}};
window.firebase={initializeApp(){},auth:()=>fakeAuth,firestore:Object.assign(()=>fakeDb,{FieldValue:{serverTimestamp:()=>42}})};
</script>`;
const server=http.createServer((req,res)=>{const file=path.join(root,req.url.split('?')[0]==='/'?'index.html':decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(root+'/')||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
if(file.endsWith('index.html')){let html=fs.readFileSync(file,'utf8').replace(/<script src="https:[^>]+><\/script>/g,'');html=html.replace('<!-- ▼ ログイン＆ランキング ロジック（Firebase） -->',fixture+'<!-- ▼ ログイン＆ランキング ロジック（Firebase） -->');res.setHeader('Content-Type','text/html');res.end(html);}else{res.setHeader('Content-Type',file.endsWith('.mp4')?'video/mp4':file.endsWith('.gif')?'image/gif':file.endsWith('.webp')?'image/webp':file.endsWith('.json')?'application/json':'application/javascript');res.end(fs.readFileSync(file));}});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{});
 try{
  const errors=[],url='http://127.0.0.1:'+server.address().port;
  // Normal Safari/Chrome must use the same class gate as the installed home-screen app.
  const webContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const webPage=await webContext.newPage();await webPage.clock.install({time:new Date('2026-10-19T00:00:00Z')});webPage.on('pageerror',e=>errors.push(e.message));
  await webPage.goto(url);await webPage.waitForFunction(()=>window.cbtAppReady);
  await webPage.locator('#authEmailToggle').click();
  await webPage.evaluate(()=>{window.testBlocked=false;window.testSchoolPolicy={enabled:true,exemptDates:[]};window.cbtSyncNow=()=>{};});
  await webPage.locator('#authEmail').fill('i.taigo921+different@gmail.com');await webPage.locator('#authPassword').fill('synthetic-password');await webPage.locator('#emailLoginBtn').click();
  await webPage.locator('#schoolGate').waitFor({state:'visible'});
  assert.equal(await webPage.evaluate(()=>window.cbtUser),null,'ordinary web login waits behind the class gate');
  await webPage.evaluate(()=>window.testServerDate='Mon, 19 Oct 2026 00:00:00 GMT');
  await webPage.clock.setSystemTime(new Date('2026-10-19T01:10:00Z'));await webPage.clock.runFor(1100);
  assert.ok(await webPage.locator('#schoolGate').isVisible(),'changing the browser device clock cannot bypass the server-anchored class gate');
  await webContext.close();
  const maintenanceContext=await browser.newContext({viewport:{width:375,height:812},serviceWorkers:'block'});
  const maintenancePage=await maintenanceContext.newPage();
  maintenancePage.on('pageerror',e=>errors.push(e.message));
  let artRequests=0;
  await maintenancePage.route('**/assets/maintenance.webp',route=>{
   artRequests++;
   return route.continue();
  });
  await maintenancePage.clock.install({time:new Date('2026-10-18T00:00:00Z')});
  await maintenancePage.goto(url);await maintenancePage.waitForFunction(()=>window.cbtAppReady);
  assert.equal(artRequests,0,'normal login does not request maintenance art');
  await maintenancePage.locator('#authEmailToggle').click();
  await maintenancePage.evaluate(()=>{
   window.testBlocked=false;window.testSchoolPolicy={enabled:false,exemptDates:[],maintenanceSelected:true,maintenanceTargets:['allowed-fixture']};window.cbtSyncNow=()=>{};
   window.setTestMaintenance=targeted=>{
    const policy=window.testSchoolPolicy={...window.testSchoolPolicy,maintenanceTargets:targeted?['allowed-fixture']:['other']};
    window.testSchoolListener({exists:true,data:()=>policy,metadata:{fromCache:false,hasPendingWrites:false}});
   };
  });
  await maintenancePage.locator('#authEmail').fill('i.taigo921+different@gmail.com');
  await maintenancePage.locator('#authPassword').fill('synthetic-password');
  await maintenancePage.locator('#emailLoginBtn').click();
  const maintenanceGate=maintenancePage.locator('#schoolGate');
  await maintenanceGate.waitFor({state:'visible'});
  assert.equal(await maintenancePage.locator('#schoolGateTitle').textContent(),'大型アップデート中です');
  const maintenanceImage=maintenancePage.locator('#schoolGateImage');
  await maintenancePage.waitForFunction(()=>document.getElementById('schoolGateImage').naturalWidth===720);
  assert.equal(await maintenanceImage.getAttribute('src'),'./assets/maintenance.webp');
  assert.equal(await maintenanceImage.getAttribute('alt'),'おじぎをして謝る歯のキャラクター');
  for(const viewport of [{width:375,height:812},{width:812,height:375},{width:1280,height:900}]){
   await maintenancePage.setViewportSize(viewport);
   const image=await maintenanceImage.boundingBox();
   const card=await maintenanceGate.locator('.school-card').boundingBox();
   assert.equal(await maintenanceGate.evaluate(node=>node.scrollWidth),viewport.width);
   assert.ok(image.width>0&&Math.abs(image.width-image.height)<1);
   assert.ok(image.y>=0&&image.y+image.height<=card.y+1);
   if(viewport.width===375){
    assert.equal(image.width,375);
    assert.ok(image.y+image.height/2<viewport.height/2);
   }
  }
  await maintenancePage.setViewportSize({width:375,height:812});
  assert.equal(await maintenancePage.evaluate(()=>window.testProfileReads),0);
  await maintenancePage.waitForFunction(()=>window.testActivityWrites===1);
  await maintenancePage.clock.fastForward(10*60000);
  assert.equal(await maintenancePage.evaluate(()=>window.testActivityWrites),1,'maintenance heartbeat uses the existing write throttle');
  await maintenancePage.clock.fastForward(61*60000);
  await maintenancePage.waitForFunction(()=>window.testActivityWrites===2);
  await maintenancePage.evaluate(()=>window.setTestMaintenance(false));
  await maintenanceGate.waitFor({state:'hidden'});
  await maintenancePage.waitForFunction(()=>document.getElementById('authGate').classList.contains('ok'));
  await maintenancePage.evaluate(()=>{startTimer();window.setTestMaintenance(true);});
  await maintenanceGate.waitFor({state:'visible'});
  assert.equal(await maintenancePage.evaluate(()=>window.cbtUser.uid),'allowed-fixture');
  assert.equal(await maintenancePage.evaluate(()=>timer.running),false,'maintenance pauses the question timer');
  await maintenancePage.evaluate(()=>window.setTestMaintenance(false));
  await maintenanceGate.waitFor({state:'hidden'});
  assert.equal(await maintenancePage.evaluate(()=>timer.running),true,'maintenance release resumes the question timer');
  await maintenancePage.evaluate(()=>window.setTestMaintenance(true));
  await maintenancePage.evaluate(()=>{window.testAccessDelay=new Promise(resolve=>window.finishAccessCheck=resolve);authCallback(fakeAuth.currentUser);});
  await maintenancePage.clock.runFor(1500);
  assert.ok(await maintenanceGate.isVisible(),'maintenance remains visible during same-account reauthentication');
  await maintenancePage.evaluate(()=>{window.finishAccessCheck();window.testAccessDelay=null;});
  await maintenancePage.waitForFunction(()=>window.testSchoolListener!==null);
  await maintenancePage.evaluate(()=>window.setTestMaintenance(false));
  await maintenanceGate.waitFor({state:'hidden'});
  await maintenancePage.waitForFunction(()=>document.getElementById('authGate').classList.contains('ok'));
  await maintenanceContext.close();
  for(const width of [390,1024]){
   const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
   await context.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
   let page=await context.newPage();await page.clock.install({time:new Date('2026-10-18T00:00:00Z')});page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url);await page.waitForFunction(()=>window.cbtAppReady);
   assert.ok(await page.locator('#authEmailBox').isVisible(),'standalone form works without Google SDK');
   assert.ok(await page.locator('#blockedLoginImage').isHidden());
   assert.equal(await page.locator('#schoolGateImage').getAttribute('src'),null,'ordinary login does not fetch class animation');
   const login=async email=>{await page.locator('#authEmail').fill(email);await page.locator('#authPassword').fill('synthetic-password');await page.locator('#emailLoginBtn').click();};
   if(width===390){
    await page.setViewportSize({width:375,height:812});
    for(const id of ['emailLoginBtn','emailSetupBtn']){
     assert.ok(await page.locator('#'+id).evaluate(button=>{
      const label=document.createRange();
      label.selectNodeContents(button);
      const bounds=button.getBoundingClientRect();
      return label.getClientRects().length===1 && button.scrollWidth<=button.clientWidth &&
        bounds.left>=0 && bounds.right<=innerWidth;
     }),id+' label fits on one line at 375px');
    }
    for(const [code,message] of [
     ['auth/invalid-credential','パスワードが違うか、まだ設定されていません。「パスワード設定・再設定」から設定し直せます。'],
     ['auth/network-request-failed','通信できませんでした。電波の良いところで、もう一度お試しください。']
    ]){
     await page.evaluate(code=>{window.testEmailSignInError=code;},code);
     await login('i.taigo921+blocked@gmail.com');
     await page.waitForFunction(message=>document.getElementById('authErr').textContent===message,message);
     assert.ok(await page.locator('#authErr').evaluate(error=>{
      const card=error.closest('.auth-card');
      const bounds=error.getBoundingClientRect();
      const visible=card.getBoundingClientRect();
      const tolerance=0.5;
      return bounds.width>0 && bounds.height>0 &&
        bounds.top>=Math.max(0,visible.top)-tolerance && bounds.bottom<=Math.min(innerHeight,visible.bottom)+tolerance &&
        bounds.left>=Math.max(0,visible.left)-tolerance && bounds.right<=Math.min(innerWidth,visible.right)+tolerance;
     }),code+' error fits inside the visible card and viewport at 375×812');
    }
    await page.evaluate(()=>{window.testEmailSignInError=null;});
    await page.setViewportSize({width,height:844});
   }
   await login('i.taigo921+blocked@gmail.com');
   await page.waitForFunction(()=>document.getElementById('blockedLoginImage').naturalWidth===320);
   assert.ok(await page.locator('#blockedLoginImage').isVisible());
   assert.ok(await page.locator('#blockedLoginImage').evaluate(image=>image.complete),'blocked GIF loads without autoplay');
   assert.equal(await page.evaluate(()=>localStorage.getItem(BLOCKED_LOGIN_NOTICE_KEY)),'1');
   assert.equal(await page.evaluate(()=>window.cbtUser),null);
   // A restored Firebase user must not dismiss a confirmed stop while the server check is pending.
   await page.evaluate(()=>{
    window.testAccessDelay=new Promise(resolve=>window.finishAccessCheck=resolve);
    fakeAuth.currentUser={uid:'blocked-fixture',email:'i.taigo921+blocked@gmail.com',emailVerified:true};authCallback(fakeAuth.currentUser);
   });
   assert.ok(await page.locator('#blockedLoginImage').isVisible(),'confirmed stop remains visible during auth recheck');
   await page.clock.runFor(30000);
   assert.ok(await page.locator('#blockedLoginImage').isVisible(),'blocked animation persists after 30 seconds');
   await page.evaluate(()=>{window.finishAccessCheck();window.testAccessDelay=null;});
   await page.waitForFunction(()=>fakeAuth.currentUser===null);
   await page.reload();await page.locator('#blockedLoginImage').waitFor({state:'visible'});
   assert.ok(await page.locator('#authGate .auth-card').isHidden(),'relaunch shows GIF before another sign-in');
   await page.locator('#blockedLoginBack').click();assert.ok(await page.locator('#authGate').isVisible());
   assert.equal(await page.evaluate(()=>localStorage.getItem(BLOCKED_LOGIN_NOTICE_KEY)),'1','back only dismisses current view');
   await page.reload();await page.locator('#blockedLoginImage').waitFor({state:'visible'});
   // A new browser context with retained storage models closing and reopening the app.
   const storageState=await context.storageState();await context.close();
   const reopened=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',storageState});
   await reopened.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
   page=await reopened.newPage();await page.clock.install({time:new Date('2026-10-18T00:00:00Z')});page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
   await page.locator('#blockedLoginImage').waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>window.cbtUser),null,'display hint never authorizes access');
   await page.locator('#blockedLoginBack').click();await page.evaluate(()=>{window.testBlocked=false;window.cbtSyncNow=()=>{};});
   await login('i.taigo921+different@gmail.com');
   await page.waitForFunction(()=>document.getElementById('authGate').classList.contains('ok'));
   assert.equal(await page.evaluate(()=>window.cbtUser.uid),'allowed-fixture');
   assert.equal(await page.evaluate(()=>localStorage.getItem(BLOCKED_LOGIN_NOTICE_KEY)),null,'confirmed authorized login clears notice');
   await page.reload();await page.waitForFunction(()=>window.cbtAppReady);
   assert.ok(await page.locator('#blockedLoginImage').isHidden());assert.ok(await page.locator('#authEmailBox').isVisible());
   // Actual login handler must defer private reads during class, then open at the break.
   await page.clock.setSystemTime(new Date('2026-10-19T01:09:59Z'));
   await page.evaluate(()=>window.cbtSyncNow=()=>{});
   await page.evaluate(()=>{window.testBlocked=false;window.testSchoolPolicy={enabled:true,exemptDates:[]};});
   const beforeReads=await page.evaluate(()=>window.testProfileReads);
   await login('i.taigo921+different@gmail.com');
   await page.locator('#schoolGate').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('schoolGateImage').naturalWidth===320);
   assert.ok(await page.locator('#schoolGateImage').evaluate(image=>image.complete),'class GIF loads without autoplay');
   const imageBounds=await page.locator('#schoolGateImage').boundingBox();
   assert.deepEqual(imageBounds,{x:0,y:0,width,height:844},'class animation fills the viewport');
   assert.equal(await page.locator('#schoolGateImage').evaluate(n=>getComputedStyle(n).objectFit),'cover');
   assert.equal(await page.locator('#schoolGateTitle').textContent(),'授業中のため利用を制限しています');
   assert.match(await page.locator('#schoolGateMessage').textContent(),/10:10/);
   await page.screenshot({path:`/tmp/class-gif-${width}.png`});
   assert.equal(await page.evaluate(()=>document.getElementById('authGate').inert),true,'underlying login cannot receive keyboard input');
   assert.equal(await page.evaluate(()=>window.cbtUser),null,'class login waits before profile reads');
   assert.equal(await page.evaluate(()=>window.testProfileReads),beforeReads,'no private reads while class is active');
   await page.clock.runFor(1100);
   await page.waitForFunction(()=>document.getElementById('authGate').classList.contains('ok'));
   assert.ok(await page.locator('#schoolGate').isHidden(),'10:10 break automatically opens');
   assert.equal(await page.locator('#schoolGateImage').getAttribute('src'),null,'break removes the class animation');
   assert.equal(await page.evaluate(()=>document.getElementById('authGate').inert),false);
   await page.clock.fastForward(15*60000);await page.clock.runFor(1100);
   assert.ok(await page.locator('#schoolGate').isVisible(),'10:25 locks an already open app');
   assert.equal(await page.evaluate(()=>window.cbtUser.uid),'allowed-fixture','class pause keeps the account and records');
   await page.evaluate(()=>{window.testAccessDelay=new Promise(resolve=>window.finishAccessCheck=resolve);authCallback(fakeAuth.currentUser);});
   assert.ok(await page.locator('#schoolGate').isVisible(),'class animation persists during same-account reauthentication');
   await page.clock.runFor(30000);
   assert.ok(await page.locator('#schoolGateImage').isVisible(),'class animation remains visible after 30 seconds');
   await page.evaluate(()=>{window.finishAccessCheck();window.testAccessDelay=null;});
   await page.waitForFunction(()=>window.testSchoolListener!==null);
   await assert.rejects(()=>page.evaluate(()=>window.cbtCloud.setSchoolPolicy({enabled:false,exemptDates:[]})),'regular learner cannot change policy');
   await assert.rejects(()=>page.evaluate(()=>window.cbtCloud.releaseSchoolClass()),'only the owner can release a class');
   await page.clock.fastForward(90*60000);await page.clock.runFor(1100);
   assert.ok(await page.locator('#schoolGate').isHidden(),'11:55 unlocks automatically');
   await page.evaluate(()=>{schoolPolicy={enabled:true,exemptDates:[20261019]};});
   await page.clock.fastForward(60*60000);
   assert.ok(await page.locator('#schoolGate').isHidden(),'registered school holiday stays open');
   await page.evaluate(()=>{schoolPolicy={enabled:true,exemptDates:[]};});
   await page.clock.runFor(1000);
   assert.ok(await page.locator('#schoolGate').isVisible());
   await page.evaluate(()=>{const policy={enabled:true,exemptDates:[],releasedPeriod:currentSchoolPeriodKey()};window.testSchoolPolicy=policy;window.testSchoolListener({exists:true,data:()=>policy,metadata:{fromCache:false,hasPendingWrites:false}});});
   await page.locator('#schoolGate').waitFor({state:'hidden'});
   await page.clock.fastForward(105*60000);await page.clock.runFor(1100);
   assert.ok(await page.locator('#schoolGate').isVisible(),'the next class locks again after an early release');
   await page.locator('#schoolLogout').click();
   await page.locator('#schoolGate').waitFor({state:'hidden'});
   await login('itaigo921@gmail.com');
   await page.waitForFunction(()=>document.getElementById('authGate').classList.contains('ok'));
   assert.ok(await page.locator('#schoolGate').isHidden(),'verified owner bypasses class lock');
   await page.evaluate(async()=>{showOnly('accessAdmin');await renderSchoolSettings();});
   await page.locator('#schoolReleaseClass').click();
   await page.waitForFunction(()=>document.getElementById('schoolReleaseStatus').textContent.includes('解除しました'));
   assert.equal(await page.evaluate(()=>window.testSchoolPolicy.releasedPeriod),202610194);
   assert.equal(await page.locator('#schoolReleaseClass').textContent(),'この授業は解除済み');
   assert.ok(await page.locator('#schoolReleaseClass').isDisabled());
   await page.locator('#schoolExemptDate').fill('2026-10-20');await page.locator('#schoolAddDate').click();
   await page.waitForFunction(()=>document.getElementById('schoolAdminStatus').textContent==='保存しました');
   assert.deepEqual(await page.evaluate(()=>window.testSchoolPolicy.exemptDates),[20261020]);
   assert.equal(await page.evaluate(()=>window.testSchoolPolicy.releasedPeriod),202610194,'editing school holidays preserves the temporary release');
   await page.locator('#schoolExemptList button').click();
   await page.waitForFunction(()=>window.testSchoolPolicy.exemptDates.length===0);
   await page.locator('#schoolEnabled').uncheck();
   await page.waitForFunction(()=>window.testSchoolPolicy.enabled===false);
   assert.equal(await page.evaluate(()=>window.testSchoolPolicy.updatedBy),'blocked-fixture');
   await page.route('**/assets/maintenance.webp',route=>route.abort());
   await page.locator('#maintenancePreview').click();
   assert.equal(await page.locator('#schoolGateTitle').textContent(),'大型アップデート中です');
   await page.locator('#schoolGateImage').waitFor({state:'hidden'});
   assert.equal(await page.locator('#schoolGateImage').getAttribute('src'),null);
   assert.ok(await page.locator('#schoolGateTitle').isVisible());
   await page.locator('#maintenancePreviewClose').click();
   assert.ok(await page.locator('#schoolGate').isHidden());
   assert.equal(await page.evaluate(()=>window.testSchoolPolicy.maintenance===true),false,'preview only changes local display');
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('#maintenanceToggle').click();
   await page.waitForFunction(()=>document.getElementById('maintenanceState').textContent==='オン（全員）');
   assert.ok(await page.locator('#schoolGate').isHidden(),'admin bypasses maintenance');
   await page.evaluate(async()=>{
    window.testAccessUserReads=0;
    window.cbtCloud.fetchAccessUsers=async()=>{
     window.testAccessUserReads++;
     return [
      {uid:window.cbtUser.uid,username:'管理者'},
      {uid:'allowed-fixture',username:'<学習者>',email:'learner@example.test'}
     ];
    };
    await renderAccessAdmin();
   });
   await page.locator('#maintenanceSelected').check();
   const targetList=page.locator('#maintenanceTargetList');
   assert.equal(await targetList.locator('input').count(),1);
   assert.equal(await targetList.locator('b').textContent(),'<学習者>');
   assert.equal(await targetList.locator('small').textContent(),'learner@example.test');
   for(const input of [page.locator('#maintenanceAll'),page.locator('#maintenanceSelected'),targetList.locator('input')]){
    const box=await input.boundingBox();
    assert.equal(box.width,20);
    assert.equal(box.height,20);
   }
   assert.ok((await targetList.locator('label').boundingBox()).height>=44);
   await page.locator('#maintenanceSelectAll').click();
   assert.match(await page.locator('#maintenanceTargetCount').textContent(),/選択中 1人/);
   await page.locator('#maintenanceClearTargets').click();
   await page.locator('#maintenanceUpdate').click();
   assert.equal(await page.locator('#maintenanceStatus').textContent(),'出す人を選んでください');
   await targetList.locator('input').check();
   assert.ok(await page.locator('#maintenanceUnsaved').isVisible());
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('#maintenanceUpdate').click();
   await page.waitForFunction(()=>document.getElementById('maintenanceState').textContent==='オン（1人）');
   assert.equal(await page.evaluate(()=>window.testAccessUserReads),1);
   assert.equal(await page.evaluate(()=>window.testSchoolPolicy.maintenance),false);
   await page.locator('#accessAdminBack').click();
   assert.ok(await page.locator('#maintenanceHomeNotice').isVisible());
   assert.equal(await page.locator('#maintenanceHomeNotice').textContent(),'メンテナンス中（選んだ1人は使えません）');
   await reopened.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS web and standalone login flow: server-anchored class lock, device-clock tamper resistance, block -> signout -> reload/reopen GIF, automatic break/start, owner bypass, school settings controls; phone/tablet');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
