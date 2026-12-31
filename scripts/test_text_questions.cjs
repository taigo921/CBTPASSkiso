// 辞典②・③、歯科理工Forms、麻布模試2026の文章データと、その表示部品を確認する。
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('index.html'),sw=read('sw.js');
const window={},context={window,document:{},console};vm.createContext(context);
vm.runInContext(read('features/text-question/text-question.js'),context);
vm.runInContext(read('mock-assets/azabu-2026/text.js'),context);
vm.runInContext(read('mock-assets/azabu-2026/blocks.js'),context);
const start=html.indexOf('const AZABU_MOCK_2026_BLOCK1');
const block1=new Function(html.slice(start,html.indexOf('let mockExamState',start))+';return AZABU_MOCK_2026_BLOCK1;')();

const sets={};
for(const [name,folder,missing] of [['辞典②','exercises',[]],['辞典③','mock-exams',[]],['歯科理工','dental-materials',['DENTAL-MATERIALS-049']]]){
  const items=JSON.parse(read(`dictionary-assets/${folder}/manifest.json`)).items,data=JSON.parse(read(`dictionary-assets/${folder}/text.json`));
  assert.equal(data.schemaVersion,1);assert.equal(data.count,Object.keys(data.items).length);
  assert.deepEqual(items.filter(item=>!data.items[item.uid]).map(item=>item.uid),missing,`${name} missing text`);
  assert.equal(data.count,items.length-missing.length);
  sets[name]={folder:`dictionary-assets/${folder}`,rows:items.filter(item=>data.items[item.uid]).map(item=>[item.uid,item.answer,item.choices,data.items[item.uid]])};
}
const mock=Object.entries({1:block1,...window.TOGO_MOCK_BLOCKS}).flatMap(([block,questions])=>questions.map(q=>[`${block}-${q.no}`,q.answer,q.choices||'ABCDE',window.TOGO_MOCK_TEXT[`${block}-${q.no}`]]));
assert.equal(mock.length,320);assert.equal(Object.keys(window.TOGO_MOCK_TEXT).length,320);
sets['麻布2026']={folder:'mock-assets/azabu-2026',rows:mock};

const questionNotes=Object.entries(sets).flatMap(([name,{rows}])=>rows
  .filter(([, , ,text])=>Object.hasOwn(text,'questionNote'))
  .map(([id,,,text])=>[name,id,text.questionNote]));
assert.deepEqual(questionNotes,[['辞典②','DICT2-E3278','※口腔内写真は原本に掲載されていません']]);

// 「誤っているのはどれか」では、原本が正しい記述へ○を付けているため正答と○が一致しない。
const wrongStatementQuestions=new Set(['1-32','1-43','2-47','4-8']);
const figureFixes=JSON.parse(read('scripts/clipped_figure_fixes.json'));
const dictionaryReplacements=new Set(['dictionary','composites','redraw','complete']
  .flatMap(group=>Object.keys(figureFixes[group])));
const azabuReplacements=new Set(Object.keys(figureFixes.azabu));
let dictionaryLegacyCount=0,azabuLegacyCount=0;
let figures=0;
for(const [name,{folder,rows}] of Object.entries(sets)){
  const used=new Set();
  for(const [id,answer,choices,text] of rows){
    const label=`${name} ${id}`;
    assert.ok(text?.question?.trim(),`${label} question`);
    assert.equal(Object.keys(text.choices).join(''),choices,`${label} choices`);
    assert.ok(Object.values(text.choices).every(value=>value.trim()),`${label} choice text`);
    assert.ok([...answer].every(key=>text.choices[key]),`${label} answer`);
    const correct=new Set();
    for(const {mark,labels,text:body} of text.explanation||[]){
      assert.match(mark,/^(?:○|✗|○✗|✗○)$/,`${label} mark`);assert.ok(body.trim(),`${label} explanation`);
      for(const key of labels.split(', ')){assert.ok(text.choices[key],`${label} label ${key}`);if(mark==='○')correct.add(key);}
    }
    if(correct.size&&!wrongStatementQuestions.has(id))assert.equal([...correct].sort().join(''),answer,`${label} ○ matches answer`);
    // 図の内容を問題文へ書き足さない。読み取り途中の記号も残さない。
    assert.doesNotMatch(text.question,/［写真］|【図】|(?:^|\n)(?:写真|図|表)：/,`${label} figure description`);
    assert.doesNotMatch(JSON.stringify(text),/[〘〙｜塡\uFFFD]|本間|連間/,`${label} leftover marks`);
    if(/(?:別に|図に|表に|写真を|画像を)示す/.test(text.question))assert.ok(text.questionFigures?.length,`${label} figure`);
    for(const {src,w,h} of [...(text.questionFigures||[]),...(text.explanationFigures||[])]){
      assert.ok(src.startsWith(`${folder}/figures/`)&&w>0&&h>0,`${label} ${src}`);
      const bytes=fs.readFileSync(path.join(root,src));
      assert.equal(bytes.subarray(0,4).toString()+bytes.subarray(8,12).toString(),'RIFFWEBP',src);used.add(src);
    }
  }
  // Cached question text still refers to the original names of these replacements.
  const replacements=folder==='mock-assets/azabu-2026'?azabuReplacements:
    folder==='dictionary-assets/dental-materials'?new Set():dictionaryReplacements;
  const legacy=new Set([...used].flatMap(src=>{
    const stem=path.basename(src,'b.webp');
    return src.endsWith('b.webp')&&replacements.has(stem)?[src.replace(/b\.webp$/,'.webp')]:[];
  }));
  if(replacements===azabuReplacements)azabuLegacyCount+=legacy.size;
  if(replacements===dictionaryReplacements)dictionaryLegacyCount+=legacy.size;
  const onDisk=fs.readdirSync(path.join(root,folder,'figures')).map(file=>`${folder}/figures/${file}`);
  assert.deepEqual(onDisk.filter(src=>!used.has(src)).sort(),[...legacy].sort(),`${name} has only expected unused figures`);
  for(const src of legacy)assert.ok(!sw.includes(`'./${src}'`),`${src} is kept for old screens without precaching`);
  figures+=used.size;
}
assert.equal(dictionaryLegacyCount,132);
assert.equal(azabuLegacyCount,5);

const {format,questionHtml,choiceHtml,explanationHtml,hasExplanation,answeredChoicesHtml}=window.textQuestion;
assert.equal(format('<img onerror=x>&"'),'&lt;img onerror=x&gt;&amp;&quot;','text is escaped');
assert.equal(format('[[誤っている]]の'),'<u>誤っている</u>の');
assert.equal(format('GABA<sub>A</sub>'),'GABA<sub>A</sub>');
assert.equal(format('6\u03325\u0332|と|6\u0305'),'<span class="tq-upper">65</span>|と|<span class="tq-lower">6</span>');
assert.match(format('{4|4/5|5}抜歯'),/^<span class="tq-teeth"[^>]+aria-label="上顎 4\|4、下顎 5\|5">(?:<span>[45]<\/span>){4}<\/span>抜歯$/);
const sample={scope:'範囲',question:'問',choices:{A:'甲',B:'乙'},choiceHead:'（ア） ― （イ）',questionFigures:[{src:'a.webp',w:100,h:50}],explanation:[{mark:'○',labels:'B',text:'理由'}]};
assert.match(questionHtml(sample,{scope:true}),/範囲.*class="qtext">問<.*src="a\.webp" width="100" height="50" style="width:150px".*（ア） ― （イ）/);
assert.doesNotMatch(questionHtml(sample),/範囲|tq-note/);
assert.ok(questionHtml({...sample,questionNote:'<img onerror=x>&"'}).includes(
  '<p class="qtext">問</p><p class="tq-note">&lt;img onerror=x&gt;&amp;&quot;</p><div class="tq-figures">'));
assert.equal(choiceHtml('A','甲'),'<span class="key">A</span><span class="ctext">甲</span>');
assert.match(explanationHtml(sample,{scope:true}),/class="m o">○<.*B：<\/span>理由.*出題範囲：範囲/);
assert.match(answeredChoicesHtml(sample,'A','B'),/tq-choice wrong.*甲.*tq-choice correct.*乙/);
assert.equal(hasExplanation(sample),true);assert.equal(hasExplanation({question:'問',choices:{}}),false);assert.equal(hasExplanation(null),false);

for(const file of ['mock-assets/azabu-2026/text.js','features/text-question/text-question.js','features/text-question/text-question.css']){
  assert.ok(html.includes(`"${file}?v=`),`${file} is loaded`);assert.ok(sw.includes(`./${file}?v=`),`${file} works offline`);
}
for(const folder of ['exercises','mock-exams','dental-materials'])assert.ok(sw.includes(`./dictionary-assets/${folder}/text.json`),`${folder} text works offline`);
console.log(`PASS text questions: ${Object.values(sets).map(set=>set.rows.length).join('/')} questions, ${figures} figures, answers match ○ marks, safe formatting, and offline files.`);
