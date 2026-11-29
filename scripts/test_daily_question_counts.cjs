const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const line=marker=>source.slice(source.indexOf(marker)).split('\n')[0];
const at=(day,hour=10)=>new Date(2026,10,day,hour).getTime();
const now=at(30,12),storage=new Map(),nodes=new Map();
const scroller={scrollWidth:1230,clientWidth:340,scrollLeft:0};
const context={
  Date:class extends Date{static now(){return now;} constructor(...args){super(...(args.length?args:[now]));}},
  QUESTION_BOOK_KEYS:['book1','book2','answer1','answer2'],ANSWER_BOOK_KEYS:['answer1','answer2'],
  window:{cbtUser:{uid:'current'},TOGO_MOCK_SUBJECTS:{names:{a:'科目'}}},
  safeGet:key=>storage.get(key),
  studyChartRange:7,
  document:{querySelectorAll:()=>[]},
  el:id=>{if(!nodes.has(id))nodes.set(id,{style:{},parentElement:id==='studyTimeChart'?scroller:null});return nodes.get(id);},
  statsByBook:{},studyTime:{days:{}}
};
vm.createContext(context);
vm.runInContext(`
${slice('function dateKey(', 'function addStudyTime(')}
${slice('function formatStudyDuration(', 'function compactStudyTimePayload(')}
${line('function mockStorageKey(')}
${line('function mockSubjectKey(')}
${slice('const PRACTICE_PROGRESS_PREFIXES=', 'function mergePracticePayload(')}
${slice('function studyChartDayKeys(', 'function openStats(')}
`,context);
const plain=value=>JSON.parse(JSON.stringify(value));
const counts=()=>plain(context.dailyQuestionCounts(now));
const {studyTime,statsByBook}=context;
studyTime.days={
  '2026-11-30':{seconds:120,book1:120,questions:4},
  '2026-11-29':{seconds:600,book2:180,answer1:240,answer2:180,questions:1},
  '2026-11-23':{questions:2},
  '2026-12-01':{questions:50},
  '2026-11-31':{questions:50},
  '2026-11-28':{questions:NaN},
  '2026-11-27':{questions:-1}
};
statsByBook.book1={
  perQ:{q:{history:[{at:at(30),skip:true},{at:at(29)},{at:0},{at:NaN},{at:at(30,13)}]}},
  rankAttempts:[{u:'q',a:at(30)-1},{u:'q',a:at(29)},{u:'q',a:at(29)+10},{u:'rankOnly',a:at(28)},{u:'invalid',a:-1}]
};
statsByBook.book2={perQ:{q:{history:[{at:at(30)}]}}};
statsByBook.answer1={perQ:{q:{history:[{at:at(29)}]}}};
statsByBook.answer2={rankAttempts:[{u:'q',a:at(29)}]};
assert.deepEqual(counts(),{
  days:{'2026-11-30':4,'2026-11-29':4,'2026-11-28':1,'2026-11-23':2},
  materials:{book1:4,book2:1,answer:2,dictionary:0,dentalMaterials:0,mock:0},
  unassigned:4
},'daily total takes the higher count, history includes skips, and overlapping logs count once');

for(const prefix of ['togo_dictionary2_progress_v1_','togo_dictionary3_mock1_progress_v1_','togo_dictionary3_mock2_progress_v1_','togo_dental_materials_forms_progress_v1_']){
  storage.set(prefix+'current',{answers:{q:{attempts:[{at:at(30)},{at:at(30)},{at:Infinity},{at:at(31)},{at:0}]}}});
  storage.set(prefix+'other',{answers:{q:{attempts:[{at:at(30)}]}}});
  storage.set(prefix+'local',{answers:{q:{attempts:[{at:at(30)}]}}});
}
storage.set(context.mockStorageKey(1),{updatedAt:at(30),answers:{
  1:{answered:true,updatedAt:at(30)},2:{answered:false,updatedAt:at(30)},3:{answered:true},4:{answered:true,updatedAt:0}
}});
storage.set(context.mockStorageKey(6),{answers:{1:{answered:true,updatedAt:at(29)}}});
storage.set(context.mockSubjectKey('科目'),{updatedAt:at(29),answers:{
  '1:1':{answered:true},'2:1':{answered:true,updatedAt:at(30)},'3:1':{answered:true,updatedAt:at(31)}
}});
assert.deepEqual(counts(),{
  days:{'2026-11-30':14,'2026-11-29':6,'2026-11-28':1,'2026-11-23':2},
  materials:{book1:4,book2:1,answer:2,dictionary:6,dentalMaterials:2,mock:4},
  unassigned:4
},'dictionary sources and mock modes add only valid saved answers for the current owner');

assert.doesNotMatch(source,/id="studyQuestionsChart"/);
const breakdown=slice('id="studyQuestionsBreakdown">','<p class="study-time-note">');
for(const [label,timeId,material] of [
  ['問題集1','studyTimeBook1','book1'],
  ['問題集2','studyTimeBook2','book2'],
  ['CBT ANSWER','studyTimeAnswer','answer']
]){
  assert.equal(breakdown.split(label).length,2);
  assert.ok(breakdown.includes(`<div>${label}<b id="${timeId}">0分</b><b id="studyQuestions-${material}">0問</b></div>`));
}
for(const [label,material] of [['CBT辞典','dictionary'],['歯科理工','dentalMaterials'],['麻布模試','mock']]){
  assert.ok(breakdown.includes(`<div>${label}<b id="studyQuestions-${material}">0問</b></div>`));
}
const lineStyle=source.match(/\.study-chart-line\{([^}]+)\}/)[1];
assert.match(source,/\.study-chart-day strong\{[^}]*font-size:9px;[^}]*white-space:nowrap;/);
assert.match(source,/\.study-chart-day small\{[^}]*display:block;/);
assert.ok(Number(lineStyle.match(/--line-top-padding:(\d+)px/)[1])>3.5+1.5/2);
assert.ok(lineStyle.includes('top:calc(34px + var(--line-top-padding))'));
assert.ok(lineStyle.includes('height:calc(100% - 59px - var(--line-top-padding))'));

for(const range of [7,30,30,7]){
  const keys=plain(context.studyChartDayKeys('2026-01-03',range));
  assert.equal(keys.length,range);
  assert.equal(keys[0],range===7?'2025-12-28':'2025-12-05');
  assert.equal(keys.at(-1),'2026-01-03');
  assert.equal(new Set(keys).size,range);
  context.studyChartRange=range;
  scroller.scrollLeft=200;
  context.renderStudyTime();
  assert.equal(scroller.scrollLeft,range===30?890:0);
  const chart=nodes.get('studyTimeChart').innerHTML;
  assert.equal((chart.match(/class="study-chart-day/g)||[]).length,range);
  assert.match(chart,/<svg class="study-chart-line"/);
  assert.match(chart,/preserveAspectRatio="none"/);
  const dots=[...chart.matchAll(/<circle cx="([\d.]+)%" cy="([\d.]+)%" r="3.5">/g)];
  assert.equal(dots.length,range);
  assert.equal(chart.match(/<polyline points="([^"]+)"/)[1].split(' ').length,range);
  const dayLabels=[...chart.matchAll(/title="([^"]+)" aria-label="\1"/g)];
  assert.equal(dayLabels.length,range);
  assert.equal(dayLabels.at(-1)[1],'11/30 2分・14問');
  assert.match(chart,/<strong>10分<small>6問<\/small><\/strong><div class="study-chart-bar"><i style="height:100%"/);
  const heights=dots.map(dot=>Number(dot[2]));
  assert.equal(heights.at(-1),0);
  assert.ok(heights.slice(0,-1).every(y=>y>0),'max question count is the highest point even when another bar is taller');
  assert.equal(heights.at(-4),100,'zero questions sit at the baseline');
  dots.forEach((dot,index)=>assert.ok(Math.abs(Number(dot[1])-(index+0.5)/range*100)<1e-9));
  assert.equal((chart.match(/<strong>\d+分<small>\d+問<\/small><\/strong>/g)||[]).length,range);
  assert.equal(nodes.get('studyTimeChartTitle').textContent,`直近${range}日の勉強時間と問題数`);
  assert.equal(nodes.get('studyQuestionsToday').textContent,'14問');
  assert.equal(nodes.get('studyQuestionsWeek').textContent,'21問');
  assert.equal(nodes.get('studyQuestionsTotal').textContent,'23問');
  assert.equal(nodes.get('studyTimeBook1').textContent,'2分');
  assert.equal(nodes.get('studyTimeBook2').textContent,'3分');
  assert.equal(nodes.get('studyTimeAnswer').textContent,'7分');
  for(const [material,count] of Object.entries(counts().materials)){
    assert.equal(nodes.get(`studyQuestions-${material}`).textContent,`${count}問`);
  }
  assert.equal(nodes.get('studyQuestions-unassigned').textContent,'4問');
  assert.equal(nodes.get('studyQuestionsUnassignedCard').hidden,false);
}
const monthKeys=context.studyChartDayKeys('2026-11-30',30);
const wideLabels={'2026-11-29':200,'2026-11-30':200};
const monthChart=nodes.get('studyTimeChart');
context.renderStudyChart(monthChart,'2026-11-30',monthKeys,key=>wideLabels[key]?181*60:0,wideLabels);
assert.equal(monthChart.style.minWidth,'1230px');
assert.equal((monthChart.innerHTML.match(/<strong>181分<small>200問<\/small><\/strong>/g)||[]).length,2);
context.renderStudyQuestions('2026-11-30',{...counts(),unassigned:0});
assert.equal(nodes.get('studyQuestionsUnassignedCard').hidden,true);
console.log('PASS daily questions: daily maxima, deduplicated book history, current-owner materials, date validation, combined chart ranges and independent scales.');
