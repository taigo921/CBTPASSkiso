const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};
const ctx={console,Date,Intl,Number,Math,String,Array,Object};vm.createContext(ctx);
vm.runInContext(slice('function timestampMillis(','function formatActivityJst('),ctx);
vm.runInContext(slice('const LOGIN_DEVICE_ID_KEY=','function formatJstMillis(')+slice('function formatJstMillis(','function formatActivityJst('),ctx);
const info=ua=>ctx.loginDeviceInfo({userAgent:ua});
assert.equal(info('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1').kind,'iPhone');
assert.equal(info('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/131 Mobile Safari/604.1').browser,'Chrome');
assert.equal(ctx.loginDeviceInfo({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15',platform:'MacIntel',maxTouchPoints:5,standalone:true}).kind,'iPad');
assert.equal(info('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36').kind,'Android');
assert.equal(info('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36 Edg/131').browser,'Edge');
assert.equal(info('').kind,'その他');
const day=864e5,now=Date.UTC(2026,11,11);
const ts=ms=>({toMillis:()=>ms});
let rows=ctx.markNewLoginDevices([{firstSeenAt:ts(now-30*day),lastSeenAt:ts(now-day),kind:'iPhone'},{firstSeenAt:ts(now-2*day),lastSeenAt:ts(now-day/2),kind:'Mac'}],now);
assert.equal(rows.length,2);assert.equal(rows[0].kind,'Mac');assert.equal(rows[0].isNew,true);assert.equal(rows[1].isNew,false);
rows=ctx.markNewLoginDevices([{firstSeenAt:ts(now-day),lastSeenAt:ts(now-day)}],now);assert.equal(rows[0].isNew,false,'first recorded device is not new');
rows=ctx.markNewLoginDevices([{firstSeenAt:ts(now-40*day),lastSeenAt:ts(now)},{firstSeenAt:ts(now-10*day),lastSeenAt:ts(now)}],now);assert.equal(rows.some(r=>r.isNew),false,'older than 7 days');
assert.equal(ctx.markNewLoginDevices([],now).length,0);
assert.equal(ctx.loginDeviceLabel({kind:'iPhone',browser:'Safari',standalone:true}),'iPhone・Safari（ホーム画面アプリ）');
const iphone=ctx.loginDeviceInfo({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1',screenWidth:932,screenHeight:430,pixelRatio:3,standalone:true});
assert.equal(iphone.screen,'430x932@3','short side first regardless of orientation');
assert.equal(ctx.loginDeviceInfo({userAgent:'',screenWidth:0,screenHeight:0,pixelRatio:2}).screen,undefined);
assert.equal(ctx.loginDeviceLabel({kind:'iPhone',browser:'Safari',standalone:true,screen:'390x844@3'}),'iPhone・Safari（ホーム画面アプリ）・画面390x844');
const W=list=>ctx.loginDeviceWarnings(list).warnings;
const P=(screen,standalone=true,browser='Safari')=>({kind:'iPhone',browser,standalone,screen});
const T=(screen,standalone=true)=>({kind:'iPad',browser:'Safari',standalone,screen});
assert.equal(W([P('390x844@3'),T('820x1180@2')]).length,0,'one iPhone and one iPad is normal');
assert.equal(W([P('390x844@3'),P('390x844@3',false),T('820x1180@2')]).length,0,'app and Safari on the same iPhone is normal');
assert.match(W([P('390x844@3'),P('430x932@3'),T('820x1180@2')])[0],/iPhoneが2台以上/);
assert.match(W([P(undefined),P(undefined),T(undefined)])[0],/同じ使い方/);
assert.equal(W([P('390x844@3'),P('430x932@3')]).length,0,'two devices are never red');
assert.equal(W([P('390x844@3'),{kind:'Android',browser:'Chrome'}]).length,0,'two devices are never red');
assert.equal(W([P('390x844@3'),P('390x844@3',false),T('820x1180@2')]).length,0);
assert.equal(ctx.loginDeviceWarnings([P('390x844@3'),P('390x844@3',false),T('820x1180@2')]).estimated,2);
assert.match(W([P('390x844@3'),T('820x1180@2'),{kind:'Android',browser:'Chrome'}])[0],/iPhone・iPad以外/);
const r=ctx.loginDeviceWarnings([P('390x844@3'),P('430x932@3'),T('820x1180@2')]);assert.equal(r.flagged.size,2,'only the iPhones are flagged');
console.log('PASS login devices: device kind/browser detection, new-device marking (not first, within 7 days), labels, screen size, iPhone+iPad baseline warnings');

async function verifyAccessAdminDevices(){
  const createElement=()=>({style:{},children:[],append(...children){this.children.push(...children);}});
  const list=createElement(),status=createElement();
  const devices=[P('390x844@3'),P('430x932@3'),T('820x1180@2')]
    .map((device,i)=>({...device,firstSeenAt:ts(now+i*day),lastSeenAt:ts(now+3*day)}));
  const viewer={uid:'viewer',username:'管理者本人',email:'admin@example.test',devices};
  const ordinary={uid:'ordinary',username:'通常ユーザー',devices:[]};
  const flagged={uid:'flagged',username:'確認対象ユーザー',devices};
  Object.assign(ctx,{
    document:{createElement},
    el:id=>id==='accessAdminList'?list:status,
    canManageUsers:()=>true,
    maintenanceUsers:[],
    renderMaintenanceTargets(){},
    activityIsInactive:()=>false,
    window:{cbtUser:{uid:viewer.uid},cbtCloud:{fetchAccessUsers:async()=>[ordinary,viewer,flagged]}}
  });
  vm.runInContext(slice('function formatActivityJst(','function hasBlockedLoginNotice('),ctx);
  vm.runInContext(slice('async function renderAccessAdmin()', "el('accessAdminBtn').addEventListener"),ctx);
  const deviceBox=row=>row.children.find(child=>child.className==='mock-note admin-devices');
  await ctx.renderAccessAdmin();
  assert.equal(status.textContent,'登録済み 3人・⚠ 端末の使い方が要確認：確認対象ユーザー');
  assert.deepEqual(list.children.map(row=>row.children[0].textContent),[flagged.username,ordinary.username,viewer.username]);
  const [flaggedRow,,viewerRow]=list.children;
  assert.equal(deviceBox(viewerRow),undefined);
  assert.deepEqual(viewerRow.children.map(child=>child.textContent),[
    viewer.username,viewer.email,'最終利用日時：記録なし（日本時間）','状態：利用中',
    '管理者（停止できません）','目立たずに停止','追加教材：管理者（常に利用可）'
  ]);
  const flaggedDevices=deviceBox(flaggedRow).children;
  assert.match(flaggedDevices[0].textContent,/ログイン端末：記録3件/);
  assert.match(flaggedDevices[1].textContent,/⚠ 要確認：/);
  assert.equal(flaggedDevices.filter(child=>child.className?.split(' ').includes('admin-device')).length,3);

  list.children.length=0;
  viewer.devices=null;
  flagged.devices=null;
  await ctx.renderAccessAdmin();
  assert.equal(deviceBox(list.children[1]),undefined);
  assert.match(deviceBox(list.children[2]).textContent,/ログイン端末：読み取れません/);
  console.log('PASS access admin devices: viewer excluded from device details, warnings and priority sorting');
}

verifyAccessAdminDevices().catch(error=>{console.error(error);process.exitCode=1;});
