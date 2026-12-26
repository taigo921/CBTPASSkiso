const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

function verifyIds(){
  const rules=read('firestore.rules');
  const pattern=name=>new RegExp(rules.match(new RegExp(`function ${name}\\(id\\) \\{\\s+return id.matches\\('([^']+)'`))[1]);
  const standard=pattern('standardCommentId'),extra=pattern('extraCommentId');
  const seen=new Set();
  function check(id,privateMaterial){
    assert.ok((privateMaterial?extra:standard).test(id),id);
    assert.ok(!(privateMaterial?standard:extra).test(id),id);
    assert.ok(!seen.has(id),`Duplicate ID: ${id}`);
    seen.add(id);
  }
  for(const file of fs.readdirSync(path.join(root,'data')).filter(file=>file.endsWith('.json'))){
    for(const question of JSON.parse(read('data/'+file)))check(question.uid,question.uid.startsWith('ANS'));
  }
  for(const source of ['exercises','mock-exams','dental-materials']){
    for(const item of JSON.parse(read(`dictionary-assets/${source}/manifest.json`)).items)check(item.uid,true);
  }
  const context={window:{}};
  vm.runInNewContext(read('mock-assets/azabu-2026/blocks.js'),context);
  const html=read('index.html');
  const blockOne=html.slice(html.indexOf('const AZABU_MOCK_2026_BLOCK1='),html.indexOf('let mockExamState='));
  const first=vm.runInNewContext(blockOne+'AZABU_MOCK_2026_BLOCK1',context);
  const blocks={1:first,...context.window.TOGO_MOCK_BLOCKS};
  assert.equal(Object.values(blocks).flat().length,320);
  for(const [block,questions] of Object.entries(blocks)){
    for(const {no} of questions)check(`AZA-${block}-${no}`,true);
  }
  const localBlocks=fs.existsSync(path.join(root,'data/local/azabu2027-b1.json'));
  const privateMock=read('features/private-mock/private-mock.js');
  const blockCounts=vm.runInNewContext('('+privateMock.match(/const counts = (\{[^}]+\});/)[1]+')');
  for(const [block,count] of Object.entries(blockCounts)){
    const ids=localBlocks
      ? JSON.parse(read(`data/local/azabu2027-b${block}.json`)).map(item=>item.uid)
      : Array.from({length:count},(_,i)=>`AZB${block}-${String(i+1).padStart(3,'0')}`);
    assert.equal(ids.length,count);
    for(const id of ids)check(id,true);
  }
  console.log(`PASS ${seen.size} unique comment IDs (${localBlocks?'local AZB data':'AZB ID fixtures'})`);
}

class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.listeners={};this.value='';}
  set innerHTML(value){assert.fail(`Unsafe markup: ${value}`);}
  append(...children){for(const child of children){child.parent=this;this.children.push(child);}}
  replaceChildren(...children){for(const child of this.children)child.parent=null;this.children=[];this.append(...children);}
  remove(){this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;}
  get isConnected(){return this.tag==='root'||!!this.parent?.isConnected;}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(type,listener){this.listeners[type]=listener;}
  querySelectorAll(tag){return this.children.flatMap(child=>[...(child.tag===tag?[child]:[]),...child.querySelectorAll(tag)]);}
  focus(){this.focused=true;}
}

async function verifyUI(){
  const document={createElement:tag=>new Element(tag),getElementById:()=>null};
  const listeners={},storage=new Map();
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
  let rows,requests=0,countRequests=0,writes=0,pendingPost,deleteArgs;
  const payload='<img src=x onerror=alert(1)>';
  const parent={id:'rootComment',uid:'one',username:payload,kind:'question',text:payload+'\n改行',replyTo:'',createdAt:new Date(new Date().getFullYear(),11,26,15,4,59)};
  const window={
    cbtUser:{uid:'one',allowed:true,emailVerified:true},confirm:()=>true,
    addEventListener:(event,fn)=>{listeners[event]=fn;},
    cbtCloud:{
      fetchQuestionCommentCounts:async()=>{countRequests++;return {'B3-001':1};},
      fetchQuestionComments:async()=>{requests++;return rows;},
      addQuestionComment:async(id,draft)=>{
        writes++;
        assert.equal(id,'B3-001');
        assert.equal(draft.replyTo,parent.id);
        if(!pendingPost)throw Error('network');
        return pendingPost.promise;
      },
      deleteQuestionComment:async(...args)=>{deleteArgs=args;return 1;}
    }
  };
  const sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  vm.runInNewContext(read('features/question-comments/question-comments.js'),{window,document,navigator:{onLine:true},sessionStorage,canUseExtraMaterials:()=>false,schoolRestriction:()=>false});
  const {mount,unmount}=window.questionComments;
  const container=new Element('root'),other=new Element('root');
  const toggle=()=>container.querySelectorAll('button')[0];
  const findButton=label=>container.querySelectorAll('button').find(button=>button.textContent===label);
  const input=()=>container.querySelectorAll('textarea')[0];
  const pending=deferred();
  rows=pending.promise;
  mount(container,'B3-001',{shuffled:true});
  mount(other,'B3-002');
  assert.equal(countRequests,1);
  assert.equal(requests,0);
  await tick();
  assert.match(toggle().children[0].textContent,/1件/);
  toggle().onclick();
  assert.equal(requests,1);
  mount(container,'B3-003');
  pending.resolve([parent]);
  await tick();
  assert.equal(container.querySelectorAll('article').length,0,'late response is discarded after navigation');

  rows=[parent];
  mount(container,'B3-001',{shuffled:true});
  toggle().onclick();
  await tick();
  assert.equal(container.querySelectorAll('strong')[0].textContent,payload);
  assert.equal(container.querySelectorAll('time')[0].textContent,'12/26 15:04');
  assert.equal(toggle().children[1].attributes['aria-hidden'],'true');
  assert.ok(container.querySelectorAll('p').some(node=>node.textContent===parent.text));
  assert.ok(container.querySelectorAll('span').some(node=>node.textContent==='回答募集中'));
  assert.ok(container.querySelectorAll('p').some(node=>node.textContent?.includes('A〜E')));
  findButton('返信').onclick();
  assert.equal(input().focused,true);
  input().value='  下書き  ';
  input().oninput();
  let stopped=false;
  input().listeners.keydown({key:'Enter',isComposing:true,stopPropagation:()=>{stopped=true;}});
  assert.ok(stopped);
  assert.equal(writes,0);
  const focused=input();
  mount(container,'B3-001',{shuffled:true});
  assert.equal(input(),focused);
  assert.equal(toggle().attributes['aria-expanded'],'true');
  unmount(container);
  mount(container,'B3-001');
  assert.equal(input().value,'  下書き  ');
  assert.equal(toggle().attributes['aria-expanded'],'false');
  toggle().onclick();
  await tick();
  findButton('投稿する').onclick();
  await tick();
  assert.equal(input().value,'  下書き  ');
  const reply={...parent,id:'reply',text:'下書き',replyTo:parent.id};
  pendingPost=deferred();
  findButton('投稿する').onclick();
  findButton('投稿する').onclick();
  assert.equal(writes,2,'only one write per pending submission');
  pendingPost.resolve({comment:reply,count:2});
  await tick();
  assert.equal(storage.size,0);
  assert.match(toggle().children[0].textContent,/2件/);
  assert.equal(container.querySelectorAll('article').length,2);
  assert.equal(container.querySelectorAll('span').some(node=>node.textContent==='回答募集中'),false);
  findButton('削除').onclick();
  await tick();
  assert.deepEqual(deleteArgs,['B3-001',parent.id]);
  assert.ok(container.querySelectorAll('p').some(node=>node.textContent==='削除されたコメントへの返信'));
  assert.match(toggle().children[0].textContent,/1件/);

  const previousYear=new Date().getFullYear()-1;
  rows=[...Array.from({length:199},(_,i)=>({
    ...parent,id:`older-${i}`,text:`older-${i}`,kind:'thought',createdAt:new Date(previousYear,11,26,15,4)
  })),parent];
  findButton('再読み込み').onclick();
  await tick();
  assert.equal(container.querySelectorAll('time')[0].textContent,`${previousYear}/12/26 15:04`);
  container.querySelectorAll('button').filter(button=>button.textContent==='返信').at(-1).onclick();
  input().value='最新の返信';
  input().oninput();
  pendingPost=deferred();
  findButton('投稿する').onclick();
  pendingPost.resolve({comment:{...reply,text:'最新の返信'},count:201});
  await tick();
  assert.equal(container.querySelectorAll('article').length,200);
  assert.equal(container.querySelectorAll('p').some(node=>node.textContent==='older-0'),false);
  assert.ok(container.querySelectorAll('p').some(node=>node.textContent==='最新の返信'));

  const late=deferred();
  rows=late.promise;
  findButton('再読み込み').onclick();
  input().value='本人の下書き';
  input().oninput();
  window.cbtUser={uid:'two',allowed:true,emailVerified:true};
  listeners['question-comments-auth-reset']();
  late.resolve([parent]);
  await tick();
  assert.equal(container.children.length,0);
  mount(container,'B3-001');
  assert.equal(input().value,'');
  assert.equal(countRequests,4);
}

function verifyVisibilityWiring(){
  const html=read('index.html');
  const render=html.slice(html.indexOf('function renderQuestion('),html.indexOf('function submit(skip)'));
  assert.match(render,/unmount\(el\('quizComments'\)\)/);
  const submit=html.slice(html.indexOf('function submit(skip)'),html.indexOf('function submit(skip)')+6800);
  assert.match(submit,/if\(noback&&!skip\)\{[\s\S]+?return;[\s\S]+?classList.remove\('hidden'\);\s+window.questionComments\?\.mount\(el\('quizComments'\)/);
  assert.match(html,/if\(showResult&&!emptyWrongOnly\)window.questionComments\?\.mount\(el\('mockSubjectComments'\)/);
  assert.match(html,/if\(item.classList.toggle\('open'\)\)window.questionComments\?\.mount/);
  assert.match(read('features/dictionary-practice/dictionary-practice.js'),/unmount\(\$\('dictionaryComments'\)\)/);
  assert.match(read('features/private-mock/private-mock.js'),/if\(finished&&comments\)window.questionComments.mount/);
}

async function verifyGateway(){
  const html=read('index.html');
  const helpers=html.slice(html.indexOf('  const questionCommentIndex='),html.indexOf('  window.cbtCloud = {'));
  const methods=html.slice(html.indexOf('    fetchQuestionCommentCounts:'),html.indexOf('    fetchLeaderboard:'));
  const fetchThread=methods.slice(methods.indexOf('    fetchQuestionComments:'),methods.indexOf('    addQuestionComment:'));
  assert.match(fetchThread,/questionCommentRef\(id\)\.orderBy\('createdAt','desc'\)\.limit\(200\)\.get\(\{source:'server'\}\)/);
  const records=new Map(),reads=[],commits=[];
  const indexPath='questionCommentIndex/all',extraPath='questionCommentIndex/extra';
  const extraId='AZA-1-1',extraThread='questionComments/'+extraId+'/comments';
  let extraReadError=false;
  const threadPath='questionComments/B3-001/comments';
  const snapshot=key=>({id:key.split('/').at(-1),exists:records.has(key),data:()=>records.get(key)});
  const ref=key=>({
    collection:name=>ref(key+'/'+name),
    doc:(id='newComment')=>ref(key+'/'+id),
    key,id:key.split('/').at(-1),
    get:async options=>{reads.push([key,options.source]);if(key===extraPath&&extraReadError)throw Error('network');return snapshot(key);},
    orderBy:(field,direction)=>{
      assert.equal(field,'createdAt');assert.equal(direction,'desc');
      return {limit:number=>{
        assert.equal(number,200);
        return {get:async options=>{
          reads.push([key,options.source]);
          const docs=[...records.keys()].filter(id=>id.startsWith(key+'/')).map(snapshot);
          return {docs:docs.sort((a,b)=>b.data().createdAt-a.data().createdAt).slice(0,number)};
        }};
      }};
    }
  });
  const user={uid:'learner',email:'learner@example.com',emailVerified:true,
    getIdTokenResult:async()=>({claims:{email:'learner@example.com',email_verified:true}})};
  const window={cbtUser:{uid:user.uid,allowed:true,username:' 学習者 '}};
  const db={
    collection:ref,
    runTransaction:async work=>{
      const writes=[];
      const result=await work({
        get:async item=>snapshot(item.key),
        set:(item,value)=>writes.push([item.key,value]),
        delete:item=>writes.push([item.key,undefined])
      });
      for(const [key,value] of writes)value===undefined?records.delete(key):records.set(key,value);
      commits.push(writes.map(([key])=>key));
      return result;
    }
  };
  const navigator={onLine:true};
  const env={window,navigator,db,auth:{currentUser:user},accessEpoch:0,schoolLocked:false,
    schoolRestriction:()=>false,canUseExtraMaterials:()=>window.cbtUser.extraMaterials===true,canManageUsers:()=>false,
    isAllowedEmail:async()=>true,firebase:{firestore:{FieldValue:{serverTimestamp:()=>123}}}};
  vm.runInNewContext(helpers+'window.cbtCloud={'+methods+'};',env);
  const api=window.cbtCloud;
  const {comment,count}=await api.addQuestionComment('B3-001',{kind:'question',text:' 質問 ',replyTo:''});
  assert.equal(count,1);
  assert.equal(comment.username,'学習者');
  assert.equal(records.get(threadPath+'/newComment').text,'質問');
  assert.equal(records.get(threadPath+'/newComment').createdAt,123);
  assert.deepEqual(commits[0],[threadPath+'/newComment',indexPath]);
  assert.equal((await api.fetchQuestionCommentCounts('all'))['B3-001'],1);
  assert.equal((await api.fetchQuestionComments('B3-001'))[0].id,comment.id);
  assert.deepEqual(reads,[[indexPath,'server'],[threadPath,'server']]);
  await assert.rejects(api.addQuestionComment('B3-001',{kind:'thought',text:'返信',replyTo:'missing'}),{code:'reply-unavailable'});
  assert.equal(commits.length,1);
  assert.equal(await api.deleteQuestionComment('B3-001',comment.id),0);
  assert.deepEqual(commits[1],[threadPath+'/newComment',indexPath]);
  for(const counts of [undefined,{'B3-002':7},{'B3-001':0},{'B3-001':-2}]){
    const index=counts&&{counts,lastId:'B3-002'};
    if(index)records.set(indexPath,index);
    else records.delete(indexPath);
    records.set(threadPath+'/orphaned',{uid:user.uid});
    assert.equal(await api.deleteQuestionComment('B3-001','orphaned'),0);
    assert.equal(records.has(threadPath+'/orphaned'),false);
    assert.equal(records.get(indexPath),index);
    assert.deepEqual(commits.at(-1),[threadPath+'/orphaned']);
  }
  for(let i=0;i<201;i++)records.set(threadPath+'/'+i,{createdAt:i});
  const latest=await api.fetchQuestionComments('B3-001');
  assert.equal(latest.length,200);
  assert.deepEqual(Array.from(latest,item=>item.createdAt),Array.from({length:200},(_,i)=>i+1));
  await assert.rejects(api.fetchQuestionComments('AZA-1-1'),{code:'access'});
  records.set(indexPath,{counts:{'B3-001':3},lastId:'B3-001'});
  for(const access of [false,null]){
    window.cbtUser.extraMaterials=access;
    reads.length=0;
    assert.deepEqual({...await api.fetchQuestionCommentCounts('all')},{'B3-001':3});
    assert.deepEqual(reads,[[indexPath,'server']]);
    await assert.rejects(api.fetchQuestionCommentCounts('extra'),{code:'access'});
    assert.deepEqual(reads,[[indexPath,'server']]);
  }
  window.cbtUser.extraMaterials=true;
  const posted=await api.addQuestionComment(extraId,{kind:'question',text:'追加の質問',replyTo:''});
  assert.deepEqual(commits.at(-1),[extraThread+'/newComment',extraPath]);
  assert.equal(posted.count,1);
  reads.length=0;
  assert.deepEqual({...await api.fetchQuestionCommentCounts('all')},{'B3-001':3});
  assert.deepEqual({...await api.fetchQuestionCommentCounts('extra')},{[extraId]:1});
  assert.deepEqual(reads,[[indexPath,'server'],[extraPath,'server']]);
  extraReadError=true;
  await assert.rejects(api.fetchQuestionCommentCounts('extra'),/network/);
  assert.deepEqual({...await api.fetchQuestionCommentCounts('all')},{'B3-001':3});
  assert.equal(await api.deleteQuestionComment(extraId,posted.comment.id),0);
  assert.deepEqual(commits.at(-1),[extraThread+'/newComment',extraPath]);
  user.emailVerified=false;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'email-unverified'});
  user.emailVerified=true;
  env.schoolRestriction=()=>true;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'school'});
  navigator.onLine=false;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'offline'});
}

(async()=>{
  verifyIds();
  verifyVisibilityWiring();
  await verifyUI();
  await verifyGateway();
  console.log('PASS comment DOM and API interactions');
})().catch(error=>{console.error(error);process.exitCode=1;});
