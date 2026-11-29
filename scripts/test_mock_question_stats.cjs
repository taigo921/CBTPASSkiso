const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'index.html'),'utf8');

class Element{
  constructor(){
    this.children=[];this.textContent='';this.value='';
    const classes=new Set();
    this.classList={add:name=>classes.add(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)};
  }
  set innerHTML(value){this.children=[];this.markup=value;}
  appendChild(child){this.children.push(child);}
  addEventListener(type,handler){this[type]=handler;}
  setAttribute(){}
}

const storage=new Map(),elements=new Map();
const context={
  window:{cbtUser:{uid:'test'}},
  safeGet:key=>storage.get(key),
  document:{createElement:()=>new Element(),querySelectorAll:()=>[]},
  el(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);}
};
vm.createContext(context);
for(const file of ['blocks.js','subjects.js']){
  vm.runInContext(fs.readFileSync(path.join(root,'mock-assets','azabu-2026',file),'utf8'),context);
}
const mockCode=source.slice(source.indexOf('const AZABU_MOCK_2026_BLOCK1='),source.indexOf('const DEFAULT_QUESTIONS_BY_BOOK'));
const statsCode=source.slice(source.indexOf('function questionAccuracyText('),source.indexOf('function listQuestionStatsHtml('));
vm.runInContext(mockCode+statsCode,context);

const blockButton=block=>context.el('mockBlockSelector').children[block-1];
const subjectOption=subject=>context.el('mockSubjectSelect').children.find(option=>option.value===subject);
const row=no=>context.el('mockQuestionList').children[no-1];
const stats=no=>row(no).children[0].markup;
const marks=no=>[...stats(no).matchAll(/lstats-result (ok|ng)/g)].map(match=>match[1]);
const correct=(q,updatedAt)=>({picked:q.answer,answered:true,updatedAt});
const wrong=(q,updatedAt)=>({...correct(q,updatedAt),picked:[...(q.choices||'ABCDE')].find(choice=>choice!==q.answer)});

const [q1,q2]=context.mockQuestions(1),subject=context.mockQuestionSubject(1,q1.no);
const subjectQs=context.mockSubjectQuestions(subject),subjectKey=context.mockSubjectKey(subject);
const examKey=context.mockStorageKey(1);
context.renderMockHome();
assert.match(stats(q1.no),/直近：未解答.*正答率 —/);
assert.match(blockButton(1).textContent,/正答率 —/);
assert.match(subjectOption(subject).textContent,/正答率 —/);
assert.match(context.el('mockSummary').textContent,/正答率 —/);

storage.set(examKey,{answers:{[q1.no]:correct(q1,20),[q2.no]:{picked:'?',answered:true,updatedAt:NaN}}});
const subjectAnswers={[`1:${q1.no}`]:wrong(q1)};
storage.set(subjectKey,{answers:subjectAnswers,mode:'instant',updatedAt:30});
context.renderMockHome();
assert.deepEqual(marks(q1.no),['ng','ok'],'legacy subject attempt uses saved timestamp');
assert.match(stats(q1.no),/正答率 50%（1\/2）/);
assert.match(stats(q2.no),/正答率 —/);
assert.match(subjectOption(subject).textContent,/正答率 0%（0\/1）/);
assert.match(blockButton(1).textContent,/正答率 100%（1\/1）/);
assert.match(context.el('mockSummary').textContent,/正答率 100%（1\/1）/);
subjectAnswers[`1:${q1.no}`].updatedAt=10;
context.renderMockHome();
assert.deepEqual(marks(q1.no),['ok','ng'],'per-answer timestamp takes precedence over saved timestamp');

storage.set(subjectKey,{answers:subjectAnswers,updatedAt:Infinity});
context.renderMockHome();
assert.deepEqual(marks(q1.no),['ok'],'partial legacy subject exam remains ungraded');
assert.match(subjectOption(subject).textContent,/正答率 —/);
storage.set(subjectKey,{mode:'exam',answers:Object.fromEntries(subjectQs.map(q=>[q.key,q.key===`1:${q1.no}`?wrong(q,Infinity):correct(q,NaN)]))});
context.renderMockHome();
assert.deepEqual(marks(q1.no),['ok','ng']);
assert.match(subjectOption(subject).textContent,new RegExp(`（${subjectQs.length-1}/${subjectQs.length}）`));
assert.doesNotMatch(stats(q1.no),/NaN|Infinity/);

for(const block of [5,6]){
  const qs=context.mockQuestions(block),q=qs[0],key=context.mockStorageKey(block);
  const linkedSubject=context.mockQuestionSubject(block,q.no);
  storage.set(context.mockSubjectKey(linkedSubject),{mode:'instant',answers:{[`${block}:${q.no}`]:wrong(q,5)}});
  storage.set(key,{answers:{[q.no]:correct(q,10)}});
  blockButton(block).click();
  assert.match(row(q.no).textContent,/確定済み/);
  assert.deepEqual(marks(q.no),['ng'],'only instant subject correctness is visible during the serial exam');
  assert.match(stats(q.no),/正答率 0%（0\/1）/);
  assert.doesNotMatch(blockButton(block).textContent,/正答率/);
  assert.doesNotMatch(context.el('mockSummary').textContent,/正答率|正解 \d/);
  storage.set(key,{answers:Object.fromEntries(qs.map(item=>[item.no,correct(item,10)]))});
  context.renderMockHome();
  assert.deepEqual(marks(q.no),['ok','ng']);
  assert.match(blockButton(block).textContent,new RegExp(`正答率 100%（${qs.length}/${qs.length}）`));
  assert.match(context.el('mockSummary').textContent,/正答率 100%/);
}

context.window.cbtUser={uid:'other'};
blockButton(1).click();
assert.match(stats(q1.no),/正答率 —/,'history is isolated by user');
console.log('PASS mock question stats: combined history, timestamp ordering, block and subject accuracy, serial and subject grading locks, and user isolation');
