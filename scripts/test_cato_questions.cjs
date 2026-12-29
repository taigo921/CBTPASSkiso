const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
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
assert.match(finish,/mount\(comments,r\.uid,\{shuffled:!q\.has_image\}\)/);
console.log('CATO corrected explanations, PDF notices and review checks passed');
