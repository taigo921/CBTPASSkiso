const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html=read('index.html');
const feature=read('features/question-accuracy/question-accuracy.js');
const dictionary=read('features/dictionary-practice/dictionary-practice.js');
const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end));
const plain=value=>JSON.parse(JSON.stringify(value));
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(){
  let now=Date.parse('2026-12-31T00:00:00Z');
  const listeners=new Map();
  const ctx=vm.createContext({
    Date:class extends Date{static now(){return now;}},
    navigator:{onLine:true},
    window:{addEventListener:(type,fn)=>listeners.set(type,fn)},
    document:{createElement:element},
    mockQuestions:block=>block===1?[{no:1,answer:'B'},{no:2,answer:'D'}]:[],
    canUseExtraMaterials:()=>ctx.window.cbtUser?.extraMaterials===true,
    console
  });
  vm.runInContext(slice('const ROUTE_BOOK_KEYS=', 'const isAnswerBook=')+
    slice('function safeQuestionStatCount(', 'function questionAccuracyText(')+feature,ctx);
  return {ctx,api:ctx.window.questionAccuracy,advance:ms=>now+=ms,listeners,fire:type=>listeners.get(type)()};
}

function element(tag='div'){
  return {
    tag,children:[],hidden:true,isConnected:true,textContent:'',
    classList:{add(){}},setAttribute(){},
    append(...nodes){this.children.push(...nodes);},
    appendChild(node){this.append(node);},
    replaceChildren(){this.children=[];}
  };
}
const labels=node=>node.children[0]?.children.map(child=>child.textContent);

function verifyCorrectedBookAnswers(){
  const {api}=fixture();
  const firstId='ANS3-E-2-4-11-008',secondId='ANS3-E-2-4-11-009';
  const ordinaryId='ANS3-E-2-4-11-010';
  const aggregate=perQ=>plain(api.aggregate([{books:{answer3:{perQ}}}]).extra);
  for(const last of [attempt=>({h:attempt,history:[{picked:'A'}]}),
    attempt=>({history:[{picked:'A'},attempt]})]){
    assert.deepEqual(aggregate({
      [firstId]:{c:5,...last({picked:'D',correct:true})},
      [secondId]:{w:4,...last({picked:'D',correct:false})},
      [ordinaryId]:{c:3,w:2,...last({picked:'A',correct:false})}
    }),{[firstId]:[0,1,1],[secondId]:[1,1,1],[ordinaryId]:[3,5,1]});
    assert.deepEqual(aggregate({
      [firstId]:{w:5,...last({picked:'B',correct:false})},
      [secondId]:{c:4,...last({picked:null,skip:true})}
    }),{[firstId]:[1,1,1],[secondId]:[0,1,1]});
    assert.deepEqual(aggregate({[firstId]:{c:5,w:2,...last({correct:true,skip:false})}}),{});
  }
  assert.deepEqual(aggregate({[firstId]:{c:5,w:2},[secondId]:{c:4,w:3}}),{});
  const questions=JSON.parse(read('data/answer3-E2-4-9-11.json'));
  for(const id of [firstId,secondId]){
    const {answer}=questions.find(question=>question.uid===id);
    assert.deepEqual(aggregate({[id]:{h:{picked:answer}}}),{[id]:[1,1,1]});
  }
}

function verifyAggregate(){
  const {api}=fixture();
  const first={
    uid:'private',username:'private',perQ:{'B3-001':{c:99},'ANS6-2010-47-1':{c:99}},
    books:{
      book1:{perQ:{'B3-001':{c:2,w:1},'B3-002':{fav:true},'B3-003':{c:-8,w:'NaN'},'B3-004':{c:{toString:'bad'},w:'2.8'},'__proto__':{c:4},'bad-123':{c:4},'B3-005/':{c:4}}},
      book2:{perQ:{'E2-1-001':{correct:3,wrong:2}}},
      answer6:{perQ:{'ANS6-2010-47-1':{c:1,w:0}}},
      unknown:{perQ:{'UNKNOWN-1':{c:2}}}
    },
    practiceSets:{
      dictionary2:{answers:{A001:{attempts:[{correct:true},{correct:false},{correct:1},null]},A002:{attempts:[{correct:'true'}],lastCorrect:true}},favorites:{A003:true}},
      dictionary3Mock1:{answers:{'001':{lastCorrect:false}}},
      dictionary3Mock2:{answers:{'266-4':{lastCorrect:true},'bad-001':{lastCorrect:true}}},
      dentalMaterials:{answers:{'FORM-003':{attempts:[{correct:true}]},'OTHER-003':{lastCorrect:true}}}
    },
    mockExams:{1:{answers:{1:{answered:true,picked:'B'},2:{answered:false,picked:'D'},3:{answered:true,picked:'A'}}}},
    mockSubjects:{1:{answers:{2:{answered:true,picked:'D'}}}}
  };
  const second={
    books:{book1:{perQ:{'B3-001':{correct:1,wrong:4},'B3-002':{fav:true}}}},
    mockExams:{1:{answers:{1:{answered:true,picked:'C'}}}}
  };
  assert.deepEqual(plain(api.aggregate([first,second])),{
    all:{'B3-001':[3,8,2],'B3-004':[0,2,1],'E2-1-001':[3,5,1]},
    extra:{'ANS6-2010-47-1':[1,1,1],'DICT2-A001':[1,2,1],'DICT3-M1-001':[0,1,1],'DICT3-M2-266-4':[1,1,1],
      'DENTAL-MATERIALS-003':[1,1,1],'AZA-1-1':[1,2,2]}
  });
  assert.deepEqual(plain(api.aggregate([{perQ:{'B3-001':{correct:2,wrong:1},'ANS6-2010-47-1':{c:1,w:2}}}])),{
    all:{'B3-001':[2,3,1]},extra:{'ANS6-2010-47-1':[1,3,1]}
  });
  const ordinary={perQ:{'B3-001':{c:2,w:1}}};
  const perQ=Object.fromEntries(Array.from({length:10000},(_,i)=>[
    i<5000?'B3-'+(10000+i):'FAKE-'+i,{c:1}
  ]));
  const boundary=api.aggregate([{perQ},ordinary]);
  assert.equal(Object.keys(boundary.all).length,5001);
  assert.equal(Object.keys(boundary.extra).length,5000);
  assert.deepEqual(plain(boundary.extra['FAKE-9999']),[1,1,1]);
  perQ['FAKE-10000']={c:1};
  assert.deepEqual(plain(api.aggregate([{perQ},ordinary])),{all:{'B3-001':[2,3,1]},extra:{}});
  const maxLengthId='X'.repeat(22)+'-1';
  assert.deepEqual(plain(api.aggregate([{perQ:{[maxLengthId]:{c:1},[maxLengthId+'0']:{c:1}}}])),{
    all:{},extra:{[maxLengthId]:[1,1,1]}
  });
  const correctedIds=[
    'DENTAL-MATERIALS-031','DENTAL-MATERIALS-039','DENTAL-MATERIALS-040',
    'DICT3-M1-021','DICT3-M1-111','DICT3-M1-151','DICT3-M1-248-1','DICT3-M1-267-2',
    'DICT3-M2-047','DICT3-M2-063','DICT3-M2-115','DICT3-M2-137','DICT3-M2-186',
    'DICT3-M2-197','DICT3-M2-203','DICT3-M2-218','DICT3-M2-224'
  ];
  const practiceSets={},uids=[];
  for(const [asset,source] of [['exercises','dictionary2'],['mock-exams',''],['dental-materials','dentalMaterials']]){
    for(const item of JSON.parse(read(`dictionary-assets/${asset}/manifest.json`)).items){
      const set=practiceSets[source||`dictionary3Mock${item.mock}`]??={answers:{}};
      set.answers[item.sourceId]={attempts:[{picked:item.answer,correct:false}]};
      uids.push(item.uid);
    }
  }
  const rows=plain(api.aggregate([{practiceSets}])).extra;
  assert.deepEqual(Object.keys(rows).sort(),uids.sort());
  assert.deepEqual(Object.keys(rows).filter(uid=>rows[uid][0]===1).sort(),correctedIds);
  for(const uid of uids)assert.deepEqual(rows[uid].slice(1),[1,1]);
  assert.deepEqual(plain(api.aggregate([{practiceSets:{dentalMaterials:{answers:{
    'FORM-031':{attempts:[{picked:'A',correct:true},{picked:'B',correct:1}]},
    'FORM-039':{lastPicked:'A',lastCorrect:true},
    'FORM-040':{lastPicked:'A',lastCorrect:false}
  }}}}])).extra,{'DENTAL-MATERIALS-031':[0,1,1],'DENTAL-MATERIALS-039':[0,1,1],'DENTAL-MATERIALS-040':[1,1,1]});
}

async function verifyDisplay(){
  const {ctx,api,advance,listeners,fire}=fixture();
  const pending=[];
  ctx.window.cbtUser={extraMaterials:false};
  ctx.window.cbtCloud={fetchQuestionAccuracy:scope=>new Promise((resolve,reject)=>pending.push({scope,resolve,reject}))};
  const a=element(),b=element(),extra=element(),azb=element();
  api.mount(a,'B3-001');
  api.mount(b,'B3-002');
  api.mount(extra,'AZA-1-1');
  api.mount(azb,'AZB1-001');
  assert.deepEqual(labels(a),['みんなの正答率','読み込み中…']);
  assert.equal(a.hidden,false);
  assert.equal(extra.hidden,true);
  assert.equal(azb.hidden,true);
  await flush();
  assert.deepEqual(pending.map(item=>item.scope),['all']);
  pending[0].resolve({'B3-001':[18,28,9]});
  await flush();
  assert.deepEqual(labels(a),['みんなの正答率 64%','9人・28回中18回正解']);
  assert.deepEqual(labels(b),['みんなの正答率 —','まだ集計がありません']);
  ctx.navigator.onLine=false;
  api.mount(a,'B3-001');
  assert.equal(a.hidden,false);
  assert.deepEqual(labels(a),['みんなの正答率 64%','9人・28回中18回正解']);
  assert.equal(listeners.has('offline'),false);
  assert.equal(listeners.has('online'),false);
  api.unmount(b);
  assert.equal(b.hidden,true);
  assert.equal(labels(b),undefined);
  ctx.window.cbtUser.extraMaterials=true;
  api.mount(extra,'AZA-1-1');
  await flush();
  pending[1].reject(Error('permission-denied'));
  await flush();
  assert.equal(extra.hidden,true);
  advance(59999);
  api.mount(extra,'AZA-1-1');
  await flush();
  assert.equal(pending.length,2);
  advance(1);
  api.mount(extra,'AZA-1-1');
  await flush();
  assert.equal(pending[2].scope,'extra');
  ctx.window.cbtUser.extraMaterials=false;
  api.updateAccess();
  pending[2].resolve({'AZA-1-1':[1,1,1]});
  await flush();
  assert.equal(extra.hidden,true);
  advance(29*60*1000);
  api.mount(a,'B3-001');
  await flush();
  assert.equal(pending.length,4,'expired standard scope refetched independently');
  assert.deepEqual(labels(a),['みんなの正答率 64%','9人・28回中18回正解']);
  pending[3].reject(Error('offline'));
  await flush();
  assert.equal(a.hidden,false);
  assert.deepEqual(labels(a),['みんなの正答率 64%','9人・28回中18回正解']);
  advance(60000);
  api.mount(a,'B3-001');
  a.isConnected=false;
  const detached=labels(a);
  pending[4].resolve({'B3-001':[2,2,2]});
  await flush();
  assert.ok(detached);
  assert.equal(labels(a),undefined,'detached mount discarded');
  a.isConnected=true;
  fire('question-comments-auth-reset');
  api.mount(a,'B3-001');
  pending[5].resolve(null);
  await flush();
  assert.equal(a.hidden,true);
  advance(59999);
  api.mount(a,'B3-001');
  assert.equal(pending.length,6);
  assert.equal(a.hidden,true);
  advance(1);
  api.mount(a,'B3-001');
  assert.equal(a.hidden,false);
  advance(59999);
  api.mount(a,'B3-001');
  assert.equal(pending.length,7);
  advance(1);
  api.mount(a,'B3-001');
  assert.equal(pending.length,8);
  pending[7].resolve({'B3-001':[1,2,1]});
  await flush();
  pending[6].resolve({'B3-001':[99,99,99]});
  await flush();
  assert.deepEqual(labels(a),['みんなの正答率 50%','1人・2回中1回正解']);
  advance(30*60*1000);
  api.mount(a,'B3-001');
  fire('question-comments-auth-reset');
  assert.equal(a.hidden,true);
  api.mount(a,'B3-001');
  pending[8].resolve({'B3-001':[99,99,99]});
  await flush();
  assert.deepEqual(labels(a),['みんなの正答率','読み込み中…']);
  pending[9].resolve({'B3-001':[1,2,1]});
  await flush();
  assert.deepEqual(labels(a),['みんなの正答率 50%','1人・2回中1回正解']);
}

async function verifyCloud(){
  const {ctx,advance}=fixture();
  const admin={uid:'admin',admin:true,emailVerified:true,allowed:true,extraMaterials:true};
  const member={uid:'learner',email:'allowed',emailVerified:true,allowed:true,getIdTokenResult:async()=>({claims:{email:'allowed',email_verified:true}})};
  const profile=(email,c)=>({email,books:{book1:{perQ:{'B3-001':{c}}}}});
  const profiles={learner:{...profile('allowed',10),progressDataV2:{}},old:{email:'allowed',progressDataV1:'packed'},blocked:profile('allowed',5),outsider:profile('unknown',9)};
  const reads=[],batches=[],warnings=[];
  let updatedAt,failAccuracy=false,onRead,readProgress,rankingError;
  const freshProfiles={};
  const setUser=user=>{ctx.accessEpoch++;ctx.auth.currentUser=ctx.window.cbtUser=user;};
  Object.assign(ctx,{
    accessEpoch:0,auth:{},schoolLocked:false,schoolRestriction:()=>false,
    canManageUsers:user=>!!user?.admin,isAllowedEmail:async email=>email==='allowed',
    firebase:{firestore:{FieldValue:{serverTimestamp:()=>42}}},
    decodeCloudProgress:row=>{
      if(row.progressDataV1==='broken')throw Error('bad V1');
      return row.progressDataV1?profile(row.email,2):row;
    },
    readCloudProgress:async(ref,snapshot)=>{
      if(readProgress)return readProgress(ref,snapshot);
      assert.equal(ref.id,'learner');
      assert.equal(snapshot.data(),profiles.learner);
      return profile('allowed',1);
    },
    leaderboardPublicSummary:data=>({answered:data.books?.book1.perQ['B3-001'].c||0}),
    console:{warn:(...args)=>warnings.push(args)},
    db:{
      collection(name){
        return {
          doc(id){return {name,id,async get(options){
            assert.equal(options.source,'server');
            reads.push(`${name}/${id}`);
            onRead?.(name,id);
            if(name==='users')return {exists:Object.hasOwn(freshProfiles,id),data:()=>freshProfiles[id]};
            return {exists:updatedAt!==undefined,data:()=>updatedAt===undefined?undefined:{data:'{"B3-001":[1,2,1]}',updatedAt:{toMillis:()=>updatedAt}}};
          }};},
          async get(options){
            assert.equal(options.source,'server');
            reads.push(name);
            onRead?.(name);
            const rows={users:profiles,accessControl:{blocked:{blocked:true}},leaderboard:{blocked:{},...('damaged' in profiles?{damaged:{}}:{})}}[name];
            return {forEach:fn=>Object.entries(rows).forEach(([id,row])=>fn({id,data:()=>row}))};
          }
        };
      },
      batch(){
        const ops=[];
        return {set:(ref,value)=>ops.push([ref.name,ref.id,plain(value)]),
          delete:ref=>ops.push([ref.name,ref.id]),
          async commit(){
            if(rankingError&&ops[0][0]==='leaderboard')throw rankingError;
            if(failAccuracy&&ops[0][0]==='questionAccuracy')throw Object.assign(Error(),{code:'permission-denied'});
            batches.push(ops);
          }};
      }
    }
  });
  vm.runInContext(slice('const MEMBER_PROGRESS_MAX_ENTRIES=','function progressEntryCount(')+slice('function recordText(','function leaderboardProfile(')+slice('  const questionCommentIndex=', '  window.cbtCloud = {')+
    'window.cbtCloud={'+slice('    refreshLeaderboardMembers:', '    fetchAccessUsers:')+
    slice('    fetchQuestionCommentCounts:', '    fetchQuestionComments:')+'};',ctx);
  const api=ctx.window.cbtCloud;
  setUser(member);
  await assert.rejects(api.refreshQuestionAccuracy(),/管理者専用/);
  await assert.rejects(api.refreshLeaderboardMembers(),/管理者専用/);
  await assert.rejects(api.fetchQuestionAccuracy('extra'),{code:'access'});
  assert.deepEqual(reads,[]);
  assert.equal(await api.fetchQuestionAccuracy('all'),null);
  updatedAt=ctx.Date.now();
  assert.deepEqual(plain(await api.fetchQuestionAccuracy('all')),{'B3-001':[1,2,1]});
  member.extraMaterials=true;
  onRead=()=>{member.extraMaterials=false;};
  await assert.rejects(api.fetchQuestionAccuracy('extra'),{code:'access'});
  onRead=null;
  setUser(admin);
  reads.length=0;
  await api.refreshQuestionAccuracy();
  assert.deepEqual(reads,['questionAccuracy/all']);
  advance(6*60*60*1000-1);
  reads.length=0;
  await api.refreshQuestionAccuracy();
  assert.deepEqual(reads,['questionAccuracy/all']);
  assert.deepEqual(batches,[]);
  advance(1);
  reads.length=0;
  await api.refreshQuestionAccuracy();
  assert.deepEqual(reads,['questionAccuracy/all','users','accessControl']);
  assert.deepEqual(batches.pop(),[
    ['questionAccuracy','all',{data:'{"B3-001":[3,3,2]}',updatedAt:42}],
    ['questionAccuracy','extra',{data:'{}',updatedAt:42}]
  ]);
  onRead=name=>{if(name==='users')setUser(member);};
  await assert.rejects(api.refreshQuestionAccuracy(),/ログインが変更されました/);
  assert.deepEqual(batches,[]);
  setUser(admin);
  onRead=null;
  failAccuracy=true;
  reads.length=0;
  await api.refreshLeaderboardMembers();
  assert.deepEqual(reads.sort(),['accessControl','leaderboard','users']);
  assert.deepEqual(batches,[[['leaderboard','learner',{answered:1,updatedAt:42}],
    ['leaderboard','old',{answered:0,updatedAt:42}],['leaderboard','blocked']]]);
  assert.deepEqual(warnings,[['question accuracy publish error','permission-denied']]);

  failAccuracy=false;
  batches.length=0;
  warnings.length=0;
  reads.length=0;
  profiles.damaged={...profile('allowed',20),progressDataV2:{}};
  profiles.badV1={email:'allowed',progressDataV1:'broken'};
  freshProfiles.learner={...profile('allowed',4),progressDataV2:{generation:'new'}};
  freshProfiles.damaged={...profiles.damaged};
  const attempts=[];
  readProgress=(ref,snapshot)=>{
    attempts.push([ref.id,snapshot.data()]);
    if(snapshot.data()===freshProfiles.learner)return profile('allowed',4);
    throw Error('inconsistent chunks');
  };
  await api.refreshLeaderboardMembers();
  assert.deepEqual(attempts,[
    ['learner',profiles.learner],['learner',freshProfiles.learner],
    ['damaged',profiles.damaged],['damaged',freshProfiles.damaged]
  ]);
  assert.deepEqual(reads.filter(name=>name.startsWith('users/')),['users/learner','users/damaged']);
  assert.deepEqual(warnings,[['member progress read failed',1]]);
  const accuracyBatch=[
    ['questionAccuracy','all',{data:'{"B3-001":[6,6,2]}',updatedAt:42}],
    ['questionAccuracy','extra',{data:'{}',updatedAt:42}]
  ];
  assert.deepEqual(batches,[[['leaderboard','learner',{answered:4,updatedAt:42}],
    ['leaderboard','old',{answered:0,updatedAt:42}],['leaderboard','badV1',{answered:0,updatedAt:42}],
    ['leaderboard','blocked']],accuracyBatch]);

  const firestoreError=Object.assign(Error(),{code:'unavailable'});
  const normalRead=readProgress;
  for(const phase of ['first','profile','retry']){
    batches.length=0;
    reads.length=0;
    readProgress=(ref,snapshot)=>{
      if(phase==='first'||(phase==='retry'&&snapshot.data()===freshProfiles[ref.id]))throw firestoreError;
      return normalRead(ref,snapshot);
    };
    onRead=(name,id)=>{if(phase==='profile'&&name==='users'&&id)throw firestoreError;};
    await assert.rejects(api.refreshLeaderboardMembers(),error=>error===firestoreError);
    assert.deepEqual(batches,[]);
    assert.deepEqual(reads.filter(name=>name.startsWith('users/')),phase==='first'?[]:['users/learner']);
  }

  onRead=null;
  readProgress=normalRead;
  rankingError=Object.assign(Error(),{code:'resource-exhausted'});
  await assert.rejects(api.refreshLeaderboardMembers(),error=>error===rankingError);
  assert.deepEqual(batches,[accuracyBatch]);
}

function verifyThrottle(){
  const setup=()=>{
    const env=fixture();
    Object.defineProperty(env.ctx,'localStorage',{get(){assert.fail('refresh must not access localStorage');}});
    vm.runInContext('let _questionAccuracyRefreshAt=null;'+slice('function shouldRefreshQuestionAccuracy(', 'function cloudSyncSoon('),env.ctx);
    return env;
  };
  const first=setup();
  assert.equal(first.ctx.shouldRefreshQuestionAccuracy(),true);
  assert.equal(first.ctx.shouldRefreshQuestionAccuracy(),false);
  assert.equal(setup().ctx.shouldRefreshQuestionAccuracy(),true);
  first.advance(30*60*1000-1);
  assert.equal(first.ctx.shouldRefreshQuestionAccuracy(),false);
  first.advance(1);
  assert.equal(first.ctx.shouldRefreshQuestionAccuracy(),true);
}

function verifyEntryPoints(){
  assert.match(html,/<script\b[^>]*\bsrc="features\/question-accuracy\/question-accuracy\.js\?v=[^"]+"[^>]*><\/script>/);
  assert.ok(html.includes('.mock-result+.question-progress,.dictionary-result+.question-progress{margin-top:12px;}'));
  for(const [result,slot] of [['qProgress','quiz'],['mockExamResult','mockExam'],['mockSubjectResult','mockSubject'],['dictionaryResult','dictionary']]){
    assert.match(html,new RegExp(`id="${result}"[^>]*></div>\\s*<div id="${slot}QuestionAccuracy" hidden>`));
  }
  assert.match(slice('function renderQuestion(', 'function submit(skip)'),/questionAccuracy\?\.unmount\(el\('quizQuestionAccuracy'\)\)/);
  assert.match(slice('function submit(skip)', 'function finish('),/if\(noback&&!skip\)\{[^}]+return;\s*\}[\s\S]+questionAccuracy\?\.mount\(el\('quizQuestionAccuracy'\),q\.uid\)/);
  assert.match(html,/if\(item\.classList\.toggle\('open'\)\)\{\s*window\.questionAccuracy\?\.mount\(accuracy,r\.uid\)/);
  assert.match(html,/if\(mockExamState\.answered&&!mockForwardOnly\(\)\)showMockResult\(\);\s*else\{\s*window\.questionAccuracy\?\.unmount/);
  assert.match(slice('function openMockExplanation(', 'function showMockResult('),/renderMockExplanationImages\(q,openComments\)/);
  const mockExplanation=slice('function renderMockExplanationImages(', 'function openMockExplanation(');
  assert.ok(mockExplanation.includes('const uid=`AZA-${selectedMockBlock}-${q.no}`;'));
  assert.match(mockExplanation,/window\.questionAccuracy\?\.mount\(el\('mockExamQuestionAccuracy'\),uid\)/);
  assert.match(html,/if\(showResult&&!emptyWrongOnly\)\{[^}]+\}[^\n]+\n\s*window\.questionAccuracy\?\.mount/);
  assert.match(dictionary,/dictionaryResult'\)\.classList\.add\('hidden'\);[\s\S]+questionAccuracy\?\.unmount/);
  assert.match(dictionary,/result\.classList\.remove\('hidden'\);[\s\S]+questionAccuracy\?\.mount\(\$\('dictionaryQuestionAccuracy'\),item\.uid\)/);
  assert.doesNotMatch(read('features/private-mock/private-mock.js'),/questionAccuracy/);
  assert.match(html,/await operation;[\s\S]+if\(window\.cbtUser\?\.uid===uid&&window\.cbtCloud\?\.refreshQuestionAccuracy&&canManageUsers\(\)&&shouldRefreshQuestionAccuracy\(\)\)/);
}

(async()=>{
  verifyAggregate();
  verifyCorrectedBookAnswers();
  await verifyDisplay();
  await verifyCloud();
  verifyThrottle();
  verifyEntryPoints();
  console.log('PASS question accuracy totals, manifests, display, caching, auth and admin refresh');
})().catch(error=>{console.error(error);process.exitCode=1;});
