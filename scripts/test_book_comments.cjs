const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {fixture,question,deferred,settleBatch,Element}=require('./test_open_questions.cjs');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('index.html');
const between=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const payload='<img src=x onerror=alert(1)>';

const context={window:{},document:{readyState:'loading',addEventListener(){}}};
for(const file of ['features/private-mock/private-mock.js','features/dictionary-practice/dictionary-practice.js','mock-assets/azabu-2026/blocks.js']){
  vm.runInNewContext(read(file),context);
}
const books=vm.runInNewContext(between('const BOOKS =','const QUESTION_BOOK_KEYS=')+'\nBOOKS',context);
const catalog={};
const classify=vm.runInNewContext(
  between('function questionBookForUid(','function planQuestion(')+
  between('function regularCommentBook(','function describeOpenQuestion(')+'commentMaterialForUid',
  {...context,DEFAULT_QUESTIONS_BY_BOOK:catalog,QUESTION_BOOK_KEYS:Object.keys(books),qkey:row=>row.uid}
);

function verifyIds(){
  const tested=new Set();
  function check(id,expected){
    assert.equal(classify(id),expected,id);
    tested.add(id);
  }
  for(const [key,book] of Object.entries(books)){
    catalog[key]=book.files.flatMap(file=>JSON.parse(read(file)));
    for(const {uid} of catalog[key])check(uid,key);
  }
  for(const file of fs.readdirSync(path.join(root,'data')).filter(file=>file.endsWith('.json'))){
    for(const {uid} of JSON.parse(read('data/'+file))){
      const expected=uid.startsWith('ANS')?'answer'+uid[3]:uid.startsWith('E')?'book2':'book1';
      check(uid,expected);
    }
  }
  for(const folder of ['exercises','mock-exams','dental-materials']){
    for(const {uid} of JSON.parse(read(`dictionary-assets/${folder}/manifest.json`)).items){
      check(uid,folder==='dental-materials'?'dentalMaterials':'dictionary');
    }
  }
  const first=vm.runInNewContext(between('const AZABU_MOCK_2026_BLOCK1=','let mockExamState=')+'AZABU_MOCK_2026_BLOCK1',context);
  for(const [block,questions] of Object.entries({1:first,...context.window.TOGO_MOCK_BLOCKS})){
    for(const {no} of questions)check(`AZA-${block}-${no}`,'mock');
  }
  const counts=vm.runInNewContext('('+read('features/private-mock/private-mock.js').match(/const counts = (\{[^}]+\});/)[1]+')');
  for(const [block,count] of Object.entries(counts)){
    const file=`data/local/azabu2027-b${block}.json`;
    const ids=fs.existsSync(path.join(root,file))?JSON.parse(read(file)).map(row=>row.uid):
      Array.from({length:count},(_,i)=>`AZB${block}-${String(i+1).padStart(3,'0')}`);
    for(const id of ids)check(id,'mock');
  }
  assert.equal(classify('other'),null);
  console.log(`PASS book comments classification for ${tested.size} question IDs`);
}

function setup(){
  const app=fixture({bookComments:true});
  const host=new Element('root'),{window,config}=app;
  const home=window.bookComments;
  function draw(key='book1'){
    home.render(host,key,books[key]?.title||key,key!=='book1'&&key!=='book2',
      id=>({label:id,prompt:payload,book:books[classify(id)]?classify(id):undefined,canSolve:!!classify(id)}),
      (...args)=>app.solved.push(args),classify);
  }
  const button=label=>app.find(label,host);
  const toggle=()=>host.querySelectorAll('button')[0];
  const paragraphs=()=>host.querySelectorAll('p').filter(node=>!node.hidden).map(node=>node.textContent);
  const headings=()=>host.querySelectorAll('strong').filter(node=>classify(node.textContent)).map(node=>node.textContent);
  const open=async()=>{toggle().onclick();await settleBatch();};
  return {...app,home,host,draw,button,toggle,paragraphs,headings,open};
}

async function verifyDisplay(){
  const app=setup();
  const {config,draw,host,button,toggle,paragraphs,headings,requests,window}=app;
  const older='A1-001',newer='A1-002';
  config.rows[older]=[question('old',{text:'古い問題',createdAt:new Date(1000)})];
  config.rows[newer]=[
    question('parent',{uid:'other',text:'親の考え',kind:'thought',createdAt:new Date(2000)}),
    question('reply',{uid:'other',text:'返信の質問',replyTo:'parent',createdAt:new Date(3000)}),
    question('own',{text:payload,createdAt:new Date(4000)})
  ];
  config.counts={[older]:1,[newer]:3,'E1-001':2,'ANS1-A1-001':3};
  draw();
  await settleBatch();
  assert.match(toggle().children[0].textContent,/問題集1のコメント（4件）/);
  assert.equal(toggle().attributes['aria-expanded'],'false');
  assert.deepEqual(requests,[]);
  assert.deepEqual(app.indexScopes,['all']);
  await app.open();
  assert.deepEqual(headings(),[newer,older]);
  assert.ok(paragraphs().includes(payload)&&paragraphs().includes('親の考え'));
  assert.ok(host.querySelectorAll('span').some(node=>node.textContent==='回答募集中'));
  assert.ok(host.querySelectorAll('button').filter(node=>node.textContent==='返信・コメントする').every(node=>!node.disabled));
  assert.equal(button('ネタバレありで見る'),undefined);
  button('❓質問').onclick();
  assert.ok(paragraphs().includes('親の考え')&&paragraphs().includes('返信の質問'));
  assert.ok(host.querySelectorAll('article').some(node=>node.className==='qc-reply'));
  button('💡考え').onclick();
  assert.ok(paragraphs().includes('親の考え')&&paragraphs().includes('返信の質問'));
  assert.equal(host.querySelectorAll('p').filter(node=>node.className==='qc-text'&&node.textContent===payload).length,0);
  button('問題を解く').onclick();
  assert.deepEqual(app.solved,[[newer,'book1']]);
  button('返信・コメントする').onclick();
  await settleBatch();
  assert.equal(requests.length,2,'inline form reuses the book thread');
  assert.equal(button('削除'),undefined,'the author cannot delete their own comment in the list');
  const input=host.querySelectorAll('textarea')[0];
  input.value='書きかけの返信';
  input.oninput();
  input.focus();
  draw();
  await settleBatch();
  assert.equal(host.querySelectorAll('textarea')[0],input);
  assert.equal(app.document.activeElement,input);
  assert.equal(input.value,'書きかけの返信');
  assert.equal(button('💡考え').attributes['aria-pressed'],'true');
  const group=host.querySelectorAll('article').find(row=>row.className==='qc-thread');
  assert.equal(group.children[2].hidden,true,'the read-only comments are hidden while the form is open');
  host.querySelectorAll('select')[0].value='thought';
  button('投稿する').onclick();
  await settleBatch();
  assert.match(toggle().children[0].textContent,/5件/);
  button('閉じる').onclick();
  assert.ok(paragraphs().includes('書きかけの返信'));
  config.owner=true;
  button('返信・コメントする').onclick();
  await settleBatch();
  const deleteButtons=host.querySelectorAll('button').filter(node=>node.textContent==='削除');
  assert.equal(deleteButtons.length,4,'the owner can delete every comment and reply in the inline thread');
  deleteButtons.at(-1).onclick();
  await settleBatch();
  button('閉じる').onclick();
  assert.ok(!paragraphs().includes('書きかけの返信'));
  assert.match(toggle().children[0].textContent,/4件/);
  assert.equal(requests.length,2);
  assert.ok(![...app.storage.values()].some(value=>value.includes('親の考え')));
  draw('answer1');
  assert.equal(host.hidden,true);
  const empty=setup();
  empty.draw();
  await settleBatch();
  assert.match(empty.toggle().children[0].textContent,/0件/);
  await empty.open();
  assert.ok(empty.paragraphs().includes('まだコメントはありません。問題を解いたあと、解説の下から書けます'));
  assert.deepEqual(empty.requests,[]);
  assert.equal(window.questionComments.cachedThread(newer,3).length,3);
}

async function verifyTabs(){
  const app=setup();
  app.window.cbtUser.extraMaterials=true;
  const materials={
    book1:['A1-001'],book2:['E1-001'],
    answer1:['ANS1-A1-001'],answer2:['ANS2-C2-001'],answer3:['ANS3-E1-001'],answer4:['ANS4-E3-001'],
    answer5:['ANS5-XR-001'],mock:['AZA-1-1','AZB1-001'],
    dictionary:['DICT2-A1','DICT3-M1-001','DICT3-M2-001'],dentalMaterials:['DENTAL-MATERIALS-001']
  };
  app.config.counts=Object.fromEntries(Object.values(materials).flat().map(id=>[id,1]));
  for(const [key,ids] of Object.entries(materials)){
    const before=app.requests.length;
    app.draw(key);
    await settleBatch();
    assert.match(app.toggle().children[0].textContent,new RegExp(`（${ids.length}件）`));
    assert.equal(app.requests.length,before);
    await app.open();
    assert.deepEqual(app.requests.slice(before),ids);
    assert.deepEqual(app.headings().slice().sort(),ids.slice().sort());
    const controls=app.host.querySelectorAll('button').filter(node=>node.textContent==='問題を解く'&&!node.hidden);
    assert.equal(controls.length,ids.length);
    app.solved.length=0;
    controls.forEach(node=>node.onclick());
    assert.deepEqual(app.solved.map(([id])=>id).sort(),ids.slice().sort());
  }
  assert.deepEqual(app.indexScopes,['all','extra']);
}

async function verifyBatch(){
  const app=setup();
  const {config,draw,button,requests,headings}=app;
  const ids=Array.from({length:55},(_,i)=>`B3-${i+1}`);
  config.counts=Object.fromEntries(ids.map(id=>[id,1]));
  config.rows[ids[0]]=Error('failed thread');
  draw();
  await app.open();
  await settleBatch();
  await settleBatch();
  assert.equal(requests.length,50);
  assert.equal(app.peak(),4);
  assert.equal(headings().length,10);
  assert.ok(app.paragraphs().includes('一部を読み込めませんでした'));
  button('もっと見る').onclick();
  assert.equal(headings().length,20);
  draw();
  await settleBatch();
  assert.equal(requests.length,50,'re-render does not consume another batch');
  assert.equal(button('さらに読み込む').hidden,false);
  await button('さらに読み込む').onclick();
  assert.equal(requests.length,55);
  assert.equal(button('さらに読み込む').hidden,true);
  config.rows[ids[0]]=[question('retry')];
  await button('再読み込み').onclick();
  assert.equal(requests.length,105);
  assert.equal(button('さらに読み込む').hidden,false);
  await button('さらに読み込む').onclick();
  assert.equal(requests.length,110);
  assert.ok(!app.paragraphs().includes('一部を読み込めませんでした'));
  draw('book2');
  draw();
  await settleBatch();
  await app.open();
  assert.equal(requests.length,110,'memory is shared across material tab changes');
  app.expire();
  draw();
  await settleBatch();
  await settleBatch();
  assert.equal(requests.length,160,'expired threads are fetched again within the batch budget');
}

async function verifyDelayedResponses(){
  for(const action of ['revoke','account','tab','leave']){
    const app=setup();
    const {window,config,home,draw,host,requests}=app;
    const gated=deferred();
    const extraIds=Array.from({length:7},(_,i)=>`ANS1-A1-${i+1}`);
    config.counts=Object.fromEntries([...extraIds,['A1-001']].map(id=>[id,1]));
    for(const id of extraIds)config.rows[id]=gated.promise;
    window.cbtUser.extraMaterials=true;
    draw('answer1');
    await app.open();
    assert.equal(requests.length,4);
    if(action==='revoke'){
      window.cbtUser.extraMaterials=null;
      window.questionComments.updateAccess();
      home.updateAccess();
      draw();
    }else if(action==='account'){
      app.switchUser({...window.cbtUser,uid:'second',extraMaterials:false});
      draw();
    }else if(action==='tab')draw();
    else home.leave();
    gated.resolve([question('late',{text:'遅延した追加教材コメント'})]);
    await settleBatch();
    assert.equal(requests.length,4,action);
    assert.ok(!app.paragraphs().includes('遅延した追加教材コメント'),action);
    if(action==='revoke'||action==='account'){
      assert.equal(window.questionComments.cachedThread(extraIds[0],1),undefined);
      assert.equal(host.hidden,false);
      window.cbtUser.extraMaterials=true;
      window.questionComments.updateAccess();
      draw('answer1');
      await app.open();
      assert.equal(requests.length,11,'re-grant reads fresh threads');
    }
  }
}

async function verifySharedReads(){
  const app=setup();
  const id='B3-001';
  app.config.counts={[id]:1};
  await app.window.questionComments.fetchCounts();
  await app.window.questionComments.fetchThread(id,{count:1});
  app.draw();
  await app.open();
  assert.deepEqual(app.requests,[id]);
  const large=setup();
  large.config.rows[id]=Array.from({length:201},(_,i)=>question(String(i)));
  large.config.counts={[id]:201};
  large.draw();
  await large.open();
  const visibleRows=()=>large.host.querySelectorAll('p').filter(node=>node.className==='qc-text').length;
  assert.equal(visibleRows(),200);
  assert.ok(large.host.querySelectorAll('p').some(node=>!node.hidden&&node.textContent==='最新200件を表示しています'));
  const legacy=new Element('root');
  large.config.owner=true;
  large.window.questionComments.mount(legacy,id,{open:true});
  await settleBatch();
  assert.equal(legacy.querySelectorAll('p').filter(node=>node.className==='qc-text').length,200);
  large.find('削除',legacy).onclick();
  await settleBatch();
  assert.equal(visibleRows(),199,'deletion removes the row immediately');
  assert.deepEqual(large.requests,[id]);
  large.draw();
  await settleBatch();
  assert.deepEqual(large.requests,[id,id],'the next check fills the slot made by deletion');
  assert.equal(visibleRows(),200);
  assert.ok(!large.host.querySelectorAll('p').some(node=>!node.hidden&&node.textContent==='最新200件を表示しています'));
}

async function verifyRefreshAndCountMismatch(){
  const app=setup();
  const existing='B3-001',fresh='B3-002';
  app.config.rows[existing]=[question('existing')];
  app.config.counts[existing]=1;
  // Cache a thread before the index is available. The first mismatched
  // expectation requires a read; an unchanged mismatch must then be reused.
  await app.window.questionComments.fetchThread(existing);
  app.config.counts[existing]=2;
  app.draw();
  await app.open();
  assert.deepEqual(app.requests,[existing,existing]);
  app.draw();
  await settleBatch();
  assert.deepEqual(app.requests,[existing,existing]);

  const pending=deferred();
  app.config.allPending=pending.promise;
  app.config.counts[fresh]=1;
  const reload=app.button('再読み込み');
  const refresh=reload.onclick();
  reload.onclick();
  assert.deepEqual(app.indexScopes,['all','all'],'rapid reloads share one index refresh');
  pending.resolve();
  await refresh;
  assert.deepEqual(app.headings(),[existing,fresh]);
  assert.equal(app.requests.filter(id=>id===fresh).length,1);

  app.config.counts[existing]=3;
  await app.window.questionComments.fetchCounts({force:true});
  app.draw();
  await settleBatch();
  assert.equal(app.requests.filter(id=>id===existing).length,4,'a changed expectation triggers a new read');
  app.draw();
  await settleBatch();
  assert.equal(app.requests.filter(id=>id===existing).length,4);
}

async function verifyCachedThreadAvailability(){
  const cases=[
    ['offline','オフライン',app=>{app.navigator.onLine=false;}],
    ['email-unverified','メール確認',app=>{app.window.cbtUser.emailVerified=false;}],
    ['access','利用する権限',app=>{app.window.cbtUser.allowed=false;}],
    ['school','授業時間',app=>{app.config.school=true;}],
    ['school','授業時間',app=>{app.gate.hidden=false;}]
  ];
  for(const [code,message,block] of cases){
    const app=setup();
    const id='B3-001';
    app.config.counts[id]=1;
    const api=app.window.questionComments;
    await api.fetchThread(id,{count:1});
    const opened=new Element('root');
    api.mount(opened,id,{open:true});
    await settleBatch();
    const before=opened.querySelectorAll('fieldset')[0];
    assert.equal(before.disabled,false);

    block(app);
    await assert.rejects(api.fetchThread(id,{count:1}),{code});
    api.refreshAvailability();
    assert.equal(before.disabled,true);
    assert.ok(opened.querySelectorAll('p').some(node=>node.textContent?.includes(message)));
    const another=new Element('root');
    api.mount(another,id,{open:true});
    await settleBatch();
    assert.equal(another.querySelectorAll('fieldset')[0].disabled,true);
    assert.ok(another.querySelectorAll('p').some(node=>node.textContent?.includes(message)));
    assert.equal(another.querySelectorAll('p').filter(node=>node.className==='qc-text').length,0);
    assert.deepEqual(app.requests,[id]);
  }
}

async function verifyFilteredEmptyState(){
  const app=setup();
  for(let i=1;i<=51;i++){
    const id=`B3-${i}`;
    app.config.counts[id]=1;
    app.config.rows[id]=[question(id,{kind:'thought'})];
  }
  app.draw();
  await app.open();
  await settleBatch();
  await settleBatch();
  app.button('❓質問').onclick();
  assert.equal(app.requests.length,50);
  assert.ok(app.paragraphs().includes('読み込んだ中に該当するコメントはありません。'));
  assert.equal(app.button('さらに読み込む').hidden,false);
  await app.button('さらに読み込む').onclick();
  assert.equal(app.requests.length,51);
  assert.ok(app.paragraphs().includes('該当するコメントはありません。'));
  assert.equal(app.button('さらに読み込む').hidden,true);
}

async function verifyAvailability(){
  for(const [status,block] of [
    ['オフライン',app=>{app.navigator.onLine=false;}],
    ['メール確認',app=>{app.window.cbtUser.emailVerified=false;}],
    ['授業時間',app=>{app.config.school=true;}]
  ]){
    const app=setup();
    block(app);
    app.draw();
    await app.open();
    assert.ok(app.paragraphs().some(text=>text?.includes(status)));
    assert.deepEqual(app.requests,[]);
    assert.deepEqual(app.indexScopes,[]);
  }
  const app=setup();
  app.config.indexError=true;
  app.draw();
  await app.open();
  assert.ok(app.paragraphs().includes('コメントを読み込めませんでした。'));
  assert.doesNotMatch(app.toggle().children[0].textContent,/件/);
  app.config.indexError=false;
  await app.button('再読み込み').onclick();
  assert.match(app.toggle().children[0].textContent,/0件/);
}

(async()=>{
  verifyIds();
  assert.match(html,/<section id="bookComments" class="question-comments open-questions" hidden><\/section>\s*<div id="homeSettings">/);
  assert.match(read('sw.js'),/features\/question-comments\/book-comments.js/);
  await verifyDisplay();
  await verifyTabs();
  await verifyBatch();
  await verifyDelayedResponses();
  await verifySharedReads();
  await verifyRefreshAndCountMismatch();
  await verifyAvailability();
  await verifyCachedThreadAvailability();
  await verifyFilteredEmptyState();
  console.log('PASS book comments rendering, read limits, access and reply lifecycle');
})().catch(error=>{console.error(error);process.exitCode=1;});
