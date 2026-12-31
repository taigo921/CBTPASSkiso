const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'features/dictionary-practice/dictionary-practice.js'),'utf8');
const context={
  window:{},
  document:{readyState:'loading',addEventListener(){}},
  console
};
vm.createContext(context);
vm.runInContext(source,context);
const helpers=context.window.dictionaryPractice;
const items=[{sourceId:'A001'},{sourceId:'A002'},{sourceId:'B001'},{sourceId:'B002'}];
const progress={
  index:3,
  answers:{
    A001:{lastCorrect:false,attempts:[{correct:false}]},
    A002:{lastCorrect:true,attempts:[{correct:true}]},
    B001:{lastCorrect:false,attempts:[{correct:false},{correct:false}]}
  },
  favorites:{A002:{on:true,at:10},B001:{on:false,at:20},B002:{on:true,at:30}}
};

assert.deepEqual([...helpers.filteredIndices('wrong',items,progress)],[0,2],'wrong mode uses lastCorrect === false only');
assert.deepEqual([...helpers.filteredIndices('fav',items,progress)],[1,3],'favorite mode uses favorites[sourceId].on only');

progress.grades={A001:{g:'A'},A002:{g:'B'},B001:{g:'C'},B002:{g:null}};
for(const [mode,index] of [['A',0],['B',1],['C',2],['ungraded',3]]){
  assert.deepEqual([...helpers.filteredIndices(mode,items,progress)],[index]);
}
assert.deepEqual([...helpers.filteredIndices('ungraded',items,{grades:{A001:{g:'invalid'}}})],[0,1,2,3]);
assert.equal(Object.keys(helpers.normalizeProgress({grades:[]}).grades).length,0);
assert.deepEqual([...helpers.orderedIndices('all','lowacc',items,progress)],[2,0,1,3]);
assert.deepEqual([...helpers.orderedIndices('wrong','lowacc',items,progress)],[2,0]);
assert.deepEqual([...helpers.orderedIndices('wrong','published',items,progress)],[0,2]);
const tied={answers:{
  A001:{attempts:[{correct:true},{correct:false}]},
  A002:{attempts:[{correct:false},{correct:true},{correct:false},{correct:true}]},
  B001:{attempts:[{correct:false},{correct:true}]},
  B002:{attempts:[null,{correct:'false'}]}
}};
assert.deepEqual([...helpers.orderedIndices('all','lowacc',items,tied)],[1,0,2,3]);
assert.equal(helpers.resumeIndexForSave('all',1,progress.index,'lowacc'),3);

const snapshot=[...helpers.filteredIndices('wrong',items,progress)];
progress.answers.A001.lastCorrect=true;
assert.deepEqual(snapshot,[0,2],'the filtered session snapshot does not shrink after a correct answer');
assert.equal(helpers.moveSnapshotPosition(snapshot,0,1),1);
assert.equal(snapshot[helpers.moveSnapshotPosition(snapshot,0,1)],2,'snapshot navigation advances to the next captured manifest index');
assert.equal(helpers.moveSnapshotPosition(snapshot,1,1),1,'snapshot navigation clamps at the end');
assert.equal(helpers.moveSnapshotPosition(snapshot,0,-1),0,'snapshot navigation clamps at the beginning');

assert.equal(helpers.resumeIndexForSave('wrong',0,progress.index),3,'wrong review does not overwrite the all-mode resume index');
assert.equal(helpers.resumeIndexForSave('fav',1,progress.index),3,'favorite review does not overwrite the all-mode resume index');
assert.equal(helpers.resumeIndexForSave('all',1,progress.index),1,'all mode still updates its resume index');

const before=helpers.summaryProgress(progress);
progress.favorites.EXTRA={on:true,at:40};
progress.grades.EXTRA={g:'A',at:41};
assert.deepEqual(helpers.summaryProgress(progress),before,'favorites are excluded from answered, correct and attempt summaries');
assert.equal(Object.keys(helpers.normalizeProgress({answers:{},favorites:null,index:2}).favorites).length,0,'missing or invalid favorites default to an empty object');

const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const id of ['dictionaryModes','dictionaryFavBtn','dictionarySortControls','dictionaryGrade'])assert.match(html,new RegExp(`id="${id}"`));
for(const mode of ['all','wrong','fav','A','B','C','ungraded'])assert.match(html,new RegExp(`data-dictionary-mode="${mode}"`));
assert.match(html,/title="お気に入り"/);
assert.match(source,/progress\.favorites\[item\.sourceId\]=\{on:/);
const modes=['all','unanswered','wrong','fav','A','B','C','ungraded'];
const orders=['published','random','lowacc'];
for(const label of ['dictionarySortLabel','dictionaryListSortLabel']){
  const markup=html.split(`aria-labelledby="${label}"`)[1].split('</div>')[0];
  assert.deepEqual(Array.from(markup.matchAll(/data-dictionary-sort="([^"]+)"/g),match=>match[1]),orders);
}
const shuffleSource=html.match(/^function shuffle\(a\).*$/m)[0];
const history=[false,true,true,false,true,false];
const row=helpers.listRows('all','published',[{sourceId:'001',mock:2,block:3}],{
  answers:{'001':{lastCorrect:false,attempts:history.map(correct=>({correct}))}},
  favorites:{'001':{on:true}},grades:{'001':{g:'B'}}
})[0];
assert.deepEqual({...row,recent:[...row.recent]},{
  index:0,sourceId:'001',group:'ブロック3',lastCorrect:false,favorite:true,grade:'B',
  recent:history.slice(-5).reverse(),correct:3,total:6
});

function element(dataset={}){
  const classes=new Set(),children=[],listeners={};
  return {
    dataset,children,textContent:'',style:{},
    classList:{
      add:name=>classes.add(name),remove:name=>classes.delete(name),
      contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)
    },
    set innerHTML(value){this.markup=value;children.length=0;},
    appendChild:child=>children.push(child),
    replaceChildren:fragment=>children.splice(0,children.length,...fragment.children),
    querySelector(selector){return (this.nodes??={})[selector]??=element();},
    querySelectorAll(){return children;},
    addEventListener:(name,handler)=>{listeners[name]=handler;},
    click:()=>listeners.click?.(),
    setAttribute(){},removeAttribute(){},hasAttribute(name){return name==='data-dictionary-grade-filter'&&['A','B','C','ungraded'].includes(dataset.dictionaryMode);}
  };
}

(async()=>{
  const data=JSON.parse(fs.readFileSync(path.join(root,'dictionary-assets/exercises/manifest.json'),'utf8'));
  const sample=data.items.slice(0,4);
  const lastResults=[false,true,false,true];
  const saved={index:7,answers:{},favorites:{},grades:{}};
  sample.forEach(({sourceId},index)=>{
    const correct=lastResults[index];
    saved.answers[sourceId]={lastCorrect:correct,attempts:index===0?[{correct:true},{correct}]:[{correct}]};
    saved.favorites[sourceId]={on:index!==0};
    if(index!==3)saved.grades[sourceId]={g:'ABC'[index]};
  });
  const store=new Map([['togo_dictionary2_progress_v1_local',JSON.stringify(saved)]]);
  const nodes=new Map(),get=id=>{
    if(!nodes.has(id))nodes.set(id,element());
    return nodes.get(id);
  };
  const homeModeButtons=modes.map(dictionaryMode=>element({dictionaryMode}));
  const modeButtons=modes.map(dictionaryMode=>element({dictionaryMode}));
  const sortButtons=orders.map(dictionarySort=>element({dictionarySort}));
  const sourceButtons=['mock1','mock2','dictionary2'].map(dictionarySource=>element({dictionarySource}));
  const gradeButton=element({grade:'A'});
  const mockData=JSON.parse(fs.readFileSync(path.join(root,'dictionary-assets/mock-exams/manifest.json'),'utf8'));
  const formsData=JSON.parse(fs.readFileSync(path.join(root,'dictionary-assets/dental-materials/manifest.json'),'utf8'));
  let scope='dictionary';
  let formsResponse;
  const loadErrors=[];
  const summaryValues=()=>['Answered','Correct','Attempts','Accuracy'].map(name=>get('dictionary'+name).textContent);
  let random=0,shuffleDraws=0;
  const groupButton=element({dictionaryGroup:'A'});
  const runtime={
    Math:Object.assign(Object.create(Math),{random:()=>{shuffleDraws++;return random;}}),
    console:{...console,error:error=>loadErrors.push(error.message)},
    window:{
      showOnly(id){
        for(const screen of ['dictionaryList','dictionaryPractice','home'])get(screen).classList.toggle('hidden',screen!==id);
      },
      renderHome(){
        this.showOnly('home');
        return this.dictionaryPractice.renderHome(scope);
      },
      scrollTo(){}
    },
    document:{
      readyState:'complete',getElementById:get,createElement:()=>element(),createDocumentFragment:()=>element(),
      querySelector:()=>null,
      querySelectorAll(selector){
        if(selector==='[data-dictionary-grade-filter]')return [...homeModeButtons,...modeButtons].filter(button=>button.hasAttribute('data-dictionary-grade-filter'));
        if(selector==='[data-dictionary-mode]')return [...homeModeButtons,...modeButtons];
        if(selector==='[data-dictionary-group]')return [groupButton];
        if(selector==='[data-dictionary-source]')return sourceButtons;
        if(selector==='#dictionaryGrade [data-grade]')return [gradeButton];
        return selector==='[data-dictionary-sort]'?sortButtons:[];
      }
    },
    localStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)},
    fetch:async url=>{
      const isForms=url.includes('dental-materials');
      if(isForms&&formsResponse)return formsResponse;
      return {ok:true,json:async()=>isForms?formsData:url.includes('mock-exams')?mockData:data};
    }
  };
  vm.runInNewContext(shuffleSource+'\n'+source,runtime);
  const feature=runtime.window.dictionaryPractice;
  runtime.window.showOnly('home');
  await feature.renderHome();
  await get('dictionaryOpenList').click();
  assert.match(get('dictionaryListTitle').textContent,/CBTの辞典② 問題一覧/);
  assert.equal(get('footer').classList.contains('hidden'),true);
  for(const [modeIndex,mode] of modes.entries()){
    modeButtons[modeIndex].click();
    assert.equal(homeModeButtons[modeIndex].classList.contains('on'),true);
    for(const [orderIndex,order] of orders.entries()){
      store.set('togo_dictionary2_progress_v1_local',JSON.stringify(saved));
      feature.reloadProgress();
      sortButtons[orderIndex].click();
      const expected=[...feature.orderedIndices(mode,order,data.items,saved)];
      const body=get('dictionaryListBody');
      const rows=body.children.filter(node=>node.className==='litem');
      const headings=body.children.filter(node=>node.className==='lsec');
      assert.deepEqual(rows.map(node=>node.querySelector('.lno').textContent),expected.map(index=>data.items[index].sourceId));
      assert.equal(get('dictionaryListCount').textContent,`${expected.length} 問${mode==='all'?'':'（絞り込み中）'}`);
      if(order!=='published'){
        assert.equal(headings.length,1);
        assert.equal(headings[0].textContent,order==='random'?'ランダム':'正答率が低い順');
      }
      assert.equal(headings.reduce((total,heading)=>total+heading.children[0].textContent,0),expected.length);
      const rowIds=()=>body.children.filter(node=>node.className==='litem').map(node=>node.querySelector('.lno').textContent);
      const initialIds=rowIds(),initialDraws=shuffleDraws;
      if(order==='random'){
        const selected=[...feature.filteredIndices(mode,data.items,saved)];
        assert.deepEqual([...expected].sort((a,b)=>a-b),selected);
        modeButtons[modeIndex].click();
        assert.deepEqual(rowIds(),initialIds);
      }
      const start=Math.min(1,rows.length-1);
      rows[start].click();
      assert.equal(get('dictionaryNumber').textContent,data.items[expected[start]].sourceId);
      assert.equal(get('dictionaryHomeBack').textContent,'問題一覧へ');
      if(start){
        get('dictionaryPrev').click();
        assert.equal(get('dictionaryNumber').textContent,data.items[expected[0]].sourceId);
        get('dictionaryNext').click();
      }
      for(let position=start+1;position<expected.length;position++){
        get('dictionaryNext').click();
        assert.equal(get('dictionaryNumber').textContent,data.items[expected[position]].sourceId);
      }
      assert.equal(get('dictionaryNext').disabled,true);
      await get('dictionaryHomeBack').click();
      assert.equal(get('dictionaryList').classList.contains('hidden'),false);
      if(order==='random'){
        assert.deepEqual(rowIds(),initialIds);
        assert.equal(shuffleDraws,initialDraws);
        assert.equal(feature.reloadProgress().index,saved.index);
      }
    }
  }
  const randomButton=sortButtons[orders.indexOf('random')];
  const randomIndices=items=>[...feature.orderedIndices('all','random',items,saved)];
  modeButtons[0].click();
  randomButton.click();
  const firstOrder=randomIndices(data.items);
  random=0.99;
  randomButton.click();
  assert.notDeepEqual(randomIndices(data.items),firstOrder);
  const dictionaryOrder=randomIndices(data.items);
  sourceButtons[0].click();
  await runtime.window.renderHome();
  assert.ok(sortButtons[0].classList.contains('on'));
  const mockItems=mockData.items.filter(item=>item.mock===1);
  const mockOrder=randomIndices(mockItems);
  assert.equal(new Set(mockOrder).size,mockItems.length);
  sourceButtons[2].click();
  await runtime.window.renderHome();
  assert.ok(randomButton.classList.contains('on'));
  await get('dictionaryOpenList').click();
  assert.deepEqual(get('dictionaryListBody').children.filter(node=>node.className==='litem')
    .map(node=>node.querySelector('.lno').textContent),dictionaryOrder.map(index=>data.items[index].sourceId));
  await get('dictionaryListBack').click();
  randomButton.click();
  assert.equal(get('dictionaryStart').textContent,'すべてをランダムで解く（956問）');
  random=0;
  await get('dictionaryStart').click();
  assert.notDeepEqual(randomIndices(data.items),dictionaryOrder);
  assert.equal(get('dictionaryNumber').textContent,data.items[randomIndices(data.items)[0]].sourceId);
  assert.equal(feature.reloadProgress().index,saved.index);
  await get('dictionaryHomeBack').click();
  random=0.99;
  const beforeGroup=shuffleDraws;
  await groupButton.click();
  assert.ok(shuffleDraws>beforeGroup);
  const groupIds=randomIndices(data.items).map(index=>data.items[index].sourceId).filter(id=>id.startsWith('A'));
  assert.ok(groupIds.length>0&&groupIds.length<data.items.length);
  for(const [position,id] of groupIds.entries()){
    assert.equal(get('dictionaryNumber').textContent,id);
    if(position+1<groupIds.length)get('dictionaryNext').click();
  }
  assert.ok(get('dictionaryNext').disabled);
  assert.equal(feature.reloadProgress().index,saved.index);
  await get('dictionaryHomeBack').click();

  store.set('togo_dictionary2_progress_v1_local',JSON.stringify({}));
  await feature.openList();
  modeButtons[modes.indexOf('wrong')].click();
  assert.equal(get('dictionaryListCount').textContent,'0 問（絞り込み中）');
  assert.match(get('dictionaryListBody').markup,/該当する問題がありません。/);
  store.set('togo_dictionary2_progress_v1_local',JSON.stringify(saved));
  await get('dictionaryListBack').click();
  assert.equal(get('dictionaryList').classList.contains('hidden'),true);
  assert.deepEqual(summaryValues(),[4,2,5,'50%']);
  sortButtons[orders.indexOf('lowacc')].click();
  let resolveForms;
  formsResponse=new Promise(resolve=>{resolveForms=resolve;});
  scope='dentalMaterials';
  const loadingForms=feature.renderHome(scope);
  assert.match(get('dictionaryHomeTitle').textContent,/歯科理工 Forms/);
  const placeholders=['—','—','—','—'];
  assert.deepEqual(summaryValues(),placeholders,'the new title immediately clears the previous material summary');
  resolveForms({ok:false,status:503});
  await loadingForms;
  assert.deepEqual(loadErrors,['manifest HTTP 503']);
  assert.match(get('dictionaryStatus').textContent,/読み込めませんでした/);
  assert.deepEqual(summaryValues(),placeholders,'a failed manifest load leaves the summary cleared');
  formsResponse=null;
  await feature.renderHome(scope);
  assert.equal(get('dictionaryAccuracy').textContent,'—');
  const [firstForm,secondForm]=formsData.items;
  store.set('togo_dental_materials_forms_progress_v1_local',JSON.stringify({
    index:2,
    answers:{
      [firstForm.sourceId]:{lastCorrect:true,attempts:[{correct:true},{correct:true},{correct:false}]},
      [secondForm.sourceId]:{attempts:[{correct:true},{correct:false},{correct:'invalid'}]},
      [formsData.items[2].sourceId]:{attempts:[{correct:'invalid'}]}
    },
    grades:{[firstForm.sourceId]:{g:'A'}}
  }));
  await runtime.window.renderHome();
  assert.deepEqual(summaryValues(),[3,1,7,'50%']);
  assert.equal(sortButtons[orders.indexOf('published')].classList.contains('on'),true);
  assert.equal(get('dictionaryStart').textContent,'続きから再開');
  await get('dictionaryStart').click();
  assert.equal(get('dictionaryNumber').textContent,formsData.items[2].sourceId,'Forms opens its saved position after switching from low accuracy sort');
  await get('dictionaryHomeBack').click();
  assert.equal(get('dictionaryOpenList').classList.contains('hidden'),false);
  assert.equal(get('dictionaryOpenList').disabled,false);
  assert.equal(get('dictionarySortControls').classList.contains('hidden'),false);
  assert.equal(homeModeButtons[modes.indexOf('A')].classList.contains('hidden'),true);
  assert.equal(modeButtons[modes.indexOf('A')].classList.contains('hidden'),true);
  const listMarkup=html.slice(html.indexOf('id="dictionaryList"'),html.indexOf('id="dictionaryListBody"'));
  for(const grade of ['A','B','C','ungraded'])assert.ok(listMarkup.includes(`data-dictionary-mode="${grade}" data-dictionary-grade-filter`));
  sortButtons[orders.indexOf('published')].click();
  await get('dictionaryOpenList').click();
  assert.equal(get('dictionaryList').classList.contains('hidden'),false);
  assert.match(get('dictionaryListTitle').textContent,/歯科理工 Forms 問題一覧/);
  assert.equal(get('dictionaryListBack').textContent,'歯科理工へ');
  const formRows=()=>get('dictionaryListBody').children.filter(item=>item.className==='litem');
  assert.equal(formRows()[0].querySelector('.lno').textContent,firstForm.sourceId);
  assert.doesNotMatch(formRows()[0].markup,/class="cf /);
  sortButtons[orders.indexOf('lowacc')].click();
  assert.equal(formRows()[0].querySelector('.lno').textContent,secondForm.sourceId);
  formRows()[0].click();
  assert.equal(get('dictionaryNumber').textContent,secondForm.sourceId);
  assert.equal(get('dictionaryHomeBack').textContent,'問題一覧へ');
  await get('dictionaryHomeBack').click();
  assert.equal(get('dictionaryList').classList.contains('hidden'),false);
  await get('dictionaryListBack').click();
  assert.equal(get('dictionaryList').classList.contains('hidden'),true);
  await get('dictionaryStart').click();
  assert.equal(get('dictionaryHomeBack').textContent,'歯科理工へ');
  await get('dictionaryHomeBack').click();
  assert.match(get('dictionaryHomeTitle').textContent,/歯科理工/);
  sortButtons[orders.indexOf('published')].click();
  scope='dictionary';

  function answer(item,picked=item.answer){
    for(const button of get('dictionaryChoices').children){
      if(picked.includes(button.dataset.choice))button.click();
    }
    assert.equal(get('dictionarySubmit').disabled,false);
    get('dictionarySubmit').click();
    assert.equal(get('dictionaryExplanation').classList.contains('hidden'),false);
  }

  const storageKey='togo_dictionary2_progress_v1_local';
  store.set(storageKey,JSON.stringify({}));
  await runtime.window.renderHome();
  homeModeButtons[0].click();
  sortButtons[0].click();
  assert.equal(get('dictionaryStart').textContent,'最初から始める');

  const first=sample[0];
  await feature.open(0);
  const wrongChoice=[...first.choices].find(choice=>!first.answer.includes(choice));
  answer(first,wrongChoice+first.answer.slice(1));
  await runtime.window.renderHome();
  assert.equal(get('dictionaryAccuracy').textContent,'0%');
  await feature.open(0);
  answer(first);
  await runtime.window.renderHome();
  assert.deepEqual(summaryValues(),[1,1,2,'100%'],'only the latest answer counts after × → ○');
  store.set(storageKey,JSON.stringify({}));
  await runtime.window.renderHome();

  await get('dictionaryOpenList').click();
  const rows=get('dictionaryListBody').children.filter(node=>node.className==='litem');
  rows[2].click();
  get('dictionaryPrev').click();
  assert.equal(feature.reloadProgress().index,1,'moving backward from a list session saves the destination');
  await get('dictionaryHomeBack').click();
  await get('dictionaryListBack').click();
  assert.equal(get('dictionaryStart').textContent,'続きから再開','navigation alone creates a resume position');
  await get('dictionaryStart').click();
  assert.equal(get('dictionaryNumber').textContent,sample[1].sourceId);

  await get('dictionaryHomeBack').click();
  await get('dictionaryOpenList').click();
  get('dictionaryListBody').children.filter(node=>node.className==='litem')[1].click();
  answer(sample[1]);
  assert.equal(feature.reloadProgress().index,2,'submitting from a published list session saves the next index');
  get('dictionaryFavBtn').click();
  gradeButton.click();
  const afterToggles=feature.reloadProgress();
  assert.equal(afterToggles.favorites[sample[1].sourceId].on,true);
  assert.equal(afterToggles.grades[sample[1].sourceId].g,'A');
  assert.equal(afterToggles.index,2,'favorite and grade changes preserve the next index');
  get('dictionarySubmit').click();
  get('dictionaryNext').click();
  assert.equal(get('dictionaryNumber').textContent,sample[3].sourceId);
  assert.equal(feature.reloadProgress().index,3,'moving forward from a list session saves the destination');

  for(const [items,sourceButton] of [
    [data.items],
    [mockData.items.filter(item=>item.mock===1),sourceButtons[0]],
    [mockData.items.filter(item=>item.mock===2),sourceButtons[1]],
    [formsData.items]
  ]){
    scope=items===formsData.items?'dentalMaterials':'dictionary';
    sourceButton?.click();
    await runtime.window.renderHome();
    homeModeButtons[0].click();
    sortButtons[0].click();
    await feature.open(0);
    answer(items[0]);
    assert.equal(feature.reloadProgress().index,1,'submitting persists the next question');
    assert.equal(get('dictionaryNumber').textContent,items[0].sourceId,'the explanation stays on the answered question');
    get('dictionaryFavBtn').click();
    await get('dictionaryHomeBack').click();
    assert.equal(get('dictionaryStart').textContent,'続きから再開');
    await get('dictionaryStart').click();
    assert.equal(get('dictionaryNumber').textContent,items[1].sourceId);

    get('dictionaryChoices').children[0].click();
    get('dictionaryNext').click();
    await get('dictionaryHomeBack').click();
    await get('dictionaryStart').click();
    assert.equal(get('dictionaryNumber').textContent,items[2].sourceId,'resume opens the destination immediately after moving');
    assert.equal(get('dictionaryChoices').children.some(button=>button.classList.contains('selected')),false);

    const last=items.at(-1);
    await feature.open(items.length-1);
    answer(last);
    assert.equal(feature.reloadProgress().index,items.length-1,'the last answer leaves the resume index on the last question');
    await get('dictionarySubmit').click();
    await get('dictionaryStart').click();
    assert.equal(get('dictionaryNumber').textContent,last.sourceId);
  }
  scope='dictionary';
  await runtime.window.renderHome();
  const [unansweredFirst,unansweredSecond]=data.items;
  const answered=Object.fromEntries(data.items.slice(2).map((item,index)=>[
    item.sourceId,{lastCorrect:index%2===0}
  ]));
  answered[unansweredSecond.sourceId]={lastCorrect:'true',attempts:[{correct:true}]};
  store.set(storageKey,JSON.stringify({answers:answered}));
  await feature.openList();
  const unansweredMode=modes.indexOf('unanswered');
  modeButtons[unansweredMode].click();
  assert.ok(homeModeButtons[unansweredMode].classList.contains('on'));
  assert.equal(homeModeButtons[unansweredMode].querySelector('span').textContent,2);
  const unansweredRows=()=>get('dictionaryListBody').children.filter(node=>node.className==='litem');
  const unansweredIds=()=>unansweredRows().map(node=>node.querySelector('.lno').textContent);
  assert.deepEqual(unansweredIds(),[unansweredFirst.sourceId,unansweredSecond.sourceId]);
  unansweredRows()[0].click();
  answer(unansweredFirst);
  get('dictionaryNext').click();
  assert.equal(get('dictionaryNumber').textContent,unansweredSecond.sourceId);
  assert.equal(get('dictionaryProgress').textContent,'2 / 2問（まだ解いてない問題）');
  get('dictionaryPrev').click();
  assert.equal(get('dictionaryNumber').textContent,unansweredFirst.sourceId);
  await get('dictionaryHomeBack').click();
  assert.deepEqual(unansweredIds(),[unansweredSecond.sourceId]);
  unansweredRows()[0].click();
  answer(unansweredSecond);
  await get('dictionaryHomeBack').click();
  assert.deepEqual(unansweredIds(),[]);
  assert.equal(get('dictionaryListCount').textContent,'0 問（絞り込み中）');
  assert.match(get('dictionaryListBody').markup,/該当する問題がありません。/);
  assert.equal(homeModeButtons[unansweredMode].querySelector('span').textContent,0);
  assert.equal(get('dictionaryStart').disabled,true);

  const commentMounts=[];
  runtime.window.questionComments={unmount(){},mount:(_node,uid,options)=>commentMounts.push([uid,options.shuffled,options.open])};
  const selectHome=material=>{scope=material;};
  const jumpCases=[
    [data.items[4],'togo_dictionary2_progress_v1_local',data.items[0]],
    [mockData.items.find(item=>item.mock===1),'togo_dictionary3_mock1_progress_v1_local',mockData.items.find(item=>item.mock===1)],
    [mockData.items.find(item=>item.mock===2),'togo_dictionary3_mock2_progress_v1_local',mockData.items.find(item=>item.mock===2)],
    [formsData.items[4],'togo_dental_materials_forms_progress_v1_local',formsData.items[0]]
  ];
  for(const [item,key,first] of jumpCases){
    store.set(key,JSON.stringify({index:7,answers:{},pendingPick:{sourceId:'another',picked:'A'}}));
    await feature.openCommentQuestion(item.uid,()=>true,selectHome);
    await get('dictionaryHomeBack').click();
    modeButtons[modes.indexOf('wrong')].click();
    sortButtons[orders.indexOf('lowacc')].click();
    await feature.openCommentQuestion(item.uid,()=>true,selectHome);
    assert.equal(get('dictionaryNumber').textContent,item.sourceId);
    assert.equal(get('dictionaryProgress').textContent,'1 / 1問');
    assert.ok(get('dictionaryPrev').disabled&&get('dictionaryNext').disabled);
    const beforeAnswer=commentMounts.length;
    assert.equal(get('dictionaryResult').classList.contains('hidden'),true);
    answer(item);
    assert.equal(commentMounts.length,beforeAnswer+1);
    assert.equal(get('dictionarySubmit').textContent,'ホームへ戻る');
    assert.deepEqual(commentMounts.at(-1),[item.uid,false,true]);
    const progress=JSON.parse(store.get(key));
    assert.equal(progress.index,7);
    assert.equal(progress.answers[item.sourceId].lastCorrect,true);
    assert.equal(progress.pendingPick.sourceId,'another');
    await get('dictionarySubmit').click();
    assert.ok(!get('home').classList.contains('hidden'));
    assert.ok(modeButtons[modes.indexOf('wrong')].classList.contains('on'));
    assert.ok(sortButtons[orders.indexOf('lowacc')].classList.contains('on'));
    await feature.open(0,'all');
    answer(first);
    assert.deepEqual(commentMounts.at(-1),[first.uid,false,false]);
    await get('dictionaryHomeBack').click();
  }
  await feature.openCommentQuestion(jumpCases[0][0].uid,()=>true,selectHome);
  await get('dictionaryHomeBack').click();
  assert.ok(modeButtons[modes.indexOf('wrong')].classList.contains('on'));
  assert.ok(sortButtons[orders.indexOf('lowacc')].classList.contains('on'));
  let live=true;
  const previous=scope;
  const cancelled=feature.openCommentQuestion(formsData.items[0].uid,()=>live,selectHome);
  live=false;
  await cancelled;
  assert.equal(scope,previous);
  assert.equal(get('dictionaryPractice').classList.contains('hidden'),true);
  console.log('PASS dictionary review modes: filters, list navigation, Forms isolation, and resume after answering or moving.');
})().catch(error=>{console.error(error);process.exitCode=1;});
