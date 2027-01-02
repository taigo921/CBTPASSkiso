const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const dataDir=path.join(__dirname,'../data');
const loadVolume=volume=>fs.readdirSync(dataDir).filter(file=>file.startsWith(volume+'-')&&file.endsWith('.json'))
  .flatMap(file=>JSON.parse(fs.readFileSync(path.join(dataDir,file),'utf8')));
const answer2=loadVolume('answer2');
const answer3=loadVolume('answer3');
const answer4=loadVolume('answer4');
assert.equal(answer2.length,631);
assert.equal(answer3.length,773);
assert.equal(answer4.length,800);
assert.equal(answer3.find(q=>q.uid==='ANS3-E-2-4-11-008').answer,'B');
assert.equal(answer3.find(q=>q.uid==='ANS3-E-2-4-11-009').answer,'D');
const answer1Corrected=loadVolume('answer1').find(q=>q.uid==='ANS1-A-7-1-010');
assert.equal(answer1Corrected.answer,'E');
assert.deepEqual(answer1Corrected.explanation.filter(item=>item.mark==='○').map(item=>item.labels),['E']);
const alloyQuestion=answer2.find(q=>q.uid==='ANS2-D-2-036');
assert.equal(alloyQuestion.has_image,true);
assert.match(alloyQuestion.image_base64,/^data:image\/png;base64,.+/);
assert.doesNotMatch(alloyQuestion.question,/Au/);
assert.ok(['沸騰槽','貯蔵槽','調節槽'].every(label=>answer2.find(q=>q.uid==='ANS2-D-2-006').question.includes(label)),'ANS2-D-2-006 retains the column headings');
for(const {uid,question,choices,answer,explanation_intro,explanation,image_base64} of [...answer2,...answer3,...answer4]){
  const correctLabels=(answer.match(/[A-Z]/g)||[]).sort();
  const explainedLabels=[];
  for(const {mark,labels,text} of explanation){
    assert.ok(text.trim(),`${uid} ${labels} 解説本文`);
    const keys=(labels.match(/[A-Z]/g)||[]).sort();
    explainedLabels.push(...keys);
    const includesCorrect=keys.some(key=>correctLabels.includes(key));
    if(mark==='○'){
      assert.deepEqual(keys,correctLabels,`${uid} ${labels} ○と正解の一致`);
    }else if(mark==='✗'){
      assert.equal(includesCorrect,false,`${uid} ${labels} ✗に正解を含まない`);
    }else{
      assert.equal(mark,'✗○',`${uid} ${labels} 解説の記号`);
      assert.ok(includesCorrect,`${uid} ${labels} ✗○に正解を含む`);
    }
  }
  assert.deepEqual(explainedLabels.sort(),Object.keys(choices).sort(),`${uid} 解説ラベルの網羅`);
  const texts=[['Q',question],...Object.entries(choices),['解説総括',explanation_intro||''],
    ...(explanation||[]).map(({labels,text})=>[`解説 ${labels}`,text])];
  for(const [key,value] of texts){
    for(const {0:teeth,index} of value.matchAll(/(?:[0-9A-E〜][\u0305\u0332])+/g)){
      if(uid==='ANS3-E-2-4-1-020'&&key==='解説 A'&&teeth==='7\u0305'&&value[index+teeth.length]==='部')continue;
      assert.ok((index>0&&value[index-1]==='|')||value[index+teeth.length]==='|',`${uid} ${key} 歯式の正中線`);
    }
  }
  for(const [key,value] of Object.entries(choices)){
    assert.doesNotMatch(value,/^[，、．\s]|[，、．\s]$/u,`${uid} ${key} 選択肢の端`);
  }
  if(/(?:写真|図|表|画像)[^。]*を示す|[図表]に示す/.test(question)){
    assert.ok(image_base64,`${uid} 図の予告に対応する画像`);
  }
}
assert.ok(answer4.find(q=>q.uid==='ANS4-E-4-1-090').explanation_intro.trim());
// 解説の改行を、出題・見直しの両画面で保持する。
for(const selector of ['exp-intro','exp-item']){
  assert.match(source,new RegExp(`\\.${selector}\\{[^}]*white-space:pre-line;`));
}
assert.match(source,/if\(q\.explanation_intro\)h\+=`<div style="[^"]*white-space:pre-line;[^"]*">\$\{quizTextHtml\(q\.explanation_intro\)\}/);
assert.match(source,/explanationsInDisplayedOrder\(q\.explanation,choiceMap[^\n]*<div style="[^"]*white-space:pre-line;[^"]*">[^\n]*\$\{quizTextHtml\(it\.text/);
const tabs=['answer','answer5','answer6','mock','dictionary','dentalMaterials'].map(book=>({dataset:{book},hidden:false}));
const screens=Object.fromEntries(['mockExam','mockSubjectPractice','dictionaryPractice','dictionaryList'].map(id=>[id,{classList:{contains:()=>true}}]));
let homes=0,toasts=[];
const context={
  console:{warn(){},log(){}},Date,JSON,Math,Map,Set,Object,Number,String,URL,
  location:{href:'https://app.test/index.html'},history:{replaceState(){}},
  window:{cbtUser:{uid:'learner',email:'learner@example.test',extraMaterials:false}},
  document:{querySelector:()=>null,querySelectorAll:selector=>tabs.filter(tab=>selector.includes(`.book-tab[data-book="${tab.dataset.book}"]`))},
  el:id=>screens[id],toast:message=>toasts.push(message),renderHome:()=>{homes++;},
  mockHomeSelected:false,dictionaryHomeSelected:false,dentalMaterialsHomeSelected:false,
  settings:{activeBook:'book1'},activeBook:'book1',session:null,QUESTIONS:[],
  saveSession(){},saveStats(){},saveSettings(){},cloudSyncSoon(){},
};
vm.createContext(context);
vm.runInContext(`${slice('const BOOKS =', '// 模試は通常')}
const DEFAULT_QUESTIONS_BY_BOOK=Object.fromEntries(QUESTION_BOOK_KEYS.map(book=>[book,[]]));
const emptyStats=()=>({perQ:{},rankAttempts:[],answered:0,correct:0,curStreak:0,bestStreak:0,dayStreak:0,lastDay:null});
let statsByBook=Object.fromEntries(QUESTION_BOOK_KEYS.map(book=>[book,emptyStats()]));
let stats=statsByBook.book1;
function questionsLoaded(book){return DEFAULT_QUESTIONS_BY_BOOK[book].length>0;}
async function loadDefaultQuestions(book){await window.onLoadQuestions?.(book);}
function resolveQuestions(){return DEFAULT_QUESTIONS_BY_BOOK[activeBook]||[];}
${slice('function isAccessOwner(', 'function isLeaderboardMember(')}
${slice('async function switchBook(', '/* ============ セッション ============ */')}
${slice("let listFilter='all';", 'function openList(')}
const qkey=q=>q.uid||q.id;
${slice('function planQuestions()', 'function planQuestion(')}
${slice('function latestQuestionOutcome(', 'function fullStatsPayload(')}
${slice('function mergeStatsTarget(', 'function cbtMergeCloud(')}
${slice('function mockKeyFor(', 'function progressBackupData(')}
${slice('function mergeCloudPayloads(', '// Detailed progress is loaded by UID')}
`,context);

(async()=>{
  vm.runInContext('updateExtraMaterialsAccess(false)',context);
  assert.ok(tabs.every(tab=>tab.hidden),'ANSWER tab is hidden without extra-material permission');
  await vm.runInContext("switchBook('answer')",context);
  assert.equal(context.activeBook,'book1','rejected ANSWER switch keeps book1 active');
  assert.deepEqual(toasts,['この教材は管理者の許可が必要です']);
  await vm.runInContext("switchBook('answer6')",context);
  assert.equal(context.activeBook,'book1');

  context.window.cbtUser.extraMaterials=true;
  vm.runInContext('updateExtraMaterialsAccess(false)',context);
  assert.ok(tabs.every(tab=>!tab.hidden),'approved users see the ANSWER tab');
  vm.runInContext(`
    DEFAULT_QUESTIONS_BY_BOOK.answer1=[{uid:'ANS1-001',id:'ANS1-001',question:'dummy',choices:{A:'a',B:'b'},answer:'A'}];
    BOOKS.answer1.files=['data/answer1-dummy.json'];
  `,context);
  await vm.runInContext("switchBook('answer')",context);
  assert.equal(context.activeBook,'answer1','ANSWER tab selects the remembered/default volume');
  assert.ok(homes>0,'selecting an available ANSWER volume renders the normal home');
  assert.equal(vm.runInContext("answerVolumeReady('answer1')",context),true);
  assert.equal(vm.runInContext("answerVolumeReady('answer4')",context),true,'ANSWER④ is registered');
  assert.equal(vm.runInContext("answerVolumeReady('answer5')",context),true,'画像演習 (answer5) is registered');
  assert.equal(vm.runInContext("questionBookForUid('ANS5-XR-001')",context),'answer5','ANS5- UIDs resolve to the image practice book');
  assert.equal(vm.runInContext("isAnswerVolume('answer5')",context),false,'画像演習 is its own tab, not an ANSWER volume');
  assert.equal(vm.runInContext("answerVolumeReady('answer6')",context),true);
  assert.equal(vm.runInContext("questionBookForUid('ANS6-2010-47-1')",context),'answer6');
  assert.equal(vm.runInContext("isAnswerVolume('answer6')",context),false);
  await vm.runInContext("switchBook('answer6')",context);
  assert.equal(context.activeBook,'answer6');
  await vm.runInContext("switchBook('answer')",context);
  assert.equal(context.activeBook,'answer1','standalone tabs do not change the remembered volume');
  assert.equal(vm.runInContext("isAnswerVolume('answer4')",context),true);
  assert.equal(vm.runInContext("(()=>{const saved=BOOKS.answer4.files;BOOKS.answer4.files=[];const ready=answerVolumeReady('answer4');BOOKS.answer4.files=saved;return ready;})()",context),false,'empty volumes remain unavailable');

  vm.runInContext(`
    const record=statsByBook.answer1.perQ['ANS1-001']={correct:1,wrong:0,last:'correct',history:[{correct:true,at:100}],fav:false};
    statsByBook.answer1.answered=1;statsByBook.answer1.correct=1;
  `,context);
  const payload=vm.runInContext('compactBooksPayload()',context);
  assert.equal(payload.answer1.perQ['ANS1-001'].c,1,'dummy answer is recorded in statsByBook.answer1 and included in payload');
  assert.equal(payload.answer2,undefined,'empty ANSWER volumes are omitted from payload');
  context.answerPayload=payload.answer1;
  const restored=vm.runInContext("mergeStatsTarget(emptyStats(),answerPayload)",context);
  assert.equal(restored.perQ['ANS1-001'].correct,1,'ANSWER progress restores through the production merge');

  context.oldPayload={activeBook:'book1',books:{book1:{perQ:{Q1:{c:1,w:0,h:{correct:true,at:1}}}}},studyPlans:{},studyTime:{days:{}},game:{xp:10}};
  const oldMerged=vm.runInContext('mergeCloudPayloads({},oldPayload)',context);
  assert.equal(oldMerged.books.book1.perQ.Q1.c,1,'payloads created before ANSWER remain compatible');
  assert.equal(oldMerged.books.answer1,undefined,'old payload merge does not add empty ANSWER data');

  assert.equal(vm.runInContext("planBookForUid('ANS1-001')",context),null,'ANSWER UID is not a route book');
  assert.equal(vm.runInContext("planQuestions().some(q=>q.uid==='ANS1-001')",context),false,'ANSWER questions are excluded from route catalogs');
  assert.match(source,/function updateStudyPlan\(uid,correct\)\{\s*if\(!planBookForUid\(uid\)\)return;/,'route updates reject non-route UIDs');
  assert.match(source,/if\(planBookForUid\(qkey\(q\)\)&&planFor\(\)\.active\)updateStudyPlan/,'normal ANSWER submissions cannot enter the route');
  assert.match(source,/if\(isAnswerBook\(activeBook\)&&!canUseExtraMaterials\(\)\)\{settings\.answerBook=activeBook;activeBook=settings\.activeBook='book1';\}/,'restored ANSWER selection remembers its volume and falls back before startup loading');

  const resumed=[];
  const saved={mode:'order',uids:['ANS1-001']};
  Object.assign(context,{
    el:()=>({addEventListener(event,handler){assert.equal(event,'click');context.clickResume=handler;}}),
    resumeSession:(...args)=>resumed.push(args),
    sessionStoreKey:()=>'book-session',
    safeGet:key=>{assert.equal(key,'book-session');return saved;}
  });
  vm.runInContext(source.match(/^el\('resumeCard'\)\.addEventListener\('click',\(\)=>\{[\s\S]*?^\}\);/m)[0],context);
  context.clickResume();
  assert.deepEqual(resumed,[[saved]],'ANSWER resume uses its own session');
  context.activeBook='book1';
  context.clickResume();
  assert.deepEqual(resumed,[[saved],[]],'regular resume uses the existing priority');
  context.activeBook='answer1';
  context.el=id=>screens[id];

  context.window.onLoadQuestions=book=>{
    assert.equal(book,'answer6');
    context.window.cbtUser.extraMaterials=false;
  };
  await vm.runInContext("switchBook('answer6')",context);
  assert.equal(context.activeBook,'answer1','permission loss during load prevents the switch');

  assert.match(source,/@media\(min-width:680px\)\{\.book-switch\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\);\}\.book-switch:not\(\.extra-materials-enabled\)\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);/);

  const beforeRevocation=homes;
  context.window.cbtUser.extraMaterials=false;
  vm.runInContext('updateExtraMaterialsAccess()',context);
  assert.equal(context.activeBook,'book1','permission revocation falls back to book1');
  assert.equal(homes,beforeRevocation+1,'permission revocation returns to the book home');
  console.log('PASS ANSWER books: access, volume selection, stats/payload/merge, old payload, route exclusion');
})().catch(error=>{console.error(error);process.exitCode=1;});
