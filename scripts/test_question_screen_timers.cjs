const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const source=read('index.html');
const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));

class Element{
  classList=new Set();
  children=[];
  dataset={};
  style={};
  set innerHTML(value){this.children=[];}
  appendChild(child){this.children.push(child);}
  querySelectorAll(){return this.children;}
  addEventListener(name,handler){this['on'+name]=handler;}
  removeAttribute(name){delete this[name];}
  setAttribute(name,value){this[name]=value;}
  scrollIntoView(){}
  focus(){}
  click(){assert.ok(!this.disabled);this.onclick();}
}

const elements=new Map(),intervals=new Map(),listeners={},stored=new Map();
let now=1000,nextInterval=0;
function el(id){
  if(!elements.has(id)){
    const element=new Element(),classes=element.classList;
    classes.remove=name=>classes.delete(name);
    classes.contains=name=>classes.has(name);
    classes.toggle=(name,on=!classes.has(name))=>on?classes.add(name):classes.delete(name);
    classes.add('hidden');
    elements.set(id,element);
  }
  return elements.get(id);
}
function advance(ms){
  now+=ms;
  for(const callback of intervals.values())callback();
}
function expectTimer(value,running){
  assert.equal(el('timerChip').classList.contains('show'),true);
  assert.equal(el('timerVal').textContent,value);
  assert.equal(intervals.size,running?1:0);
}
function expectHidden(){
  assert.equal(el('timerChip').classList.contains('show'),false);
  assert.equal(intervals.size,0);
}
const document={
  readyState:'complete',hidden:false,getElementById:el,
  createElement:()=>el(Symbol()),querySelectorAll:()=>[],querySelector:()=>null,
  addEventListener:(name,handler)=>{listeners[name]=handler;}
};
const window={scrollTo(){},addEventListener(){}};
const localStorage={getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)};
const context=vm.createContext({
  window,document,localStorage,el,Date:{now:()=>now},timer:{},explanationTimer:null,session:null,console,
  setInterval(callback,ms){assert.equal(ms,100);intervals.set(++nextInterval,callback);return nextInterval;},
  clearInterval:id=>intervals.delete(id),setTimeout(){},
  schoolRestriction:user=>user.locked?'12:00':null,schoolLocked:false,schoolLoginWaiting:false,schoolGateUserId:null,schoolAccessUid:null,maintenancePreview:false,
  canManageUsers:()=>false,renderSchoolGateContent(){},
  showRestrictionImage(){},clearRestrictionImage(){},setSchoolInert(){},
  mockExamState:{},autoUpdateMaybeApply(){},syncLabValuesButton(){},xmasSleighFlight(){},
  xmasSleighQuestionShown(){},setProgress(){},safeSet(){},
  fetch:async url=>({ok:true,json:async()=>JSON.parse(read(url))})
});
vm.runInContext(slice('let screenTimer=null;','/* ============ ホーム ============ */'),context);
vm.runInContext(slice('function showOnly(id){','function formatMockExamTime'),context);
vm.runInContext('let classCoverActive=false;const CLASS_COVER_USER={uid:"class-cover"};'+slice('  function updateSchoolGate(', '  function watchSchoolPolicy('),context);
window.showOnly=context.showOnly;
window.renderHome=()=>window.showOnly('home');
vm.runInContext(slice('const AZABU_MOCK_2026_BLOCK1=','const DEFAULT_QUESTIONS_BY_BOOK'),context);
vm.runInContext(read('features/dictionary-practice/dictionary-practice.js'),context);

const setSchoolLock=locked=>context.updateSchoolGate({uid:'local',locked});
setSchoolLock(false);
window.renderHome();
const qs=[1,2].map(no=>({key:`1:${no}`,block:1,no,subject:'科目',answer:'A',choices:'AB'}));
function startMock(mode){
  context.testSession={subject:'科目',qs,answers:{},mode,owner:'local',reviewIndex:0};
  vm.runInContext('mockSubjectSession=testSession;renderMockSubjectPractice()',context);
}

async function main(){
  startMock('instant');
  expectTimer('0.0',true);
  advance(300);
  el('mockSubjectChoices').children[0].click();
  expectTimer('0.3',true);
  document.hidden=true;listeners.visibilitychange();
  expectTimer('0.3',false);
  advance(500);
  setSchoolLock(true);
  document.hidden=false;listeners.visibilitychange();
  expectTimer('0.3',false);
  setSchoolLock(false);
  now+=250;
  el('mockSubjectSubmit').click();
  expectTimer('0.6',false);
  advance(500);
  context.renderMockSubjectPractice();
  expectTimer('0.6',false);
  el('mockSubjectSubmit').click();
  expectTimer('0.0',true);
  el('mockSubjectChoices').children[0].click();
  el('mockSubjectSubmit').click();
  el('mockSubjectSubmit').click();
  expectHidden();
  el('mockSubjectReview').children[0].click();
  expectHidden();

  startMock('exam');
  advance(400);
  el('mockSubjectChoices').children[0].click();
  el('mockSubjectSubmit').click();
  expectTimer('0.0',true);

  for(const scope of ['dictionary','dentalMaterials']){
    window.renderHome();
    expectHidden();
    await window.dictionaryPractice.renderHome(scope);
    await window.dictionaryPractice.open(0);
    expectTimer('0.0',true);
    advance(200);
    await window.dictionaryPractice.open(0);
    expectTimer('0.2',true);
    setSchoolLock(true);
    expectTimer('0.2',false);
    advance(500);
    setSchoolLock(false);
    const answer=scope==='dictionary'?'B':JSON.parse(read('dictionary-assets/dental-materials/manifest.json')).items[0].answer;
    for(const key of answer)el('dictionaryChoices').children.find(button=>button.dataset.choice===key).click();
    advance(200);
    el('dictionarySubmit').click();
    expectTimer('0.4',false);
    advance(500);
    expectTimer('0.4',false);
    el('dictionarySubmit').click();
    expectTimer('0.0',true);
  }
  window.renderHome();
  expectHidden();
  console.log('PASS question screen timers: mock subject, dictionary and dental materials');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
