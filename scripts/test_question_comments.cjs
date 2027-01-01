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
  querySelectorAll(tag){return this.children.flatMap(child=>[...((tag.startsWith('.')?child.className===tag.slice(1):child.tag===tag)?[child]:[]),...child.querySelectorAll(tag)]);}
  get parentNode(){return this.parent;}
  getAttribute(key){return this.attributes[key];}
  focus(){this.focused=true;}
}

const html=read('index.html');
const safeAvatarSource=html.slice(html.indexOf('function safeAvatar('),html.indexOf('function fileAsDataUrl('));
const photo='data:image/png;base64,AAAA';
const newPhoto='data:image/webp;base64,BBBB';
const invalidAvatars=['javascript:alert(1)','https://example.com/avatar.png','data:image/svg+xml;base64,AAAA',photo+'A'.repeat(120000)];

async function verifyUI(){
  const roots=[];
  const document={createElement:tag=>new Element(tag),getElementById:()=>null,
    querySelectorAll:selector=>roots.flatMap(root=>root.querySelectorAll(selector))};
  const listeners={},storage=new Map();
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
  const avatarReads=[],avatarResponses=new Map(),profiles=new Map();
  let owner=false;
  let rows,requests=0,countRequests=0,writes=0,pendingPost,deleteArgs,confirmation;
  const payload='<img src=x onerror=alert(1)>';
  const parent={id:'rootComment',uid:'one',username:payload,kind:'question',text:payload+'\n改行',replyTo:'',createdAt:new Date(new Date().getFullYear(),11,26,15,4,59)};
  const window={
    cbtUser:{uid:'one',allowed:true,emailVerified:true},confirm:message=>{confirmation=message;return true;},
    addEventListener:(event,fn)=>{listeners[event]=fn;},
    cbtCloud:{
      fetchCommentProfile(uid,{cachedOnly}){
        if(cachedOnly)return profiles.get(uid)??null;
        avatarReads.push(uid);
        const viewer=window.cbtUser;
        return Promise.resolve(avatarResponses.get(uid)).then(profile=>{
          if(window.cbtUser!==viewer)return;
          profiles.set(uid,profile);
          window.questionComments.updateProfiles(uid);
        });
      },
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
  vm.runInNewContext(safeAvatarSource+read('features/question-comments/question-comments.js'),{window,document,navigator:{onLine:true},sessionStorage,canUseExtraMaterials:()=>false,schoolRestriction:()=>false,canManageUsers:()=>owner});
  const {mount,unmount}=window.questionComments;
  const container=new Element('root'),other=new Element('root');
  roots.push(container,other);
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

  const avatarPending=deferred();
  avatarResponses.set('author',avatarPending.promise);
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
  const listWithForm=container.querySelectorAll('article')[0].parent.parent;
  window.questionComments.renderRows(listWithForm,[parent,{...parent,id:'other',uid:'author',username:'写真',replyTo:parent.id}]);
  const articles=container.querySelectorAll('article');
  assert.equal(articles[1].children[0].children[0].children[0].textContent,'写');
  assert.deepEqual(avatarReads,['author']);
  const publicName='<img onerror=x>';
  avatarPending.resolve({username:publicName,avatar:photo});
  await tick();
  const image=container.querySelectorAll('img')[0];
  assert.equal(image.src,photo);
  assert.equal(articles[1].querySelectorAll('strong')[0].textContent,publicName);
  assert.equal(image.alt,'');
  assert.equal(image.parent.attributes['aria-hidden'],'true');
  assert.equal(container.querySelectorAll('article')[1],articles[1]);
  assert.equal(input(),focused);
  assert.equal(input().focused,true);
  assert.equal(input().value,'  下書き  ');
  image.onerror();
  assert.equal(articles[1].children[0].children[0].children[0].textContent,'<');
  window.cbtUser.username='改名後';
  window.cbtUser.avatar=newPhoto;
  window.questionComments.updateProfiles();
  assert.equal(container.querySelectorAll('img')[0].src,newPhoto);
  assert.ok(container.querySelectorAll('p').some(node=>node.textContent==='改名後さんへ返信'));
  assert.equal(input(),focused);
  window.cbtUser.username='';
  window.cbtUser.avatar='';
  window.questionComments.updateProfiles();
  assert.equal(articles[0].children[0].children[0].children[0].textContent,'<');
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
  assert.equal(findButton('削除'),undefined,'authors cannot delete their own posts');
  owner=true;
  rows=[parent,{...reply,uid:'classmate'}];
  findButton('再読み込み').onclick();
  await tick();
  assert.equal(container.querySelectorAll('button').filter(button=>button.textContent==='削除').length,2);
  findButton('削除').onclick();
  await tick();
  assert.deepEqual(deleteArgs,['B3-001',parent.id]);
  assert.equal(confirmation,`このコメントを削除しますか？\n\n${parent.username}さん\n「<img src=x onerror=alert(1)> 改…」`);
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
  assert.equal(countRequests,5);
  const list=new Element('root');
  roots.push(list);
  const renderRows=window.questionComments.renderRows;
  const invalidRows=invalidAvatars.map((value,i)=>{
    avatarResponses.set('invalid'+i,{username:'頭文字',avatar:value});
    return {...parent,id:'invalid'+i,uid:'invalid'+i,username:'頭文字'};
  });
  renderRows(list,invalidRows);
  await tick();
  assert.equal(list.querySelectorAll('img').length,0);
  assert.equal(list.querySelectorAll('span').filter(node=>node.textContent==='頭').length,invalidRows.length);
  const failed=deferred();
  avatarResponses.set('fail',failed.promise);
  const failures=new Set(), failRow={...parent,uid:'fail'};
  renderRows(list,[failRow],{failedProfiles:failures});
  avatarResponses.set('fail',{username:'再取得',avatar:photo});
  // Use a rejected result without leaving an unhandled promise.
  failed.resolve(Promise.reject(Error('network')));
  await tick();
  assert.equal(list.querySelectorAll('img').length,0);
  renderRows(list,[failRow],{failedProfiles:failures});
  await tick();
  assert.equal(avatarReads.filter(uid=>uid==='fail').length,1);
  renderRows(list,[failRow],{failedProfiles:new Set()});
  await tick();
  assert.equal(avatarReads.filter(uid=>uid==='fail').length,2);
  assert.equal(list.querySelectorAll('img')[0].src,photo);

  const lateAvatar=deferred();
  avatarResponses.set('late',lateAvatar.promise);
  renderRows(list,[{...parent,uid:'late'}]);
  window.cbtUser={uid:'three',allowed:true,emailVerified:true};
  listeners['question-comments-auth-reset']();
  lateAvatar.resolve({username:'遅延',avatar:photo});
  await tick();
  assert.equal(list.querySelectorAll('img').length,0);

}

function verifyVisibilityWiring(){
  const html=read('index.html');
  const render=html.slice(html.indexOf('function renderQuestion('),html.indexOf('function submit(skip)'));
  assert.match(render,/unmount\(el\('quizComments'\)\)/);
  const submit=html.slice(html.indexOf('function submit(skip)'),html.indexOf('function submit(skip)')+6800);
  assert.match(submit,/if\(noback&&!skip\)\{[\s\S]+?return;[\s\S]+?classList.remove\('hidden'\);\s+window\.questionAccuracy\?\.mount\(el\('quizQuestionAccuracy'\),q\.uid\);\s+window\.questionComments\?\.mount\(el\('quizComments'\)/);
  assert.equal([...html.matchAll(/commentProfiles=new Map\(\);\s*if\(window.questionComments\)window.dispatchEvent/g)].length,2);
  assert.match(html,/if\(showResult&&!emptyWrongOnly\)\{\s*const uid=`AZA-\$\{q\.block\}-\$\{q\.no\}`;\s*window\.questionAccuracy\?\.mount\(el\('mockSubjectQuestionAccuracy'\),uid\);\s*window\.questionComments\?\.mount\(el\('mockSubjectComments'\),uid/);
  assert.match(html,/if\(item\.classList\.toggle\('open'\)\)\{\s*window\.questionAccuracy\?\.mount\(accuracy,r\.uid\);\s*window\.questionComments\?\.mount\(comments,r\.uid/);
  assert.match(read('features/dictionary-practice/dictionary-practice.js'),/unmount\(\$\('dictionaryComments'\)\)/);
  assert.match(read('features/private-mock/private-mock.js'),/if\(finished&&comments\)window.questionComments.mount/);
}

async function verifyGateway(){
  const html=read('index.html');
  const helpers=html.slice(html.indexOf('  const questionCommentIndex='),html.indexOf('  window.cbtCloud = {'));
  const methods=html.slice(html.indexOf('    fetchCommentProfile:'),html.indexOf('    subscribe:'));
  const fetchThread=methods.slice(methods.indexOf('    fetchQuestionComments:'),methods.indexOf('    addQuestionComment:'));
  assert.match(fetchThread,/questionCommentRef\(id\)\.orderBy\('createdAt','desc'\)\.limit\(200\)\.get\(\{source:'server'\}\)/);
  const records=new Map(),reads=[],commits=[];
  const indexPath='questionCommentIndex/all',extraPath='questionCommentIndex/extra';
  const extraId='AZA-1-1',extraThread='questionComments/'+extraId+'/comments';
  let extraReadError=false,avatarRead;
  const threadPath='questionComments/B3-001/comments';
  const snapshot=key=>({id:key.split('/').at(-1),exists:records.has(key),data:()=>records.get(key)});
  const ref=key=>({
    collection:name=>ref(key+'/'+name),
    doc:(id='newComment')=>ref(key+'/'+id),
    key,id:key.split('/').at(-1),
    get:async options=>{reads.push([key,options.source]);if(key===extraPath&&extraReadError)throw Error('network');if(key.startsWith('leaderboard/')&&avatarRead)return avatarRead(key);return snapshot(key);},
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
  const window={cbtUser:{uid:user.uid,allowed:true,username:' 学習者 '},addEventListener(){}};
  const db={
    collection:name=>name==='leaderboard'?{...ref(name),get:async options=>{
      reads.push([name,options.source]);
      return {forEach:fn=>[...records.keys()].filter(key=>key.startsWith('leaderboard/')).forEach(key=>fn(snapshot(key)))};
    }}:ref(name),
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
  let owner=false,now=0;
  const navigator={onLine:true};
  const root=new Element('root');
  const document={createElement:tag=>new Element(tag),getElementById:()=>null,querySelectorAll:selector=>root.querySelectorAll(selector)};
  const env={window,navigator,document,Date:class extends Date{static now(){return now;}},db,auth:{currentUser:user},accessEpoch:0,schoolLocked:false,leaderboardUsersCache:null,
    canViewLeaderboard:()=>true,leaderboardPublicSummary:data=>env.leaderboardProfile(data),
    schoolRestriction:()=>false,canUseExtraMaterials:()=>window.cbtUser.extraMaterials===true,canManageUsers:current=>owner&&current===user,
    isAllowedEmail:async()=>true,firebase:{firestore:{FieldValue:{serverTimestamp:()=>123}}}};
  const profileSource=html.slice(html.indexOf('function leaderboardProfile('),html.indexOf('function leaderboardPublicSummary('));
  vm.runInNewContext(safeAvatarSource+profileSource+helpers+'window.cbtCloud={'+methods+'};'+read('features/question-comments/question-comments.js'),env);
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
  const readCount=reads.length;
  const originalTransaction=db.runTransaction;
  db.runTransaction=()=>assert.fail('Non-owner deletion must not start a transaction');
  await assert.rejects(api.deleteQuestionComment('B3-001',comment.id),{code:'access'});
  assert.equal(reads.length,readCount);
  assert.equal(records.has(threadPath+'/newComment'),true);
  db.runTransaction=originalTransaction;
  owner=true;
  assert.equal(await api.deleteQuestionComment('B3-001',comment.id),0);
  assert.deepEqual(commits[1],[threadPath+'/newComment',indexPath]);
  for(const counts of [undefined,{'B3-002':7},{'B3-001':0},{'B3-001':-2}]){
    const index=counts&&{counts,lastId:'B3-002'};
    if(index)records.set(indexPath,index);
    else records.delete(indexPath);
    records.set(threadPath+'/orphaned',{uid:'classmate'});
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
  reads.length=0;
  window.cbtUser.avatar=photo;
  assert.equal((await api.fetchCommentProfile(user.uid)).avatar,photo);
  assert.deepEqual(reads,[]);
  records.set('leaderboard/author',{username:'改名後',avatar:photo});
  const first=api.fetchCommentProfile('author');
  const second=api.fetchCommentProfile('author');
  assert.equal(first,second);
  assert.deepEqual({...await first},{username:'改名後',avatar:photo});
  const row={id:'old',kind:'thought',uid:'author',username:'投稿時の名前',text:'過去コメント'};
  window.cbtUser.emailVerified=true;
  window.questionComments.renderRows(root,[row,{...row,id:'missing',uid:'missing',username:'保存名'}]);
  await new Promise(resolve=>setImmediate(resolve));
  const [name,missing]=root.querySelectorAll('.qc-author');
  assert.equal(name.textContent,'改名後');
  assert.equal(missing.textContent,'保存名');
  assert.equal(root.querySelectorAll('img')[0].src,photo);
  assert.deepEqual(reads,[['leaderboard/author','server'],['leaderboard/missing','server']]);

  now+=600000;
  avatarRead=async()=>{throw Error('network');};
  const expired=api.fetchCommentProfile('author');
  assert.equal(api.fetchCommentProfile('author',{cachedOnly:true}).avatar,photo);
  await assert.rejects(expired,/network/);
  assert.equal(api.fetchCommentProfile('author',{cachedOnly:true}).avatar,photo);
  assert.equal(name.textContent,'改名後');
  avatarRead=null;
  records.set('leaderboard/author',{username:'期限後',avatar:newPhoto});
  await api.fetchCommentProfile('author');
  assert.equal(name.textContent,'期限後');
  records.set('leaderboard/author',{username:'ランキング更新',avatar:photo});
  await api.fetchLeaderboard();
  assert.equal(root.querySelectorAll('.qc-author')[0],name);
  assert.equal(name.textContent,'ランキング更新');
  assert.equal(root.querySelectorAll('img')[0].src,photo);
  assert.equal(await api.fetchCommentProfile('missing'),null);
  records.set('leaderboard/author',{username:'強制更新',avatar:newPhoto});
  await api.fetchCommentProfile('author',{force:true});
  assert.equal(name.textContent,'強制更新');

  records.set('leaderboard/no-photo',{});
  records.set('leaderboard/invalid',{avatar:invalidAvatars[0]});
  for(const uid of ['no-photo','invalid']){
    reads.length=0;
    assert.deepEqual({...await api.fetchCommentProfile(uid)},{username:'名無し',avatar:''});
    assert.equal((await api.fetchCommentProfile(uid)).avatar,'');
    assert.deepEqual(reads,[['leaderboard/'+uid,'server']]);
  }
  avatarRead=async()=>{throw Error('network');};
  reads.length=0;
  await assert.rejects(api.fetchCommentProfile('retry'),/network/);
  assert.equal(api.fetchCommentProfile('retry',{cachedOnly:true}),null);
  avatarRead=null;
  records.set('leaderboard/retry',{avatar:photo});
  assert.equal((await api.fetchCommentProfile('retry')).avatar,photo);
  assert.deepEqual(reads,[['leaderboard/retry','server'],['leaderboard/retry','server']]);

  records.set('leaderboard/removed',{avatar:photo});
  assert.equal((await api.fetchCommentProfile('removed')).avatar,photo);
  let finishOldGet, startedOldGet;
  const oldStarted=new Promise(resolve=>{startedOldGet=resolve;});
  avatarRead=()=>new Promise(resolve=>{finishOldGet=resolve;startedOldGet();});
  const oldAvatar=api.fetchCommentProfile('removed-during-get');
  await oldStarted;
  records.delete('leaderboard/removed');
  await api.fetchLeaderboard();
  finishOldGet({data:()=>({avatar:photo})});
  assert.equal(await oldAvatar,null,'a removed member’s in-flight result is discarded');
  avatarRead=null;
  assert.equal(await api.fetchCommentProfile('removed'),null);
  assert.equal(await api.fetchCommentProfile('removed-during-get'),null);

  let finishGet, startedGet;
  const started=new Promise(resolve=>{startedGet=resolve;});
  avatarRead=()=>new Promise(resolve=>{finishGet=resolve;startedGet();});
  const late=api.fetchCommentProfile('late');
  await started;
  env.accessEpoch++;
  env.auth.currentUser={...user,uid:'different'};
  window.cbtUser={uid:'different',allowed:true};
  vm.runInContext('commentProfiles=new Map();',env);
  records.set('leaderboard/late',{avatar:newPhoto});
  finishGet();
  await assert.rejects(late,{code:'access'});
  avatarRead=null;
  reads.length=0;
  assert.equal((await api.fetchCommentProfile('late')).avatar,newPhoto);
  assert.equal((await api.fetchCommentProfile('author')).avatar,newPhoto);
  assert.deepEqual(reads,[['leaderboard/late','server'],['leaderboard/author','server']]);
  env.auth.currentUser=user;
  window.cbtUser={uid:user.uid,allowed:true};
  user.emailVerified=false;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'email-unverified'});
  await assert.rejects(api.fetchCommentProfile('author'),{code:'email-unverified'});
  user.emailVerified=true;
  env.schoolRestriction=()=>true;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'school'});
  await assert.rejects(api.fetchCommentProfile('author'),{code:'school'});
  navigator.onLine=false;
  await assert.rejects(api.fetchQuestionComments('B3-001'),{code:'offline'});
}

async function verifyProfileSync(){
  const slice=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to));
  const user={uid:'learner',email:'learner@example.test',emailVerified:true,username:'古い端末',avatar:photo};
  const window={cbtUser:user,cbtAppReady:true,cbtMergePayloads:(_remote,local)=>local};
  let record,listener,lastBody,tokenVerified=true,writeProfile=async data=>{record={...record,...data};};
  let nextName='自分で改名',canPublish=false,progressReads=0,rankingRenders=0;
  const displayUpdates=[],merged=[],toasts=[],warnings=[];
  window.questionComments={updateProfiles:()=>displayUpdates.push([user.username,user.avatar])};
  window.cbtMergeCloud=data=>merged.push(data);
  const ref={
    set:data=>writeProfile(data),
    onSnapshot(fn,onError){
      assert.equal(arguments.length,2);
      assert.equal(typeof fn,'function');
      assert.equal(typeof onError,'function');
      listener=fn;
      return ()=>{};
    }
  };
  const db={
    collection:()=>({doc:()=>ref}),
    runTransaction:work=>work({
      get:async()=>({exists:!!record,data:()=>record}),
      set(_ref,body,options){assert.ok(options.mergeFields);lastBody=body;record={...record,...body};}
    })
  };
  const env={window,db,auth:{currentUser:{uid:user.uid,getIdTokenResult:async()=>({claims:{email_verified:tokenVerified}})}},askUsername:async()=>nextName,canViewLeaderboard:()=>canPublish,
    toast:message=>toasts.push(message),console:{warn:(...args)=>warnings.push(args)},
    renderLeaderboard:()=>{rankingRenders++;},
    transactionCloudProgress:async()=>({}),encodeCloudProgressV2:root=>({root,chunks:[]}),
    readCloudProgress:(_ref,snapshot)=>{progressReads++;return snapshot.progress??snapshot.data();},
    firebase:{firestore:{FieldValue:{serverTimestamp:()=>1,delete:()=>null}}}};
  const save=slice('    save: async function(payload)','    // cache ではなく');
  const subscribe=slice('    subscribe: function(onData','  let stopCloudSubscription=');
  vm.runInNewContext(safeAvatarSource+'let leaderboardUsersCache=null;'+
    slice('  window.cbtRename =','  function progressChunkRef')+
    'window.cbtCloud={'+save+subscribe+
    slice('  let stopCloudSubscription=','  let stopSchoolSubscription='),env);

  await window.cbtCloud.save({});
  assert.equal(record.username,'古い端末');
  assert.equal(record.avatar,photo);
  assert.equal(lastBody.email,user.email);
  assert.equal(record.email,user.email);
  record={username:'別端末で改名',avatar:newPhoto};
  await window.cbtCloud.save({username:'payloadの古い名前',avatar:photo});
  assert.equal(record.username,'別端末で改名');
  assert.equal(record.avatar,newPhoto);
  tokenVerified=false;
  record={...record,email:'saved@example.test'};
  await window.cbtCloud.save({email:user.email});
  assert.ok(!Object.hasOwn(lastBody,'email'));
  assert.equal(record.email,'saved@example.test');
  record=undefined;
  await window.cbtCloud.save({});
  assert.ok(!Object.hasOwn(lastBody,'email'));
  assert.ok(!Object.hasOwn(record,'email'));
  tokenVerified=true;
  for(const username of [undefined,'','  	　']){
    record={avatar:'',...(username===undefined?{}:{username})};
    await window.cbtCloud.save({});
    assert.equal(record.username,'古い端末');
    assert.equal(record.avatar,'','an existing empty avatar is preserved');
  }

  env.startCloudSubscription();
  const server={fromCache:false,hasPendingWrites:false};
  const snapshot=(data,metadata=server)=>({exists:true,data:()=>data,metadata});
  await listener(snapshot({username:'キャッシュ',avatar:newPhoto},{...server,fromCache:true}));
  await listener(snapshot({username:'ローカル書込',avatar:newPhoto},{...server,hasPendingWrites:true}));
  assert.deepEqual(displayUpdates,[]);
  assert.equal(progressReads,0);
  await listener(snapshot({username:'別端末',avatar:newPhoto}));
  assert.deepEqual(displayUpdates.at(-1),['別端末',newPhoto]);
  assert.equal(progressReads,1);
  await listener(snapshot({username:' ',avatar:''}));
  assert.deepEqual(displayUpdates.at(-1),['別端末','']);
  await window.cbtRename();
  assert.deepEqual(displayUpdates.at(-1),[nextName,'']);
  assert.equal(record.username,nextName);
  await window.cbtSetAvatar(photo);
  assert.deepEqual(displayUpdates.at(-1),[nextName,photo]);
  assert.equal(record.avatar,photo);

  nextName='保存失敗';
  canPublish=true;
  let publications=0;
  window.cbtCloud.publishLeaderboard=async()=>{publications++;throw {code:'unavailable'};};
  writeProfile=async()=>{throw Error('write failed');};
  await window.cbtRename();
  assert.deepEqual(displayUpdates.slice(-2),[['保存失敗',photo],['自分で改名',photo]]);
  assert.equal(user.username,'自分で改名');
  assert.equal(toasts.at(-1),'名前を変更できませんでした…');
  assert.equal(publications,0);

  writeProfile=async()=>{
    await listener(snapshot({username:'別端末から更新',avatar:photo}));
    throw Error('write failed');
  };
  await window.cbtRename();
  assert.equal(user.username,'別端末から更新');
  assert.deepEqual(displayUpdates.at(-1),['別端末から更新',photo]);
  assert.equal(toasts.at(-1),'名前を変更できませんでした…');
  assert.equal(publications,0);

  nextName='保存成功';
  writeProfile=async data=>{record={...record,...data};};
  await window.cbtRename();
  assert.equal(record.username,nextName);
  assert.equal(user.username,nextName);
  assert.equal(toasts.at(-1),'名前を変更しました');
  assert.deepEqual(warnings,[['leaderboard username publish error','unavailable']]);
  assert.equal(publications,1);
  assert.equal(rankingRenders,4);

  let finish;
  const late=listener({...snapshot({username:nextName,avatar:photo}),
    progress:new Promise(resolve=>{finish=resolve;})});
  const before=merged.length,updates=displayUpdates.length;
  window.cbtUser={uid:'other',username:'次の利用者'};
  await listener(snapshot({username:'遅い応答',avatar:newPhoto}));
  finish({books:{}});
  await late;
  assert.equal(window.cbtUser.username,'次の利用者');
  assert.equal(merged.length,before);
  assert.equal(displayUpdates.length,updates);
}

(async()=>{
  verifyIds();
  verifyVisibilityWiring();
  await verifyUI();
  await verifyGateway();
  await verifyProfileSync();
  console.log('PASS comment DOM and API interactions');
})().catch(error=>{console.error(error);process.exitCode=1;});
