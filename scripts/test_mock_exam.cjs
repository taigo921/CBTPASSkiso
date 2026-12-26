// Run with Node.js. Tests the real mock-exam functions with a minimal DOM.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const match of source.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(match[1]);
let checks=0;
function check(value,label){assert.ok(value,label);checks++;}
check(/<button class="book-tab" data-book="mock"[^>]*><b>麻布模試<\/b><span>CBT模試<\/span><\/button>/.test(source),'home mock tab displays the shared title and subtitle');
function jpegSize(buffer){
 let offset=2;
 while(offset<buffer.length){
  if(buffer[offset]!==0xff){offset++;continue;}
  const marker=buffer[offset+1];offset+=2;
  if(marker===0xd8||marker===0xd9)continue;
  const length=buffer.readUInt16BE(offset);
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))return {height:buffer.readUInt16BE(offset+3),width:buffer.readUInt16BE(offset+5)};
  offset+=length;
 }
 throw new Error('JPEG dimensions not found');
}
class Element{
 constructor(){this.children=[];this.events={};this.classes=new Set();this.dataset={};this.disabled=false;this.textContent='';this.classList={add:(...xs)=>xs.forEach(x=>this.classes.add(x)),remove:(...xs)=>xs.forEach(x=>this.classes.delete(x)),contains:x=>this.classes.has(x),toggle:(x,on)=>{on=on===undefined?!this.classes.has(x):on;on?this.classes.add(x):this.classes.delete(x);}};}
 set innerHTML(v){this.children=[];} get innerHTML(){return '';}
 set className(v){this.classes=new Set(v.split(' '));}
 appendChild(e){this.children.push(e);}
 setAttribute(k,v){this[k]=v;} removeAttribute(k){delete this[k];}
 addEventListener(k,f){this.events[k]=f;}
 querySelectorAll(){return this.children;}
 click(){if(!this.disabled)this.events.click?.();}
}
const elements={},storage={},timerCalls=[],commentMounts=[],context={window:{cbtUser:{uid:'test-a'},scrollTo(){},startScreenTimer:key=>timerCalls.push('start:'+key),stopScreenTimer:()=>timerCalls.push('stop'),hideScreenTimer:()=>timerCalls.push('hide')},document:{createElement:()=>new Element(),querySelectorAll:()=>[]},el:id=>elements[id]||(elements[id]=new Element()),safeGet:k=>storage[k]?JSON.parse(storage[k]):null,safeSet:(k,v)=>{storage[k]=JSON.stringify(v);},setInterval:()=>1,clearInterval(){},toast(){},showOnly(){},xmasSleighQuestionShown(){},openImageZoom(){},check,console};
vm.createContext(context);
context.cloudSyncSoon=()=>{};
context.switchBook=()=>{};
context.commentMounts=commentMounts;
context.window.questionComments={mount:(_node,id,{open})=>commentMounts.push([id,open]),unmount(){}};
const jump=source.slice(source.indexOf('function openMockCommentQuestion('),source.indexOf('async function solveOpenQuestion('));
vm.runInContext(fs.readFileSync(path.join(root,'mock-assets/azabu-2026/blocks.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'mock-assets/azabu-2026/photo-pages.js'),'utf8'),context);
const data=source.slice(source.indexOf('const AZABU_MOCK_2026_BLOCK1='),source.indexOf('const DEFAULT_QUESTIONS_BY_BOOK'));
const logic=source.slice(source.indexOf('function formatMockExamTime('),source.indexOf('function setProgress('));
const stats=source.slice(source.indexOf('function questionAccuracyText('),source.indexOf('function listQuestionStatsHtml('));
vm.runInContext(data+logic+stats+jump+`
function renderHome(){renderMockHome();}
check([1,2,3,4,5,6].map(b=>mockQuestions(b).length).join(',')==='60,60,60,60,40,40','all 320 questions');
selectedMockBlock=1;openMockExam(0);check(!el('mockPhotoZoom').classList.contains('hidden'),'photo-booklet button shown');
openMockExam(2);check(el('mockPhotoZoom').classList.contains('hidden'),'photo-booklet button hidden when no source figure');
for(let block=1;block<=4;block++){
 selectedMockBlock=block;openMockExam(12);check(mockExamState.index===12,'free navigation');
 el('mockExamChoices').children[2].click();loadMockProgress();check(mockProgress.answers[13].picked==='C','selection saved');
 submitMockExam();check(mockProgress.answers[13].answered,'answer saved');
 openMockExam();check(mockExamState.index===12&&mockExamState.answered,'resume graded question');
 check(!el('mockExamResult').classList.contains('hidden'),'result visible');
 moveMockQuestion(-1);check(mockExamState.index===11,'previous question');
 moveMockQuestion(1);check(mockExamState.index===12,'next question');
 const jumpUid='AZA-'+block+'-14';
 const mountsBeforeJump=commentMounts.length;
 openMockCommentQuestion([jumpUid,String(block),'14']);
 check(commentMounts.length===mountsBeforeJump,'unanswered jump has no comments yet');
 el('mockExamChoices').children[0].click();submitMockExam();
 check(commentMounts.at(-1).join(',')===jumpUid+',true','jump opens comments after answering');
 moveMockQuestion(-1);
 check(commentMounts.at(-1).join(',')==='AZA-'+block+'-13,false','neighbor comments start closed');
 openMockCommentQuestion([jumpUid,String(block),'14']);
 check(commentMounts.at(-1).join(',')===jumpUid+',true','graded jump immediately opens comments');
 openMockExam(13);
 check(commentMounts.at(-1).join(',')===jumpUid+',false','normal opening of the same question starts closed');
}
for(const block of [5,6]){
 selectedMockBlock=block;openMockExam(30);check(mockExamState.index===0,'cannot skip future linked question');
 for(let i=0;i<40;i++){
  check(mockExamState.index===i,'linked frontier');
  check(el('mockPrevBtn').disabled&&el('mockNextBtn').disabled,'navigation disabled');
  check(el('mockExamChoices').children.length===mockQuestions()[i].choices.length,'choice count matches source');
  moveMockQuestion(-1);check(mockExamState.index===i,'back handler cannot bypass lock');
  moveMockQuestion(1);check(mockExamState.index===i,'next handler cannot skip');
  el('mockExamChoices').children.find(b=>b.textContent===mockQuestions()[i].answer).click();
  openMockExam();check(mockExamState.picked===mockQuestions()[i].answer,'unconfirmed selection resumes');
  check(el('mockExamResult').classList.contains('hidden'),'no premature solution');
  submitMockExam();check(mockFrontier()===i+1,'confirmation advances exactly one');
  loadMockProgress();check(mockProgress.index===i+1,'frontier persists');
  if(i<39){openMockExam(0);check(mockExamState.index===i+1,'reload cannot reopen confirmed question');
   renderMockHome();check(el('mockQuestionList').children.filter(b=>!b.disabled).length===1,'only current list item enabled');
   check(!el('mockSummary').textContent.includes('正解 '),'score hidden until completion');openMockExam();}
 }
 renderMockHome();check(el('mockResumeBtn').disabled,'completed linked block cannot be resumed');
 check(el('mockSummary').textContent.includes('正解 40問'),'all answers graded');
 const jumpUid='AZA-'+block+'-2';
 openMockCommentQuestion([jumpUid,String(block),'2']);
 check(commentMounts.at(-1).join(',')===jumpUid+',true','completed linked jump opens comments');
 openMockExplanation(mockQuestions()[1]);
 check(commentMounts.at(-1).join(',')===jumpUid+',false','normal linked review starts closed');
 openMockExplanation(mockQuestions()[0]);check(el('mockExamSubmit').classList.contains('hidden'),'review is read-only');
 const prior=mockProgress.answers[1].picked;mockExamState.index=0;mockExamState.picked=prior==='A'?'B':'A';mockExamState.answered=false;saveMockProgress();loadMockProgress();
 check(mockProgress.answers[1].picked===prior&&mockProgress.answers[1].answered,'confirmed answer immutable');
 openMockExam(0);check(el('mockResumeBtn').disabled,'completed reload stays complete');
}
selectedMockBlock=2;loadMockProgress();check(mockProgress.answers[13].answered,'blocks isolated');
window.cbtUser.uid='test-b';loadMockProgress();check(!Object.keys(mockProgress.answers).length,'users isolated');
window.cbtUser.uid='test-a';selectedMockBlock=5;loadMockProgress();check(mockProgress.answers[8].picked==='I','I choice persisted');
selectedMockBlock=1;loadMockProgress();check(mockProgress.answers[13].picked==='C','legacy block1 key preserved');
`,context);
for(const [block,qs] of Object.entries(context.window.TOGO_MOCK_BLOCKS)){
 for(const [i,q] of qs.entries()){
  check(q.no===i+1,`block ${block} order`);check(q.choices.includes(q.answer),`block ${block} answer`);
  for(const file of [q.image,...q.explanationImages])check(fs.existsSync(path.join(root,file)),file);
 }
}
const photoPages=context.window.TOGO_MOCK_PHOTO_PAGES;
check(Object.keys(photoPages).length===188,'188 questions mapped to photo booklet');
for(const [key,file] of Object.entries(photoPages)){
 check(/^[1-6]-(?:[1-9]|[1-5][0-9]|60)$/.test(key),`photo key ${key}`);
 check(fs.existsSync(path.join(root,file)),file);
}
const cropManifest=JSON.parse(fs.readFileSync(path.join(root,'mock-assets/azabu-2026/block1/question-crops.json'),'utf8'));
check(cropManifest.count===54&&cropManifest.questions.length===54,'54 reviewed block 1 crops');
check(cropManifest.questions.map(q=>q.question).join(',')===Array.from({length:54},(_,i)=>i+7).join(','),'block 1 crop inventory');
for(const record of cropManifest.questions){
 const file=path.join(root,`mock-assets/azabu-2026/block1/q${String(record.question).padStart(3,'0')}.jpg`),contents=fs.readFileSync(file),size=jpegSize(contents);
 check(size.width===record.width&&size.height===record.height,`block 1 crop geometry ${record.question}`);
 check(crypto.createHash('sha256').update(contents).digest('hex')===record.sha256,`block 1 crop hash ${record.question}`);
 check(record.crop[1]<record.crop[3]&&record.crop[3]-record.crop[1]===record.height,`block 1 question-only boundary ${record.question}`);
 check(fs.existsSync(path.join(root,`mock-assets/azabu-2026/block1/pages/page-${String(record.sourcePage).padStart(3,'0')}.jpg`)),`block 1 source page ${record.question}`);
}
// Every unanswered mock question shows the shared header timer; answering stops it at the answer time.
check(timerCalls.includes('start:mock:1:1'),'unanswered mock question starts the header timer');
check(timerCalls.some((call,i)=>call==='stop'&&timerCalls.slice(0,i).some(c=>c.startsWith('start:mock:'))),'answering a mock question stops the header timer');
check(!source.includes('id="mockExamClock"'),'the separate in-page mock clock is replaced by the header timer');
check(/clearInterval\(timer\.iv\);el\('timerVal'\)\.textContent=t\.toFixed\(1\);el\('timerChip'\)\.classList\.add\('show'\)/.test(source),'normal questions keep the stopped answer time visible after answering');
console.log(`PASS: ${checks} checks; JavaScript syntax, 320 question counts, block/user isolation, save/resume, 80 linked confirmations, navigation locks, choices, and assets.`);
