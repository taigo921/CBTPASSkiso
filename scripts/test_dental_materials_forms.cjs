const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'dictionary-assets/dental-materials/manifest.json'),'utf8'));

assert.equal(manifest.schemaVersion,1);
assert.equal(manifest.source,'学校配布 歯科理工 Forms 50問（2024版）');
assert.equal(manifest.sourceFileSha256,'c72730f7648a1d41b737ad5919615c2683c04b7a83297b1788048036b0688c37');
assert.equal(manifest.sourceQuestionCount,50);
assert.equal(manifest.count,47);
assert.deepEqual(manifest.unresolved.map(item=>item.formQuestionNumber),[45,48,52]);

const covered=[...manifest.items.map(item=>item.formQuestionNumber),...manifest.unresolved.map(item=>item.formQuestionNumber)].sort((a,b)=>a-b);
assert.deepEqual(covered,Array.from({length:50},(_,index)=>index+3));
const expectedAnswers={3:'D',4:'C',5:'D',6:'B',7:'A',8:'C',9:'B',10:'C',11:'D',12:'C',13:'D',14:'A',15:'B',16:'E',17:'A',18:'C',19:'BD',20:'C',21:'D',22:'D',23:'A',24:'D',25:'A',26:'E',27:'DE',28:'C',29:'E',30:'C',31:'B',32:'A',33:'C',34:'B',35:'E',36:'A',37:'A',38:'E',39:'B',40:'A',41:'E',42:'C',43:'A',44:'E',46:'C',47:'B',49:'E',50:'B',51:'B'};
assert.deepEqual(Object.fromEntries(manifest.items.map(item=>[item.formQuestionNumber,item.answer])),expectedAnswers);

const ids=new Set();
for(const [index,item] of manifest.items.entries()){
  assert.equal(item.number,index+1);
  assert.match(item.uid,/^DENTAL-MATERIALS-\d{3}$/);
  assert.ok(!ids.has(item.uid));ids.add(item.uid);
  assert.equal(item.choices,'ABCDE');
  assert.ok([...item.answer].every(answer=>item.choices.includes(answer)));
  for(const key of ['questionImage','explanationImage']){
    const file=path.join(root,item[key]);assert.ok(fs.existsSync(file),`${item.uid} ${key}`);
    const bytes=fs.readFileSync(file);assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');
  }
}
const app=fs.readFileSync(path.join(root,'features/dictionary-practice/dictionary-practice.js'),'utf8');
assert.match(app,/dentalMaterials:\{title:'学校配布 歯科理工 Forms'/);
assert.match(app,/togo_dental_materials_forms_progress_v1_/);
assert.match(app,/data\.unresolved/);
assert.match(app,/item\.choiceLabels/);
assert.match(app,/const requiredChoices=item\.answer\.length/);
assert.match(app,/picked\.length!==requiredChoices/);
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.match(html,/data-book="dentalMaterials"/);
assert.doesNotMatch(html,/data-dictionary-source="dentalMaterials"/);
assert.match(html,/id="dictionaryExplanationTitle"/);
assert.match(html,/<b id="dictionaryAccuracy">—<\/b>正答率/);
assert.match(html,/id="dictionaryExplanationImage"[^>]*>\s*<\/div>\s*<div id="dictionaryComments"/);
const textData=JSON.parse(fs.readFileSync(path.join(root,'dictionary-assets/dental-materials/text.json'),'utf8'));
const item=manifest.items[0];
const text=(textData.items||textData)[item.sourceId]||(textData.items||textData)[item.uid];
assert.ok(text,'The dental materials fixture has a text question');
const elements=new Map();
const el=id=>{
  if(!elements.has(id))elements.set(id,{classList:{remove(){},toggle(_name,hidden){this.hidden=hidden;}},querySelectorAll:()=>[]});
  return elements.get(id);
};
const mounts=[];
const textQuestion=fs.readFileSync(path.join(root,'features/text-question/text-question.js'),'utf8');
const window={questionComments:{mount:(...args)=>mounts.push(args)}};
vm.runInNewContext(textQuestion,{window,document:{}});
assert.equal(window.textQuestion.hasExplanation(text),false);
const submit=app.slice(app.indexOf('  function submit(){'),app.indexOf('  function move(delta)'));
vm.runInNewContext(submit+'submit();',{
  window,$:el,manifest,currentIndex:0,sessionMode:"all",sessionSort:"order",commentSingle:false,picked:item.answer,answered:false,
  progress:{answers:{}},source:()=>({shortTitle:'歯科理工'}),textFor:()=>text,
  renderGrade(){},tracksResume:()=>false,saveProgress(){},isLast:()=>false
});
assert.equal(el('dictionaryExplanation').classList.hidden,true);
assert.equal(mounts.length,1);
assert.equal(mounts[0][0],el('dictionaryComments'));
assert.equal(mounts[0][1],item.uid);
assert.equal(mounts[0][2].shuffled,false);
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
assert.match(sw,/dictionary-assets\/dental-materials\/manifest\.json/);
const swBuild=sw.match(/const APP_BUILD='([^']+)'/)?.[1];
const pageBuild=html.match(/const SERVICE_WORKER_BUILD='([^']+)'/)?.[1];
assert.ok(swBuild,'service worker build is declared');
assert.equal(pageBuild,swBuild,'page registration and service worker use the same update build');
console.log('PASS dental materials Forms: 47 answer-verified questions, 3 explicit unresolved items, single/multiple choice grading, isolated progress, assets, UI source, and cache manifest.');
