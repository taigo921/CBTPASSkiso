const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};
assert.ok(source.includes('id="adminStudySec"'));
const ctx={Map,Set,console,Date,Number,String,Object,Array,Math};vm.createContext(ctx);
vm.runInContext(slice('function dateKey(','function addStudyTime(').replace(/^/,''),ctx);
vm.runInContext(slice('function cloudStudyDays(','async function renderAdminStudyRecords('),ctx);
const now=new Date('2026-12-11T12:00:00').getTime(),day=d=>new Date(d+'T10:00:00').getTime();
const data={
  studyTime:{days:{'2026-12-11':{seconds:1800,questions:10},'2026-12-01':{seconds:600,questions:2},'2027-01-01':{seconds:99,questions:9}}},
  books:{book1:{rankAttempts:[...Array(12)].map((_,i)=>({u:'q'+i,a:day('2026-12-11')})).concat([{i:'legacy-1',a:day('2026-12-11')}])}},
  practiceSets:{dictionary2:{answers:{A:{attempts:[{at:day('2026-12-10')},{at:day('2026-12-11')}]}}}},
  mockExams:{1:{updatedAt:day('2026-12-09'),answers:{1:{answered:true},2:{answered:false}}}}
};
const s=ctx.summarizeCloudStudy(data,now);
assert.equal(s.today.seconds,1800);assert.equal(s.today.questions,13,'max(10,12)+1 practice');
assert.equal(s.week.questions,15);assert.equal(s.week.seconds,1800);
assert.equal(s.total.seconds,2400,'future days ignored');assert.equal(s.total.questions,17);
assert.equal(s.lastDay,'2026-12-11');
assert.equal(ctx.summarizeCloudStudy({},now).lastDay,null);
// cloud API: admin-only, reads users and chunks, no writes
const api=vm.runInContext('({'+slice('    fetchAllStudyRecords:','    setUserBlocked:')+'})',ctx);
const admin={uid:'owner'},member={uid:'m'};let reads=[];
ctx.canManageUsers=u=>u?.uid==='owner';
ctx.readCloudProgress=async(ref,snap)=>{reads.push(ref.uid);if(ref.uid==='bad')throw Error('x');return {studyTime:{days:{}}};};
ctx.db={collection(name){return {doc(uid){return {uid};},async get(o){assert.equal(name,'users');assert.equal(o.source,'server');return {forEach(fn){for(const id of ['a','bad'])fn({id,data:()=>({username:id,email:id+'@x'})});}};}};}};
(async()=>{
  ctx.auth={currentUser:member};await assert.rejects(api.fetchAllStudyRecords());assert.equal(reads.length,0);
  ctx.auth={currentUser:admin};const rows=await api.fetchAllStudyRecords();
  assert.equal(rows.map(r=>r.uid).join(),'a,bad');assert.equal(rows[1].error,true);assert.ok(rows[0].data.studyTime);
  console.log('PASS admin study records: per-day time/questions summary, admin-only fetch, unreadable users reported');
})().catch(e=>{console.error(e);process.exitCode=1;});
