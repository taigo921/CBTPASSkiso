const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const href='https://example.test/CBTPASSkiso/index.html';
const cacheName='cbtpass-offline-v1';
const key=file=>new URL(file,href).href;
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function start({online=true,supported=true,controlled=true}={}){
  const elements={offlineStatus:{},offlineBulkSave:{hidden:true}};
  const saved=new Map();
  const requests=[];
  const toasts=[];
  const pending=new Map();
  const listeners={};
  const workerListeners=[];
  const serviceWorker={
    controller:controlled?{}:null,
    addEventListener(event,listener,options){
      assert.equal(event,'controllerchange');
      workerListeners.push({listener,once:options?.once});
    },
    register:async()=>({update:async()=>{}})
  };
  const navigator={onLine:online,serviceWorker};
  const cache={
    match:async request=>saved.get(request.url),
    async put(request,response){
      assert.equal(new URL(request.url).search,'','the cache key must have no query');
      saved.set(request.url,response);
    }
  };
  const caches=supported?{open:async name=>{
    assert.equal(name,cacheName);
    return cache;
  }}:undefined;
  const context=vm.createContext({
    window:{caches,location:{href},addEventListener:(event,listener)=>{listeners[event]=listener;}},
    caches,navigator,Request,URL,AbortController,Response,
    document:{addEventListener:()=>{}},
    el:id=>elements[id],toast:message=>toasts.push(message),
    retryPendingCloudSync:()=>false,renderCloudStatus:()=>{},
    SERVICE_WORKER_BUILD:'test',setupAutoUpdateChecks:()=>{},
    autoUpdateApplying:false,autoUpdateReloadIssued:false,checkForAppUpdate:async()=>{},
    fetch(file,{signal}){
      assert.match(file,/^data\/[^?]+\.json$/);
      assert.ok(!saved.has(key(file)),'only missing files are fetched');
      assert.ok(!pending.has(file),'a file cannot be fetched twice concurrently');
      requests.push(file);
      return new Promise((resolve,reject)=>{
        const abort=()=>{pending.delete(file);reject(signal.reason);};
        signal.addEventListener('abort',abort,{once:true});
        pending.set(file,ok=>{
          signal.removeEventListener('abort',abort);
          pending.delete(file);
          resolve(new Response('[]',{status:ok?200:503}));
        });
      });
    }
  });
  const run=source=>vm.runInContext(source,context);
  run(html.slice(html.indexOf('const BOOKS = {'),html.indexOf('const ROUTE_BOOK_KEYS')));
  run(html.match(/^const OFFLINE_CACHE_NAME=.*$/m)[0]);
  run(html.slice(html.indexOf('const offlineCacheWrites='),html.indexOf('/* AUTO_UPDATE_LOGIC_START */')));
  run(html.slice(html.indexOf('async function setupOfflineSupport'),html.indexOf('// 同期先')));
  run(html.slice(html.indexOf("window.addEventListener('online',()=>{\n  if(retryPendingCloudSync"),html.indexOf('window.cbtStatsSummary=statsSummary')));
  const files=Array.from(run('offlineQuestionFiles()'));
  return {files,saved,requests,toasts,pending,navigator,listeners,run,
    async changeController(controller){
      serviceWorker.controller=controller;
      for(const entry of [...workerListeners]){
        if(entry.once)workerListeners.splice(workerListeners.indexOf(entry),1);
        await entry.listener();
      }
    },
    button:elements.offlineBulkSave,status:elements.offlineStatus};
}

(async()=>{
  assert.match(html,/<button[^>]*id="offlineBulkSave"[^>]*hidden>まとめて保存<\/button>/);
  const app=start();
  const {files,saved,requests,pending,button,status,toasts,run}=app;
  assert.equal(files.length,50);
  const bytes=files.reduce((total,file)=>total+fs.statSync(path.join(__dirname,'..',file)).size,0);
  const label=`全${files.length}ファイルで約${Math.round(bytes/1_000_000)}MB`;
  assert.ok(html.match(/<button[^>]*id="offlineBulkSave"[^>]*>/)[0].includes(`title="${label}。`));
  console.log(`Offline bulk size: ${files.length} files, ${bytes} bytes`);
  const missing=files.slice(-4);
  for(const file of files.slice(0,-5))saved.set(key(file),new Response('[]'));
  await run(`cacheQuestionResponse(${JSON.stringify(files.at(-5))},new Response('[]'));finishOfflineQuestionCache()`);
  await run('renderOfflineStatus()');
  assert.equal(button.hidden,false);
  assert.match(status.textContent,/46\/50/);

  const firstRun=run('saveOfflineQuestions()');
  await run('saveOfflineQuestions()');
  await tick();
  assert.equal(button.disabled,true);
  assert.match(status.textContent,/保存中 46\/50/);
  assert.deepEqual(requests,missing.slice(0,3));
  pending.get(missing[0])(true);
  await tick();
  assert.match(status.textContent,/保存中 47\/50/);
  assert.deepEqual(requests,missing);
  for(const [file,finish] of pending)finish(file!==missing[1]);
  await firstRun;
  assert.equal(button.hidden,false);
  assert.equal(button.disabled,false);
  assert.match(status.textContent,/49\/50/);
  assert.equal(toasts.at(-1),'一部保存できませんでした。もう一度押してください');

  const retry=run('saveOfflineQuestions()');
  await tick();
  assert.deepEqual(requests,[...missing,missing[1]]);
  pending.get(missing[1])(true);
  await retry;
  assert.ok(files.every(file=>saved.has(key(file))));
  assert.equal(button.hidden,true);
  assert.match(status.textContent,/完了/);
  assert.equal(toasts.at(-1),'📥 オフライン用の問題データをすべて保存しました');

  const disconnected=start({online:false});
  await disconnected.run('renderOfflineStatus()');
  await disconnected.run('saveOfflineQuestions()');
  assert.equal(disconnected.button.hidden,true);
  assert.equal(disconnected.requests.length,0);
  disconnected.navigator.onLine=true;
  disconnected.listeners.online();
  await tick();
  const interrupted=disconnected.run('saveOfflineQuestions()');
  await tick();
  assert.equal(disconnected.pending.size,3);
  disconnected.navigator.onLine=false;
  disconnected.listeners.offline();
  assert.equal(disconnected.button.hidden,true);
  await interrupted;
  assert.equal(disconnected.pending.size,0);
  assert.equal(disconnected.requests.length,3,'offline cancels in-flight requests and stops the queue');
  disconnected.navigator.onLine=true;
  disconnected.listeners.online();
  await tick();
  assert.equal(disconnected.button.hidden,false);
  assert.equal(disconnected.button.disabled,false);

  const uncontrolled=start({controlled:false});
  await uncontrolled.run('setupOfflineSupport()');
  await uncontrolled.run('renderOfflineStatus()');
  assert.equal(uncontrolled.button.hidden,true,'an uncontrolled page cannot offer bulk saving');
  await uncontrolled.run('saveOfflineQuestions()');
  assert.equal(uncontrolled.requests.length,0);
  await uncontrolled.changeController({});
  assert.equal(uncontrolled.button.hidden,false,'claiming the page enables bulk saving');
  await uncontrolled.changeController(null);
  for(const file of uncontrolled.files)uncontrolled.saved.set(key(file),new Response('[]'));
  await uncontrolled.run('renderOfflineStatus()');
  assert.match(uncontrolled.status.textContent,/50\/50/);
  assert.doesNotMatch(uncontrolled.status.textContent,/完了/,'cached files alone do not make the page offline-ready');
  await uncontrolled.changeController({});
  assert.match(uncontrolled.status.textContent,/完了/,'claiming the page rechecks readiness');
  assert.equal(uncontrolled.button.hidden,true,'a complete cache needs no save button');

  const unsupported=start({supported:false});
  await unsupported.run('renderOfflineStatus()');
  assert.equal(unsupported.button.hidden,true);
  assert.match(unsupported.status.textContent,/利用できません/);
  console.log('PASS offline bulk: missing files, exact cache keys, concurrency, retry, offline abort, controller changes, and unsupported browsers');
})().catch(error=>{console.error(error);process.exitCode=1;});
