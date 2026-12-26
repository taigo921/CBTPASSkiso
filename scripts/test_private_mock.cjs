// Fictional fixtures only. No data files are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname,'..');
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const script = fs.readFileSync(path.join(root,'features/private-mock/private-mock.js'),'utf8');

class Element {
  constructor(){
    this.children = [];
    this.classes = new Set();
    this.classList = {
      add:name => this.classes.add(name),
      remove:name => this.classes.delete(name),
      contains:name => this.classes.has(name),
      toggle:(name,on) => on ? this.classes.add(name) : this.classes.delete(name)
    };
    this.events = {};
    this.textContent = '';
  }
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children = nodes;}
  querySelector(){return null;}
  setAttribute(key,value){this[key] = value;}
  addEventListener(type,action){this.events[type] = action;}
  click(){if(!this.disabled)return this.events.click?.();}
}

const el = id => elements[id] ||= new Element();
const elements = {};
for(const id of ['privateMockExam','privateMockSwitcher','privateMockHome','privateMockImport'])el(id).classList.add('hidden');
const storage = new Map();
let ready;
const toasts=[];
let scrolls=0;
let meta = null;
let metaError;
let blockError;
let imports = 0;
let metaReads = 0;
const reads = [];
const choices = Object.fromEntries([... 'ABCDEFGHIJ'].map(key => [key,'架空の選択肢 '+key]));
const count = block => block >= 5 ? 40 : 60;
function question(block,index){
  return {uid:`AZB${block}-${String(index + 1).padStart(3,'0')}`,display_no:index+1,question:'架空の問題文',
    choices,answer:'J',explanation_intro:'架空の解説',explanation:[{mark:'○',labels:'J',text:'架空の理由'}],
    ...(block >= 5 ? {linked_label:'架空の連問',forward_only:true} : {})};
}
const window = {
  cbtUser:{uid:'member',allowed:true,extraMaterials:false},
  cbtCloud:{
    async fetchPrivateMockMeta(){metaReads++;if(metaError)throw metaError;return meta;},
    async fetchPrivateMockBlock(uid,block,version){
      assert.equal(uid,window.cbtUser.uid);
      assert.equal(version,meta.updatedAt);
      reads.push(block);
      if(blockError)throw blockError;
      return Array.from({length:3},(_,index) => ({no:index+1,data:JSON.stringify(question(block,index))}));
    },
    async importPrivateMock(uid,batches,metadata,advance){
      imports++;
      assert.equal(uid,'owner');
      assert.equal(metadata.total,320);
      assert.deepEqual(Array.from(Object.values(metadata.counts)),[60,60,60,60,40,40]);
      const rows = batches.flat();
      assert.equal(rows.length,320);
      assert.equal(new Set(rows.map(row => row.id)).size,320);
      for(const batch of batches){
        assert.ok(batch.length <= 20);
        assert.ok(Buffer.byteLength(JSON.stringify(batch)) < 1_000_000);
      }
      advance(320);
    }
  },
  scrollTo(){scrolls++;}
};
const context = {
  window, el, TextEncoder, navigator:{onLine:true},
  activeBook:'book1',isAnswerBook:()=>false,
  mockHomeSelected:true,dictionaryHomeSelected:false,dentalMaterialsHomeSelected:false,
  document:{querySelector:()=>null,querySelectorAll:()=>[],createElement:() => new Element(),addEventListener:(_,action) => {ready = action;}},
  canManageUsers:() => window.cbtUser?.uid === 'owner',
  canUseExtraMaterials:() => window.cbtUser?.uid === 'owner' || window.cbtUser?.extraMaterials === true,
  safeGet:key => storage.has(key) ? JSON.parse(storage.get(key)) : null,
  safeSet:(key,value) => storage.set(key,JSON.stringify(value)),
  setProgress(){}, closeImageZoom(){}, toast:message=>toasts.push(message),
  showOnly:id => {
    screenRuntime.showOnly(id);
  },
  renderHome:(refreshMeta) => {context.showOnly('home');return window.privateMock.renderHome(refreshMeta);}
};
const screenRuntime = {
  el, window:{hideScreenTimer(){}}, session:null, mockExamState:{}, autoUpdateMaybeApply(){},
  syncLabValuesButton(){}, xmasSleighFlight(){}
};
vm.runInNewContext(html.slice(html.indexOf('function showOnly('),html.indexOf('function formatMockExamTime(')),screenRuntime);
vm.createContext(context);
vm.runInContext(html.slice(html.indexOf('function updateExtraMaterialsAccess('),html.indexOf('function isLeaderboardMember(')),context);
vm.runInContext(script,context);
vm.runInContext(html.slice(html.indexOf('async function switchBook('),html.indexOf('/* ============ セッション ============ */')),context);
ready();
const feature = window.privateMock;
const hidden = id => el(id).classList.contains('hidden');
const changeEdition = () => {
  el('privateMockEdition').value = '2027';
  el('privateMockEdition').events.change();
};
const exam = () => el('privateMockExam').children;
const card = () => exam()[2].children;
const answers = () => card().find(node => node.className === 'choices').children;
const confirm = () => card().find(node => node.textContent === '回答を確定').click();
const explanation = () => card().find(node => node.className === 'exp');
const chooseBlock = block => el('privateMockHome').children[1].children[block-1].click();
const start = () => el('privateMockHome').children[2].click();
const fixtureFiles = transform => Array.from({length:6},(_,index) => {
  const block = index + 1;
  const questions = Array.from({length:count(block)},(_,i) => question(block,i));
  transform?.(questions,block);
  return {name:`azabu2027-b${block}.json`,text:async () => JSON.stringify(questions)};
});

async function testFirestoreGateway(){
  const start = html.indexOf('  const privateMockDocuments=');
  const end = html.indexOf('    fetchSchoolPolicy:',start);
  assert.ok(start >= 0 && end > start);
  const requests = [];
  const saved = new Map();
  const user = {uid:'owner',verified:true,getIdToken:async () => 'fictional-token'};
  const sandbox = {
    window:{cbtUser:user},auth:{currentUser:user},AbortSignal,
    firebaseConfig:{projectId:'demo-private-mock'},
    canManageUsers:(profile = sandbox.window.cbtUser) => profile?.verified === true,
    canUseExtraMaterials:() => sandbox.window.cbtUser?.verified || sandbox.window.cbtUser?.extraMaterials,
    fetch:async (url,options) => {
      assert.equal(options.cache,'no-store');
      assert.equal(options.headers.Authorization,'Bearer fictional-token');
      const name = url.slice('https://firestore.googleapis.com/v1/'.length);
      const body = options.body && JSON.parse(options.body);
      requests.push({name,method:options.method,body});
      if(name.endsWith(':commit')){
        for(const {update} of body.writes)saved.set(update.name,update.fields);
        return {ok:true,json:async () => ({})};
      }
      if(name.endsWith(':runQuery')){
        assert.equal(body.structuredQuery.where.fieldFilter.value.integerValue,'1');
        const fields = [...saved.values()].find(fields => fields.no);
        return {ok:true,json:async () => [{document:{fields}}, {readTime:'now'}, {document:{fields:{
          ...fields,updatedAt:{timestampValue:'older batch'}
        }}}]};
      }
      return saved.has(name) ? {ok:true,json:async () => ({fields:saved.get(name)})} : {status:404};
    }
  };
  vm.runInNewContext(html.slice(start,end)+'};',sandbox);
  const api = sandbox.window.cbtCloud;
  const member = {...user,uid:'member',verified:false};
  sandbox.window.cbtUser = sandbox.auth.currentUser = member;
  await assert.rejects(api.fetchPrivateMockMeta('member'),{code:'permission-denied'});
  await assert.rejects(api.fetchPrivateMockBlock('member',1,'version'),{code:'permission-denied'});
  await assert.rejects(api.importPrivateMock('member',[],{},()=>{}),{code:'permission-denied'});
  assert.equal(requests.length,0);
  sandbox.window.cbtUser = sandbox.auth.currentUser = user;
  assert.equal(await api.fetchPrivateMockMeta('owner'),null);
  const doc = {id:'AZB1-001',block:1,no:1,data:'{}'};
  const progress = [];
  await api.importPrivateMock('owner',[[doc],[{...doc,id:'AZB2-001',block:2}]],{
    title:'Fictional',total:2,counts:{1:1,2:1}
  },count => progress.push(count));
  assert.deepEqual(progress,[1,2]);
  assert.match(requests[1].body.writes[0].update.name,/privateBanks\/azabu2027\/questions\/AZB1-001$/);
  assert.match(requests[3].body.writes[0].update.name,/privateBanks\/azabu2027$/);
  const meta = await api.fetchPrivateMockMeta('owner');
  assert.equal(meta.counts[1],1);
  const rows = await api.fetchPrivateMockBlock('owner',1,meta.updatedAt);
  assert.equal(rows.length,1,'ignore non-document entries and other import generations');
  assert.equal(rows[0].data,'{}');
  member.extraMaterials = true;
  sandbox.window.cbtUser = sandbox.auth.currentUser = member;
  assert.equal((await api.fetchPrivateMockMeta('member')).total,2);
  assert.equal((await api.fetchPrivateMockBlock('member',1,meta.updatedAt)).length,1);
  await assert.rejects(api.importPrivateMock('member',[[doc]],{},()=>{}),{code:'permission-denied'});
}

(async () => {
  await testFirestoreGateway();
  feature.updateAccess();
  await feature.renderHome();
  changeEdition();
  await el('privateMockImportButton').click();
  assert.equal(metaReads,0);
  assert.deepEqual(reads,[]);
  assert.equal(imports,0);
  assert.ok(hidden('privateMockSwitcher') && hidden('privateMockImport') && hidden('privateMockHome'));

  window.cbtUser = {uid:'owner'};
  feature.updateAccess();
  const cloud = window.cbtCloud;
  for(const missingCloud of [null,undefined,{}]){
    window.cbtCloud = missingCloud;
    await feature.renderHome(true);
    await el('privateMockImportButton').click();
    assert.ok(hidden('privateMockSwitcher'));
    assert.equal(el('privateMockStatus').textContent,'');
  }
  assert.equal(metaReads,0);
  assert.equal(imports,0);
  window.cbtCloud = cloud;
  metaError = {code:'unavailable'};
  await feature.renderHome();
  assert.match(el('privateMockStatus').textContent,/オンライン/);
  metaError = null;
  await feature.renderHome();
  assert.ok(hidden('privateMockSwitcher'));
  assert.equal(metaReads,2);

  for(const mutate of [
    (rows,block) => {if(block === 6)rows.pop();},
    (rows,block) => {if(block === 6)rows[0].uid = 'wrong';},
    (rows,block) => {if(block === 6)rows[0].answer = 'K';}
  ]){
    el('privateMockFiles').files = fixtureFiles(mutate);
    await el('privateMockImportButton').click();
    assert.equal(imports,0,'the entire import is validated before any write');
  }
  el('home').classList.add('hidden');
  el('privateMockFiles').files = fixtureFiles((rows,block) => {
    if(block === 1)for(const row of rows.slice(0,10))row.image_base64 = 'data:image/png;base64,'+'A'.repeat(150000);
  });
  await el('privateMockImportButton').click();
  assert.equal(imports,1);
  assert.match(el('privateMockImportStatus').textContent,/320問/);

  el('home').classList.remove('hidden');
  meta = {total:18,counts:{1:3,2:3,3:3,4:3,5:3,6:3},updatedAt:'fictional batch'};
  await feature.renderHome();
  assert.ok(!hidden('privateMockSwitcher'));
  changeEdition();
  assert.ok(!hidden('privateMockHome') && hidden('mock2026Home'));
  assert.deepEqual(reads,[],'question reads are lazy');
  const startControl = el('privateMockHome').children[2];
  for(const missingCloud of [null,undefined,{fetchPrivateMockMeta:cloud.fetchPrivateMockMeta}]){
    window.cbtCloud = missingCloud;
    await startControl.click();
    assert.ok(hidden('privateMockExam'));
    assert.equal(el('privateMockStatus').textContent,'');
  }
  window.cbtCloud = null;
  await feature.renderHome();
  assert.ok(hidden('privateMockSwitcher'));
  window.cbtCloud = cloud;
  await feature.renderHome();
  assert.ok(!hidden('privateMockSwitcher'),'redraw retries the metadata read after cloud initialization');
  assert.deepEqual(reads,[]);


  blockError = {code:'permission-denied'};
  await start();
  assert.match(el('privateMockStatus').textContent,/アクセス権/);
  blockError = null;
  await el('privateMockHome').children[5].children[1].click();
  assert.match(exam()[1].textContent,/問2/);
  assert.ok(hidden('home') && !hidden('privateMockExam'));
  assert.equal(exam()[3].children[0].disabled,false);
  assert.equal(exam()[3].children[1].disabled,false);
  answers()[0].click();
  confirm();
  assert.equal(explanation(),undefined);
  exam()[3].children[0].click();
  assert.match(exam()[1].textContent,/問1/);
  exam()[0].click();

  for(const block of [5,6]){
    chooseBlock(block);
    await start();
    assert.match(card()[0].textContent,/連問/);
    assert.equal(answers().length,10);
    assert.equal(answers()[9].children[0].textContent,'J');
    assert.equal(exam()[3].children[0].disabled,true);
    assert.equal(exam()[3].children[1].disabled,true);
    for(const control of exam()[3].children)control.events.click();
    assert.match(exam()[1].textContent,/問1/);
    answers()[9].click();
    exam()[0].click();
    await start();
    assert.equal(answers()[9]['aria-pressed'],'true','unconfirmed pick restored');
    confirm();
    assert.match(exam()[1].textContent,/問2/);
    assert.equal(explanation(),undefined);
    exam()[0].click();
    await start();
    assert.match(exam()[1].textContent,/問2/,'confirmed answer restores the frontier');
    answers()[0].click();
    confirm();
    assert.match(exam()[1].textContent,/問3/);
    assert.equal(explanation(),undefined);
    answers()[9].click();
    confirm();
    assert.match(exam()[1].textContent,/問1/);
    assert.ok(explanation().children.some(node => node.textContent === '架空の解説'));
    assert.ok(answers().every(node => node.disabled));
    exam()[3].children[1].click();
    assert.match(explanation().children[0].textContent,/不正解/);
    exam()[0].click();
  }
  assert.deepEqual(reads,[1,1,5,6]);
  assert.equal(JSON.parse(storage.get('togo_mock_azabu2027_block6_v1_owner')).answers['AZB6-002'].picked,'A');
  assert.ok([...storage.keys()].every(key => key.startsWith('togo_mock_azabu2027_')));

  const readsBeforeLocalImport = reads.length;
  chooseBlock(5);
  el('privateMockFiles').files = fixtureFiles();
  await el('privateMockImportButton').click();
  await feature.renderHome();
  await start();
  assert.equal(reads.length,readsBeforeLocalImport+1,'local import clears previously loaded blocks immediately');
  exam()[0].click();

  window.cbtUser = {uid:'member',allowed:true,extraMaterials:true};
  const registeredMeta = meta;
  meta = null;
  context.updateExtraMaterialsAccess();
  await feature.renderHome();
  assert.ok(hidden('privateMockSwitcher'),'initial visit before an import');
  meta = registeredMeta;
  await context.switchBook('mock');
  await feature.renderHome();
  assert.ok(!hidden('privateMockSwitcher') && hidden('privateMockImport'),'returning after a remote import reveals the switcher');
  assert.equal(imports,2);
  await el('privateMockImportButton').click();
  assert.equal(imports,2,'permitted non-admin cannot import');
  changeEdition();
  await start();
  assert.ok(!hidden('privateMockExam'));
  answers()[9].click();
  const memberKey = 'togo_mock_azabu2027_block1_v1_member';
  assert.equal(JSON.parse(storage.get(memberKey)).answers['AZB1-001'].picked,'J');
  const previousReads = reads.length;
  const previousMetaReads = metaReads;
  window.cbtUser.extraMaterials = false;
  context.updateExtraMaterialsAccess();
  assert.ok(hidden('privateMockSwitcher') && hidden('privateMockHome') && hidden('privateMockExam'));
  assert.ok(!hidden('home'));
  assert.equal(exam().length,0);
  await feature.renderHome();
  assert.equal(reads.length,previousReads);
  assert.equal(metaReads,previousMetaReads);

  window.cbtUser.extraMaterials = true;
  context.mockHomeSelected = true;
  context.updateExtraMaterialsAccess();
  await feature.renderHome();
  changeEdition();
  await start();
  assert.equal(metaReads,previousMetaReads+1);
  assert.equal(reads.length,previousReads+1,'questions are fetched again after permission is restored');
  assert.equal(answers()[9]['aria-pressed'],'true','personal progress survives permission changes');
  exam()[0].click();
  const readsBeforeRefresh = reads.length;
  await context.switchBook('mock');
  await feature.renderHome();
  await start();
  assert.equal(reads.length,readsBeforeRefresh,'an unchanged timestamp keeps cached questions');
  exam()[0].click();

  meta = {...meta,updatedAt:'replacement batch'};
  await context.switchBook('mock');
  await feature.renderHome();
  await start();
  assert.equal(reads.length,readsBeforeRefresh+1,'a new timestamp invalidates cached questions');
  exam()[0].click();
  chooseBlock(2);
  let releaseRead;
  const fetchBlock = window.cbtCloud.fetchPrivateMockBlock;
  window.cbtCloud.fetchPrivateMockBlock = (...args) => new Promise(resolve => {
    releaseRead = () => resolve(fetchBlock(...args));
  });
  const pending = start();
  window.cbtUser.extraMaterials = false;
  context.updateExtraMaterialsAccess();
  releaseRead();
  await pending;
  assert.ok(hidden('privateMockExam') && hidden('privateMockSwitcher'));
  assert.equal(exam().length,0,'a response in flight cannot reopen the revoked exam');
  const refusedReads=reads.length;
  await feature.openCommentQuestion('AZB2-002',()=>false);
  assert.equal(reads.length,refusedReads);
  assert.ok(hidden('privateMockExam'));

  window.cbtUser.extraMaterials=true;
  context.mockHomeSelected=true;
  feature.updateAccess();
  let releaseMeta;
  cloud.fetchPrivateMockMeta=()=>new Promise(resolve=>{releaseMeta=()=>resolve(meta);});
  const metadata=feature.renderHome();
  let attempt=0;
  const jump=uid=>{
    const id=++attempt;
    return feature.openCommentQuestion(uid,()=>id===attempt);
  };
  const commentMounts=[];
  window.questionComments={unmount(){},mount:(_node,uid,{open})=>commentMounts.push([uid,open])};
  const first=jump('AZB2-001');
  const latest=jump('AZB2-002');
  assert.match(el('privateMockStatus').textContent,/模試情報を読み込み中/);
  assert.equal(reads.length,refusedReads);
  releaseMeta();
  await metadata;
  assert.equal(el('privateMockEdition').value,'2026');
  assert.match(el('privateMockStatus').textContent,/問題を読み込み中/);
  const doubleTap=jump('AZB2-002');
  releaseRead();
  const beforeScroll=scrolls;
  await Promise.all([first,latest,doubleTap]);
  assert.equal(reads.length,refusedReads+1,'double tap shares the block read');
  assert.equal(scrolls,beforeScroll+1,'only the current jump opens the exam');
  assert.equal(el('privateMockEdition').value,'2027');
  assert.match(exam()[1].textContent,/ブロック2　問2/);
  assert.equal(commentMounts.length,0);
  answers()[9].click();confirm();
  exam()[3].children[0].click();
  answers()[9].click();confirm();
  exam()[3].children[1].click();
  exam()[3].children[1].click();
  answers()[9].click();confirm();
  assert.deepEqual(commentMounts.at(-1),['AZB2-003',false]);
  exam()[3].children[0].click();
  assert.deepEqual(commentMounts.at(-1),['AZB2-002',true]);
  exam()[3].children[0].click();
  assert.deepEqual(commentMounts.at(-1),['AZB2-001',false]);
  exam()[0].click();
  await el('privateMockHome').children[5].children[1].click();
  assert.deepEqual(commentMounts.at(-1),['AZB2-002',false]);
  exam()[0].click();

  const interrupted=jump('AZB3-002');
  attempt++;
  releaseRead();
  await interrupted;
  assert.ok(hidden('privateMockExam'));

  const linked=jump('AZB5-003');
  releaseRead();
  await linked;
  assert.match(exam()[1].textContent,/問1/);
  assert.equal(toasts.at(-1),'この連問は順番に解くため、続きから開きます');
  for(let i=0;i<3;i++){answers()[9].click();confirm();}
  exam()[3].children[1].click();
  exam()[3].children[1].click();
  assert.deepEqual(commentMounts.at(-1),['AZB5-003',false],'a frontier fallback does not open the originally requested question’s comments');
  exam()[0].click();
  const notices=toasts.length;
  await jump('AZB5-002');
  assert.match(exam()[1].textContent,/問2/);
  assert.ok(explanation());
  assert.deepEqual(commentMounts.at(-1),['AZB5-002',true]);
  assert.equal(toasts.length,notices);
  exam()[0].click();

  await jump('AZB5-999');
  assert.equal(toasts.at(-1),'問題を開けませんでした');
  blockError={code:'unavailable'};
  const failed=jump('AZB4-001');
  releaseRead();
  await failed;
  assert.match(el('privateMockStatus').textContent,/オンライン/);
  assert.equal(toasts.at(-1),'問題を読み込めませんでした');
  console.log('PASS private mock: extra-material access and revocation, admin-only import, validation, bounded batches, lazy reads, restore, linked navigation, deferred review, 10 choices');
})().catch(error => {console.error(error);process.exitCode = 1;});
