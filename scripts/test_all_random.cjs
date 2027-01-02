const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('index.html');
function slice(start,end){
  const from=html.indexOf(start),to=html.indexOf(end,from);
  assert.ok(from>=0&&to>from,start);
  return html.slice(from,to);
}

class Element{
  children=[];
  dataset={};
  style={};
  classes=new Set(['hidden']);
  classList={
    add:(...names)=>names.forEach(name=>this.classes.add(name)),
    remove:(...names)=>names.forEach(name=>this.classes.delete(name)),
    contains:name=>this.classes.has(name),
    toggle:(name,on=!this.classes.has(name))=>{
      if(on)this.classes.add(name);else this.classes.delete(name);
      return on;
    }
  };
  selectors=new Map();
  set innerHTML(value){
    this.html=value;
    this.children=Array.from(value.matchAll(/<button /g),()=>new Element());
    if(value.startsWith('<button type="button" class="mode">')){
      for(let i=1;i<this.children.length;i+=2){
        const row=new Element();
        row.appendChild(this.children[i]);
        this.children[i]=row;
      }
    }
  }
  get innerHTML(){return this.html;}
  get firstChild(){return this.children[0];}
  get firstElementChild(){return this.children[0];}
  get lastElementChild(){return this.children.at(-1);}
  appendChild(child){this.children.push(child);}
  querySelector(name){
    if(!this.selectors.has(name))this.selectors.set(name,new Element());
    return this.selectors.get(name);
  }
  querySelectorAll(name){return name==='.choice'?this.children:[];}
  addEventListener(type,callback){this['on'+type]=callback;}
  setAttribute(name,value){this[name]=value;}
  removeAttribute(name){delete this[name];}
  insertAdjacentHTML(){}
}

const nodes=new Map(),storage=new Map(),toasts=[],rank=[],fetches=[],milestoneCallbacks=[];
const el=id=>{
  if(!nodes.has(id))nodes.set(id,new Element());
  return nodes.get(id);
};
el('home').classList.remove('hidden');
el('authGate').classList.add('ok');
el('schoolGate').hidden=true;
const logo=new Element();
logo.textContent='問題集2';
const fixture={uid:'learner',allowed:true,extraMaterials:false};
const window={cbtUser:fixture,hideScreenTimer(){},scrollTo(){},addEventListener(){},matchMedia:()=>({matches:true})};
const location={href:'https://example.test/?book=book2'};
let now=1000,confirmRestart=false,confirmMessage,failFile=null;
const noop=()=>{};
const context=vm.createContext({
  window,el,location,console:{warn:noop},URL,
  history:{replaceState:(_,unused,url)=>{location.href=url.href;}},
  document:{
    createElement:()=>new Element(),
    querySelector:selector=>selector==='.logo small'?logo:null,
    querySelectorAll:selector=>selector==='.choice'?el('qChoices').children:[],
    addEventListener:noop
  },
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  Date:class extends Date{static now(){return now;}},
  fetch:async file=>{
    fetches.push(file);
    return {ok:file!==failFile,json:async()=>JSON.parse(read(file)).map(({image_base64,...question})=>question)};
  },
  toast:text=>toasts.push(text),confirm:message=>{confirmMessage=message;return confirmRestart;},
  setInterval:noop,clearInterval:noop,
  setTimeout:(callback,delay)=>{if(delay===450)milestoneCallbacks.push(callback);},
  cacheQuestionResponse:noop,
  cloudSyncSoon:noop,autoUpdateMaybeApply:noop,xmasSleighFlight:noop,syncLabValuesButton:noop,
  mockExamState:{},mockHomeSelected:false,dictionaryHomeSelected:false,dentalMaterialsHomeSelected:false,
  closeGuide:()=>el('guideViewer').classList.add('hidden'),
  closeImageZoom:()=>el('imageZoomViewer').classList.add('hidden'),
  xmasSleighQuestionShown:noop,planFor:()=>({active:false}),planAssignmentProgress:()=>null,
  atlasUrl:()=>null,catoPdfUrl:()=>null,setProgress:noop,
  previousQuestionAttempt:noop,questionCorrectStreak:()=>0,updateStreak:noop,awardXp:()=>1,
  addRankAttempt:(book,uid)=>rank.push({book,uid}),updateQuestionCorrectStreak:noop,
  renderQuestionProgress:noop,
  renderGuideLinks:noop,renderAtlasSource:noop,
  AUTO_UPDATE_SYNC_WAIT_MS:0,_syncBusy:false,_syncDirty:false
});
const run=code=>vm.runInContext(code,context);
run(`
  ${slice('const BOOKS =', '// 模試は通常の問題集')}
  const DEFAULT_QUESTIONS_BY_BOOK={},QUESTION_LOAD_PROMISES={};
  ${slice('function questionsLoaded(', 'const el=id')}
  ${slice('function isAccessOwner(', 'function isLeaderboardMember(')}
  ${slice('function visibleAppScreen()', 'function activeMockSession()')}
  ${slice('async function flushStudyRecordsForUpdate()', 'async function applyPendingAppUpdate(')}
  ${slice('const qkey=', 'function planPersonalProfile(')}
  ${slice('const _memStore=', 'function load(){')}
  ${slice('const saveStats=', 'function savedExtraSessionForToday(')}
  ${slice('function dateKey(', 'function migrateStudyTimeData(')}
  ${slice('function formatStudyDuration(', 'function studyTimeTotal(')}
  ${slice('function resolveQuestions()', 'const ymdNow=')}
  ${slice('function showOnly(', 'function formatMockExamTime(')}
  ${slice('function startTimer()', 'document.addEventListener(\'visibilitychange\',()=>{\n  refreshScreenTimer()')}
  ${slice('function shuffle(a)', 'function startSession(')}
  ${slice('function rewardCopy(', 'function awardXp(')}
  ${slice('function escapeHtml(', 'function xmasMotionReduced(')}
  ${slice('function recordedPickedKey(', 'function recentQuestionAttempts(')}
  ${slice('function latestQuestionOutcome(', 'function statsSummaryFor(')}
  ${slice('let answered=false, picked=null', '/* ============ 学習時間・苦手分析')}
  ${slice('function localSessionPayload()', 'function progressBackupData()')}
  ${slice("el('routeBackBtn').addEventListener(", "el('blockedLoginBack').addEventListener(")}
  ${html.match(/^el\('homeBtn'\).+$/m)[0]}
  ${html.match(/^el\('clearResumeBtn'\).+$/m)[0]}
  let listFilter='all';
  ${html.match(/^function resetAnswerListFilter\(.+$/m)[0]}
  function renderHome(){window.allRandom.leave();showOnly('home');window.allRandom.render();}
  activeBook='book2';stats=statsByBook.book2;settings.activeBook='book2';settings.answerBook='answer2';
  saveSettings();
`);
const twoRows='4\u0332|5\u0332\n6\u0305|7\u0305';
const teethHtml='<span class="tq-teeth" role="img" aria-label="上顎 4|5、下顎 6|7"><span>4</span><span>5</span><span>6</span><span>7</span></span>';
assert.equal(context.quizTextHtml(twoRows+' <img onerror=x>'),twoRows+' &lt;img onerror=x&gt;');
run(read('features/text-question/text-question.js'));
run(read('features/all-random/all-random.js'));

const json=expression=>JSON.parse(run(`JSON.stringify(${expression})`));
const savedKey='cbt_session_v3_all-random_'+fixture.uid;
const saved=()=>JSON.parse(storage.get(savedKey));
const bookKeys=run('QUESTION_BOOK_KEYS');
const settingsBefore=json('settings');
const urlBefore=location.href;
const otherSessions=new Map(['book1','book2','answer2','shared-plan','route-review'].map(book=>{
  const key='cbt_session_v3_'+book,value=JSON.stringify({mode:book,idx:1,updatedAt:1});
  storage.set(key,value);
  return [key,value];
}));
const assertIndependent=()=>{
  for(const [key,value] of otherSessions)assert.equal(storage.get(key),value,key);
  assert.equal(run('localSessionPayload()["all-random"]'),undefined);
  assert.deepEqual(json('settings'),settingsBefore);
  assert.equal(location.href,urlBefore);
};
const assertRestored=()=>{
  assert.equal(run('activeBook'), 'book2');
  assert.equal(run('stats===statsByBook.book2&&QUESTIONS===resolveQuestions()'),true);
  assert.equal(logo.textContent,'問題集2');
};
function verifyDeck(books,count,deck=saved()){
  const expected=run(`new Set(${JSON.stringify([...books])}.flatMap(book=>DEFAULT_QUESTIONS_BY_BOOK[book].map(qkey)))`);
  assert.equal(expected.size,count);
  const actual=deck.uids;
  assert.equal(actual.length,count);
  assert.equal(new Set(actual).size,count);
  assert.ok(actual.every(uid=>expected.has(uid)));
}
function chooseAndSubmit(skip=false){
  now+=2000;
  run('pick(byUid(session.uids[session.idx]).answer)');
  context.submit(skip);
  now+=500;
}

(async()=>{
  window.allRandom.render();
  const card=el('allRandom').firstElementChild;
  assert.match(card.querySelector('.t > span').textContent,/1,952問/);
  failFile='data/E5.json';
  await window.allRandom.start();
  assert.equal(run('session'),null);
  assert.equal(storage.has(savedKey),false);
  assert.match(toasts.at(-1),/通信を確認/);
  failFile=null;
  await window.allRandom.start();
  verifyDeck(['book1','book2'],1952);
  run('playCorrectReward(1)');
  assert.equal(milestoneCallbacks.length,0,'zero answers do not schedule a milestone');
  assert.equal(run('visibleAppScreen()'),'quiz');
  assert.equal(el('qBadge').textContent,'1問目');
  assert.equal(el('qSection').textContent,'全問題集ランダム');
  assert.equal(el('qCat').textContent,'');
  assert.equal(el('qSub').classList.contains('hidden'),true);
  assert.equal(logo.textContent,'ランダム');
  assert.equal(el('prevBtn').style.display,'none');
  assert.equal(el('qPlanRemaining').textContent,'残り 1952問');
  assert.equal(el('qEndlessStop').textContent,'ここで終了して結果を見る');

  const first=saved().uids[0],firstBook=run('activeBook');
  const firstQuestion=run('byUid(session.uids[0])');
  chooseAndSubmit(true);
  assert.equal(el('qBadge').textContent,firstQuestion.display_no||firstQuestion.id);
  assert.match(el('qSection').textContent,new RegExp(run('BOOKS[activeBook].title')));
  assert.equal(el('qCat').textContent,firstQuestion.category||'');
  if(run('subjectLabel(byUid(session.uids[0]))'))assert.equal(el('qSub').classList.contains('hidden'),false);
  assert.equal(el('qPlanRemaining').textContent,'残り 1951問');
  assert.equal(run('stats.perQ[session.uids[0]].wrong'),1);
  assert.deepEqual(rank.at(-1),{book:firstBook,uid:first});
  el('routeBackBtn').onclick();
  assertRestored();
  assert.equal(saved().resumeIdx,1);
  assert.equal(saved().explanationTime,0.5);
  assert.equal(run(`Object.values(studyTime.days)[0].${firstBook}`),2.5);
  assert.match(card.querySelector('b').textContent,/続きから（2 \/ 1952問目）/);
  assertIndependent();

  await window.allRandom.start();
  assert.equal(run('session.idx'),1);
  for(let i=0;i<106;i++){
    chooseAndSubmit();
    const answeredCount=i+2;
    if(answeredCount===10){
      el('homeBtn').onclick();
      assert.equal(run('session'),null);
    }else{
      context.next();
    }
    assert.equal(milestoneCallbacks.length,Number(answeredCount%10===0),`milestone at ${answeredCount} answers`);
    if(milestoneCallbacks.length){
      milestoneCallbacks.shift()();
      assert.equal(toasts.at(-1),`🎯 ${answeredCount}問突破！積み上がってる！`);
    }
    if(answeredCount===10)await window.allRandom.start();
  }
  assert.equal(saved().records.length,100);
  assert.equal(saved().answeredCount,107);
  assert.equal(saved().sessionCorrect,106);
  assert.equal(saved().answerTime,214);
  assert.equal(saved().explanationTime,53.5);
  context.stopEndlessStudy();
  assertRestored();
  assert.equal(el('finScore').textContent,'106 / 107');
  assert.match(el('finDetail').textContent,/回答 3分34秒・解説 0分54秒/);
  assert.equal(el('reviewList').children[0].textContent,'見直し（直近100問）');
  assert.equal(el('reviewList').children.length,101);
  await context.flushStudyRecordsForUpdate();
  assert.equal(storage.has(savedKey),false,'update on the result screen must not restore completed data');
  el('homeBtn').onclick();
  assert.equal(run('session'),null);

  fixture.extraMaterials=true;
  window.allRandom.render();
  assert.match(card.querySelector('.t > span').textContent,/4,856問/);
  await window.allRandom.start();
  verifyDeck(bookKeys,4856);
  assert.ok(storage.get(savedKey).length<150000);
  // Set a basic question first and an extra question second to exercise both paths.
  context.showOnly('home');
  const ordered=saved();
  const basic=ordered.uids.find(uid=>!uid.startsWith('ANS'));
  const extra=ordered.uids.find(uid=>uid.startsWith('ANS6-'));
  ordered.uids=[basic,extra,...ordered.uids.filter(uid=>uid!==basic&&uid!==extra)];
  storage.set(savedKey,JSON.stringify(ordered));
  await window.allRandom.start();
  assert.equal(run('isAnswerBook(activeBook)'),false);
  fixture.extraMaterials=false;
  el('imageZoomViewer').classList.remove('hidden');
  context.updateExtraMaterialsAccess();
  assert.equal(run('visibleAppScreen()'),'home');
  assert.equal(el('imageZoomViewer').classList.contains('hidden'),true);
  assertRestored();
  assertIndependent();

  fixture.extraMaterials=true;
  await window.allRandom.start();
  chooseAndSubmit();
  context.next();
  assert.equal(run('activeBook'),'answer6');
  assert.equal(run('QUESTIONS===DEFAULT_QUESTIONS_BY_BOOK.answer6'),true);
  const quizText='1\u0332|と|2\u0305 <img onerror=x>';
  const formatted='<span class="tq-upper">1</span>|と|<span class="tq-lower">2</span> &lt;img onerror=x&gt;';
  run(`{
    const q=byUid(session.uids[session.idx]),text=${JSON.stringify(quizText)};
    const teeth=${JSON.stringify(twoRows)};
    q.has_image=false;
    q.question='問題 '+text+'\\n'+teeth+'の後ろ';
    q.choices[q.answer]='選択肢 '+teeth+'の後ろ '+text;
    q.explanation_intro='総括 '+text;
    q.explanation=[{mark:'○',labels:q.answer,text:'本文 '+text}];
    renderQuestion();
  }`);
  assert.equal(el('qText').innerHTML,`問題 ${formatted}\n${teethHtml}の後ろ`);
  const formattedChoice=`選択肢 ${teethHtml}の後ろ ${formatted}`;
  assert.ok(el('qChoices').children.some(choice=>choice.innerHTML.endsWith(`<span class="ctext">${formattedChoice}</span>`)));
  run('const previousQ=byUid(session.uids[session.idx]); renderPreviousAnswer(previousQ,{picked:previousQ.answer,pickedDisplay:"B",correct:true})');
  assert.ok(el('qPreviousAnswer').innerHTML.startsWith(`<b>前回の回答</b>B ${formattedChoice}<span`));
  chooseAndSubmit();
  assert.equal(el('expIntro').innerHTML,'総括 '+formatted);
  assert.ok(el('expList').firstChild.innerHTML.endsWith(`本文 ${formatted}</span>`));
  assert.deepEqual(rank.at(-1),{book:'answer6',uid:extra});
  assert.equal(run(`statsByBook.answer6.perQ[${JSON.stringify(extra)}].correct`),1);
  context.stopEndlessStudy();
  assert.equal(el('reviewList').children.length,3,'review resolves basic and additional books');
  const review=el('reviewList').lastElementChild;
  assert.ok(review.innerHTML.includes(`<span class="rev-q">問題 ${formatted}</span>`));
  const reviewBody=review.querySelector('.rev-body').innerHTML;
  const answer=run('session.records.at(-1).answerDisplay');
  assert.ok(reviewBody.includes(`あなたの解答:</b> ${answer} ${formattedChoice}　/　<b>正解:</b> ${answer} ${formattedChoice}`));
  assert.ok(reviewBody.includes(`>総括 ${formatted}</div>`));
  assert.ok(reviewBody.includes(`</b>本文 ${formatted}</div>`));
  assertRestored();
  el('homeBtn').onclick();

  await window.allRandom.start();
  chooseAndSubmit();
  context.next();
  const old=saved();
  const deleted=old.uids.slice(1).find(uid=>!uid.startsWith('ANS'));
  const oldBasic=old.uids[0];
  el('homeBtn').onclick();
  run(`for(const book of ROUTE_BOOK_KEYS){
    const questions=DEFAULT_QUESTIONS_BY_BOOK[book];
    const index=questions.findIndex(q=>qkey(q)===${JSON.stringify(deleted)});
    if(index>=0)questions[index]={...questions[index],uid:'NEW-UID'};
  }`);
  fixture.extraMaterials=false;
  const expectedRemaining=old.uids.slice(1).filter(uid=>uid!==deleted&&!uid.startsWith('ANS'));
  await window.allRandom.start();
  const reconciled=saved();
  assert.equal(reconciled.idx,1);
  assert.equal(reconciled.uids[0],oldBasic);
  assert.equal(reconciled.uids[1],expectedRemaining[0]);
  assert.deepEqual(reconciled.uids.slice(1).filter(uid=>uid!=='NEW-UID'),expectedRemaining);
  assert.equal(reconciled.uids.filter(uid=>uid==='NEW-UID').length,1);

  run('pick(Object.keys(byUid(session.uids[session.idx]).choices)[0])');
  await context.flushStudyRecordsForUpdate();
  const pending=saved().pendingPick;
  assert.equal(pending.uid,reconciled.uids[1]);
  context.showOnly('stats');
  assertRestored();
  context.renderHome();
  await window.allRandom.start();
  assert.equal(run('picked'),pending.picked);
  el('homeBtn').onclick();
  el('allRandom').children[1].firstElementChild.onclick();
  assert.equal(saved().answeredCount,1,'cancelling the confirmation keeps the saved run');
  confirmRestart=true;
  await el('allRandom').children[1].firstElementChild.onclick();
  assert.equal(saved().answeredCount,0);
  context.stopEndlessStudy();
  assert.equal(run('visibleAppScreen()'),'home');
  assert.equal(storage.has(savedKey),false);
  assertIndependent();

  // Pause the loader so that a second click and access, account or screen changes can race it.
  const load=context.loadDefaultQuestions;
  for(const invalidate of [
    ()=>{fixture.extraMaterials=true;context.updateExtraMaterialsAccess();},
    ()=>{window.cbtUser={uid:'someone-else',allowed:true};},
    ()=>{context.showOnly('stats');context.renderHome();},
    ()=>{el('clearResumeBtn').onclick();}
  ]){
    let release;
    context.loadDefaultQuestions=books=>new Promise(resolve=>{release=()=>resolve(load(books));});
    fixture.extraMaterials=false;
    window.cbtUser=fixture;
    const starting=window.allRandom.start();
    assert.equal(card.disabled,true);
    assert.equal(card.querySelector('b').textContent,'問題を準備中…');
    await window.allRandom.start();
    invalidate();
    release();
    await starting;
    assert.equal(run('session'),null);
    assert.equal(card.disabled,false);
    assert.equal(storage.has(savedKey),false);
  }
  context.loadDefaultQuestions=load;
  window.cbtUser=fixture;
  await window.allRandom.start();
  const otherUser={uid:'someone-else',allowed:true};
  const otherKey='cbt_session_v3_all-random_'+otherUser.uid;
  for(const currentUser of [null,otherUser]){
    window.cbtUser=currentUser;
    const before=storage.get(savedKey);
    run('session.explanationTime++;saveSession();');
    assert.equal(saved().explanationTime,JSON.parse(before).explanationTime+1);
    assert.equal(storage.has(otherKey),false);
  }
  window.cbtUser=fixture;
  el('homeBtn').onclick();
  const interrupted=storage.get(savedKey);
  window.cbtUser=null;
  window.allRandom.clear();
  assert.equal(storage.get(savedKey),interrupted);

  window.cbtUser=otherUser;
  await window.allRandom.start();
  assert.equal(JSON.parse(storage.get(otherKey)).ownerUid,otherUser.uid);
  assert.equal(storage.get(savedKey),interrupted);
  el('homeBtn').onclick();
  el('clearResumeBtn').onclick();
  assert.equal(storage.has(otherKey),false);
  assert.equal(storage.has(otherKey+'_deleted'),false);
  assert.equal(storage.get(savedKey),interrupted);

  window.cbtUser=fixture;
  await window.allRandom.start();
  assert.equal(run('session.explanationTime'),JSON.parse(interrupted).explanationTime);
  el('homeBtn').onclick();
  el('clearResumeBtn').onclick();
  assert.equal(storage.has(savedKey),false);
  assert.equal(storage.has(savedKey+'_deleted'),false);
  for(const [key,value] of otherSessions)storage.set(key,value);
  const answerKey='cbt_session_v3_all-random_answer_'+fixture.uid;
  const answerSaved=()=>JSON.parse(storage.get(answerKey));
  const cards=el('allRandom').children;
  const [,,unansweredCard,unansweredRestart,answerCard,answerRestart,answerUnansweredCard,answerUnansweredRestart]=cards;
  assert.equal(cards.length,8);
  const answerTitle='ANSWER①〜④ランダム';
  const select=book=>run(`activeBook=${JSON.stringify(book)};stats=statsByBook[activeBook];QUESTIONS=resolveQuestions();`);
  const verifyCard=visible=>{
    window.allRandom.render();
    assert.equal(answerCard.classList.contains('hidden'),!visible);
    assert.equal(answerUnansweredCard.classList.contains('hidden'),!visible);
    assert.equal(unansweredCard.classList.contains('hidden'),false);
  };
  fixture.extraMaterials=true;
  for(const book of ['book1','book2','answer5','answer6']){
    select(book);
    verifyCard(false);
  }
  for(const book of ['answer1','answer2','answer3','answer4']){
    select(book);
    verifyCard(true);
    assert.equal(answerCard.querySelector('.t > span').textContent,'2,656問 ・ ①〜④を混ぜて出題');
  }
  for(const home of ['mockHomeSelected','dictionaryHomeSelected','dentalMaterialsHomeSelected']){
    run(`${home}=true`);
    verifyCard(false);
    run(`${home}=false`);
  }
  fixture.extraMaterials=false;
  verifyCard(false);
  await window.allRandom.start(false,'answer');
  assert.equal(run('session'),null);
  assert.equal(storage.has(answerKey),false);

  fixture.extraMaterials=true;
  select('answer2');
  logo.textContent='CBT ANSWER②';
  await card.onclick();
  chooseAndSubmit();
  el('homeBtn').onclick();
  const legacy=saved();
  delete legacy.scope;
  storage.set(savedKey,JSON.stringify(legacy));
  const allBefore=storage.get(savedKey);

  await answerCard.onclick();
  verifyDeck(['answer1','answer2','answer3','answer4'],2656,answerSaved());
  assert.equal(answerSaved().scope,'answer');
  assert.equal(el('qSection').textContent,answerTitle);
  const answerBook=run('activeBook');
  const answerUid=answerSaved().uids[0];
  const previousCorrect=run('stats.perQ[session.uids[0]]?.correct||0');
  chooseAndSubmit();
  assert.equal(run('stats.perQ[session.uids[0]].correct'),previousCorrect+1);
  assert.deepEqual(rank.at(-1),{book:answerBook,uid:answerUid});
  el('routeBackBtn').onclick();
  assert.equal(run('activeBook'),'answer2');
  assert.equal(logo.textContent,'CBT ANSWER②');
  assert.equal(answerCard.querySelector('b').textContent,answerTitle+' · 続きから（2 / 2656問目）');
  assert.equal(answerRestart.hidden,false);
  assert.equal(storage.get(savedKey),allBefore);
  assert.equal(run('localSessionPayload()["all-random_answer"]'),undefined);
  assertIndependent();
  const answerBefore=storage.get(answerKey);

  await card.onclick();
  assert.equal(run('session.idx'),1);
  assert.equal(el('qSection').textContent,'全問題集ランダム');
  run('delete session.scope');
  context.stopEndlessStudy();
  assert.match(el('finDetail').textContent,/^全問題集ランダム/);
  assert.equal(storage.has(savedKey),false);
  assert.equal(storage.get(answerKey),answerBefore);
  el('homeBtn').onclick();

  storage.set(savedKey,allBefore);
  await answerCard.onclick();
  assert.equal(run('session.idx'),1);
  context.stopEndlessStudy();
  assert.ok(el('finDetail').textContent.startsWith(answerTitle));
  assert.equal(run('activeBook'),'answer2');
  assert.equal(storage.has(answerKey),false);
  assert.equal(storage.get(savedKey),allBefore);
  el('homeBtn').onclick();

  storage.set(answerKey,answerBefore);
  window.allRandom.render();
  await answerRestart.firstElementChild.onclick();
  assert.equal(confirmMessage,answerTitle+'を最初からシャッフルし直しますか？');
  assert.equal(answerSaved().resumeIdx,0);
  assert.equal(storage.get(savedKey),allBefore);
  context.stopEndlessStudy();
  assert.equal(run('activeBook'),'answer2');
  assert.equal(run('visibleAppScreen()'),'home');
  assert.equal(storage.has(answerKey),false);
  assert.equal(storage.get(savedKey),allBefore);

  storage.set(answerKey,answerBefore);
  await answerCard.onclick();
  const beforeRevocation=storage.get(answerKey);
  fixture.extraMaterials=false;
  context.updateExtraMaterialsAccess();
  assert.equal(run('visibleAppScreen()'),'home');
  assert.equal(run('session'),null);
  verifyCard(false);
  assert.equal(storage.get(answerKey),beforeRevocation);

  fixture.extraMaterials=true;
  select('answer2');
  verifyCard(true);
  let release;
  context.loadDefaultQuestions=books=>new Promise(resolve=>{release=()=>resolve(load(books));});
  const starting=answerCard.onclick();
  assert.equal(card.disabled,true);
  assert.equal(answerCard.disabled,true);
  assert.equal(answerRestart.firstElementChild.disabled,true);
  assert.match(card.querySelector('b').textContent,/^全問題集ランダム/);
  assert.equal(answerCard.querySelector('b').textContent,'問題を準備中…');
  await card.onclick();
  fixture.extraMaterials=false;
  context.updateExtraMaterialsAccess();
  verifyCard(false);
  fixture.extraMaterials=true;
  context.updateExtraMaterialsAccess();
  release();
  await starting;
  context.loadDefaultQuestions=load;
  assert.equal(run('session'),null);
  assert.equal(storage.get(answerKey),beforeRevocation);
  assert.equal(answerCard.disabled,false);
  select('answer2');
  verifyCard(true);
  await answerCard.onclick();
  assert.equal(run('session.idx'),1);
  el('homeBtn').onclick();

  const otherAnswerKey='cbt_session_v3_all-random_answer_'+otherUser.uid;
  storage.set(otherAnswerKey,JSON.stringify({...answerSaved(),ownerUid:otherUser.uid}));
  storage.set(otherKey,JSON.stringify({...legacy,ownerUid:otherUser.uid}));
  const others=[storage.get(otherKey),storage.get(otherAnswerKey)];
  el('clearResumeBtn').onclick();
  assert.equal(storage.has(savedKey),false);
  assert.equal(storage.has(answerKey),false);
  assert.equal(storage.has(answerKey+'_deleted'),false);
  assert.deepEqual([storage.get(otherKey),storage.get(otherAnswerKey)],others);

  // Unanswered-only modes: the same flow, limited to questions without an answer.
  const volumes=['answer1','answer2','answer3','answer4'];
  const unansweredKey='cbt_session_v3_all-random_unanswered_'+fixture.uid;
  const answerUnansweredKey='cbt_session_v3_all-random_answer_unanswered_'+fixture.uid;
  const unansweredTitle='解いてない問題ランダム',answerUnansweredTitle='ANSWERの解いてない問題ランダム';
  const stored=key=>JSON.parse(storage.get(key));
  const texts=button=>[button.querySelector('b').textContent,button.querySelector('.t > span').textContent];
  const resetStats=()=>run('QUESTION_BOOK_KEYS.forEach(book=>{statsByBook[book]=emptyStats();});stats=statsByBook[activeBook];');
  const recordOf=uid=>`statsByBook[QUESTION_BOOK_KEYS.find(book=>DEFAULT_QUESTIONS_BY_BOOK[book].some(q=>qkey(q)===${JSON.stringify(uid)}))].perQ[${JSON.stringify(uid)}]`;
  const solved={correct:1,wrong:0,last:'correct'};
  fixture.extraMaterials=true;
  select('answer2');
  resetStats();
  window.allRandom.render();
  assert.deepEqual(texts(unansweredCard),[unansweredTitle,'残り4,856問 ・ 全問題集から混ぜて出題']);
  assert.deepEqual(texts(answerUnansweredCard),[answerUnansweredTitle,'残り2,656問 ・ ①〜④から混ぜて出題']);

  // A favorite or a grade alone is not an answer; a wrong answer is.
  const [correctUid,wrongUid,favoriteUid,gradedUid]=json('DEFAULT_QUESTIONS_BY_BOOK.answer2.slice(0,4).map(qkey)');
  for(const [uid,record] of [[correctUid,solved],[wrongUid,{correct:0,wrong:1,last:'wrong'}],
    [favoriteUid,{correct:0,wrong:0,fav:true}],[gradedUid,{correct:0,wrong:0,grade:'B'}]])run(`${recordOf(uid)}=${JSON.stringify(record)}`);
  window.allRandom.render();
  assert.equal(texts(unansweredCard)[1],'残り4,854問 ・ 全問題集から混ぜて出題');
  assert.equal(texts(answerUnansweredCard)[1],'残り2,654問 ・ ①〜④から混ぜて出題');
  await answerUnansweredCard.onclick();
  let deck=stored(answerUnansweredKey);
  const expected=new Set(json(`${JSON.stringify(volumes)}.flatMap(book=>DEFAULT_QUESTIONS_BY_BOOK[book].map(qkey))`));
  expected.delete(correctUid);
  expected.delete(wrongUid);
  assert.equal(deck.uids.length,2654);
  assert.deepEqual(new Set(deck.uids),expected);
  assert.equal(deck.scope,'answerUnanswered');
  assert.equal(el('qSection').textContent,answerUnansweredTitle);
  assert.equal(el('qPlanRemaining').textContent,'残り 2654問');

  chooseAndSubmit(true);
  el('homeBtn').onclick();
  assert.deepEqual(texts(answerUnansweredCard),[answerUnansweredTitle+' · 続きから','残り2,653問 ・ ①〜④から混ぜて出題']);
  assert.deepEqual(texts(unansweredCard),[unansweredTitle,'残り4,853問 ・ 全問題集から混ぜて出題']);
  assert.equal(answerUnansweredRestart.hidden,true);

  // While it is paused, one question is solved elsewhere and the skipped one loses its history.
  const [skippedUid,shownUid,solvedElsewhere]=deck.uids;
  run(`${recordOf(solvedElsewhere)}=${JSON.stringify(solved)};delete ${recordOf(skippedUid)}`);
  expected.delete(solvedElsewhere);
  await answerUnansweredCard.onclick();
  deck=stored(answerUnansweredKey);
  assert.equal(deck.resumeIdx,1);
  const rest=deck.uids.slice(1);
  assert.equal(rest[0],shownUid);
  assert.equal(rest.length,2653);
  assert.deepEqual(new Set(rest),expected);
  assert.ok(expected.has(skippedUid));
  chooseAndSubmit();
  context.stopEndlessStudy();
  assert.equal(el('finScore').textContent,'1 / 2');
  assert.ok(el('finDetail').textContent.startsWith(answerUnansweredTitle));
  assert.equal(el('reviewList').children.length,3);
  assert.equal(storage.has(answerUnansweredKey),false);
  assert.equal(run('activeBook'),'answer2');
  el('homeBtn').onclick();

  // The four modes keep separate places; only the full decks offer a reshuffle.
  const fourKeys=[savedKey,unansweredKey,answerKey,answerUnansweredKey];
  for(const button of [card,unansweredCard,answerCard,answerUnansweredCard]){
    await button.onclick();
    chooseAndSubmit();
    el('homeBtn').onclick();
  }
  assert.deepEqual(fourKeys.map(key=>[stored(key).scope,stored(key).resumeIdx]),[['all',1],['unanswered',1],['answer',1],['answerUnanswered',1]]);
  assert.deepEqual([cards[1],unansweredRestart,answerRestart,answerUnansweredRestart].map(row=>row.hidden),[false,true,false,true]);

  // Nothing left: a paused run shows its result, a new one only says so.
  run(`QUESTION_BOOK_KEYS.forEach(book=>DEFAULT_QUESTIONS_BY_BOOK[book].forEach(q=>{statsByBook[book].perQ[qkey(q)]=${JSON.stringify(solved)};}))`);
  window.allRandom.render();
  assert.deepEqual(texts(unansweredCard),[unansweredTitle+' · 続きから','残り0問 ・ 全問題集から混ぜて出題']);
  await unansweredCard.onclick();
  assert.equal(run('visibleAppScreen()'),'finish');
  assert.equal(el('finScore').textContent,'1 / 1');
  assert.equal(storage.has(unansweredKey),false);
  el('homeBtn').onclick();
  toasts.length=0;
  await unansweredCard.onclick();
  assert.deepEqual(toasts,['解いてない問題はありません']);
  assert.equal(run('session'),null);
  assert.equal(run('visibleAppScreen()'),'home');
  assert.equal(run('activeBook'),'answer2');
  assert.equal(storage.has(unansweredKey),false);
  el('clearResumeBtn').onclick();
  assert.deepEqual(fourKeys.filter(key=>storage.has(key)),[]);

  // Members without extra materials get the two basic books only.
  resetStats();
  fixture.extraMaterials=false;
  select('book2');
  verifyCard(false);
  assert.equal(texts(unansweredCard)[1],'残り1,952問 ・ 全問題集から混ぜて出題');
  await window.allRandom.start(false,'answerUnanswered');
  assert.equal(run('session'),null);
  await unansweredCard.onclick();
  verifyDeck(['book1','book2'],1952,stored(unansweredKey));
  el('homeBtn').onclick();
  el('clearResumeBtn').onclick();
  fixture.extraMaterials=true;
  select('answer2');
  assert.match(read('features/whats-new/whats-new.js'),/id:'2027-01-02-answer-random'[^}]*audience:'extra'[^}]*book:'answer'/);
  assert.match(read('features/whats-new/whats-new.js'),/const WHATS_NEW = \[\s*\{\s*id:'2027-01-03-unanswered-random'/);
  assert.doesNotMatch(read('features/whats-new/whats-new.js').match(/id:'2027-01-03-unanswered-random'[^}]+/)[0],/audience:/);
  assert.ok(fetches.length>0);
  assert.match(html,/<\/div>\s*<div id="allRandom" class="modes"><\/div>\s*<section id="openQuestions"/);
  assert.match(read('sw.js'),/features\/all-random\/all-random\.js/);
  assert.match(read('features/whats-new/whats-new.js'),/id:'2026-12-31-all-random',[^}]*title:/);
  assert.doesNotMatch(read('features/whats-new/whats-new.js').match(/id:'2026-12-31-all-random'[^}]+/)[0],/audience:/);

  run(`
    const originalOrderQuestion={
      uid:'review-original-order', question:'原本順の問題', choices:{A:'選択肢A',B:'選択肢B'},
      answer:'B', explanation:[{labels:'B',mark:'○',text:'選択肢Aは誤り。'},{labels:'A',mark:'✗',text:'誤り。'}]
    };
    const shuffledQuestion={
      ...originalOrderQuestion, uid:'review-shuffled', question:'並べ替える問題',
      explanation:[{labels:'A',mark:'✗',text:'誤り。'},{labels:'B',mark:'○',text:'正しい。'}]
    };
    QUESTIONS=[originalOrderQuestion,shuffledQuestion];
    const oldRecord={
      uid:originalOrderQuestion.uid, picked:'A', pickedDisplay:'B', answer:'A', answerDisplay:'B',
      correct:true, choiceMap:{A:'B',B:'A'}, time:1
    };
    const shuffledRecord={...oldRecord,uid:shuffledQuestion.uid,answer:'B',answerDisplay:'A',correct:false};
    session={mode:'order',sessionCorrect:1,records:[
      oldRecord, shuffledRecord,
      {...shuffledRecord,answer:'A',answerDisplay:'B'},
      {uid:originalOrderQuestion.uid,skip:true,time:1},
      {uid:shuffledQuestion.uid,picked:'Z',time:1}
    ]};
  `);
  const recordsBefore=json('session.records');
  context.finish();
  const [original,shuffled,correctedShuffled,skipped,legacyUnknown]=el('reviewList').children;
  const body=item=>item.querySelector('.rev-body').innerHTML;
  const correction='（解答後に正解を訂正しました。○✗は解答した時の判定です）';
  assert.ok(body(original).includes('あなたの解答:</b> A 選択肢A　/　<b>正解:</b> B 選択肢B'+correction));
  assert.match(body(original),/✗ A：<\/b>誤り。.*○ B：<\/b>選択肢Aは誤り。/);
  assert.match(original.innerHTML,/<span class="rev-res ok">○<\/span>/);
  assert.ok(body(shuffled).includes('あなたの解答:</b> B 選択肢A　/　<b>正解:</b> A 選択肢B'));
  assert.match(body(shuffled),/○ A：<\/b>正しい。.*✗ B：<\/b>誤り。/);
  assert.ok(!body(shuffled).includes(correction));
  assert.ok(body(correctedShuffled).includes('正解:</b> A 選択肢B'+correction));
  assert.match(correctedShuffled.innerHTML,/<span class="rev-res ng">✗<\/span>/);
  assert.match(body(skipped),/あなたの解答:<\/b> （スキップ）/);
  assert.match(body(legacyUnknown),/あなたの解答:<\/b> Z　\/　<b>正解:<\/b> B 選択肢B/);
  assert.ok(!body(legacyUnknown).includes(correction));
  assert.equal(el('finScore').textContent,'1 / 5');
  assert.deepEqual(json('session.records'),recordsBefore);

  run('renderPreviousAnswer(originalOrderQuestion,oldRecord)');
  assert.match(el('qPreviousAnswer').innerHTML,/<b>前回の回答<\/b>A 選択肢A<span/);
  run('renderPreviousAnswer(shuffledQuestion,shuffledRecord)');
  assert.match(el('qPreviousAnswer').innerHTML,/<b>前回の回答<\/b>B 選択肢A<span/);
  console.log('PASS all random: full catalogs, isolated saves, attribution, screen exits, capped review, reconciliation, access races and unanswered-only decks');
})().catch(error=>{console.error(error);process.exitCode=1;});
