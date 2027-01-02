const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const tick=()=>new Promise(done=>setImmediate(done));
async function settleBatch(){for(let i=0;i<7;i++)await tick();}
const deferred=()=>{
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
};
const prefix='togo_open_questions_v1_';
const payload='<img src=x onerror=alert(1)>';
const question=(id,overrides={})=>({
  id,uid:'learner',username:payload,kind:'question',replyTo:'',
  text:payload+'🦷'.repeat(90),createdAt:new Date(2026,11,26,10),...overrides
});

class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.value='';}
  set innerHTML(value){assert.fail(`Unsafe HTML: ${value}`);}
  append(...children){for(const child of children){child.parent=this;this.children.push(child);}}
  replaceChildren(...children){for(const child of this.children)child.parent=null;this.children=[];this.append(...children);}
  insertBefore(child,before){
    if(child.parent)child.remove();
    const index=before?this.children.indexOf(before):this.children.length;
    this.children.splice(index,0,child);
    child.parent=this;
  }
  remove(){this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;}
  get parentElement(){return this.parent??null;}
  get isConnected(){return this.tag==='root'||!!this.parent?.isConnected;}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(){}
  querySelectorAll(tag){return this.children.flatMap(child=>[...((tag.startsWith('.')?child.className===tag.slice(1):child.tag===tag)?[child]:[]),...child.querySelectorAll(tag)]);}
  focus(){this.focused=true;this.document&&(this.document.activeElement=this);}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
}
function fixture({bookComments=false}={}){
  const host=new Element('root'),listeners=new Map(),storage=new Map(),drafts=new Map();
  const requests=[],solved=[],indexReads=[],indexScopes=[];
  const navigator={onLine:true};
  const document={createElement(tag){
    const element=new Element(tag);
    element.document=document;
    return element;
  },getElementById:()=>gate,querySelectorAll:selector=>host.querySelectorAll(selector)};
  const gate={hidden:true};
  const config={counts:{},rows:{},school:false};
  let now=Date.now(),inFlight=0,peak=0,nextId=0;
  const window={
    cbtUser:{uid:'learner',allowed:true,emailVerified:true,extraMaterials:false},
    addEventListener(event,listener){
      if(!listeners.has(event))listeners.set(event,[]);
      listeners.get(event).push(listener);
    },
    confirm:()=>true,
    cbtCloud:{
      async fetchQuestionCommentCounts(scope){
        indexScopes.push(scope);
        if(scope==='all')indexReads.push(window.cbtUser.uid);
        if(config.indexError||(scope==='extra'&&config.extraError))throw Error('index unavailable');
        const pending=scope==='extra'?config.extraPending:config.allPending;
        if(pending)await pending;
        return Object.fromEntries(Object.entries(config.counts).filter(([id])=>
          /^[A-E][0-9](?:-[0-9]+)+$/.test(id)===(scope==='all')));
      },
      async fetchQuestionComments(id){
        requests.push(id);
        peak=Math.max(peak,++inFlight);
        try{
          await tick();
          const rows=config.rows[id];
          if(rows instanceof Error)throw rows;
          const snapshot=await (rows||[question(id)]);
          return snapshot.slice(-200);
        }finally{inFlight--;}
      },
      async addQuestionComment(id,data){
        const comment=question('sent-'+(++nextId),data);
        config.rows[id]=[...config.rows[id],comment];
        return {comment,count:++config.counts[id]};
      },
      async deleteQuestionComment(id,commentId){
        config.rows[id]=config.rows[id].filter(row=>row.id!==commentId);
        return --config.counts[id];
      }
    }
  };
  function webStorage(map){
    return {get length(){return map.size;},key:index=>[...map.keys()][index]??null,
      getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
  }
  const context={
    window,navigator,document,safeAvatar:value=>value||'',
    localStorage:webStorage(storage),sessionStorage:webStorage(drafts),
    Date:class extends Date{static now(){return now;}},
    canUseExtraMaterials:()=>window.cbtUser?.extraMaterials===true,
    schoolRestriction:()=>config.school,
    canManageUsers:()=>config.owner===true
  };
  for(const file of ['question-comments','open-questions',...(bookComments?['book-comments']:[])])vm.runInNewContext(read(`features/question-comments/${file}.js`),context);
  const home=window.openQuestions;
  const draw=()=>home.render(host,id=>({label:id,book:'book1'}),(...args)=>solved.push(args));
  const cache=(uid='learner')=>JSON.parse(storage.get(prefix+uid)||'{}');
  const find=(label,root=host)=>root.querySelectorAll('button').find(element=>element.textContent===label);
  const toggle=()=>host.querySelectorAll('button')[0];
  const switchUser=user=>{
    window.cbtUser=user;
    for(const listener of listeners.get('question-comments-auth-reset'))listener();
  };
  return {window,home,host,document,gate,requests,draw,cache,config,navigator,indexReads,indexScopes,find,toggle,switchUser,drafts,solved,storage,
    expire:()=>{now+=10*60*1000+1;},advance:ms=>{now+=ms;},peak:()=>peak};
}

async function verifyCache(){
  const app=fixture();
  const {home,config,requests,draw,cache}=app;
  const ids=Array.from({length:23},(_,i)=>`B3-${i+1}`);
  config.counts=Object.fromEntries([...ids.map(id=>[id,1]),['ANS1-A1-2',1],['AZB1-002',1]]);
  draw();
  await settleBatch();
  assert.equal(requests.length,20);
  assert.equal(app.peak(),4);
  assert.equal(app.indexReads.length,1);
  draw();
  await settleBatch();
  assert.equal(requests.length,20,'home re-render has the same budget');
  assert.ok(app.toggle().children[0].textContent.includes('20件'));
  assert.equal(app.toggle().attributes['aria-expanded'],'false');
  assert.equal(cache()[ids[0]].open[0].uid,'learner');
  assert.equal(Array.from(cache()[ids[0]].open[0].text).length,80);
  app.find('さらに確認する').onclick();
  await settleBatch();
  assert.deepEqual(requests,ids);
  assert.equal(app.indexReads.length,1,'continuation shares the count cache');
  assert.equal(app.find('さらに確認する').hidden,true);
  assert.ok(app.toggle().children[0].textContent.includes('23件'));
  app.toggle().onclick();
  assert.equal(app.host.querySelectorAll('article').length,10);
  const row=app.host.querySelectorAll('article')[0];
  assert.ok(row.querySelectorAll('p').some(node=>node.textContent.startsWith(payload)),
    'own questions are visible without an answer record');
  const answer=app.find('答える',row);
  assert.ok(!answer.disabled);
  answer.onclick();
  await settleBatch();
  const input=row.querySelectorAll('textarea')[0];
  assert.equal(row.querySelectorAll('select')[0].value,'thought','home reply defaults to thought');
  input.value='入力中';
  input.oninput();
  input.focus();
  const more=app.find('もっと見る');
  const event={preventDefault(){this.prevented=true;}};
  more.onpointerdown(event);
  assert.equal(event.prevented,true,'the pointer does not steal focus from the reply form');
  more.onclick();
  assert.equal(app.host.querySelectorAll('article').filter(item=>item.className==='qc-thread').length,20);
  assert.equal(row.querySelectorAll('textarea')[0],input);
  assert.ok(input.isConnected);
  assert.equal(input.value,'入力中');
  assert.equal(app.document.activeElement,input);
  assert.equal(requests.length,23,'opening the reply reuses the previously read thread');

  home.leave();
  app.expire();
  draw();
  await settleBatch();
  assert.equal(requests.length,23,'unchanged counts within 24 hours are reused');
  const [changed,zero,removed,failed]=ids;
  config.counts[changed]=2;
  config.rows[changed]=[question('parent'),question('reply',{replyTo:'parent'})];
  config.counts[zero]=0;
  delete config.counts[removed];
  config.counts[failed]=2;
  config.rows[failed]=Error('transient');
  const old=cache()[failed];
  home.leave();
  app.expire();
  draw();
  await settleBatch();
  assert.deepEqual(requests.slice(23),[changed,failed]);
  assert.deepEqual(cache()[changed].open,[]);
  assert.equal(cache()[zero],undefined);
  assert.equal(cache()[removed],undefined);
  assert.deepEqual(cache()[failed],old);
  assert.equal(cache()['ANS1-A1-2'],undefined);

  app.window.cbtUser.extraMaterials=true;
  home.updateAccess();
  await settleBatch();
  assert.ok(cache()['ANS1-A1-2']);
  assert.ok(cache()['AZB1-002']);
  app.window.cbtUser.extraMaterials=false;
  home.updateAccess();
  assert.equal(cache()['ANS1-A1-2'],undefined);
  assert.equal(cache()['AZB1-002'],undefined);
  assert.ok(!app.host.querySelectorAll('strong').some(node=>node.textContent==='ANS1-A1-2'));

  app.advance(24*60*60*1000);
  config.rows[failed]=[question('recovered')];
  home.leave();
  draw();
  await settleBatch();
  assert.ok(requests.slice(27).includes(failed),'stale checks expire and failures can be retried');
}

async function verifySplitIndex(){
  const app=fixture();
  const {window,config,draw,home,host,indexScopes,requests}=app;
  const standard='B3-001',extra='AZA-1-1';
  const panel=new Element('root');
  const countLabel=()=>panel.querySelectorAll('button')[0]?.children[0].textContent;
  const heading=()=>app.toggle().children[0].textContent;
  config.counts={[standard]:1,[extra]:1};
  let finishAll;
  config.allPending=new Promise(resolve=>{finishAll=resolve;});
  window.cbtUser.extraMaterials=null;
  draw();
  window.questionComments.mount(panel,standard);
  assert.deepEqual(indexScopes,['all']);
  window.cbtUser.extraMaterials=false;
  home.updateAccess();
  finishAll();
  await settleBatch();
  assert.deepEqual(indexScopes,['all']);
  assert.deepEqual(requests,[standard]);
  assert.match(heading(),/1件/);
  assert.match(countLabel(),/1件/);
  app.toggle().onclick();
  assert.ok(!host.querySelectorAll('strong').some(node=>node.textContent===extra));

  function setAccess(allowed){
    window.cbtUser.extraMaterials=allowed;
    window.questionComments.updateAccess();
    home.updateAccess();
  }
  config.extraError=true;
  setAccess(true);
  await settleBatch();
  assert.deepEqual(indexScopes,['all','extra']);
  assert.match(heading(),/1件/);
  assert.match(countLabel(),/1件/);
  assert.deepEqual(requests,[standard]);
  setAccess(false);
  config.extraError=false;
  let finishExtra;
  config.extraPending=new Promise(resolve=>{finishExtra=resolve;});
  setAccess(true);
  setAccess(false);
  finishExtra();
  await settleBatch();
  assert.match(heading(),/1件/);
  assert.deepEqual(requests,[standard]);

  setAccess(true);
  await settleBatch();
  assert.deepEqual(indexScopes,['all','extra','extra','extra']);
  assert.match(heading(),/2件/);
  const extraPanel=new Element('root');
  window.questionComments.mount(extraPanel,extra,{open:true});
  await settleBatch();
  assert.match(extraPanel.querySelectorAll('button')[0].children[0].textContent,/1件/);
  assert.equal(extraPanel.querySelectorAll('article').length,1);
  setAccess(false);
  assert.equal(extraPanel.children.length,0);
  assert.match(heading(),/1件/);
  assert.deepEqual({...(await window.questionComments.fetchCounts()).counts},{[standard]:1});
}

async function verifyExtraIndexFailureKeepsQuestions(){
  const app=fixture();
  const {window,config,draw,home,cache}=app;
  const standard='B3-001',extra='AZA-1-1';
  const standardPanel=new Element('root'),extraPanel=new Element('root');
  const label=panel=>panel.querySelectorAll('button')[0].children[0].textContent;
  window.cbtUser.extraMaterials=true;
  config.counts={[standard]:1,[extra]:1};
  draw();
  window.questionComments.mount(standardPanel,standard);
  window.questionComments.mount(extraPanel,extra);
  await settleBatch();
  const saved=cache()[extra];
  assert.equal(saved.count,1);
  assert.match(label(extraPanel),/1件/);

  home.leave();
  app.expire();
  config.extraError=true;
  config.counts[standard]=2;
  config.rows[standard]=[question('first'),question('second')];
  draw();
  await settleBatch();
  assert.deepEqual(cache()[extra],saved);
  assert.deepEqual(cache()[standard].open.map(item=>item.id),['first','second']);
  assert.match(label(standardPanel),/2件/);
  assert.doesNotMatch(label(extraPanel),/件/);

  home.leave();
  app.expire();
  config.extraError=false;
  delete config.counts[extra];
  draw();
  await settleBatch();
  assert.equal(cache()[extra],undefined);
  assert.match(label(extraPanel),/0件/);
}

async function verifyUnconfirmedExtraAccess(){
  const app=fixture();
  const {window,config,draw,cache,host,requests}=app;
  const extra='ANS1-A1-1';
  config.counts[extra]=1;
  window.cbtUser.extraMaterials=true;
  draw();
  await settleBatch();
  const saved=cache()[extra];
  assert.ok(saved);
  app.switchUser({...window.cbtUser,extraMaterials:null});
  // An absent count while permission is unconfirmed must not prune extra material.
  delete config.counts[extra];
  draw();
  await settleBatch();
  assert.equal(host.hidden,true);
  assert.deepEqual(cache()[extra],saved);
  config.counts[extra]=1;
  app.expire();
  window.cbtUser.extraMaterials=true;
  app.home.updateAccess();
  await settleBatch();
  assert.equal(host.hidden,false);
  assert.deepEqual(cache()[extra],saved);
  assert.deepEqual(requests,[extra],'approval reuses the fresh cache');
  window.cbtUser.extraMaterials=null;
  app.home.updateAccess();
  assert.equal(host.hidden,true);
  assert.deepEqual(cache()[extra],saved,'an unconfirmed read error retains the cache');
  window.cbtUser.extraMaterials=false;
  app.home.updateAccess();
  assert.equal(cache()[extra],undefined,'only confirmed denial prunes the extra cache');
}

async function verifyAccessAndDelayedResponse(){
  const app=fixture();
  const {home,config,requests,draw,cache,host}=app;
  const id='A1-1',late='B3-6',extra='DICT2-A001';
  config.counts={[id]:1};
  draw();
  await settleBatch();
  assert.ok(cache()[id]);

  app.navigator.onLine=false;
  home.leave();
  app.expire();
  draw();
  assert.equal(host.hidden,false);
  assert.equal(requests.length,1);
  app.navigator.onLine=true;
  app.window.cbtUser.emailVerified=false;
  draw();
  app.window.cbtUser.emailVerified=true;
  config.school=true;
  draw();
  config.school=false;
  app.window.cbtUser.allowed=false;
  draw();
  assert.equal(app.indexReads.length,1);
  app.window.cbtUser.allowed=true;
  config.indexError={code:'permission-denied'};
  draw();
  await settleBatch();
  assert.ok(cache()[id]);
  assert.equal(host.hidden,false);
  delete config.indexError;

  app.expire();
  const pending=deferred(),privatePending=deferred();
  config.counts={[id]:1,[late]:1,[extra]:1};
  config.rows[late]=pending.promise;
  config.rows[extra]=privatePending.promise;
  app.window.cbtUser.extraMaterials=true;
  home.updateAccess();
  await settleBatch();
  assert.ok(requests.includes(late)&&requests.includes(extra));
  app.window.cbtUser.extraMaterials=false;
  home.updateAccess();
  privatePending.resolve([question('restricted')]);
  app.switchUser({uid:'other',allowed:true,emailVerified:true});
  app.navigator.onLine=false;
  draw();
  assert.equal(host.hidden,true);
  pending.resolve([question('late')]);
  await settleBatch();
  assert.equal(cache()[extra],undefined);
  assert.equal(cache()[late],undefined);
  assert.deepEqual(cache('other'),{});
  assert.deepEqual(cache(),{},'signing into another account discards the original account cache');
  app.switchUser(null);
  assert.equal(host.children.length,0);
}

async function verifyCommentsAndReplies(){
  const app=fixture();
  const {home,config,requests,draw,cache,host,window,find}=app;
  const id='B3-1',other='B3-2';
  const parent=question('parent',{uid:'classmate'});
  const olderQuestion=question('older',{createdAt:new Date(2026,11,25)});
  let profile=null,profileReads=0;
  window.cbtCloud.fetchCommentProfile=(uid,{cachedOnly})=>{
    assert.equal(uid,parent.uid);
    if(!cachedOnly)profileReads++;
    return profile;
  };
  config.rows[id]=[parent];
  config.rows[other]=[olderQuestion];
  config.counts={[id]:1,[other]:1};
  const thought=question('thought',{kind:'thought'});
  const reply=question('reply',{replyTo:parent.id});
  const topLevel=window.questionComments.openQuestions;
  assert.deepEqual(Array.from(topLevel([parent,thought,reply,olderQuestion]),row=>row.id),['older']);
  draw();
  await settleBatch();
  assert.equal(profileReads,0);
  app.toggle().onclick();
  assert.equal(profileReads,1);
  const [row,older]=host.querySelectorAll('article');
  assert.ok(row.querySelectorAll('p').some(node=>node.textContent.startsWith(payload)));
  assert.ok(older.querySelectorAll('p').some(node=>node.textContent.startsWith(payload)));
  assert.ok(row.querySelectorAll('strong').some(node=>node.textContent===payload));
  assert.ok(older.querySelectorAll('span').some(node=>node.textContent==='自分の質問'));
  find('問題を解く',row).onclick();
  assert.deepEqual(app.solved,[[id,'book1']]);
  assert.equal(find('ネタバレありで見る',row),undefined);
  assert.ok(!find('答える',row).disabled);
  find('答える',row).onclick();
  await settleBatch();
  assert.equal(app.indexReads.length,1);
  assert.equal(requests.filter(key=>key===id).length,1,'the opened thread uses the shared memory');
  const input=row.querySelectorAll('textarea')[0];
  input.value='返信の下書き';
  input.oninput();
  input.focus();
  const name=row.querySelectorAll('.qc-author')[0];
  profile={username:'<b>改名後</b>',avatar:'data:image/png;base64,AAAA'};
  window.questionComments.updateProfiles(parent.uid);
  assert.equal(name.textContent,profile.username);
  assert.equal(row.querySelectorAll('img')[0].src,profile.avatar);
  assert.ok(row.querySelectorAll('p').some(node=>node.textContent?.startsWith(profile.username+'さんへ返信')));
  assert.equal(host.querySelectorAll('article')[0],row);
  draw();
  await settleBatch();
  assert.equal(row.querySelectorAll('textarea')[0],input);
  assert.ok(input.isConnected&&input.focused);
  assert.equal(input.value,'返信の下書き');
  assert.equal(app.toggle().attributes['aria-expanded'],'true');
  find('投稿する',row).onclick();
  await settleBatch();
  assert.equal(config.rows[id][1].replyTo,parent.id);
  assert.equal(find('削除',row),undefined,'authors cannot delete their own replies on home');
  assert.deepEqual(cache()[id].open,[]);
  assert.ok(input.isConnected,'the inline view survives posting a reply');
  draw();
  assert.equal(row.children[0].hidden,false,'the replied-to summary stays visible until closing');
  assert.ok(row.querySelectorAll('span').some(node=>node.textContent==='返信済み'&&!node.hidden));
  assert.ok(input.isConnected,'the reply form stays attached even after the summary is hidden');
  find('閉じる',row).onclick();
  assert.ok(!input.isConnected);
  assert.equal(host.querySelectorAll('article').length,1);

  home.leave();
  config.owner=true;
  const preview=new Element('root');
  window.questionComments.mount(preview,id,{open:true});
  await settleBatch();
  const remove=preview.querySelectorAll('button').filter(button=>button.textContent==='削除');
  assert.equal(remove.length,2,'owner can delete both authors’ comments');
  remove[1].onclick();
  await settleBatch();
  assert.equal(cache()[id].open[0].id,parent.id,'deleting a reply reopens the question');
  const newInput=preview.querySelectorAll('textarea')[0];
  const kind=preview.querySelectorAll('select')[0];
  assert.equal(kind.value,'question');
  find('返信',preview).onclick();
  assert.equal(kind.value,'thought');
  kind.value='question';
  kind.onchange();
  find('返信',preview).onclick();
  assert.equal(kind.value,'question','explicit kind changes survive selecting a reply target again');
  kind.value='thought';
  kind.onchange();
  find('返信をやめる',preview).onclick();
  assert.equal(kind.value,'question','cancelling with an empty body returns to question');
  newInput.value='新しい質問';
  newInput.oninput();
  find('投稿する',preview).onclick();
  await settleBatch();
  assert.equal(cache()[id].open.length,2);
  const readCount=requests.length;
  draw();
  await settleBatch();
  assert.equal(requests.length,readCount,'posted and deleted results need no home read');
  assert.ok(app.toggle().children[0].textContent.includes('3件'));

  window.questionComments.unmount(preview);
  const draftKey=`togo_question_comment_draft_v1_learner_${id}`;
  app.drafts.set(draftKey,JSON.stringify({text:'既存下書き',kind:'thought',replyTo:''}));
  window.questionComments.mount(preview,id,{open:true,replyTo:parent.id});
  assert.equal(preview.querySelectorAll('textarea')[0].value,'既存下書き');
  assert.equal(preview.querySelectorAll('select')[0].value,'thought');
  assert.equal(JSON.parse(app.drafts.get(draftKey)).replyTo,parent.id);
  await settleBatch();
  assert.ok(preview.querySelectorAll('p').some(node=>node.textContent?.startsWith(profile.username+'さんへ返信「')&&!node.hidden));
}

async function verifyMutationRechecks(){
  const app=fixture();
  app.config.owner=true;
  const {home,window,config,requests,draw,cache,find}=app;
  const id='B3-19',parent=question('parent');
  const thought=n=>question('thought-'+n,{kind:'thought'});
  config.rows[id]=[parent];
  config.counts[id]=1;
  draw();
  await settleBatch();

  const panel=new Element('root');
  window.questionComments.mount(panel,id,{open:true,replyTo:parent.id});
  await settleBatch();
  function post(text){
    const input=panel.querySelectorAll('textarea')[0];
    input.value=text;
    input.oninput();
    find('投稿する',panel).onclick();
  }
  config.rows[id].push(thought(1));
  config.counts[id]++;
  post('同時投稿があったときの返信');
  await settleBatch();
  assert.equal(cache()[id].count,3);
  assert.equal(cache()[id].checkedAt,null,'an unexpected server count marks the result for recheck');
  const before=requests.length;
  draw();
  await settleBatch();
  assert.equal(requests.length,before,'a redraw does not spend a read on the dirty thread');
  home.leave();
  draw();
  await settleBatch();
  assert.equal(requests.length,before+1);
  assert.equal(typeof cache()[id].checkedAt,'number');

  // A concurrent post can also cause a deletion to return an unexpected count.
  find('再読み込み',panel).onclick();
  await settleBatch();
  config.rows[id].push(thought(2));
  config.counts[id]++;
  find('削除',panel).onclick();
  await settleBatch();
  assert.equal(cache()[id].count,3);
  assert.equal(typeof cache()[id].checkedAt,'number','an unexpected deletion count triggers a fresh read');

  config.rows[id]=Array.from({length:200},(_,index)=>thought(index));
  config.counts[id]=200;
  window.questionComments.unmount(panel);
  home.leave();
  app.expire();
  draw();
  await settleBatch();
  window.questionComments.mount(panel,id,{open:true});
  await settleBatch();
  post('最新200件の枠を超える投稿');
  await settleBatch();
  assert.equal(cache()[id].count,201);
  assert.equal(typeof cache()[id].checkedAt,'number','a matching 200-to-201 post keeps a complete 200-row window');
  find('削除',panel).onclick();
  await settleBatch();
  assert.equal(cache()[id].count,200);
  assert.equal(typeof cache()[id].checkedAt,'number','deletion refreshes the capped window');
}

const resolveLabel='解決した';
const resolvedText='✅ 解決しました';
const resolveId='B5-1';
const resolveParent=question('sample-parent',{username:'架空の受験生',text:'練習問題の考え方を教えてください。'});
async function resolveFixture({saved=false,bookComments=false}={}){
  const app=fixture({bookComments});
  app.config.counts[resolveId]=1;
  app.config.rows[resolveId]=[resolveParent];
  if(saved)app.storage.set(prefix+'learner',JSON.stringify({
    [resolveId]:{count:1,checkedAt:Date.now(),open:[{...resolveParent,at:1000}]}
  }));
  app.draw();
  await settleBatch();
  app.toggle().onclick();
  return app;
}

async function verifyResolveAndReply(){
  const app=await resolveFixture({bookComments:true});
  const {window,config,find,host,document}=app;
  const other='B5-2';
  config.rows[other]=[question('sample-other',{uid:'classmate',username:'架空の同級生',text:'別の練習問題です。',createdAt:new Date(1000)})];
  config.counts[other]=1;
  await window.questionComments.fetchCounts({force:true});
  window.openQuestions.record(other,config.rows[other],1);
  const [own,foreign]=host.querySelectorAll('article');
  assert.deepEqual(own.querySelectorAll('button').map(node=>node.textContent),['答える','問題を解く',resolveLabel]);
  assert.equal(find(resolveLabel,foreign),undefined);
  config.owner=true;
  app.draw();
  let [target,kept]=host.querySelectorAll('article');
  assert.deepEqual(kept.querySelectorAll('button').map(node=>node.textContent),['答える','問題を解く',resolveLabel,'削除']);
  const add=window.cbtCloud.addQuestionComment;
  const calls=[];
  window.cbtCloud.addQuestionComment=(...args)=>{calls.push(args);return add(...args);};
  window.confirm=message=>{
    assert.equal(message,'この質問を解決済みにしますか？\n\n「回答募集中」から消え、コメント欄には残ります。');
    return false;
  };
  await find(resolveLabel,target).onclick();
  assert.deepEqual(calls,[]);
  assert.ok(target.isConnected);

  const book=new Element('root'),thread=new Element('root');
  const changed=window.bookComments.changed;
  window.bookComments.changed=(id,rows,count,deletedId)=>{
    assert.equal(deletedId,undefined);
    changed(id,rows,count);
  };
  window.bookComments.render(book,'book1','架空の教材',false,id=>({label:id}),()=>{},()=> 'book1');
  book.querySelectorAll('button')[0].onclick();
  window.questionComments.mount(thread,resolveId,{open:true});
  [target,kept]=host.querySelectorAll('article');
  find('答える',kept).onclick();
  await settleBatch();
  const input=kept.querySelectorAll('textarea')[0];
  input.value='別の質問への返信の下書き';
  input.oninput();
  input.focus();
  input.tagName='TEXTAREA';
  input.getBoundingClientRect=()=>({top:target.isConnected?240:130});
  const scrolls=[];
  window.innerHeight=600;
  window.scrollBy=options=>scrolls.push(options);
  window.confirm=()=>true;
  await find(resolveLabel,target).onclick();
  assert.equal(scrolls.length,1);
  assert.equal(scrolls[0].top,-110);
  assert.equal(scrolls[0].behavior,'instant');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[[resolveId,{kind:'thought',text:resolvedText,replyTo:resolveParent.id}]]);
  assert.ok(!target.isConnected&&input.isConnected);
  assert.equal(kept.querySelectorAll('textarea')[0],input);
  assert.equal(document.activeElement,input);
  assert.equal(input.value,'別の質問への返信の下書き');
  assert.match(app.toggle().children[0].textContent,/（1件）/);
  for(const area of [book,thread]){
    const paragraphs=area.querySelectorAll('p').map(node=>node.textContent);
    assert.ok(paragraphs.includes(resolveParent.text)&&paragraphs.includes(resolvedText));
    assert.equal(find(resolveLabel,area),undefined);
  }
  assert.deepEqual(config.rows[resolveId].map(row=>row.id),[resolveParent.id,'sent-1']);
  assert.deepEqual(app.cache()[resolveId].open,[]);
  window.bookComments.changed=changed;

  find('投稿する',kept).onclick();
  await settleBatch();
  assert.equal(find(resolveLabel,kept).hidden,true);
  const reply=kept.querySelectorAll('article').find(node=>node.className==='qc-reply');
  await find('削除',reply).onclick();
  assert.equal(find(resolveLabel,kept).hidden,false);
  await find(resolveLabel,kept).onclick();
  assert.ok(host.querySelectorAll('p').some(node=>!node.hidden&&node.textContent==='回答募集中の質問はありません。'));
}

async function verifyResolveFailureAndLock(){
  const app=await resolveFixture();
  const {window,config,find,host}=app;
  config.owner=true;
  app.draw();
  find('答える').onclick();
  await settleBatch();
  const input=host.querySelectorAll('textarea')[0];
  input.value='解決後も残す下書き';
  input.oninput();
  const resolve=find(resolveLabel);
  const pending=deferred();
  const add=window.cbtCloud.addQuestionComment;
  let writes=0;
  window.cbtCloud.addQuestionComment=async()=>{
    writes++;
    await pending.promise;
    throw Error('write failed');
  };
  const operation=resolve.onclick();
  resolve.onclick();
  await settleBatch();
  assert.equal(writes,1);
  assert.ok(resolve.disabled&&find('削除').disabled&&find('投稿する').disabled);
  find('投稿する').onclick();
  assert.equal(writes,1);
  app.toggle().onclick();
  app.toggle().onclick();
  const redrawn=find(resolveLabel);
  assert.ok(redrawn.disabled&&find('削除').disabled);
  pending.resolve();
  await operation;
  assert.ok(redrawn.isConnected&&!redrawn.disabled&&!find('削除').disabled);
  assert.equal(host.querySelectorAll('.qc-note qc-delete-status')[0].textContent,'コメントの処理に失敗しました。もう一度お試しください。');
  find('答える').onclick();
  await settleBatch();
  window.cbtCloud.addQuestionComment=add;
  await find(resolveLabel).onclick();
  const draft=JSON.parse(app.drafts.get('togo_question_comment_draft_v1_learner_'+resolveId));
  assert.equal(draft.text,'解決後も残す下書き');
  assert.equal(host.querySelectorAll('textarea').length,0);
}

async function verifyResolveFreshRead(){
  for(const mode of ['saved','read-failure','answered','missing','count-mismatch','reply-unavailable']){
    const app=await resolveFixture({saved:true,bookComments:mode==='answered'});
    const {requests,config,window,find,host,cache}=app;
    const book=new Element('root');
    if(mode==='answered'){
      window.bookComments.render(book,'book1','架空の教材',false,id=>({label:id}),()=>{},()=> 'book1');
      book.querySelectorAll('button')[0].onclick();
      await settleBatch();
      config.rows[resolveId].push(question('sample-remote-reply',{
        uid:'classmate',username:'架空の同級生',kind:'thought',replyTo:resolveParent.id,text:'別の端末からの返信'
      }));
      config.counts[resolveId]=2;
    }
    if(mode==='missing'){
      config.rows[resolveId]=[];
      config.counts[resolveId]=0;
    }
    if(mode==='read-failure')config.rows[resolveId]=Error('read failed');

    const reads=requests.length,add=window.cbtCloud.addQuestionComment;
    if(mode==='saved')assert.equal(reads,0);
    let writes=0;
    window.cbtCloud.addQuestionComment=async(...args)=>{
      writes++;
      assert.equal(requests.length,reads+1,'read before writing');
      if(mode==='reply-unavailable')throw {code:'reply-unavailable'};
      const result=await add(...args);
      if(mode==='count-mismatch')result.count++;
      return result;
    };

    await find(resolveLabel).onclick();
    assert.equal(requests.length,reads+1,mode);
    assert.equal(writes,['saved','count-mismatch','reply-unavailable'].includes(mode)?1:0,mode);
    const status=host.querySelectorAll('.qc-note qc-delete-status')[0];
    if(mode==='read-failure'||mode==='reply-unavailable'){
      assert.ok(find(resolveLabel)&&!find(resolveLabel).disabled,mode);
      const message=mode==='read-failure'?'コメントの処理に失敗しました。もう一度お試しください。':'返信先を確認できません。再読み込みしてください。';
      assert.equal(status.textContent,message);
      continue;
    }
    assert.equal(find(resolveLabel),undefined,mode);
    assert.equal(status.textContent,'',mode);
    if(mode==='answered')assert.ok(book.querySelectorAll('p').some(node=>node.textContent==='別の端末からの返信'));
    if(mode==='missing')assert.equal(cache()[resolveId],undefined);
    else assert.deepEqual(cache()[resolveId].open,[]);
    if(mode==='count-mismatch'){
      assert.equal(cache()[resolveId].checkedAt,null);
      app.home.leave();
      app.draw();
      await settleBatch();
      assert.equal(requests.length,reads+2);
      assert.ok(Number.isFinite(cache()[resolveId].checkedAt));
      assert.equal(find(resolveLabel),undefined);
    }
  }
}

function pauseResolveStage(window,method){
  const started=deferred(),resume=deferred();
  const original=window.cbtCloud[method];
  window.cbtCloud[method]=async(...args)=>{
    started.resolve();
    await resume.promise;
    return original(...args);
  };
  return {started:started.promise,resume:resume.resolve};
}

async function verifyResolveScope(){
  for(const mode of ['switch','logout','revoke']){
    const app=await resolveFixture();
    const {window,config,cache,home,find}=app;
    let id=resolveId;
    if(mode==='revoke'){
      window.cbtUser.extraMaterials=true;
      id='ANS1-C1-1';
      config.rows[id]=[resolveParent];
      config.counts[id]=1;
      home.record(id,config.rows[id],1);
    }
    const read=pauseResolveStage(window,'fetchQuestionComments');
    let writes=0;
    window.cbtCloud.addQuestionComment=async()=>{writes++;};
    const before=cache();
    const row=app.host.querySelectorAll('article').find(item=>item.querySelectorAll('strong')[0].textContent===id);
    const operation=find(resolveLabel,row).onclick();
    await read.started;
    if(mode==='switch')app.switchUser({...window.cbtUser,uid:'other'});
    if(mode==='logout')app.switchUser(null);
    if(mode==='revoke'){
      window.cbtUser.extraMaterials=false;
      window.questionComments.updateAccess();
      home.updateAccess();
    }
    read.resume();
    await operation;
    assert.equal(writes,0,mode);
    assert.deepEqual(cache('other'),{});
    if(mode==='revoke')assert.equal(cache()[id],undefined);
    else assert.deepEqual(cache(),before);
  }
}

async function verifyResolveAcrossHomeVisits(){
  for(const mode of ['reading','writing','away']){
    const app=await resolveFixture({saved:true});
    const {window,home,draw,find,cache,requests,config}=app;
    const add=window.cbtCloud.addQuestionComment;
    let writes=0;
    window.cbtCloud.addQuestionComment=(...args)=>{
      writes++;
      return add(...args);
    };
    const paused=pauseResolveStage(window,mode==='writing'?'addQuestionComment':'fetchQuestionComments');

    const original=find(resolveLabel);
    const operation=original.onclick();
    await paused.started;
    home.leave();
    if(mode!=='away'){
      draw();
      await settleBatch();
      const returned=find(resolveLabel);
      assert.ok(returned&&returned!==original&&returned.disabled);
      returned.onclick();
    }
    paused.resume();
    await operation;
    assert.deepEqual(cache()[resolveId].open,[]);
    assert.equal(cache()[resolveId].count,2);
    if(mode==='away'){
      draw();
      await settleBatch();
    }
    assert.equal(find(resolveLabel),undefined);
    assert.match(app.toggle().children[0].textContent,/（0件）/);
    assert.equal(writes,1);
    assert.deepEqual(requests,[resolveId]);
    assert.equal(config.rows[resolveId].filter(row=>row.text===resolvedText).length,1);
    assert.equal(app.indexReads.length,1);
  }
}

async function verifyPreviewStorage(){
  const app=fixture();
  const {config,home,cache,requests,draw,storage}=app;
  const older='B3-1',newer='B3-2',middle='B3-3';
  const rows=(offset,length)=>Array.from({length},(_,i)=>question(String(i+offset),{createdAt:new Date((i+offset)*1000)}));
  config.rows={[older]:rows(1,40),[newer]:rows(91,180),[middle]:rows(41,50)};
  config.counts={[older]:40,[newer]:180,[middle]:50};
  storage.set(prefix+'other','{}');
  storage.set(prefix+'previous','{}');
  storage.set('cbt_stats_books_v1','progress');
  storage.set('togo_question_comment_draft_v1_other_B3-1','draft');
  draw();
  await settleBatch();
  assert.equal(storage.has(prefix+'other'),false);
  assert.equal(storage.has(prefix+'previous'),false);
  assert.equal(storage.get('cbt_stats_books_v1'),'progress');
  assert.equal(storage.get('togo_question_comment_draft_v1_other_B3-1'),'draft');
  assert.equal(cache()[older].count,40);
  assert.ok(Number.isFinite(cache()[older].checkedAt));
  assert.deepEqual(cache()[older].open,[]);
  assert.equal(cache()[newer].open.length,180);
  assert.deepEqual(cache()[middle].open.map(row=>row.id),Array.from({length:20},(_,i)=>String(i+71)));

  // Recreate the per-user memory from storage and check the unchanged index again.
  app.switchUser({...app.window.cbtUser});
  home.leave();
  draw();
  await settleBatch();
  assert.deepEqual(requests,[older,newer,middle],'dropped previews do not cause additional thread reads');
}

async function verifySolveButtons(){
  const {home,host,window,config,solved,toggle,find}=fixture();
  const ids=['A1-1','E1-1','ANS1-A1-001','ANS2-C2-001','ANS3-E1-001','ANS4-E3-001','ANS5-XR-001','ANS6-2010-47-1',
    'DICT2-A001','DICT3-M1-001','DICT3-M2-001','DENTAL-MATERIALS-001','AZA-1-1','AZB1-001'];
  window.cbtUser.extraMaterials=true;
  config.counts=Object.fromEntries(ids.map(id=>[id,1]));
  home.render(host,id=>({label:id,canSolve:true}),(...args)=>solved.push(args));
  await settleBatch();
  toggle().onclick();
  find('もっと見る').onclick();
  const buttons=host.querySelectorAll('button').filter(node=>node.textContent==='問題を解く'&&!node.hidden);
  assert.equal(buttons.length,ids.length);
  buttons.forEach(button=>button.onclick());
  assert.deepEqual(solved.map(([id])=>id).sort(),ids.slice().sort());
}

function verifyMock2026Jump(){
  const html=read('index.html'),calls=[];
  const context={
    window:{privateMock:{selectEdition:edition=>calls.push(edition)}},
    mockQuestions:()=>[{no:1},{no:2},{no:3}],
    selectedMockBlock:1,mockProgress:{index:0,answers:{}},mockExamState:{},
    switchBook:book=>calls.push(book),loadMockProgress(){},
    toast:message=>calls.push(message),renderMockExam:()=>calls.push(context.mockExamState.index),
    openMockExplanation:question=>calls.push('review:'+question.no)
  };
  const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
  vm.runInNewContext(slice('function mockForwardOnly(','function mockStorageKey(')+
    slice('function openMockExam(','function moveMockQuestion(')+
    slice('function openMockCommentQuestion(','async function solveOpenQuestion('),context);
  context.openMockCommentQuestion(['','3','2']);
  assert.equal(context.selectedMockBlock,3);
  assert.deepEqual(calls.splice(0),['2026','mock',1]);
  context.mockProgress.answers={1:{answered:true}};
  context.openMockCommentQuestion(['','5','3']);
  assert.deepEqual(calls.splice(0),['2026','mock','この連問は順番に解くため、続きから開きます',1]);
  context.openMockCommentQuestion(['','5','2']);
  assert.deepEqual(calls.splice(0),['2026','mock',1]);
  context.mockProgress.answers={1:{answered:true},2:{answered:true},3:{answered:true}};
  context.openMockCommentQuestion(['','6','2']);
  assert.deepEqual(calls.splice(0),['2026','mock','review:2']);
  context.openMockCommentQuestion(['','6','99']);
  assert.deepEqual(calls,['問題を開けませんでした']);
}

async function verifySolveNavigation(){
  const html=read('index.html');
  const app=fixture();
  const {window}=app;
  const calls=[];
  const books={book1:[{uid:'A1-1'}],book2:undefined};
  let pending=deferred(),hidden=false,allowed=true;
  const original={records:[],uids:['A1-1'],idx:0};
  const ctx={
    window,DEFAULT_QUESTIONS_BY_BOOK:books,BOOKS:{book1:{title:'問題集1'},book2:{title:'問題集2'}},
    el:()=>({classList:{contains:()=>hidden}}),questionsLoaded:book=>!!books[book]?.length,
    loadDefaultQuestions:async book=>{calls.push(['load',book]);books[book]=await pending.promise;},
    qkey:q=>q.uid,toast:text=>calls.push(['toast',text]),startSingle:(uid,back)=>calls.push(['start',uid,back]),
    activeBook:'book1',QUESTIONS:books.book1,session:original,location:{href:'http://localhost/'},URL,
    history:{replaceState(){}},mockHomeSelected:false,dictionaryHomeSelected:false,dentalMaterialsHomeSelected:false,
    canUseExtraMaterials:()=>true,isAnswerBook:()=>false,isAnswerVolume:()=>false,
    settings:{},statsByBook:{},resetAnswerListFilter(){},saveSettings(){},cloudSyncSoon(){},
    saveSession:()=>calls.push(['save']),saveStats:()=>calls.push(['stats']),
    renderHome:()=>calls.push(['render']),resolveQuestions:()=>books[ctx.activeBook]
  };
  window.openQuestions.allows=()=>allowed;
  const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
  vm.runInNewContext(slice('async function solveOpenQuestion(','\nfunction renderHome')+
    slice('async function switchBook(','/* ============ セッション ============ */'),ctx);
  async function cancelled(interrupt){
    books.book2=undefined;
    pending=deferred();
    calls.length=0;
    ctx.activeBook='book1';
    ctx.session=original;
    const attempt=ctx.solveOpenQuestion('E1-1','book2');
    await interrupt();
    const before=calls.slice();
    pending.resolve([{uid:'E1-1'}]);
    await attempt;
    assert.deepEqual(calls,before);
    assert.strictEqual(ctx.session,original,'the stale action cannot save or replace the current session');
    assert.equal(ctx.activeBook,'book1');
  }
  await cancelled(()=>{window.cbtUser={...window.cbtUser,uid:'other'};});
  await cancelled(()=>{hidden=true;});
  hidden=false;
  await cancelled(()=>{allowed=false;});
  allowed=true;
  await cancelled(()=>ctx.switchBook('dictionary'));
  ctx.dictionaryHomeSelected=false;
  await cancelled(()=>ctx.solveOpenQuestion('A1-1','book1'));
  assert.ok(calls.some(call=>call[0]==='start'&&call[1]==='A1-1'));
  await cancelled(()=>window.openQuestions.leave());
  await cancelled(()=>app.switchUser(null));
  app.switchUser({uid:'learner',allowed:true,extraMaterials:true});
  await cancelled(()=>{window.cbtUser.allowed=false;});
  window.cbtUser.allowed=true;
  const listeners={};
  ctx.document={addEventListener:(name,listener,capture)=>{listeners[name]={listener,capture};}};
  vm.runInNewContext(slice("for(const event of ['click','keydown','input','change'])", "document.querySelectorAll('.book-tab').forEach(b=>b.addEventListener"),ctx);
  assert.equal(listeners.click.capture,true);
  await cancelled(()=>listeners.click.listener());
  ctx.document.hidden=true;
  await cancelled(()=>listeners.visibilitychange.listener());
  ctx.document.hidden=false;

  const extra=[];
  ctx.mockCommentQuestion=uid=>uid.match(/^AZA-(\d+)-(\d+)$/);
  ctx.openMockCommentQuestion=match=>extra.push(['2026',match[0]]);
  window.privateMock={
    matchCommentQuestion:uid=>uid.startsWith('AZB'),
    openCommentQuestion:async(uid,canStart)=>{assert.ok(canStart());extra.push(['2027',uid]);}
  };
  window.dictionaryPractice={
    commentMaterial:uid=>uid.startsWith('DENTAL')?'dentalMaterials':'dictionary',
    openCommentQuestion:async(uid,canStart,selectHome)=>{
      assert.ok(canStart());
      selectHome(window.dictionaryPractice.commentMaterial(uid));
      extra.push(['dictionary',uid]);
    }
  };
  ctx.session=original;
  for(const uid of ['AZA-1-2','AZB2-003','DICT3-M2-001','DENTAL-MATERIALS-001'])await ctx.solveOpenQuestion(uid);
  assert.deepEqual(extra,[['2026','AZA-1-2'],['2027','AZB2-003'],['dictionary','DICT3-M2-001'],['dictionary','DENTAL-MATERIALS-001']]);
  assert.strictEqual(ctx.session,original);
  assert.equal(ctx.dentalMaterialsHomeSelected,true);
  allowed=false;
  await ctx.solveOpenQuestion('AZB2-003');
  assert.equal(extra.length,4);
  assert.equal(ctx.dentalMaterialsHomeSelected,true);
  allowed=true;
  ctx.dentalMaterialsHomeSelected=false;

  books.book2=undefined;
  calls.length=0;
  pending=deferred();
  const successful=ctx.solveOpenQuestion('E1-1','book2');
  assert.deepEqual(calls,[['load','book2']]);
  pending.resolve([{uid:'E1-1'}]);
  await successful;
  assert.equal(ctx.activeBook,'book2');
  assert.deepEqual(calls.at(-1),['start','E1-1','home']);

  books.book2=undefined;
  calls.length=0;
  ctx.loadDefaultQuestions=async()=>{throw Error('load failed');};
  await ctx.solveOpenQuestion('E1-1','book2');
  assert.deepEqual(calls,[['toast','問題データを読み込めませんでした。通信を確認して再度お試しください']]);
}

function verifyWiring(){
  const html=read('index.html');
  assert.match(html,/<div class="book-switch"[\s\S]*?<\/div>\s*<section id="openQuestions"/);
  assert.match(html,/await switchBook\(book,true\);[\s\S]*?startSingle\(uid,'home'\)/);
  assert.match(html,/mount\(el\('quizComments'\),q.uid,\{shuffled:choicesAreShuffled\(q\),open:session.single&&session.returnTo==='home'\}/);
  assert.match(html,/else \{ if\(session.single&&session.returnTo==='home'\)\{session=null;renderHome\(\);\}/);
  assert.match(html,/const saveSession=\(\)=>\{[\s\S]*?if\(session&&!session.single\)/);
  assert.match(read('sw.js'),/features\/question-comments\/open-questions.js/);
}

module.exports={fixture,question,deferred,settleBatch,Element};

if(require.main===module)(async()=>{
  verifyWiring();
  await verifyCache();
  await verifySplitIndex();
  await verifyExtraIndexFailureKeepsQuestions();
  await verifyUnconfirmedExtraAccess();
  await verifyAccessAndDelayedResponse();
  await verifyCommentsAndReplies();
  await verifyMutationRechecks();
  await verifyResolveAndReply();
  await verifyResolveFailureAndLock();
  await verifyResolveFreshRead();
  await verifyResolveScope();
  await verifyResolveAcrossHomeVisits();
  await verifyPreviewStorage();
  await verifySolveButtons();
  await verifySolveNavigation();
  verifyMock2026Jump();
  console.log('PASS open questions cache, access, and home interactions');
})().catch(error=>{console.error(error);process.exitCode=1;});
