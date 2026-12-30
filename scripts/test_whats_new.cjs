const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const source=fs.readFileSync(path.join(root,'features/whats-new/whats-new.js'),'utf8');
const prefix='togo_whats_new_read_v1_';
const listId='2026-12-26-comment-list';
const openId='2026-12-26-open-questions';
const commentsId='2026-12-26-question-comments';
const extraId='2026-12-20-azabu2027';
const bulkId='2026-12-20-offline-bulk';
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function fixture({storage=new Map(),storageFails=false,notices=[]}={}){
  const elements=new Map(),listeners=new Map(),switched=[];
  let day='2026-12-26',updating=false;
  class Element{
    constructor(tag,classes=[]){
      this.tagName=tag.toUpperCase();
      this.children=[];
      this.attributes=new Map();
      const names=new Set(classes);
      this.classList={contains:name=>names.has(name),add:name=>names.add(name),remove:name=>names.delete(name)};
      this.events=new Map();
      this.isConnected=true;
    }
    set innerHTML(value){assert.fail(`Unsafe markup: ${value}`);}
    setAttribute(key,value){this.attributes.set(key,value);}
    getAttribute(key){return this.attributes.get(key);}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    addEventListener(key,listener){this.events.set(key,listener);}
    querySelectorAll(selector){
      const matches=node=>node.tagName===selector.toUpperCase()||
        (selector==='button,[tabindex="0"]'&&(node.tagName==='BUTTON'||node.getAttribute('tabindex')==='0'));
      return this.children.flatMap(child=>[...(matches(child)?[child]:[]),...child.querySelectorAll(selector)]);
    }
    closest(){return null;}
    focus(){document.activeElement=this;}
    showModal(){assert.equal(this.open,false);this.open=true;}
    close(){this.open=false;}
  }
  const document={
    hidden:false,body:new Element('body'),
    addEventListener:(type,fn)=>listeners.set(type,fn),
    createElement:tag=>new Element(tag),
    getElementById:id=>elements.get(id)
  };
  function add(id,tag,classes){const element=new Element(tag,classes);elements.set(id,element);return element;}
  add('authGate','div');
  add('home','section');
  add('schoolGate','div').hidden=true;
  add('blockedLoginOverlay','div').hidden=true;
  for(const id of ['unameModal','pushPromptModal','avatarCropModal'])add(id,'div');
  for(const id of ['guideViewer','imageZoomViewer','labValuesDialog'])add(id,'div',['hidden']);
  const entry=add('whatsNewButton','button'),dialog=add('whatsNew','dialog'),close=add('whatsNewClose','button'),
    items=add('whatsNewItems','div'),badge=add('whatsNewUnread','span');
  dialog.open=false;
  items.setAttribute('tabindex','0');
  dialog.append(items,close);
  const opener=new Element('button');
  opener.focus();
  const window={cbtUser:null,cbtAppReady:true};
  class MutationObserver{
    constructor(callback){this.callback=callback;}
    observe(){}
  }
  const ctx={
    window,document,MutationObserver,queueMicrotask,
    SERVICE_WORKER_BUILD:'20261230-dictionary-unanswered',
    localStorage:{getItem:key=>{if(storageFails)throw Error();return storage.get(key);},
      setItem:(key,value)=>{if(storageFails)throw Error();storage.set(key,value);}},
    dateKey:()=>day,addPlanDays:(value,days)=>new Date(Date.parse(value)+days*86400000).toISOString().slice(0,10),
    canUseExtraMaterials:()=>window.cbtUser?.extraMaterials===true,
    appHomeIsIdle:()=>!dialog.open&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)&&!document.activeElement?.isContentEditable,
    get autoUpdateApplying(){return updating;},
    autoUpdateMaybeApply(){},
    switchBook:book=>switched.push(book)
  };
  const additional=notices.length?',\n'+notices.map(row=>JSON.stringify(row)).join(',\n'):'';
  vm.runInNewContext(source.replace(/\n  \];/,additional+'\n  ];'),ctx);
  listeners.get('DOMContentLoaded')();
  return {window,document,elements,entry,dialog,items,close,badge,opener,storage,switched,
    input:()=>new Element('input'),setUpdating:value=>{updating=value;},setDay:value=>{day=value;},
    key(type,event){dialog.events.get(type)(event);},
    async update(){window.whatsNew.render();await flush();}
  };
}
const headings=app=>app.items.querySelectorAll('h3').map(node=>node.textContent);

async function verifyNotices(){
  const storage=new Map([[prefix+commentsId,'1']]);
  const fake=[
    {id:'future',date:'2026-12-27',title:'未来'},
    {id:'oldest',date:'2026-11-26',title:'<b>30日前</b>',body:'<img src=x>'},
    {id:'expired',date:'2026-11-25',title:'期限切れ'}
  ];
  const app=fixture({storage,notices:fake});
  await app.update();
  assert.equal(app.entry.hidden,true);
  assert.equal(app.dialog.open,false);
  app.window.cbtUser={uid:'learner',extraMaterials:true};
  app.elements.get('authGate').classList.add('ok');
  await app.update();
  assert.equal(app.dialog.open,true);
  assert.deepEqual(headings(app),[
    '💬 問題集ごとのコメント一覧ができました','❓ 回答募集中の質問がホームに出ます','📥 オフライン保存をまとめてできるようになりました'
  ]);
  assert.equal(app.badge.hidden,false);
  assert.match(app.entry.getAttribute('aria-label'),/未読5件/);
  assert.equal(app.document.activeElement,app.close);
  const tab={key:'Tab',preventDefault(){this.blocked=true;}};
  app.key('keydown',tab);
  assert.equal(app.document.activeElement,app.items);
  assert.equal(tab.blocked,true);
  app.key('keydown',{...tab,shiftKey:true});
  assert.equal(app.document.activeElement,app.close);
  app.close.onclick();
  await flush();
  assert.equal(app.document.activeElement,app.opener);
  assert.equal(app.dialog.open,false,'the fourth unread notice does not open a second automatic dialog');
  for(const id of [listId,openId,bulkId])assert.equal(storage.get(prefix+id),'1');
  assert.equal(storage.has(prefix+'oldest'),false);
  assert.match(app.entry.getAttribute('aria-label'),/未読2件/);

  app.entry.focus();
  app.entry.onclick();
  assert.equal(headings(app).length,6);
  assert.ok(headings(app).includes('📣 <b>30日前</b>'));
  assert.ok(app.items.querySelectorAll('p').some(element=>element.textContent==='<img src=x>'));
  assert.ok(!headings(app).some(title=>/未来|期限切れ/.test(title)));
  app.key('cancel',{preventDefault(){}});
  await flush();
  assert.equal(app.document.activeElement,app.entry);
  assert.equal(storage.get(prefix+'oldest'),'1');
  assert.equal(app.badge.hidden,true);
  app.entry.onclick();
  app.items.querySelectorAll('button')[0].onclick();
  assert.deepEqual(app.switched,['mock']);
  assert.equal(app.dialog.open,false);

  const reopened=fixture({storage,notices:[...fake,{id:'another',date:'2026-12-25',title:'未読のお知らせ'}]});
  reopened.window.cbtUser={uid:'another-user',extraMaterials:false};
  reopened.elements.get('authGate').classList.add('ok');
  await reopened.update();
  assert.equal(reopened.dialog.open,false,'the build already showed its automatic dialog on this device');
  assert.equal(reopened.badge.hidden,false);
  reopened.entry.onclick();
  assert.ok(!headings(reopened).some(title=>title.includes('麻布')));
}

async function verifyDeferral(){
  const scenarios=[
    ['startup',app=>{app.window.cbtAppReady=false;},app=>{app.window.cbtAppReady=true;}],
    ['screen',app=>app.elements.get('home').classList.add('hidden'),app=>app.elements.get('home').classList.remove('hidden')],
    ['login gate',app=>app.elements.get('authGate').classList.remove('ok'),app=>app.elements.get('authGate').classList.add('ok')],
    ['class',app=>{app.elements.get('schoolGate').hidden=false;},app=>{app.elements.get('schoolGate').hidden=true;}],
    ['maintenance',app=>{app.elements.get('schoolGate').hidden=false;app.elements.get('schoolGate').dataset={mode:'maintenance'};},app=>{app.elements.get('schoolGate').hidden=true;}],
    ['blocked',app=>{app.elements.get('blockedLoginOverlay').hidden=false;},app=>{app.elements.get('blockedLoginOverlay').hidden=true;}],
    ['name prompt',app=>app.elements.get('unameModal').classList.add('show'),app=>app.elements.get('unameModal').classList.remove('show')],
    ['avatar crop',app=>app.elements.get('avatarCropModal').classList.add('show'),app=>app.elements.get('avatarCropModal').classList.remove('show')],
    ['guide',app=>app.elements.get('guideViewer').classList.remove('hidden'),app=>app.elements.get('guideViewer').classList.add('hidden')],
    ['input focus',app=>app.input().focus(),app=>app.opener.focus()],
    ['updating',app=>app.setUpdating(true),app=>app.setUpdating(false)],
    ['background',app=>{app.document.hidden=true;},app=>{app.document.hidden=false;}]
  ];
  for(const [name,block,unblock] of scenarios){
    const app=fixture({storageFails:true});
    app.window.cbtUser={uid:'learner'};
    app.elements.get('authGate').classList.add('ok');
    block(app);
    await app.update();
    assert.equal(app.dialog.open,false,name);
    unblock(app);
    await app.update();
    assert.equal(app.dialog.open,true,name);
    app.key('cancel',{preventDefault(){}});
    await app.update();
    assert.equal(app.dialog.open,false,'memory prevents repeated automatic display');
    assert.equal(app.badge.hidden,false);
  }
  const app=fixture();
  app.window.cbtUser={uid:'learner'};
  app.elements.get('authGate').classList.add('ok');
  await app.update();
  app.elements.get('schoolGate').hidden=false;
  await app.update();
  assert.equal(app.dialog.open,false);
  assert.equal(app.storage.has(prefix+openId),false,'interrupting a notice does not acknowledge it');
}

(async()=>{
  assert.match(html,/<dialog id="whatsNew" role="dialog" aria-modal="true" aria-labelledby="whatsNewTitle">/);
  assert.match(html,/const modalOpen=.*#whatsNew\[open\]/);
  assert.match(html,/#whatsNewItems\{[^}]*overflow:auto/);
  await verifyNotices();
  await verifyDeferral();
  console.log('PASS update dialog gating, read state, focus, and history');
})().catch(error=>{console.error(error);process.exitCode=1;});
