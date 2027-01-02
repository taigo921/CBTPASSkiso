const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const featureDir=path.join(root,'features');
const browserScripts=['index.html','sw.js',...fs.readdirSync(featureDir,{recursive:true})
  .filter(file=>file.endsWith('.js')).map(file=>path.join('features',file))];
for(const file of browserScripts){
  assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/\(\?<[!=]/,file);
}
const slice=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)));
const sourceBox={children:[],set textContent(value){this.children=[];},appendChild(node){this.children.push(node);},classList:{add(){},remove(){}}};
const context=vm.createContext({
  shuffle(){assert.fail('PDF choice labels must not shuffle');},
  document:{createElement:tag=>({tag})},el:()=>sourceBox
});
vm.runInContext(slice('function atlasUrl',"el('guideCloseBtn')")+slice('let answered=false, picked=null','function renderQuestion()'),context);
const pdf=(year,page)=>`https://www.cato.or.jp/pdf/cbt_shigaku${year}.pdf#page=${page}`;
for(const year of [2007,2009,2010])for(const page of [1,9,10,99]){
  assert.equal(context.catoPdfUrl(pdf(year,page)),pdf(year,page));
}
const valid=pdf(2010,2);
for(const invalid of [null,{},pdf(2008,2),pdf(2010,0),pdf(2010,'02'),pdf(2010,100),valid+'\n',valid+' ',valid+'&x=1',valid.replace('https:','http:'),valid.replace('www.cato.or.jp','www.cato.or.jp.example.net'),valid.replace('/pdf/','/other/'),valid.split('#')[0],'javascript:alert(1)']){
  assert.equal(context.catoPdfUrl(invalid),'',String(invalid));
}
context.renderAtlasSource({official_pdf:valid,source:'CATO p.2'});
const [link,,citation]=sourceBox.children;
assert.deepEqual(link,{tag:'a',className:'atlas-link',href:valid,target:'_blank',rel:'noopener noreferrer',textContent:'📄 公式PDFを開く（2 ページ）'});
assert.equal(citation.textContent,'出典：CATO p.2');
context.renderAtlasSource({official_pdf:valid+'\n',source:'CATO p.2'});
assert.deepEqual(sourceBox.children.map(node=>node.tag),['span']);
const letters='ABCDEFGHIJK';
const letterChoices=Object.fromEntries([...letters].map(key=>[key,`選択肢 ${key}`]));
const shown=context.shuffledChoices({choices:letterChoices,has_image:true});
assert.equal(Array.from(shown,item=>item.canonicalKey+item.displayKey).join(','),'AA,BB,CC,DD,EE,FF,GG,HH,II,JJ,KK');
assert.equal(context.displayedExplanationLabels('F, I, J',{F:'I',I:'J',J:'F'}),'I, J, F');
const entries=[{labels:'J'},{labels:'I, G'},{labels:'F'}];
assert.equal(Array.from(context.explanationsInDisplayedOrder(entries),item=>item.labels).join(';'),'F;I, G;J');
assert.equal(Array.from(context.explanationsInDisplayedOrder(entries,{F:'J',J:'F'},[...letters]),item=>item.labels).join(';'),'J;I, G;F');
console.log('CATO PDF allowlist and extended choice labels passed');

assert.match(html,/answer6:\{[^}]*questionCount:188,files:\["data\/cato-public\.json"\],extra:true/);
const data=JSON.parse(fs.readFileSync(path.join(root,'data/cato-public.json'),'utf8'));
assert.ok(Array.isArray(data));
assert.equal(data.length,188);
assert.equal(new Set(data.map(question=>question.uid)).size,188);
const editions=[
  {year:2010,count:80,last:59,pages:40,pairs:[47,48,49,50,51,52,53,54,55],quads:[56,57,58,59]},
  {year:2009,count:44,last:38,pages:22,pairs:[35,36,37],quads:[38]},
  {year:2007,count:64,last:48,pages:32,pairs:[41,42,45,46],quads:[43,44,47,48]}
];
let offset=0;
for(const {year,count,last,pages,pairs,quads} of editions){
  const numbers=Array.from({length:last},(_,index)=>index+1).flatMap(number=>{
    const base=String(number).padStart(2,'0');
    const parts=pairs.includes(number)?2:quads.includes(number)?4:0;
    return parts?Array.from({length:parts},(_,index)=>`${base}-${index+1}`):[base];
  });
  const questions=data.slice(offset,offset+count);
  offset+=count;
  assert.deepEqual(questions.map(question=>question.display_no),numbers,`${year}: question order and count`);
  for(const question of questions){
    const {uid,choices,answer,explanation}=question;
    assert.equal(uid,`ANS6-${year}-${question.display_no}`);
    assert.equal(question.section,`${year}年度 公開問題`,uid);
    assert.equal(question.guide_ref,'',uid);
    assert.match(question.question,/^[^\n]+\n[^\n]+$/,uid);
    assert.equal(question.has_image,true,uid);
    assert.equal(question.image_note,
      '問題文・選択肢・図は公式PDFで表示します（著作権の都合でアプリ内には載せていないため、通信が必要です）。'+
      (year===2007
        ?'選択肢の青い枠が正答なので、枠を気にせず自分で考えてから答えてください。'
        :'正答がページの右下に載っているので、先に解いてから見てください。'),uid);
    for(const key of ['image_base64','image','image_link','atlas_page'])assert.ok(!Object.hasOwn(question,key),`${uid}: ${key}`);
    assert.equal(context.catoPdfUrl(question.official_pdf),question.official_pdf,uid);
    const page=Number(question.official_pdf.split('#page=')[1]);
    assert.equal(question.official_pdf,pdf(year,page),uid);
    assert.ok(page>=1&&page<=pages,uid);
    const keys=Object.keys(choices);
    assert.ok(keys.length>=2&&keys.length<=letters.length,uid);
    assert.equal(keys.join(''),letters.slice(0,keys.length),uid);
    assert.ok(keys.includes(answer),uid);
    for(const key of keys)assert.equal(choices[key],`選択肢 ${key}`,uid);
    const correct=[],incorrect=[];
    for(const item of explanation){
      assert.ok(item.mark==='○'||item.mark==='✗',uid);
      assert.match(item.labels,/^[A-K](?:, [A-K])*$/,uid);
      (item.mark==='○'?correct:incorrect).push(...item.labels.split(', '));
      assert.ok(item.text.trim(),uid);
    }
    assert.deepEqual(correct,[answer],uid);
    assert.deepEqual(incorrect.sort(),keys.filter(key=>key!==answer),uid);
  }
}
console.log('CATO dataset: 188 questions passed');

const question=id=>data.find(entry=>entry.uid===`ANS6-${id}`);
const note=(id,label)=>question(id).explanation.find(entry=>entry.labels===label).text;
assert.match(note('2007-31','B'),/歯肉剥離掻爬術.*歯周基本治療後.*深いポケット/);
for(const id of ['2010-58-1','2009-38-1'])assert.match(note(id,'A'),/A2は4つ.*欠損が片顎だけ/);
for(const id of ['2009-22','2007-17']){
  assert.equal(question(id).explanation_intro,question('2010-29').explanation_intro);
  assert.deepEqual(question(id).explanation.slice(0,4),question('2010-29').explanation.slice(0,4));
}
for(const id of ['2010-29','2009-22'])assert.match(note(id,'E'),/フィラメント加熱用の変圧器/);
assert.match(note('2007-17','E'),/絶縁油.*冷却/);
assert.match(question('2010-35').question,/「小児の歯肉の異常」/);

const finish=slice('function finish(){','/* ============ 学習時間・苦手分析 ============ */');
assert.match(finish,/body\.innerHTML=h;\s*const catoPdf=catoPdfUrl\(q\.official_pdf\);\s*if\(catoPdf\)body\.appendChild\(catoPdfLink\(catoPdf\)\);/);
assert.match(finish,/const shuffled=choicesAreShuffled\(q\);[\s\S]*mount\(comments,r\.uid,\{shuffled\}\)/);
console.log('CATO corrected explanations, PDF notices and review checks passed');

const namedUids=[
  'A1-012', 'A1-014', 'A1-015', 'A4-010', 'A6-004', 'A6-013', 'A6-025', 'A7-007', 'A8-001', 'C1-007', 'C2-041', 'C5-041', 'C5-054', 'E1-4-028', 'E2-4-2-045', 'E2-4-11-216',
  'ANS1-A-4-2-014', 'ANS1-A-6-1-003', 'ANS1-B-1-1-009', 'ANS1-B-2-1-023', 'ANS1-B-4-1-018', 'ANS2-C-2-1-018', 'ANS2-C-6-4-019', 'ANS2-D-2-006', 'ANS3-E-1-4-1-003', 'ANS3-E-2-4-3-027',
  'ANS4-E-3-4-1-042', 'ANS4-E-3-4-1-061', 'ANS4-E-3-4-2-028', 'ANS4-E-3-4-2-101', 'ANS4-E-4-2-057', 'ANS4-E-5-2-004', 'ANS4-E-6-009', 'ANS4-E-6-012'
];
const unnamedUids=[
  'B1-012', 'C2-023', 'C2-087', 'C3-108', 'C4-039', 'C4-064', 'C5-003', 'A6-019', 'E2-4-10-194', 'E2-4-10-198', 'ANS2-C-2-1-015', 'ANS2-C-3-4-4-014', 'ANS2-C-4-2-001', 'ANS1-B-4-1-038', 'ANS1-B-4-1-027', 'ANS2-D-1-016', 'ANS4-E-4-1-016', 'ANS4-E-4-1-025', 'ANS4-E-6-010'
];
const questionsByUid=new Map(fs.readdirSync(path.join(root,'data'))
  .filter(file=>file.endsWith('.json'))
  .flatMap(file=>JSON.parse(fs.readFileSync(path.join(root,'data',file),'utf8')))
  .map(question=>[question.uid,question]));
const fixedQuestions=[...questionsByUid.values()].filter(q=>!q.has_image&&!context.choicesAreShuffled(q));
assert.ok(fixedQuestions.length<=50,'Too many text questions retain the original choice order');
assert.deepEqual(fixedQuestions.map(q=>q.uid).filter(uid=>uid.startsWith('ANS2-')).sort(), ['ANS2-C-2-1-018','ANS2-C-6-4-019','ANS2-D-2-006']);
assert.deepEqual(fixedQuestions.map(q=>q.uid).filter(uid=>uid.startsWith('ANS3-')).sort(), ['ANS3-E-1-4-1-003','ANS3-E-2-4-3-027']);

for(const uid of namedUids){
  assert.ok(questionsByUid.has(uid),uid);
  assert.equal(context.explanationNamesChoice(questionsByUid.get(uid)),true,uid);
}
for(const q of fixedQuestions){
  const expected=Object.entries(q.choices).map(([key,text])=>({canonicalKey:key,displayKey:key,text}));
  const expectedMap=Object.fromEntries(Object.keys(q.choices).map(key=>[key,key]));
  for(let attempt=0;attempt<3;attempt++){
    assert.deepEqual(Array.from(context.shuffledChoices(q),item=>({...item})),expected,q.uid);
    assert.deepEqual({...vm.runInContext('choiceCanonicalToDisplay',context)},expectedMap,q.uid);
  }
}

vm.runInContext(slice('function shuffle(a)','\n')+'\nMath.random=()=>0;',context);
let shuffledCount=0;
for(const uid of unnamedUids){
  const q=questionsByUid.get(uid);
  assert.ok(q,uid);
  assert.equal(context.explanationNamesChoice(q),false,uid);
  assert.equal(context.choicesAreShuffled(q),!q.has_image,uid);
  if(q.has_image)continue;
  assert.notDeepEqual(Array.from(context.shuffledChoices(q),item=>item.canonicalKey),Object.keys(q.choices),uid);
  shuffledCount++;
}
assert.ok(shuffledCount>0);

for(const q of [{},{explanation:{}},{explanation:[null,{}, {text:42}]}]){
  assert.equal(context.explanationNamesChoice(q),false);
}
for(const text of ['選択肢C','選択肢A，D','選択肢 B','正しいのはE','正解E','正解はA',
  '紫（E）→青（B）→緑（D）','(E)','（Aが適切でない）','D＞A＞E','A→C','A〜Dは',
  'C：説明','説明\nA 着脱方向の決定','説明→C：説明']){
  assert.equal(context.explanationNamesChoice({explanation_intro:text}),true,text);
}
for(const text of ['DNA','Dダイマー','Aδ','C⁵','IgA','A-B','ビタミンA','血友病A','B細胞',
  '正解はDNA','選択肢 Aδ','DNA→C','A→C⁵']){
  assert.equal(context.explanationNamesChoice({explanation:[{text}]}),false,text);
}
console.log('Explanation choice references passed ('+fixedQuestions.length+' text questions retain the original order)');
