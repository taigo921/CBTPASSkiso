const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
for(const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);

const listStart=source.indexOf("let listFilter='all';");
const listEnd=source.indexOf('/* ============ セクションを選んで解く',listStart);
assert.ok(listStart>=0&&listEnd>listStart,'question-list implementation exists');

class FakeClassList{
  constructor(){this.values=new Set();}
  add(name){this.values.add(name);}
  remove(name){this.values.delete(name);}
  toggle(name,force){if(force)this.values.add(name);else this.values.delete(name);return !!force;}
  contains(name){return this.values.has(name);}
}
class FakeElement{
  constructor(){this.children=[];this.classList=new FakeClassList();this.dataset={};this.textContent='';this._innerHTML='';this.listeners={};}
  set className(value){this._className=value;}
  get className(){return this._className||'';}
  set innerHTML(value){this._innerHTML=value;if(value==='')this.children=[];}
  get innerHTML(){return this._innerHTML;}
  appendChild(child){this.children.push(child);return child;}
  addEventListener(type,handler){this.listeners[type]=handler;}
  click(){this.listeners.click?.();}
}

const questions=['A','B','C','D','E','F','G'].map(uid=>({uid,display_no:uid,section:uid<'D'?'前半':'後半',question:`問題 ${uid}`}));
const elements={listBody:new FakeElement(),listPracticeBtn:new FakeElement(),listCount:new FakeElement(),footer:new FakeElement(),routeBackBtn:new FakeElement(),timerChip:new FakeElement()};
const allButton=new FakeElement(),wrongButton=new FakeElement(),gradeButton=new FakeElement();
allButton.dataset.f='all';wrongButton.dataset.f='wrong';gradeButton.dataset={f:'A',answerFilter:''};
const publishedButton=new FakeElement(),randomButton=new FakeElement(),lowButton=new FakeElement();
randomButton.dataset.sort='random';
publishedButton.dataset.sort='published';lowButton.dataset.sort='lowacc';
const buttonsBySelector={
  '#filterBar .fbtn':[allButton,wrongButton,gradeButton],
  '#listSortBar .fbtn':[publishedButton,randomButton,lowButton]
};
let random=0,shuffleDraws=0;
const savedSessions=new Map();
const context={
  Math:Object.assign(Object.create(Math),{random:()=>{shuffleDraws++;return random;}}),Map,Number,BigInt,
  QUESTIONS:questions,
  activeBook:'answer1',
  isAnswerBook:book=>book==='answer1',
  stats:{perQ:{
    A:{correct:0,wrong:2,last:'wrong',grade:'A',fav:true},
    B:{correct:0,wrong:5,last:'wrong',grade:'B',fav:true},
    C:{correct:1,wrong:3,last:'wrong',grade:'A'},
    D:{correct:2,wrong:6,last:'wrong',grade:'A'},
    E:{correct:1,wrong:0,last:'correct',grade:'A'},
    F:{correct:0,wrong:0,grade:'C'},G:{correct:0,wrong:0}
  },rankAttempts:[]},
  document:{
    querySelectorAll:selector=>buttonsBySelector[selector]||[],
    createElement:()=>new FakeElement()
  },
  el:id=>elements[id],
  qkey:q=>q.uid,
  qno:q=>q.display_no,
  escapeHtml:value=>String(value),
  groupBySection:arr=>arr.reduce((groups,q)=>{(groups[q.section]||(groups[q.section]=[])).push(q);return groups;},{}),
  recentQuestionAttempts:()=>[],
  byUid:uid=>questions.find(q=>q.uid===uid),
  renderQuestion:()=>{},commitExplanationTime:()=>{},
  sessionStoreKey:()=>context.activeBook,cloudSyncSoon:()=>{},
  safeSet:(key,value)=>savedSessions.set(key,JSON.stringify(value)),
  clearSession:()=>{context.clearedSession=true;},showOnly:id=>{context.screen=id;},answered:true,
  timer:{},clearInterval:()=>{},setProgress:()=>{},
  toast:()=>{},session:null
};
vm.createContext(context);
vm.runInContext(source.match(/^function shuffle\(a\).*$/m)[0],context);
vm.runInContext(source.slice(source.indexOf('const saveSession=()=>'),source.indexOf('const clearSession=()=>')),context);
vm.runInContext(source.match(/^document\.querySelectorAll\('#listSortBar \.fbtn'\)\.forEach\(b=>b\.addEventListener.*$/m)[0],context);
vm.runInContext(source.slice(source.indexOf('function startSectionSession('),listEnd),context);
vm.runInContext(source.slice(source.indexOf('function lastLabel('),source.indexOf('function stopEndlessStudy(')),context);
const practiceBinding=source.match(/^el\('listPracticeBtn'\)\.addEventListener\('click',.*$/m)?.[0];
assert.ok(practiceBinding,'batch practice click handler is registered');
vm.runInContext(practiceBinding,context);
vm.runInContext(source.slice(source.indexOf("el('routeBackBtn').addEventListener("),source.indexOf("el('blockedLoginBack').addEventListener(")),context);
vm.runInContext("listSort='lowacc'",context);

const listedOrder=()=>Array.from(context.listQuestions(),q=>q.uid);
const allSorted=['B','A','D','C','E','F','G'];
assert.deepEqual(listedOrder(),allSorted,'listQuestions sorts by accuracy, answer count, and original order, with unanswered last');
context.renderList();
const renderedOrder=()=>elements.listBody.children.filter(child=>child.className==='litem').map(child=>child.innerHTML.match(/class="lno">([^<]+)/)?.[1]);
assert.deepEqual(renderedOrder(),allSorted,'rendered rows follow listQuestions order');
assert.equal(lowButton.classList.contains('on'),true,'low-accuracy sort is selected');
assert.equal(publishedButton.classList.contains('on'),false,'published sort loses selected state');
assert.equal(allButton.classList.contains('on'),true,'changing sort preserves the all filter');

vm.runInContext("listFilter='wrong'",context);
context.renderList();
assert.deepEqual(listedOrder(),['B','A','D','C'],'low-accuracy sort applies to wrong answers');
assert.deepEqual(renderedOrder(),listedOrder(),'wrong-answer rows follow the sorted list');
assert.equal(wrongButton.classList.contains('on'),true,'wrong filter is selected');
assert.equal(lowButton.classList.contains('on'),true,'changing the filter preserves the sort');
assert.equal(elements.listPracticeBtn.classList.contains('hidden'),false,'wrong-answer batch practice is visible');
const expectedByFilter={
  all:allSorted,unanswered:['F','G'],wrong:['B','A','D','C'],fav:['B','A'],
  A:['A','D','C','E'],B:['B'],C:['F'],ungraded:['G']
};
const rows=()=>elements.listBody.children.filter(child=>child.className==='litem');
const practice=elements.listPracticeBtn;
function assertListSession(order,index,mode='order'){
  const {uids,idx,returnTo,single}=context.session;
  assert.deepEqual(Array.from(uids),order);
  assert.equal(idx,index);
  assert.equal(context.session.mode,mode);
  assert.equal(returnTo,'list');
  assert.equal(single,true);
}
for(const book of ['book1','answer1']){
  context.activeBook=book;
  for(const [filter,expected] of Object.entries(expectedByFilter)){
    if(book==='book1'&&['A','B','C','ungraded'].includes(filter))continue;
    vm.runInContext(`listFilter='${filter}'`,context);
    context.renderList();
    const order=renderedOrder();
    assert.deepEqual(order,expected,`${book}/${filter} renders in low-accuracy order`);
    assert.equal(practice.classList.contains('hidden'),false);
    assert.equal(practice.textContent,`この順番で上から解く（${order.length}問）`);
    rows().forEach((row,index)=>{row.click();assertListSession(order,index);});
    practice.click();
    assertListSession(order,0);
  }
}
vm.runInContext("listFilter='A'",context);
context.renderList();
assert.equal(gradeButton.classList.contains('on'),true,'grade A filter is selected');

vm.runInContext("listFilter='all'",context);
context.renderList();
rows()[1].click();
context.stats.perQ.B.correct=10;
context.stats.perQ.B.wrong=0;
assertListSession(allSorted,1);
context.prev();
assertListSession(allSorted,0);
for(let index=1;index<allSorted.length;index++){
  context.next();
  assertListSession(allSorted,index);
}
assert.equal(context.lastLabel(),'一覧に戻る');
context.next();
assert.equal(context.screen,'list');
assert.equal(context.clearedSession,undefined,'list practice preserves separately saved sessions');
assert.deepEqual(renderedOrder(),['A','D','C','B','E','F','G'],'returning to the list reorders after accuracy changes');

rows()[1].click();
context.screen='quiz';
elements.routeBackBtn.click();
assert.equal(context.screen,'list','early return opens the list');

vm.runInContext("listSort='published'",context);
for(const filter of Object.keys(expectedByFilter)){
  vm.runInContext(`listFilter='${filter}'`,context);
  context.renderList();
  const wrong=filter==='wrong';
  assert.equal(practice.classList.contains('hidden'),!wrong);
  if(wrong){
    assert.deepEqual(renderedOrder(),['A','B','C','D']);
    assert.equal(practice.textContent,'間違えた問題をまとめて解く（4問）');
    rows()[2].click();
    assertListSession(renderedOrder(),2,'review');
    practice.click();
    assertListSession(renderedOrder(),0,'review');
  }else{
    rows().forEach((row,index)=>{
      const uid=renderedOrder()[index],question=context.byUid(uid);
      const section=questions.filter(q=>q.section===question.section).map(q=>q.uid);
      row.click();
      assertListSession(section,section.indexOf(uid));
    });
  }
}
vm.runInContext("listSort='lowacc';listFilter='fav'",context);
context.stats.perQ.A.fav=context.stats.perQ.B.fav=false;
context.renderList();
assert.deepEqual(renderedOrder(),[]);
assert.equal(practice.classList.contains('hidden'),true);

context.stats.perQ.A.fav=context.stats.perQ.B.fav=true;
context.stats.perQ.B.correct=0;
context.stats.perQ.B.wrong=5;
vm.runInContext("listFilter='all'",context);
randomButton.click();
const randomOrder=renderedOrder(),initialDraws=shuffleDraws;
assert.deepEqual([...randomOrder].sort(),questions.map(q=>q.uid));
assert.match(elements.listBody.children[0].innerHTML,/^ランダム<span class="cnt">7/);
assert.equal(elements.listBody.children.filter(row=>row.className==='lsec').length,1);
for(const [filter,expected] of Object.entries(expectedByFilter)){
  vm.runInContext(`listFilter='${filter}'`,context);
  context.renderList();
  const order=randomOrder.filter(uid=>expected.includes(uid));
  assert.deepEqual(renderedOrder(),order);
  assert.equal(practice.textContent,`この順番で上から解く（${order.length}問）`);
  rows().forEach((row,index)=>{row.click();assertListSession(order,index,'random');});
  practice.click();
  assertListSession(order,0,'random');
  assert.equal(context.session.listOrder,true);
}
vm.runInContext("listFilter='all'",context);
context.renderList();
const interrupted=JSON.stringify({mode:'order',idx:2});
savedSessions.set('answer1',interrupted);
rows()[1].click();
for(let i=2;i<randomOrder.length;i++){
  context.next();
  assertListSession(randomOrder,i,'random');
}
context.next();
assert.deepEqual(renderedOrder(),randomOrder);
assert.equal(savedSessions.get('answer1'),interrupted);
assert.equal(context.clearedSession,undefined);
assert.equal(shuffleDraws,initialDraws);
random=0.99;
randomButton.click();
const reshuffled=renderedOrder();
assert.notDeepEqual(reshuffled,randomOrder);
context.activeBook='book2';
context.QUESTIONS=questions.slice(0,3);
context.renderList();
assert.deepEqual([...renderedOrder()].sort(),['A','B','C']);
random=0;
randomButton.click();
assert.deepEqual(renderedOrder(),['B','C','A']);
context.activeBook='answer1';
context.QUESTIONS=questions;
context.renderList();
assert.deepEqual(renderedOrder(),reshuffled);

const filterHtml=source.match(/<div\b[^>]*id="filterBar"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'';
const sortHtml=source.match(/<div\b[^>]*id="listSortBar"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'';
assert.deepEqual(Array.from(filterHtml.matchAll(/<button\b[^>]*\bdata-f="([^"]+)"/g),match=>match[1]),['all','unanswered','wrong','fav','A','B','C','ungraded']);
assert.deepEqual(Array.from(sortHtml.matchAll(/<button\b[^>]*\bdata-sort="([^"]+)"/g),match=>match[1]),['published','random','lowacc']);
assert.match(source,/\.filterbar\{[^}]*overflow-x:auto/,'filter bar keeps horizontal scrolling');
assert.match(source,/\.fbtn\{[^}]*white-space:nowrap/,'filter labels do not break on narrow screens');
assert.match(source,/session\.single&&session\.returnTo==='list'\)[\s\S]{0,80}renderList\(\)/,'returning from an answer rerenders the preserved list filter');
assert.match(source,/const left=a\.correctInt\*b\.totalInt,right=b\.correctInt\*a\.totalInt/,'accuracy comparison uses integer cross-multiplication');

console.log('PASS list low accuracy: all applicable filters, row and batch entry, fixed navigation order, list return, and published behavior');
