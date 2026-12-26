const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');

const home=html.slice(html.indexOf('<section id="home">'),html.indexOf('<!-- STUDY PLAN -->'));
const sections=home.slice(home.indexOf('<div id="regularHome">'),home.indexOf('<div id="homeSettings">'));
const settings=home.slice(home.indexOf('<div id="homeSettings">'));
assert.match(sections,/<\/div>\s*<\/div>\s*<section id="bookComments"[^>]*><\/section>\s*$/,'regularHome closes before shared settings');
for(const id of ['statsBtn','studyTimeHome','accessAdminBtn','pushBtn','rankBtn','offlineStatus','offlineBulkSave',
  'cloudStatus','syncNowBtn','exportProgressBtn','syncBackupStatus','accountStatus','slowSec']){
  assert.ok(settings.includes(`id="${id}"`),id);
}
assert.match(settings,/<button class="mode hidden" id="accessAdminBtn"/);
assert.match(settings,/<button [^>]*id="listBtn" data-regular-home-only/);
assert.match(settings,/<div data-regular-home-only>\s*<label [^>]*for="fileInput"[\s\S]*?id="fileInput"[\s\S]*?id="resetStatsBtn"[\s\S]*?id="clearResumeBtn"/);

const source=html.slice(html.indexOf('  const regularHome=!mockHomeSelected'),html.indexOf("  el('mockHome').classList.toggle"));
assert.ok(source.includes('[data-regular-home-only]'));
for(const selected of ['none','mockHomeSelected','dictionaryHomeSelected','dentalMaterialsHomeSelected']){
  function element(){
    return {hidden:false,classList:{toggle(name,hidden){assert.equal(name,'hidden');this.hidden=hidden;}}};
  }
  const regular=element(),list=element(),localSettings=element();
  const ctx={mockHomeSelected:false,dictionaryHomeSelected:false,dentalMaterialsHomeSelected:false,
    el:id=>id==='homeSettings'?{querySelectorAll:()=>[list,localSettings]}:regular};
  ctx[selected]=true;
  vm.runInNewContext(source,ctx);
  for(const target of [regular,list,localSettings])assert.equal(target.classList.hidden,selected!=='none',selected);
}

assert.match(html,/el\('accessAdminBtn'\).classList.toggle\('hidden',!canManageUsers\(\)\)/);
assert.match(html,/el\('accessAdminBack'\).addEventListener\('click',renderHome\)/);
console.log('PASS shared home settings and regular-book-only controls');
