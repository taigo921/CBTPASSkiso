// Exercise the admin screens and ranking refresh with untrusted Firestore records.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
// Avoid the Unicode surrogate properties that are buggy in older Safari.
assert.doesNotMatch(html,/\\p\{(?:Surrogate|Cs)\}/);
const accuracy=fs.readFileSync(path.join(root,'features/question-accuracy/question-accuracy.js'),'utf8');
function slice(from,to){
  const start=html.indexOf(from),end=html.indexOf(to,start+from.length);
  assert.ok(start>=0&&end>start,from);
  return html.slice(start,end);
}
const source=[
  slice('const ROUTE_BOOK_KEYS=','const isAnswerBook='),
  slice('function safeQuestionStatCount(','function questionAccuracyText('),
  slice('function dateKey(','function addStudyTime('),
  slice('function formatStudyDuration(','function formatMinutesSeconds('),
  slice('function latestQuestionOutcome(','function fullStatsPayload('),
  slice('function mergeStatsTarget(','function mockKeyFor('),
  slice('function mockKeyFor(','function progressBackupData('),
  slice('function mergeCloudPayloads(',"el('syncNowBtn').addEventListener"),
  slice('function cloudStudyDays(','function studyChartWeekStart('),
  slice('function safeAvatar(','function fileAsDataUrl('),
  slice('async function renderAccessAdmin(',"el('accessAdminBtn').addEventListener"),
  slice('function leaderboardDateKey(','async function renderLeaderboard('),
  slice('  async function sha256(','  window.cbtHash ='),
  slice('  function progressChunkRef(','  const privateMockDocuments='),
  slice('  function questionAccuracyRef(','  window.cbtCloud = {'),
  accuracy,
  'window.cbtCloud={'+slice('    readLatest:','    refreshAdminVerification:')+
    slice('    publishLeaderboard:','    refreshLeaderboardMembers:')+slice('    refreshLeaderboardMembers:','    setUserBlocked:')+
    'refreshAdminVerification:async()=>{}};'
].join('\n;\n');
const fixedTime=new Date(2027,0,2,12).getTime();
const element=()=>({children:[],style:{},textContent:'',append(...children){this.children.push(...children);}});
const allow=['first@example.test','second@example.test','member@example.test'];
const prototypeKeys=`JSON.stringify([Object.getOwnPropertyNames(Object.prototype),Object.getOwnPropertyNames(Object)])`;

function setup(email,patch){
  const els={},warnings=[],oldRow={username:'公開済み'};
  const tables={users:{},leaderboard:{crafted:oldRow},accessControl:{},activity:{},materialAccess:{},questionAccuracy:{}};
  const progressChunks={};
  const snapshot=(id,value)=>({id,exists:value!==undefined,data:()=>value});
  const db={
    collection:name=>({
      async get(){return {forEach:fn=>Object.entries(tables[name]).forEach(([id,value])=>fn(snapshot(id,value)))};},
      doc:id=>({name,id,async get(){return snapshot(id,tables[name][id]);},
        collection:collectionName=>({
          async get(){return {forEach(){}};},
          doc:chunkId=>({async get(options){
            assert.equal(collectionName,'progressChunks');
            assert.equal(options.source,'server');
            return snapshot(chunkId,progressChunks[id]?.[chunkId]);
          }})
        })})
    }),
    async runTransaction(update){
      return update({get:ref=>ref.get({source:'server'}),set:(ref,value)=>{tables[ref.name][ref.id]=value;}});
    },
    batch(){
      const ops=[];
      return {set:(ref,value)=>ops.push([ref,value]),delete:ref=>ops.push([ref]),async commit(){
        for(const [ref,value] of ops){
          if(ref.name!=='leaderboard'||!value)continue;
          assert.ok(value.username.isWellFormed()&&value.username.length<=16);
          for(const count of [value.answered,value.correct,value.bestStreak,value.dayStreak,value.game.xp]){
            assert.ok(Number.isSafeInteger(count)&&count>=0,'valid Firestore integer');
          }
        }
        for(const [ref,value] of ops){
          if(value)tables[ref.name][ref.id]=value;
          else delete tables[ref.name][ref.id];
        }
      }};
    }
  };
  const admin={uid:'owner',email:allow[2]};
  const ctx=vm.createContext({db,auth:{currentUser:admin},accessEpoch:0,window:{cbtUser:admin,addEventListener(){}},
    firebase:{firestore:{FieldValue:{serverTimestamp:()=>fixedTime}}},
    crypto:webcrypto,TextEncoder,Blob,progressChunks,assertChunkCount:count=>assert.ok(count>=1&&count<=12),ALLOW:allow.map(email=>createHash('sha256').update(email).digest('hex')),
    console:{warn:(...args)=>warnings.push(args)},el:id=>els[id]??=element(),document:{createElement:element},
    canManageUsers:()=>true,canViewLeaderboard:()=>true,maintenanceUsers:[],renderMaintenanceTargets(){},
    markNewLoginDevices:devices=>devices,loginDeviceWarnings:()=>({warnings:[]}),
    activityIsInactive:()=>false,formatActivityJst:()=>'',mockQuestions:()=>[]});
  vm.runInContext(`Date.now=()=>${fixedTime};const emptyStats=()=>({perQ:{},rankAttempts:[]});`+source,ctx);
  // Create every record in the app's realm so inherited writes affect the prototypes under test.
  tables.users=vm.runInContext(`
    const day='2027-01-01',at=new Date(2027,0,1,12).getTime(),bad={toString:1};
    function record(username,email,id,c,w){
      return {username,email,books:{book1:{perQ:{[id]:{c,w,h:{correct:true,at}}},rankAttempts:[]}},
        studyTime:{days:{[day]:{seconds:1200,questions:c+w}}},game:{xp:10}};
    }
    const crafted=record('細工した人',${JSON.stringify(email)},'B3-003',5,5);
    function packCrafted(fields,record=crafted,uid='crafted'){
      const text=JSON.stringify({version:1,data:fields});
      const chunks=splitCloudProgressText(text),generation=cloudProgressGeneration(text);
      assertChunkCount(chunks.length);
      record.progressDataV2={version:2,generation,chunkCount:chunks.length,charLength:text.length};
      progressChunks[uid]=Object.fromEntries(chunks.map((data,index)=>[
        'chunk'+index,{version:2,generation,index,data}
      ]));
      delete record.books;
      delete record.studyTime;
    }
    const first=record('利用者A','first@example.test','B3-001',8,2);
    packCrafted({books:first.books,studyTime:first.studyTime},first,'first');
    ${patch}
    ({first,crafted,second:record('利用者B','second@example.test','B3-001',4,6)})
  `,ctx);
  return {ctx,els,tables,warnings,oldRow};
}

const oversize={studyError:true,progressError:true,studyTotal:'0分・0問'};
const cases=[
  ['username object','crafted.username=bad;', {name:'名前未登録',rankingName:'名無し'}],
  ['email object','crafted.email=bad;', {invalidEmail:true}],
  ['avatar object','crafted.avatar=bad;', {}],
  ['lastDay object','crafted.books.book1.lastDay=bad;', {rankingError:true}],
  ['long name',"crafted.username='x'.repeat(900000);", {name:'x'.repeat(16)}],
  ['ordinary emoji',"crafted.username='さくら🌸';", {name:'さくら🌸'}],
  ['emoji boundary',"crafted.username='a'.repeat(15)+'😀😀';", {name:'a'.repeat(15)}],
  ['16 emoji',"crafted.username='😀'.repeat(16);", {name:'😀'.repeat(8)}],
  ['chunked lone surrogate',`packCrafted({username:'a'.repeat(15)+'\\uD83D',
    books:crafted.books,studyTime:crafted.studyTime});`, {rankingName:'a'.repeat(15)}],
  ['email suffix',"crafted.email+=' '.repeat(310)+'x';", {excluded:true}],
  ['chunk generation mismatch',`
    packCrafted({books:crafted.books});
    crafted.studyTime={days:{[day]:{seconds:5400,questions:40}}};
    progressChunks.crafted.chunk0.generation+='-stale';
  `, {studyError:true,progressError:true,studyTotal:'1時間30分・40問'}],
  ['chunked large perQ',`
    Object.assign(crafted.books.book1.perQ,Object.fromEntries(Array.from({length:100001},
      (_,i)=>['q'+i,0])));
    packCrafted({books:crafted.books,studyTime:crafted.studyTime});
  `, {...oversize,shape:'Object.keys(data.books.book1.perQ).length',size:100002}],
  ['chunked long perQ string',`
    crafted.books.book2={perQ:'x'.repeat(100001)};
    packCrafted({books:crafted.books,studyTime:crafted.studyTime});
  `, {...oversize,shape:'data.books.book2.perQ.length',size:100001,selfRead:true}],
  ['chunked large practice answers',`
    packCrafted({books:crafted.books,studyTime:crafted.studyTime,
      practiceSets:{dictionary2:{answers:Array(100001).fill(0)}}});
  `, {...oversize,shape:'data.practiceSets.dictionary2.answers.length',size:100001}],
  ['legacy long answers string',`
    crafted.progressDataV1=JSON.stringify({version:1,data:{books:crafted.books,
      practiceSets:{dictionary2:{answers:'x'.repeat(100001)}}}});
    delete crafted.studyTime;
    delete crafted.books;
  `, {studyError:true,studyTotal:'0分・0問',accuracyExcluded:true}],
  ['packed long perQ string',`
    crafted.progressDataV1=JSON.stringify({version:1,data:{books:{book2:{perQ:'x'.repeat(100001)}}}});
  `, {studyError:true,studyTotal:'20分・10問',accuracyExcluded:true,ranking:[10,5,100]}],
  ['direct long practice answers with empty pack',`
    crafted.practiceSets={dictionary2:{answers:'x'.repeat(100001)}};
    crafted.progressDataV1=JSON.stringify({version:1,data:{}});
  `, {studyError:true,studyTotal:'0分・0問',accuracyExcluded:true,ranking:[10,5,100]}],
  ['legacy long perQ string',`
    crafted.books.book1={perQ:'x'.repeat(100001),answered:10,correct:5};
  `, {studyError:true,studyTotal:'0分・0問',accuracyExcluded:true,ranking:[10,5,0]}],
  ['deep long retry string',`
    crafted.studyPlans={shared:{assignments:{[day]:{retry:'x'.repeat(800001)}}}};
  `, {studyError:true,studyTotal:'0分・0問',accuracyExcluded:true,ranking:[10,5,100]}],
  ...['__proto__','constructor'].map(key=>[key,`
    crafted.progressDataV1=JSON.stringify({version:1,data:{books:{book1:{perQ:{
      [${JSON.stringify(key)}]:{c:0,w:0,f:1,s:2,h:{correct:false,at}}
    }}}}});
  `,{}]),
  ['null perQ record',"crafted.books.book1.perQ['B3-003']=null;", {rankingError:true}],
  ['huge counts',"crafted.books.book1.perQ['B3-003'].c=1e300;crafted.game.xp=1e300;", {huge:true}],
  ['study seconds object','crafted.studyTime.days[day].seconds=bad;', {studyError:true,studyTotal:'0分・0問'}],
  ['rank attempt time object',"crafted.books.book1.rankAttempts=[{i:'attempt',a:bad}];", {studyError:true,studyTotal:'0分・0問'}],
  ['huge practice timestamp','crafted.practiceSets={dictionary2:{answers:{A001:{attempts:[{correct:true,at:1e300}]}}}};', {rankingError:true}]
];

async function check(email,patch,expected){
  const {ctx,els,tables,warnings,oldRow}=setup(email,patch);
  const before=vm.runInContext(prototypeKeys,ctx);
  const name=expected.name??'細工した人';
  await ctx.renderAccessAdmin();
  assert.deepEqual(els.accessAdminList.children.map(row=>row.children[0].textContent).sort(),[name,'利用者A','利用者B'].sort());
  assert.equal(els.accessAdminList.children.find(row=>row.children[0].textContent===name).children[1].textContent,
    expected.invalidEmail?'UID: crafted':expected.excluded?(email+' '.repeat(310)+'x').slice(0,320):email);
  const fetchStudyRecords=ctx.window.cbtCloud.fetchAllStudyRecords;
  ctx.window.cbtCloud.fetchAllStudyRecords=async()=>{
    const rows=await fetchStudyRecords();
    for(const row of rows)assert.ok(row.email.length<=320);
    return rows;
  };
  await ctx.renderAdminStudyRecords();
  const heads=els.adminStudyList.children.map(row=>row.children[0]);
  assert.deepEqual(heads.map(head=>head.children[0].textContent).sort(),[name,'利用者A','利用者B'].sort());
  for(const head of heads){
    const failed=head.children[0].textContent===name&&!!expected.studyError;
    assert.equal(head.children[1].textContent.includes('記録を読み取れませんでした'),failed);
    const total=head.children[2].children[2].children[0].textContent;
    assert.equal(total,failed?expected.studyTotal:'20分・10問');
  }
  await ctx.window.cbtCloud.refreshLeaderboardMembers();
  for(const [id,correct] of [['first',8],['second',4]]){
    const row=tables.leaderboard[id];
    assert.deepEqual([row.answered,row.correct,row.accuracy],[10,correct,100]);
  }
  const rank=tables.leaderboard.crafted;
  const member=allow.includes(email)&&!expected.invalidEmail&&!expected.excluded;
  if(!member)assert.equal(rank,undefined);
  else if(expected.rankingError||expected.progressError)assert.equal(rank,oldRow);
  else{
    assert.equal(rank.username,expected.rankingName??name);
    assert.equal(rank.avatar,'');
    if(expected.ranking)assert.deepEqual([rank.answered,rank.correct,rank.accuracy],expected.ranking);
    if(expected.huge)assert.deepEqual([rank.answered,rank.correct,rank.game.xp],Array(3).fill(Number.MAX_SAFE_INTEGER));
  }
  const warning=expected.progressError?'member progress read failed':expected.rankingError?'member ranking summary failed':null;
  assert.deepEqual(warnings,member&&warning?[[warning,1]]:[]);
  const totals=JSON.parse(tables.questionAccuracy.all.data);
  assert.deepEqual(totals['B3-001'],[12,20,2]);
  if(!member||expected.progressError||expected.accuracyExcluded)assert.equal(totals['B3-003'],undefined);
  else if(expected.name==='さくら🌸')assert.deepEqual(totals['B3-003'],[5,10,1]);
  if(member&&expected.shape){
    assert.equal(await vm.runInContext(`(async()=>{
      const ref=db.collection('users').doc('crafted');
      const snapshot=await ref.get(),root=snapshot.data();
      if('progressDataV1' in root)throw Error('Expected chunked-only storage');
      const text=Object.values(progressChunks.crafted).map(chunk=>chunk.data).join('');
      const data=decodeCloudProgress({...root,progressDataV1:text});
      return ${expected.shape};
    })()`,ctx),expected.size);
    if(expected.selfRead){
      assert.equal(await vm.runInContext(`(async()=>{
        window.cbtUser.uid='crafted';
        const ref=db.collection('users').doc('crafted'),snapshot=await ref.get();
        for(const data of [
          await readCloudProgress(ref,snapshot),
          await transactionCloudProgress({get:ref=>ref.get({source:'server'})},ref,snapshot),
          await window.cbtCloud.readLatest()
        ])if(!data||${expected.shape}!==${expected.size})return false;
        await window.cbtCloud.publishLeaderboard();
        return true;
      })()`,ctx),true);
      assert.equal(tables.leaderboard.crafted.username,name);
    }
  }
  assert.ok(tables.questionAccuracy.extra);
  assert.equal(vm.runInContext(prototypeKeys,ctx),before);
  const merged=JSON.parse(vm.runInContext(`
    const own={books:{book1:{perQ:{'B3-001':{c:3,w:1,h:{correct:true,at}}}}}};
    JSON.stringify(mergeCloudPayloads(own,own).books.book1);
  `,ctx));
  assert.deepEqual(Object.keys(merged.perQ),['B3-001']);
  assert.deepEqual([merged.answered,merged.correct,merged.accuracy],[4,3,100]);
}

function checkTimestampConversions(){
  const {ctx}=setup(allow[2],'');
  for(const size of [1,1000]){
    const result=vm.runInContext(`JSON.stringify((()=>{
      let mockCalls=0,practiceCalls=0;
      const mockAt=[at],practiceAt=[at];
      mockAt.toString=()=>{mockCalls++;return String(at);};
      practiceAt.toString=()=>{practiceCalls++;return String(at);};
      const questions=Array.from({length:${size}},(_,i)=>({no:i+1,answer:'A'}));
      mockQuestions=()=>questions;
      const mockExams={1:{updatedAt:mockAt,answers:Object.fromEntries(
        questions.map(({no})=>[no,{answered:true,picked:'A'}]))}};
      const practiceSets={dictionary2:{updatedAt:practiceAt,answers:Object.fromEntries(
        questions.map(({no})=>[no,{lastCorrect:true}]))}};
      const study=cloudStudyDays({mockExams});
      const studyCalls=mockCalls;mockCalls=0;
      const merged=mergePracticePayload({dictionary2:{updatedAt:0}},practiceSets);
      const mergeCalls=practiceCalls;practiceCalls=0;
      const ranking=supplementalLeaderboardStats({mockExams,practiceSets});
      return {calls:[studyCalls,mergeCalls,mockCalls,practiceCalls],
        studied:study[day].total,merged:Object.keys(merged.dictionary2.answers).length,
        ranked:ranking.correct};
    })())`,ctx);
    assert.deepEqual(JSON.parse(result),{calls:[1,2,1,1],studied:size,merged:size,ranked:size*2});
  }
}

(async()=>{
  checkTimestampConversions();
  for(const email of [allow[2],'outsider@example.test']){
    for(const [label,patch,expected] of cases){
      try{await check(email,patch,expected);}
      catch(error){throw Error(`${email}: ${label}`,{cause:error});}
    }
  }
  const {ctx}=setup(allow[2],`
    const perQ=Object.fromEntries(Array.from({length:27000},(_,i)=>['q'+i,
      {c:1,w:1,f:1,l:'correct',x:1,d:day,r:1,h:{correct:true,at},s:1,sd:day,ga:at,g:'A'}]));
    const answers=Object.fromEntries(Array.from({length:2000},(_,i)=>['q'+i,
      {attempts:[{picked:'A',correct:false,at},{picked:'B',correct:true,at}]}]));
    const packed=encodeCloudProgress({books:{book1:{perQ}},practiceSets:{dictionary2:{answers}}});
  `);
  assert.equal(vm.runInContext(`JSON.stringify(decodeCloudProgress(packed,true))
    ===JSON.stringify(decodeCloudProgress(packed))`,ctx),true);
  assert.equal(vm.runInContext(`
    const largeOwn=encodeCloudProgress({
      books:{book1:{perQ:{'B3-003':{c:5,w:5,h:{correct:true,at}}}}},
      sessions:{unused:'x'.repeat(100001)}
    });
    const noop=()=>{},ensureProgressBackup=noop,safeGet=()=>null,safeSet=noop;
    const mockFrontier=()=>0,STORE_SES_PREFIX='session:',mockExamState={index:0},selectedMockBlock=1;
    let mockProgress={};
    const statsByBook=Object.fromEntries(QUESTION_BOOK_KEYS.map(book=>[book,emptyStats()]));
    const activeBook='book1',studyPlans={},migrateGameData=noop,saveStats=noop;
    let stats;
    el('mockExam').classList={contains:()=>true};
    cbtMergeCloud(largeOwn);
    stats.perQ['B3-003'].correct;
  `,ctx),5);
  console.log(`PASS crafted records: ${cases.length*2} cases, admin screens, ranking, accuracy and sync`);
})().catch(error=>{console.error(error);process.exitCode=1;});
