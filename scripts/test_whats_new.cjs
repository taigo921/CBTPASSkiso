const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const source=fs.readFileSync(path.join(root,'features/whats-new/whats-new.js'),'utf8');
const storage=new Map();
const switched=[];
const bulkKey='togo_whats_new_read_v1_2026-12-20-offline-bulk';
const firstId='2026-12-20-azabu2027';
const firstKey='togo_whats_new_read_v1_'+firstId;
const fixtureNotices=[
  {id:'future',date:'2026-12-21',title:'Future notice'},
  {id:'older',date:'2026-11-20',title:'<b>Older notice</b>',body:'<img src=x onerror=alert(1)>'},
  {id:'expired',date:'2026-11-19',title:'Expired notice'}
];

function start(user,fixtures=[]){
  const elements=new Map();
  const listeners=new Map();
  let day=20;
  const document={
    hidden:false,
    addEventListener:(type,listener)=>listeners.set(type,listener),
    getElementById(id){
      if(!elements.has(id)){
        elements.set(id,{
          hidden:true,
          textContent:'',
          set innerHTML(_){assert.fail('Notice content must use textContent');}
        });
      }
      return elements.get(id);
    },
    querySelector:()=>null,
    querySelectorAll:()=>[]
  };
  const context=vm.createContext({
    document,
    window:{cbtUser:user},
    localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
    switchBook:book=>switched.push(book),
    isAccessOwner:()=>false,
    isAnswerBook:()=>false,
    el:()=>({classList:{contains:()=>true}}),
    activeBook:'book1',
    mockHomeSelected:false,
    dictionaryHomeSelected:false,
    dentalMaterialsHomeSelected:false,
    Date:class extends Date{
      constructor(...args){super(...(args.length?args:[2026,11,day,12]));}
    }
  });
  vm.runInContext(html.slice(html.indexOf('function dateKey('),html.indexOf('function addStudyTime(')),context);
  vm.runInContext(html.slice(html.indexOf('function canUseExtraMaterials('),html.indexOf('function isLeaderboardMember(')),context);
  assert.match(source,/const WHATS_NEW = \[/);
  const fixturesJson=fixtures.map(item=>JSON.stringify(item)).join(',');
  vm.runInContext(source.replace(/\n  \];/,fixturesJson?',\n'+fixturesJson+'\n  ];':'\n  ];'),context);
  return {
    window:context.window,
    refresh:()=>vm.runInContext('updateExtraMaterialsAccess(false)',context),
    setDay:value=>{day=value;},
    setVisibility:hidden=>{
      document.hidden=hidden;
      listeners.get('visibilitychange')();
    },
    banner:document.getElementById('whatsNew'),
    title:document.getElementById('whatsNewTitle'),
    body:document.getElementById('whatsNewBody'),
    action:document.getElementById('whatsNewAction'),
    close:document.getElementById('whatsNewClose')
  };
}

assert.match(html,/<section id="home">\s*<aside id="whatsNew"[^>]+hidden>/);
assert.match(html,/<button[^>]+id="whatsNewClose"[^>]+aria-label="お知らせを閉じる"/);
const app=start(null,fixtureNotices);
app.refresh();
assert.equal(app.banner.hidden,true,'anonymous users see no notice');
app.window.cbtUser={uid:'learner'};
app.refresh();
assert.equal(app.banner.hidden,false);
assert.equal(app.title.textContent,'オフライン保存をまとめてできるようになりました');
assert.match(app.body.textContent,/まとめて保存/);
assert.equal(app.action.hidden,true);
app.close.onclick();
assert.equal(storage.get(bulkKey),'1');
assert.equal(app.title.textContent,fixtureNotices[1].title,'extra notice requires permission, future notice stays hidden');
assert.equal(app.body.textContent,fixtureNotices[1].body,'markup is displayed literally');
assert.equal(app.action.hidden,true,'action is optional');

app.window.cbtUser.extraMaterials=true;
app.refresh();
assert.equal(app.title.textContent,'麻布CBT模試2027を追加しました','latest eligible unread notice replaces the older one');
assert.equal(app.body.textContent,'320問をテキスト形式で解けます。模試タブの「年度」から選んでください。ブロック5・6は戻れない連問です。');
assert.equal(app.action.textContent,'模試を開く');
assert.equal(app.action.hidden,false);
app.window.cbtUser.extraMaterials=false;
app.refresh();
assert.equal(app.title.textContent,fixtureNotices[1].title,'revoking permission hides the extra notice');
app.window.cbtUser.extraMaterials=true;
app.refresh();
app.close.onclick();
assert.equal(storage.get(firstKey),'1');
assert.equal(app.title.textContent,fixtureNotices[1].title,'closing reveals the next eligible unread notice');
app.close.onclick();
assert.equal(app.banner.hidden,true,'notices older than 30 days are excluded');

const reopened=start({uid:'other-learner',extraMaterials:true},fixtureNotices);
reopened.refresh();
assert.equal(reopened.banner.hidden,true,'the same device keeps read state across users and reloads');
storage.clear();
const action=start({uid:'learner',extraMaterials:true});
action.refresh();
assert.equal(action.action.hidden,true,'the new notice precedes the mock announcement');
action.close.onclick();
assert.equal(action.action.hidden,false);
action.action.onclick();
assert.equal(action.banner.hidden,true);
assert.equal(storage.get(firstKey),'1');
assert.deepEqual(switched,['mock'],'the action calls the existing book switcher');

const rollover=start({uid:'learner'},[fixtureNotices[1]]);
rollover.refresh();
assert.equal(rollover.banner.hidden,false,'a 30-day-old notice is still visible');
rollover.setDay(21);
rollover.setVisibility(true);
assert.equal(rollover.banner.hidden,false,'moving to the background leaves the banner unchanged');
rollover.setVisibility(false);
assert.equal(rollover.banner.hidden,true,'returning to the foreground hides the now-expired notice');
console.log('PASS home notices: eligibility, expiry, foreground refresh, text rendering, dismissal, and tab action');

const comments=start({uid:'learner'});
comments.setDay(26);
comments.refresh();
assert.equal(comments.title.textContent,'問題ごとにコメントできるようになりました');
assert.match(comments.body.textContent,/質問や考えを共有/);
assert.equal(comments.action.hidden,true);
comments.close.onclick();
assert.equal(storage.get('togo_whats_new_read_v1_2026-12-26-question-comments'),'1');
