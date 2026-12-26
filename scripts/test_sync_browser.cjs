// Isolated browser smoke test. No real auth, Firebase requests, or user data.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const noticesSource=fs.readFileSync(path.join(root,'features/whats-new/whats-new.js'),'utf8');
const noticesArray=noticesSource.match(/const WHATS_NEW\s*=\s*(\[[\s\S]*?^\s*\]);/m)?.[1];
const noticeIds=noticesArray?Array.from(require('node:vm').runInNewContext(noticesArray),notice=>notice.id):[];
assert.ok(noticeIds.length>0,'WHATS_NEW must define at least one notice');
assert.ok(noticeIds.every(id=>typeof id==='string'&&id.length>0),'Every WHATS_NEW notice must have an ID');
const server=http.createServer((req,res)=>{
 const file=path.join(root,decodeURIComponent(req.url.split('?')[0])==='/'?'index.html':decodeURIComponent(req.url.split('?')[0]));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 if(file.endsWith('index.html')){
  let html=fs.readFileSync(file,'utf8').replace(/<script src="https:[^>]+><\/script>/g,'');
  html=html.replace(/<!-- ▼ ログイン＆ランキング ロジック（Firebase） -->[\s\S]*?<\/script>/,'<script>window.cbtUser={uid:"sync-test",extraMaterials:true};document.getElementById("authGate").classList.add("ok");</script>');
  res.setHeader('Content-Type','text/html');res.end(html);return;
 }
 res.setHeader('Content-Type',file.endsWith('.json')?'application/json':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webp')?'image/webp':file.endsWith('.mp4')?'video/mp4':file.endsWith('.gif')?'image/gif':'application/octet-stream');fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{});
 try{
  const pages=[],errors=[];
  for(const count of [1977,1692]){
   const context=await browser.newContext({viewport:{width:count===1977?390:1024,height:844},serviceWorkers:'block'});
   await context.addInitScript(ids=>{
    for(const id of ids){
      localStorage.setItem('togo_whats_new_read_v1_'+id,'1');
    }
   },noticeIds);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.cbtAppReady);
   const initialRank=await page.evaluate(()=>{
    game.xp=23609;renderGameCard();
    return {rank:el('gameRank').textContent,level:el('gameLevel').textContent,xp:game.xp,rows:el('rankGuideRows').children.length,thresholds:rankStepsWithXp().map(step=>step.xp)};
   });
   assert.equal(initialRank.rank,'シルバー3');assert.equal(initialRank.level,'41');assert.equal(initialRank.xp,23609);assert.equal(initialRank.rows,32);
   const loadedRank=await page.evaluate(async()=>{await loadBookQuestions('book2');renderGameCard();return {rank:el('gameRank').textContent,thresholds:rankStepsWithXp().map(step=>step.xp)};});
   assert.equal(loadedRank.rank,initialRank.rank);assert.deepEqual(loadedRank.thresholds,initialRank.thresholds);
   await page.evaluate(count=>{
    statsByBook.book1=emptyStats();statsByBook.book1.perQ.test={correct:count,wrong:0,last:'correct',xpV:true,times:[],history:[]};statsByBook.book1.answered=count;statsByBook.book1.correct=count;stats=statsByBook.book1;saveStats();
    game.xp=count===1977?13179:11294;saveGame();
    safeSet(mockKeyFor(5),{index:count===1977?2:0,updatedAt:count,answers:count===1977?{1:{picked:'A',answered:true,updatedAt:1},2:{picked:'C',answered:true,updatedAt:2}}:{}});
    safeSet(sessionStoreKey('book1'),{uids:['test'],idx:0,resumeIdx:0,records:[],updatedAt:count,mode:'review',book:'book1'});
    renderHome();
   },count);pages.push(page);
  }
  let remote=null;
  for(const page of pages){
   const regularBefore=await page.evaluate(()=>({answered:statsByBook.book1.answered,xp:game.xp}));
   await page.evaluate(()=>{window.cbtUser={uid:'dictionary-integration',extraMaterials:true};switchBook('dictionary');});
   await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('956'));
   assert.ok(await page.locator('#dictionaryHome').isVisible());
   assert.equal(await page.locator('#listBtn').isVisible(),false);
   assert.equal(await page.locator('#resetStatsBtn').isVisible(),false);
   await page.locator('#statsBtn').click();
   assert.ok(await page.locator('#stats').isVisible());
   await page.locator('#homeBtn').click();
   assert.ok(await page.locator('#dictionaryHome').isVisible(),'analysis returns to the original material tab');
   await page.locator('#dictionaryStart').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'A001');
   assert.ok(await page.locator('#dictionaryQuestionText .qtext').isVisible());
   await page.locator('#dictionaryChoices button[data-choice="B"]').click();await page.locator('#dictionarySubmit').click();
   assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
   assert.ok(await page.locator('#dictionaryExplanationText .exp-intro').first().isVisible());
   assert.deepEqual(await page.evaluate(()=>({answered:statsByBook.book1.answered,xp:game.xp})),regularBefore,'dictionary result stays outside regular progress and XP');
   await page.evaluate(()=>{window.cbtUser={uid:'sync-test',extraMaterials:true};switchBook('book1');});
  }
  for(const page of pages){
   await page.exposeFunction('testRead',()=>remote);
   await page.exposeFunction('testSave',async payload=>{remote=await page.evaluate(([remote,payload])=>encodeCloudProgress(cbtMergePayloads(remote?decodeCloudProgress(remote):{},payload)),[remote,payload]);return remote;});
   await page.evaluate(()=>{window.syncTransportCounts={read:0,save:0};window.cbtCloud={readLatest:()=>{window.syncTransportCounts.read++;return window.testRead();},save:p=>{window.syncTransportCounts.save++;return window.testSave(p);}};});
   await page.locator('#syncNowBtn').click();await page.waitForFunction(()=>document.getElementById('cloudStatus').textContent.includes('同期版'));
  }
  for(const page of pages){
   const payload=await page.evaluate(()=>cbtFullPayload());
   assert.equal(payload.books.book1.answered,1977);assert.equal(payload.books.book1.correct,1977);assert.equal(payload.books.book1.accuracy,100);assert.equal(payload.books.book1.perQ.test.c,1977);assert.equal(payload.game.xp,13179);assert.equal(payload.mockExams[5].index,2);assert.equal(payload.sessions.book1.updatedAt,1977);
   assert.deepEqual(await page.evaluate(()=>window.syncTransportCounts),{read:0,save:1});
   assert.ok(await page.evaluate(()=>localStorage.getItem('togo_sync_backup_20260923_sync-test')));
  }
  const page=pages[0],download=page.waitForEvent('download');await page.locator('#exportProgressBtn').click();assert.match((await download).suggestedFilename(),/^toGO-progress-/);
  await pages[1].evaluate(()=>{window.cbtCloud.save=async()=>{throw {code:'permission-denied'};};});
  await pages[1].locator('#syncNowBtn').click();await pages[1].waitForFunction(()=>document.getElementById('cloudStatus').textContent.includes('permission-denied'));
  assert.equal(await pages[1].evaluate(()=>cbtFullPayload().books.book1.answered),1977);
  await pages[1].evaluate(()=>{window.cbtCloud.save=async()=>{throw {code:'resource-exhausted',message:'Quota exceeded.'};};});
  await pages[1].locator('#syncNowBtn').click();await pages[1].waitForFunction(()=>document.getElementById('cloudStatus').textContent.includes('約1時間後に自動再試行'));
  const quotaDelay=await pages[1].evaluate(()=>_syncBlockedUntil-Date.now());
  assert.ok(quotaDelay>=55*60*1000&&quotaDelay<=66*60*1000,'quota errors use an hour-scale retry instead of a retry storm');
  await pages[1].evaluate(()=>cloudSyncSoon());
  assert.match(await pages[1].locator('#cloudStatus').textContent(),/約1時間後に自動再試行/,'local changes keep the quota warning and backoff');
  await page.evaluate(()=>{window.cbtCloud=null;clearTimeout(_syncT);});
  await page.evaluate(async()=>{
   await switchBook('book1');
   const uid=qkey(DEFAULT_QUESTIONS_BY_BOOK.book1[0]),now=Date.now();
   stats.perQ[uid]={correct:3,wrong:1,last:'correct',times:[],pre:[],post:[],fav:false,xpV:1,rankV:1,history:[
    {correct:true,at:now-4*86400000},{correct:false,at:now-3*86400000},{correct:true,at:now-2*86400000},{correct:true,at:now-86400000}
   ]};
   stats.rankAttempts=[];
   const p=planFor();p.active=true;p.items[uid]={round:3,stage:2,due:dateKey(),last:addPlanDays(dateKey(),-1),correctStreak:2,correctStreakDate:addPlanDays(dateKey(),-1),mastered:false,completed:false,explained:false,updatedAt:now};
   startSingle(uid,'list');
  });
  assert.ok(await page.locator('#qProgress').isHidden(),'question progress stays hidden before answering');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'question progress fits phone viewport');
  await page.evaluate(()=>{picked=byUid(session.uids[0]).answer;submit(false);});
  assert.match(await page.locator('#qProgress').textContent(),/正解 4回.*回答 5回.*○ 3連続.*ルート完了.*3回連続正解を達成/s);
  assert.ok(await page.locator('#qProgress').isVisible(),'question progress appears with the explanation');
  assert.equal(await page.locator('#qProgress .question-result-dot').count(),5);
  await page.evaluate(()=>{
    const record=session.records.at(-1),item=planFor().items[record.uid];
    Object.assign(item,{correctStreak:2,explained:false,mastered:false,completed:false,due:dateKey()});
    record.planItemBeforeFeedback={...item};session.mode='plan';el('postConf').classList.remove('hidden');renderQuestionProgress(record.uid,rec(record.uid));
  });
  await page.locator('#postConf [data-oc="explained"]').click();
  assert.deepEqual(await page.evaluate(()=>{const item=planFor().items[session.records.at(-1).uid];return {explained:item.explained,mastered:item.mastered,due:item.due};}),{explained:true,mastered:true,due:'9999-12-31'});
  assert.match(await page.locator('#qProgress').textContent(),/ルート完了.*誤答理由まで説明できる/s);
  assert.equal(await page.locator('#qProgress .question-result-dot.ok').count(),4);
  assert.equal(await page.locator('#qProgress .question-result-dot.ng').count(),1);
  for(const book of ['book1','book2']){
   const result=await page.evaluate(async book=>{
    await switchBook(book);startSession('order');
    picked=byUid(session.uids[0]).answer;submit(false);const correct=session.records.at(-1).correct;next();
    const q=byUid(session.uids[session.idx]);picked=Object.keys(q.choices).find(k=>k!==q.answer);submit(false);const wrong=!session.records.at(-1).correct;next();
    submit(true);const skipped=session.records.at(-1).skip;saveSession();const count=session.records.length;
    renderHome();resumeSession();return {correct,wrong,skipped,count,resumed:session.records.length};
   },book);
   assert.deepEqual(result,{correct:true,wrong:true,skipped:true,count:3,resumed:3});
  }
  for(const page of pages){
   await page.evaluate(()=>{
    window.cbtCloud=null;clearTimeout(_syncT);
    for(const q of DEFAULT_QUESTIONS_BY_BOOK.book1.slice(0,3)){
    const uid=qkey(q);
    statsByBook.book1.perQ[uid]={correct:1,wrong:0,last:'correct',times:[],history:[]};
    }
    openStudyPlan();startRouteReview();
   });
   await page.locator('#routeBackBtn').waitFor({state:'visible'});
   await page.evaluate(()=>{picked=byUid(session.uids[session.idx]).answer;submit(false);});
   const before=await page.evaluate(()=>({saved:safeGet(routeReviewSessionKey()),plan:JSON.stringify(studyPlans)}));
   await page.locator('#routeBackBtn').click();
   assert.ok(await page.locator('#studyPlan').isVisible());
   assert.ok(await page.locator('#footer').isHidden());
   assert.ok(await page.locator('#routeBackBtn').isHidden());
   const after=await page.evaluate(()=>({saved:safeGet(routeReviewSessionKey()),plan:JSON.stringify(studyPlans),running:timer.running}));
   assert.equal(after.saved.resumeIdx,before.saved.resumeIdx);
   assert.equal(after.saved.records.length,before.saved.records.length);
   assert.equal(after.plan,before.plan);assert.equal(after.running,false);
   await page.locator('#planReviewBtn').click();
   assert.equal(await page.evaluate(()=>session.idx),before.saved.resumeIdx);
  }
  for(const page of pages){
   await page.evaluate(()=>{
    const uids=DEFAULT_QUESTIONS_BY_BOOK.book1.slice(3,6).map(qkey);
    planFor().assignments[dateKey()]={done:true,uids:[],completedUids:{}};
    session={mode:'plan',extra:true,endless:true,uids,planFreshUids:uids.slice(),bookByUid:Object.fromEntries(uids.map(uid=>[uid,'book1'])),assignmentDate:dateKey(),idx:0,resumeIdx:0,records:[],sessionCorrect:0};
    saveSession();renderQuestion();picked=byUid(uids[0]).answer;submit(false);
   });
   const before=await page.evaluate(()=>safeGet(sharedPlanSessionKey()));
   await page.locator('#routeBackBtn').click();
   assert.ok(await page.locator('#studyPlan').isVisible());
   const after=await page.evaluate(()=>safeGet(sharedPlanSessionKey()));
   assert.equal(after.endless,true);assert.equal(after.resumeIdx,before.resumeIdx);
   assert.deepEqual(after.records.map(({explanationTime,...record})=>record),before.records.map(({explanationTime,...record})=>record));
  }
  for(const page of pages){
   await page.evaluate(()=>openStudyPlan());
   const beforePaper=await page.evaluate(()=>JSON.stringify({stats:statsByBook,game,assignments:planFor().assignments,saved:safeGet(sharedPlanSessionKey())}));
   await page.locator('#paperProgressPanel summary').click();
   await page.locator('#paperBook').selectOption('book2');
   await page.waitForFunction(()=>document.querySelector('#paperThrough option[value="E-1"]'));
   await page.locator('#paperThrough').selectOption('E-1');
   await page.locator('#paperMastery').selectOption('mastered');
   await page.locator('#paperApply').click();
   assert.ok((await page.locator('#paperRegistered').textContent()).includes('本の登録済み'));
   assert.equal(await page.evaluate(()=>JSON.stringify({stats:statsByBook,game,assignments:planFor().assignments,saved:safeGet(sharedPlanSessionKey())})),beforePaper);
   assert.ok(await page.evaluate(()=>Object.values(planFor().paperProgress).every(x=>x.round===5)));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'paper controls fit viewport');
  }
  for(const page of pages){
   await page.evaluate(()=>{window.cbtCloud=null;clearTimeout(_syncT);});
   await page.evaluate(()=>switchBook('mock'));
   assert.equal(await page.locator('#mockSubjectSelect option').count(),22);
   await page.locator('#mockSubjectSelect').selectOption('冠橋義歯学');
   await page.locator('[data-mock-subject-mode="exam"]').click();
   const sourceBefore=await page.evaluate(()=>JSON.stringify([1,2,3,4,5,6].map(block=>safeGet(mockKeyFor(block)))));
   await page.locator('#mockSubjectStart').click();
   assert.ok(await page.locator('#mockSubjectPractice').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'subject practice fits viewport');
   assert.ok(await page.locator('#mockSubjectResult').isHidden());
   const firstAnswer=await page.evaluate(()=>mockSubjectSession.qs[0].answer);
   await page.locator(`#mockSubjectChoices button[data-choice="${firstAnswer}"]`).click();
   await page.locator('#mockSubjectBack').click();
   await page.locator('#mockSubjectStart').click();
   assert.equal(await page.locator('#mockSubjectChoices .selected').getAttribute('data-choice'),firstAnswer);
   await page.locator('#mockSubjectSubmit').click();
   await page.reload();await page.waitForFunction(()=>window.cbtAppReady);
   await page.evaluate(()=>switchBook('mock'));
   await page.locator('#mockSubjectSelect').selectOption('冠橋義歯学');
   await page.locator('#mockSubjectStart').click();
   assert.equal(await page.evaluate(()=>Object.values(mockSubjectSession.answers).filter(a=>a.answered).length),1);
   assert.ok(await page.locator('#mockSubjectResult').isHidden());
   const remaining=await page.evaluate(()=>mockSubjectSession.qs.length-1);
   for(let i=0;i<remaining;i++){
    const answer=await page.evaluate(()=>{const s=mockSubjectSession;return s.qs.find(q=>!s.answers[q.key]?.answered).answer;});
    await page.locator(`#mockSubjectChoices button[data-choice="${answer}"]`).click();
    await page.locator('#mockSubjectSubmit').click();
    if(i<remaining-1)assert.ok(await page.locator('#mockSubjectResult').isHidden());
   }
   assert.ok(await page.locator('#mockSubjectResult').isVisible());
   assert.ok(await page.locator('#mockSubjectSubmit').isHidden());
   assert.match(await page.locator('#mockSubjectProgress').textContent(),/終了/);
   await page.locator('#mockSubjectReview button').last().click();
   assert.equal(await page.locator('#mockSubjectChoices button:enabled').count(),0);
   assert.equal(await page.evaluate(()=>JSON.stringify([1,2,3,4,5,6].map(block=>safeGet(mockKeyFor(block))))),sourceBefore);
   assert.ok(await page.locator('#mockSubjectExplanationText .exp-item').first().isVisible());assert.equal(await page.locator('#mockSubjectImage').isVisible(),false);
   await page.locator('#mockSubjectBack').click();
   await page.evaluate(()=>{window.cbtUser={uid:'another-user'};renderMockHome();});
   await page.locator('#mockSubjectSelect').selectOption('冠橋義歯学');
   assert.equal(await page.locator('#mockSubjectStart').textContent(),'この科目を解く');
  }
  for(const page of pages){
   const values=await page.evaluate(async()=>{
    window.cbtUser={uid:'ranking-test',email:'member@example.test',emailVerified:true,allowed:true};
    leaderboardUsersCache=null;
    window.cbtCloud={fetchLeaderboard:async()=>[{uid:'ranking-test',username:'Test',books:{book1:{answered:10,correct:9},book2:{answered:30,correct:15}}}]};
    const result=[];
    for(const book of ['book1','book2']){
     activeBook=book;lbMetric='answered';await renderLeaderboard();result.push(el('lbBody').querySelector('.lb-val').textContent);
     lbMetric='accuracy';await renderLeaderboard();result.push(el('lbBody').querySelector('.lb-val').textContent);
    }
    return result;
   });
   assert.deepEqual(values,['40問','60%','40問','60%']);
   await page.evaluate(()=>switchBook('book1'));
   assert.ok(await page.locator('#rankBtn').isVisible());assert.ok(await page.locator('#accessAdminBtn').isHidden());
   assert.equal(await page.locator('#lbVisibility').count(),0);
   await page.locator('#rankBtn').click();await page.locator('#leaderboard .lb-row').waitFor({state:'visible'});
   assert.equal(await page.locator('#lbPrivacyBack').count(),0);
   await page.locator('#lbRefresh').click();await page.locator('#leaderboard .lb-row').waitFor({state:'visible'});

  }
  for(const page of pages){
   const failure=await page.evaluate(async()=>{
    window.cbtUser={uid:'owner',email:'itaigo921@gmail.com',emailVerified:true,allowed:true};
    window.selfPublishAttempts=0;lbMetric='answered';
    window.cbtCloud={refreshLeaderboardMembers:async()=>{throw {code:'permission-denied'};},publishLeaderboard:async()=>{window.selfPublishAttempts++;},fetchLeaderboard:async()=>[]};
    await openLeaderboard();return {text:el('lbBody').textContent,attempts:window.selfPublishAttempts};
   });
   assert.match(failure.text,/成績反映に失敗/);assert.match(failure.text,/permission-denied/);assert.equal(failure.attempts,1,'self publication still attempted after seed failure');
   await page.evaluate(async()=>{window.cbtCloud.refreshLeaderboardMembers=async()=>{};window.cbtCloud.fetchLeaderboard=async()=>[{uid:'owner',username:'Owner',answered:40,correct:24,lastDay:'2026-9-22'}];await openLeaderboard();});
   assert.ok(await page.locator('#leaderboard .lb-row').isVisible());
  }
  for(const page of pages){
   await page.evaluate(()=>{
    localStorage.setItem('preservation-test',JSON.stringify({answered:10}));
    window.originalStorageSet=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key==='preservation-test')throw new DOMException('full','QuotaExceededError');return window.originalStorageSet.call(this,key,value);};
    safeSet('preservation-test',{answered:11});
   });
   assert.ok(await page.locator('#storageWarning').isVisible());
   assert.equal(await page.evaluate(()=>safeGet('preservation-test').answered),11);
   const backup=page.waitForEvent('download');await page.locator('#storageBackupBtn').click();assert.match((await backup).suggestedFilename(),/^toGO-progress-/);
   await page.evaluate(()=>{Storage.prototype.setItem=window.originalStorageSet;safeSet('preservation-test',{answered:11});safeRemove('preservation-test');});
   assert.ok(await page.locator('#storageWarning').isHidden());
  }
  for(const page of pages){
   const expected=await page.evaluate(async()=>{
    await switchBook('book1');stats=emptyStats();statsByBook.book1=stats;
    const first=QUESTIONS[0],otherSection=QUESTIONS.find(q=>q.section!==first.section),correct=QUESTIONS.find(q=>q!==first&&q!==otherSection);
    const wrongUids=[qkey(first),qkey(otherSection)];
    stats.perQ[wrongUids[0]]={correct:0,wrong:1,last:'wrong',times:[],history:[]};
    stats.perQ[qkey(correct)]={correct:1,wrong:0,last:'correct',times:[],history:[]};
    stats.perQ[wrongUids[1]]={correct:0,wrong:1,last:'wrong',times:[],history:[]};
    stats.answered=3;stats.correct=1;openList();return wrongUids;
   });
   await page.locator('#filterBar [data-f="wrong"]').click();
   assert.equal(await page.locator('#listBody .litem').count(),2);
   assert.match(await page.locator('#listPracticeBtn').textContent(),/まとめて解く（2問）/);
   await page.locator('#listPracticeBtn').click();
   assert.deepEqual(await page.evaluate(()=>({mode:session.mode,uids:session.uids,single:session.single,returnTo:session.returnTo})),{mode:'review',uids:expected,single:true,returnTo:'list'});
   await page.evaluate(()=>{session=null;renderHome();});
  }
  for(const page of pages){
   await page.evaluate(()=>switchBook('book1'));
   await page.evaluate(()=>{
    window.cbtUser={uid:'owner',email:'itaigo921@gmail.com',emailVerified:true};
    window.accessTestCalls=[];window.materialAccessTestCalls=[];window.accessTestBlocked=false;window.materialAccessTestExtra=false;
    window.cbtCloud={refreshAdminVerification:async()=>{},fetchAccessUsers:async()=>[
      {uid:'owner',email:'itaigo921@gmail.com',username:'Owner',blocked:false,extra:true},
      {uid:'learner',email:'learner@example.test',username:'<img src=x onerror=alert(1)>',blocked:window.accessTestBlocked,extra:window.materialAccessTestExtra}
    ],setUserBlocked:async(uid,blocked)=>{window.accessTestCalls.push([uid,blocked]);window.accessTestBlocked=blocked;},setMaterialAccess:async(uid,allowed)=>{window.materialAccessTestCalls.push([uid,allowed]);window.materialAccessTestExtra=allowed;}};
    updateLeaderboardAccess();renderHome();
   });
   await page.locator('#accessAdminBtn').click();
   await page.getByRole('button',{name:'アクセス停止',exact:true}).click();
   await page.getByRole('button',{name:'アクセス解除',exact:true}).waitFor();
   await page.getByRole('button',{name:'アクセス解除',exact:true}).click();
   await page.getByRole('button',{name:'アクセス停止',exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.accessTestCalls),[['learner',true],['learner',false]]);
   await page.getByRole('button',{name:'追加教材：許可する',exact:true}).click();
   await page.getByRole('button',{name:'追加教材：許可を取り消す',exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.materialAccessTestCalls),[['learner',true],['learner',false]]);
   assert.ok(await page.getByRole('button',{name:'管理者（停止できません）'}).isDisabled());
   assert.ok(await page.getByRole('button',{name:'追加教材：管理者（常に利用可）'}).isDisabled());
   assert.equal(await page.locator('#accessAdminList img').count(),0,'names render as text');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
   await page.evaluate(()=>{window.cbtCloud.setUserBlocked=async()=>{throw Error('permission-denied');};});
   await page.getByRole('button',{name:'アクセス停止',exact:true}).click();
   await page.waitForFunction(()=>document.getElementById('accessAdminStatus').textContent.includes('変更できません'));
   assert.ok(await page.getByRole('button',{name:'アクセス停止',exact:true}).isEnabled());
   await page.evaluate(()=>{window.cbtUser={uid:'learner',email:'learner@example.test',emailVerified:true};updateLeaderboardAccess();});
   assert.ok(await page.locator('#accessAdminBtn').isHidden());assert.equal(await page.locator('#accessAdminList').textContent(),'');
  }
  for(const page of pages){
   await page.evaluate(()=>el('authGate').classList.remove('ok'));
   assert.ok(await page.locator('#authGate').isVisible());
   assert.ok(await page.locator('#blockedLoginImage').isHidden());
   assert.equal(await page.locator('#blockedLoginImage').getAttribute('src'),null,'normal login does not download the blocked animation');
   await page.evaluate(()=>{setBlockedLoginImage(true);el('authGate').classList.remove('ok');el('authErr').textContent='管理者によりアクセスが停止されています。';});
   await page.locator('#blockedLoginImage').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('blockedLoginImage').naturalWidth===320);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'blocked animation fits mobile/tablet');
   const bounds=await page.locator('#blockedLoginImage').boundingBox();
   const viewport=page.viewportSize();assert.equal(bounds.x,0);assert.equal(bounds.y,0);assert.equal(bounds.width,viewport.width);assert.equal(bounds.height,viewport.height);
   assert.equal(await page.locator('#blockedLoginImage').evaluate(img=>getComputedStyle(img).objectFit),'cover');
   assert.ok(await page.locator('#authGate .auth-card').isHidden());
   if(viewport.width===390)await page.screenshot({path:'/tmp/blocked-gif-fullscreen.png'});
   await page.locator('#blockedLoginBack').click();
   assert.ok(await page.locator('#authGate').isVisible(),'return button keeps login locked');
   assert.ok(await page.locator('#authGate .auth-card').isVisible());
   assert.ok(await page.locator('#blockedLoginImage').isHidden());assert.equal(await page.locator('#blockedLoginImage').getAttribute('src'),null);
   await page.evaluate(()=>el('authGate').classList.add('ok'));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS two isolated browsers: answered/correct totals remain cumulative while current accuracy counts each latest question once; XP 13179, mock frontier 2, resume, automatic backup, JSON export, permission-denied preserves records; both books correct/wrong/skip/home/resume; no page errors. Real Firebase/device verification still required.');
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
