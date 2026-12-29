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
    answer5:['ANS5-XR-001'],answer6:['ANS6-2010-47-1'],mock:['AZA-1-1','AZB1-001'],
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
  const cloud=large.window.cbtCloud;
  const fetch=cloud.fetchQuestionComments;
  const refresh=deferred();
  cloud.fetchQuestionComments=async key=>{await refresh.promise;return fetch(key);};
  large.find('削除',legacy).onclick();
  await settleBatch();
  assert.equal(visibleRows(),199,'deletion removes the row before refreshing the capped window');
  refresh.resolve();
  await settleBatch();
  assert.deepEqual(large.requests,[id,id],'the refresh fills the slot made by deletion');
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

async function homeDeletionFixture({owner=true,previewOnly=false}={}){
  const app=setup(),{config,window}=app;
  const id='B3-001',other='B3-002';
  const parent=question('parent',{text:'質問の本文'.repeat(10),username:'質問した人'});
  const sibling=question('sibling',{text:'残る質問'});
  const second=question('second',{text:'別の問題の質問'});
  config.owner=owner;
  config.counts={[id]:2,[other]:1};
  config.rows={[id]:[parent,sibling],[other]:[second]};
  if(previewOnly){
    app.storage.set('togo_open_questions_v1_learner',JSON.stringify({
      [id]:{count:2,checkedAt:Date.now(),open:[parent,sibling].map(row=>({
        id:row.id,uid:row.uid,username:row.username,text:row.text.slice(0,80),at:+row.createdAt
      }))}
    }));
  }
  // setup() provides the textbook host and the shared fixture provides the open questions host.
  const questionsHost=new Element('root');
  window.openQuestions.render(questionsHost,key=>({label:key,book:'book1'}),()=>{});
  app.draw();
  await settleBatch();
  questionsHost.querySelectorAll('button')[0].onclick();
  if(!previewOnly)await app.open();
  const controls=host=>host.querySelectorAll('button').filter(button=>button.textContent==='削除');
  const questions=()=>controls(questionsHost);
  const book=()=>controls(app.host);
  const questionCount=()=>questionsHost.querySelectorAll('button')[0].children[0].textContent;
  const texts=host=>host.querySelectorAll('p').map(node=>node.textContent);
  return {...app,id,other,parent,sibling,questionsHost,questions,book,questionCount,texts};
}

async function verifyHomeDeletion(){
  const learner=await homeDeletionFixture({owner:false});
  assert.equal(learner.questions().length,0,'members cannot delete their own question on home');
  assert.equal(learner.book().length,0,'members cannot delete their own comment in the book list');

  const app=await homeDeletionFixture();
  const {window,config,id,parent,questions,book,questionCount,texts,questionsHost,host}=app;
  assert.equal(questions().length,3);
  assert.equal(book().length,3);
  const api=window.cbtCloud,remove=api.deleteQuestionComment;
  const confirmations=[],writes=[];
  let proceed=false;
  window.confirm=message=>{confirmations.push(message);return proceed;};
  api.deleteQuestionComment=(...args)=>{writes.push(args);return remove(...args);};
  await questions()[0].onclick();
  assert.deepEqual(writes,[]);
  assert.equal(questions()[0].disabled,undefined);
  assert.match(confirmations[0],/^このコメントを削除しますか？\n\n質問した人さん\n「質問の本文/);
  assert.ok(confirmations[0].endsWith('…」'));
  proceed=true;
  const gate=deferred();
  api.deleteQuestionComment=async (...args)=>{await gate.promise;return remove(...args);};
  const control=questions()[0];
  const pending=control.onclick();
  assert.equal(control.disabled,true);
  await control.onclick();
  await book()[0].onclick();
  assert.equal(confirmations.length,2,'the shared lock rejects duplicates before confirming');
  gate.resolve();
  await pending;
  assert.deepEqual(config.rows[id].map(row=>row.id),['sibling']);
  assert.ok(!texts(questionsHost).includes(parent.text));
  assert.ok(!texts(host).includes(parent.text));
  assert.match(questionCount(),/2件/);
  assert.match(app.toggle().children[0].textContent,/2件/);

  // Another client replied after the open question preview was read.
  const reply=question('reply',{kind:'thought',text:'残る返信',replyTo:'sibling'});
  config.rows[id].push(reply);
  config.counts[id]++;
  await questions()[0].onclick();
  assert.ok(texts(host).includes('削除されたコメントへの返信'));
  assert.ok(texts(host).includes(reply.text));
  assert.match(questionCount(),/1件/);
  assert.match(app.toggle().children[0].textContent,/2件/);
  const replyButton=host.querySelectorAll('article').find(row=>row.className==='qc-reply')
    .querySelectorAll('button').find(button=>button.textContent==='削除');
  assert.ok(replyButton);
  await replyButton.onclick();
  await questions()[0].onclick();
  assert.ok(texts(questionsHost).includes('回答募集中の質問はありません。'));
  assert.match(app.toggle().children[0].textContent,/0件/);
  assert.ok(app.paragraphs().some(text=>text?.includes('まだコメントはありません。')));
}

async function verifyHomeDeletionWithoutThread(){
  const app=await homeDeletionFixture({previewOnly:true});
  const {id,window,config,questions,questionCount,questionsHost,texts,requests}=app;
  assert.ok(!requests.includes(id),'the saved preview did not read this thread');
  const api=window.cbtCloud,fetch=api.fetchQuestionComments,gate=deferred();
  api.fetchQuestionComments=async key=>{await gate.promise;return fetch(key);};
  const pending=questions()[0].onclick();
  await settleBatch();
  assert.match(questionCount(),/2件/);
  assert.ok(texts(questionsHost).includes('残る質問'));
  gate.resolve();
  await pending;
  assert.equal(requests.filter(key=>key===id).length,1);
  assert.equal(config.rows[id].length,1);
  assert.equal(app.cache()[id].open[0].id,'sibling');

  const failed=await homeDeletionFixture({previewOnly:true});
  const failedFetch=failed.window.cbtCloud.fetchQuestionComments;
  failed.window.cbtCloud.fetchQuestionComments=async key=>{
    if(key===failed.id)throw Error('read failure');
    return failedFetch(key);
  };
  await failed.questions()[0].onclick();
  assert.match(failed.questionCount(),/2件/);
  assert.equal(failed.cache()[id].checkedAt,null);
  assert.equal(failed.cache()[id].open[0].id,'sibling');
  assert.ok(failed.texts(failed.questionsHost).includes('コメントの処理に失敗しました。もう一度お試しください。'));
}

async function verifyHomeDeletionFailures(){
  for(const [code,message] of [
    ['offline','オフライン'],['access','利用する権限'],['school','授業時間'],
    ['permission-denied','利用権限'],['network','コメントの処理に失敗しました']
  ]){
    const app=await homeDeletionFixture();
    const {window,questions,book,questionCount,questionsHost,host,texts}=app;
    window.cbtCloud.deleteQuestionComment=async()=>{throw {code};};
    for(const [controls,card] of [[questions,questionsHost],[book,host]]){
      const control=controls()[0];
      await control.onclick();
      assert.equal(controls()[0],control,'the failed deletion leaves the row in place');
      assert.equal(control.disabled,false);
      assert.ok(texts(card).some(text=>text?.includes(message)));
    }
    assert.match(questionCount(),/3件/);
    assert.match(app.toggle().children[0].textContent,/3件/);
  }
  const app=await homeDeletionFixture();
  const {window,config,id,book,questionCount}=app;
  window.cbtCloud.deleteQuestionComment=async()=>{throw {code:'reply-unavailable'};};
  config.rows[id].shift();
  config.counts[id]--;
  await book()[0].onclick();
  assert.equal(book().length,2);
  assert.match(questionCount(),/2件/);
  assert.match(app.toggle().children[0].textContent,/2件/);
}

async function verifyHomeDeleteWithInline(){
  const app=await homeDeletionFixture();
  const {window,find,questionsHost,questions,document,book,host}=app;
  find('答える',questionsHost).onclick();
  await settleBatch();
  const input=questionsHost.querySelectorAll('textarea')[0];
  const kind=questionsHost.querySelectorAll('select')[0];
  kind.value='question';
  kind.onchange();
  input.value='入力途中の返信';
  input.oninput();
  input.focus();
  const sibling=book()[1];
  let prevented=false;
  // The fixture mimics the browser's active textarea for pointer focus handling.
  input.tagName='TEXTAREA';
  let top=280;
  input.getBoundingClientRect=()=>({top});
  window.innerHeight=812;
  const scrolls=[];
  window.scrollBy=({top:offset})=>scrolls.push(offset);
  const remove=window.cbtCloud.deleteQuestionComment;
  window.cbtCloud.deleteQuestionComment=async (...args)=>{
    const count=await remove(...args);
    let first=true;
    input.getBoundingClientRect=()=>{
      if(first){first=false;return {top};}
      top=220;
      return {top};
    };
    return count;
  };
  sibling.onpointerdown({preventDefault(){prevented=true;}});
  assert.ok(prevented);
  await sibling.onclick();
  assert.equal(questionsHost.querySelectorAll('textarea')[0],input);
  assert.equal(document.activeElement,input);
  assert.equal(input.value,'入力途中の返信');
  assert.deepEqual(scrolls,[-60],'the focused reply stays at the same viewport position');
  assert.ok(!app.texts(host).includes('残る質問'));
  const parentControl=questions()[0];
  const confirm=window.confirm;
  window.confirm=message=>{assert.ok(message.includes('質問した人さん'));return confirm(message);};
  await parentControl.onclick();
  assert.ok(!input.isConnected,'deleting the inline question closes its reply panel');
  const draft=app.drafts.get(`togo_question_comment_draft_v1_learner_${app.id}`);
  assert.deepEqual(JSON.parse(draft),{text:'入力途中の返信',kind:'question',replyTo:''});
  const reopened=new Element('root');
  window.questionComments.mount(reopened,app.id,{open:true});
  await settleBatch();
  assert.equal(reopened.querySelectorAll('textarea')[0].value,'入力途中の返信');
  assert.equal(reopened.querySelectorAll('select')[0].value,'question');
  await app.find('投稿する',reopened).onclick();
  await settleBatch();
  assert.equal(app.config.rows[app.id].at(-1).replyTo,'');
  assert.equal(app.config.rows[app.id].at(-1).text,'入力途中の返信');
}

async function verifyPostingDuringHomeDelete(){
  for(const outcome of ['success','failure','missing']){
    const app=await homeDeletionFixture();
    const {window,questions,questionsHost,document,find,config,id,parent}=app;
    find('答える',questionsHost).onclick();
    await settleBatch();
    const input=questionsHost.querySelectorAll('textarea')[0];
    const form=questionsHost.querySelectorAll('fieldset')[0];
    const send=find('投稿する',questionsHost);
    input.value='書きかけ';
    input.oninput();
    input.focus();
    assert.equal(send.disabled,false);

    const api=window.cbtCloud,write=deferred(),refresh=deferred();
    const remove=api.deleteQuestionComment,fetch=api.fetchQuestionComments;
    api.deleteQuestionComment=async (...args)=>{
      await write.promise;
      if(outcome==='failure')throw {code:'permission-denied'};
      if(outcome==='missing'){
        await remove(...args);
        throw {code:'reply-unavailable'};
      }
      const count=await remove(...args);
      config.rows[id].push(question('concurrent',{kind:'thought'}));
      config.counts[id]++;
      return count+1;
    };
    api.fetchQuestionComments=async key=>{await refresh.promise;return fetch(key);};
    const other=questions().find(button=>button.parent.parent.querySelectorAll('p').some(p=>p.textContent==='残る質問'));
    const pending=other.onclick();
    assert.equal(send.disabled,true,outcome);
    assert.equal(form.disabled,false,outcome);
    input.value='通信中にも編集';
    input.oninput();
    assert.equal(send.disabled,true,outcome);
    write.resolve();
    await settleBatch();
    if(outcome!=='failure'){
      assert.equal(send.disabled,true,'posting stays disabled during the thread refresh');
      assert.equal(form.disabled,false);
    }
    refresh.resolve();
    await pending;
    assert.equal(send.disabled,false,outcome);
    assert.equal(document.activeElement,input,outcome);
    assert.equal(input.value,'通信中にも編集',outcome);
    assert.equal(config.rows[id][0].id,parent.id);
  }
}

async function verifyUncachedDeleteRefreshFailure(){
  const app=setup(),{window,config,draw:drawBook}=app;
  const id='B3-001',target=question('older',{text:'取得範囲より古い質問'});
  config.owner=true;
  const full=Array.from({length:200},(_,i)=>question('recent-'+i,{kind:'thought'}));
  const otherOlder=question('other-older',{text:'取得範囲外に残る質問'});
  config.rows[id]=[target,otherOlder,...full];
  config.counts[id]=202;
  app.storage.set('togo_open_questions_v1_learner',JSON.stringify({
    [id]:{count:202,checkedAt:Date.now(),open:[target,otherOlder].map(row=>({...row,at:+row.createdAt}))}
  }));
  await window.questionComments.fetchCounts();
  await window.questionComments.fetchThread(id,{count:202});
  const host=new Element('root');
  const home=window.openQuestions;
  const draw=()=>home.render(host,key=>({label:key,book:'book1'}),()=>{});
  draw();
  drawBook();
  await settleBatch();
  host.querySelectorAll('button')[0].onclick();

  const api=window.cbtCloud,fetch=api.fetchQuestionComments;
  const refresh=deferred();
  api.fetchQuestionComments=async()=>{
    await refresh.promise;
    throw Error('refresh failed');
  };
  const controls=host.querySelectorAll('button').filter(button=>button.textContent==='削除');
  const pending=controls.find(button=>button.parent.parent.querySelectorAll('p').some(p=>p.textContent===target.text)).onclick();
  await settleBatch();
  assert.equal(config.counts[id],201);
  assert.deepEqual(app.cache()[id].open.map(row=>row.id),[otherOlder.id]);
  assert.equal(window.questionComments.cachedThread(id,201),undefined);
  assert.equal(app.cache()[id].checkedAt,null,'the 200-row window does not confirm a deletion outside that window');
  refresh.resolve();
  await pending;
  assert.equal(app.cache()[id].checkedAt,null);
  assert.deepEqual(app.cache()[id].open.map(row=>row.id),[otherOlder.id]);
  api.fetchQuestionComments=fetch;
  home.leave();
  draw();
  await settleBatch();
  assert.deepEqual(app.requests,[id,id],'the next home visit fetches the thread again');
  assert.equal(typeof app.cache()[id].checkedAt,'number');
  assert.deepEqual(app.cache()[id].open,[],'the successful refresh replaces the saved snippets');
}

async function verifyLateHomeDeletion(){
  for(const action of ['switch','logout','leave','tab']){
    const app=await homeDeletionFixture();
    const {window,questions,book,config,id}=app;
    const api=window.cbtCloud,remove=api.deleteQuestionComment,gate=deferred();
    api.deleteQuestionComment=async (...args)=>{await gate.promise;return remove(...args);};
    const pending=(action==='tab'?book():questions())[0].onclick();
    if(action==='leave'){
      window.openQuestions.leave();
      window.bookComments.leave();
    }else if(action==='tab')app.draw('book2');
    else app.switchUser(action==='logout'?null:{...window.cbtUser,uid:'second'});
    await settleBatch();
    const before=[...app.host.children,...app.questionsHost.children];
    const snapshot=()=>[app.texts(app.host),app.texts(app.questionsHost),app.toggle()?.children[0].textContent];
    const prior=snapshot();
    gate.resolve();
    await pending;
    assert.equal(config.rows[id].length,1);
    assert.deepEqual([...app.host.children,...app.questionsHost.children],before);
    assert.deepEqual(snapshot(),prior,action);
  }
}

async function verifyDeleteButtonAfterReturningHome(){
  const app=await homeDeletionFixture();
  const {window,book,host,texts}=app;
  const gate=deferred();
  window.cbtCloud.deleteQuestionComment=async()=>{
    await gate.promise;
    throw {code:'permission-denied'};
  };
  const control=book()[0];
  const pending=control.onclick();
  assert.equal(control.disabled,true);
  window.openQuestions.leave();
  window.bookComments.leave();
  app.draw();
  await settleBatch();
  assert.equal(book()[0],control,'returning to the same textbook reuses its controls');
  const before=texts(host);
  gate.resolve();
  await pending;
  assert.equal(control.disabled,false);
  assert.deepEqual(texts(host),before,'the old visit cannot change the rows or status text');
}

async function verifyProfileRefresh(){
  const app=setup();
  const {window,config,home,host,draw,open,toggle,button,navigator}=app;
  const id='A1-001',calls=[];
  config.rows[id]=[question('old',{uid:'author',username:'投稿時'})];
  config.counts[id]=1;
  window.cbtCloud.fetchCommentProfile=(uid,{cachedOnly,force})=>{
    if(!cachedOnly)calls.push([uid,force]);
    return {username:'現在の名前',avatar:'data:image/png;base64,AAAA'};
  };
  draw();
  await settleBatch();
  assert.deepEqual(calls,[]);
  await open();
  assert.deepEqual(calls,[['author',false]]);
  const name=host.querySelectorAll('.qc-author')[0];
  assert.equal(name.textContent,'現在の名前');
  assert.equal(host.querySelectorAll('img')[0].src,'data:image/png;base64,AAAA');

  calls.length=0;
  home.leave();
  draw();
  await settleBatch();
  assert.deepEqual(calls,[['author',false]]);
  assert.equal(host.querySelectorAll('.qc-author')[0],name,'returning refreshes existing author nodes');

  calls.length=0;
  await button('再読み込み').onclick();
  assert.equal(calls.filter(([,force])=>force).length,1);
  calls.length=0;
  toggle().onclick();
  draw();
  await settleBatch();
  assert.deepEqual(calls,[]);
  navigator.onLine=false;
  await open();
  assert.deepEqual(calls,[]);
}

(async()=>{
  verifyIds();
  assert.match(html,/<section id="bookComments" class="question-comments open-questions" hidden><\/section>\s*<div id="homeSettings">/);
  assert.match(read('sw.js'),/features\/question-comments\/book-comments.js/);
  await verifyDisplay();
  await verifyProfileRefresh();
  await verifyTabs();
  await verifyBatch();
  await verifyDelayedResponses();
  await verifySharedReads();
  await verifyRefreshAndCountMismatch();
  await verifyAvailability();
  await verifyCachedThreadAvailability();
  await verifyFilteredEmptyState();
  await verifyHomeDeletion();
  await verifyHomeDeletionWithoutThread();
  await verifyHomeDeletionFailures();
  await verifyHomeDeleteWithInline();
  await verifyPostingDuringHomeDelete();
  await verifyUncachedDeleteRefreshFailure();
  await verifyLateHomeDeletion();
  await verifyDeleteButtonAfterReturningHome();
  console.log('PASS book comments rendering, read limits, access and reply lifecycle');
})().catch(error=>{console.error(error);process.exitCode=1;});
