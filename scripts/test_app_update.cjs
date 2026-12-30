const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../sw.js'),'utf8');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const handlers={},fetches=[],puts=[];
const cached={old:true};const cache={match:async()=>cached,put:async(r,v)=>puts.push(r.url)};
const ctx={self:{location:{origin:'https://app.test',href:'https://app.test/sw.js'},addEventListener:(n,fn)=>handlers[n]=fn},Request:class{constructor(url){this.url=url;}},URL,caches:{open:async()=>cache},fetch:async(r,o)=>{fetches.push([r.url,o?.cache]);return {ok:true,clone(){return this;}};},Promise};
vm.createContext(ctx);vm.runInContext(source,ctx);
async function verifyOneTimeDataPurge(){
 const workerUrl='https://app.test/toGO/sw.js';
 const dataUrl=new URL('./data/1-60.json',workerUrl).href;
 const entries=new Map([[dataUrl,{legacy:true}]]);
 const deleted=[];
 const cache={
   match:async request=>entries.get(request.url),
   put:async(request,response)=>{entries.set(request.url,response);},
   delete:async request=>{deleted.push(request.url);return entries.delete(request.url);}
 };
 async function install(script){
   let handler,completion;
   vm.runInNewContext(script,{
     self:{location:{href:workerUrl},skipWaiting:async()=>{},addEventListener(name,listener){
       if(name==='install')handler=listener;
     }},
     URL,Response,Request:class{constructor(url){this.url=new URL(url,workerUrl).href;}},
     caches:{open:async()=>cache},fetch:async()=>new Response('asset')
   });
   handler({waitUntil(promise){completion=promise;}});
   await completion;
 }
 await install(source);
 assert.ok(deleted.includes(dataUrl),'first install clears legacy question data');
 assert.equal(entries.has(dataUrl),false);
 const saved={downloaded:true};
 entries.set(dataUrl,saved);
 const firstInstallDeleteCount=deleted.length;
 await install(source.replace("APP_BUILD='20261230-dictionary-unanswered'","APP_BUILD='next-build'"));
 assert.equal(deleted.length,firstInstallDeleteCount,'a later build skips the completed purge');
 assert.equal(entries.get(dataUrl),saved,'a later install preserves downloaded question data');
}

(async()=>{
 await verifyOneTimeDataPurge();
 await vm.runInContext('warmCache([...APP_SHELL,...FIREBASE_SDKS])',ctx);
 const build=html.match(/const SERVICE_WORKER_BUILD='([^']+)'/)?.[1];
 assert.equal(build,'20261230-dictionary-unanswered');
 assert.equal(vm.runInContext('APP_BUILD',ctx),build);
 const pageUrl=new URL('https://app.test/toGO/index.html');
 const shellUrls=new Set(vm.runInContext('APP_SHELL',ctx).map(path=>new URL(path,pageUrl).href));
 const assets=[];
 for(const [,tag,attributes] of html.matchAll(/<(script|link)\b([^>]*)>/gi)){
   const attrs=new Map(Array.from(attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
     ([,name,doubleQuoted,singleQuoted,unquoted])=>[name.toLowerCase(),doubleQuoted??singleQuoted??unquoted]));
   const isScript=tag.toLowerCase()==='script';
   if(!isScript&&!attrs.get('rel')?.toLowerCase().split(/\s+/).includes('stylesheet'))continue;
   const path=attrs.get(isScript?'src':'href');
   if(path===undefined)continue;
   const url=new URL(path,pageUrl);
   if(url.origin!==pageUrl.origin)continue;
   assert.deepEqual(url.searchParams.getAll('v'),[build],`${path} must use SERVICE_WORKER_BUILD`);
   assert.ok(shellUrls.has(url.href),`${path} must be in APP_SHELL`);
   assets.push([url.href,{}]);
 }
 assert.ok(assets.length>0,'found same-origin scripts and stylesheets');
 const appShellCount=vm.runInContext('APP_SHELL.length',ctx);
 assert.equal(fetches.length,appShellCount,'existing app shell gets refreshed while cached SDKs remain');assert.ok(fetches.every(x=>x[1]==='reload'));
 function dispatch(path,options={}){
   let reply;
   const background=[];
   const request={url:new URL(path,'https://app.test/').href,method:'GET',...options};
   handlers.fetch({request,respondWith:promise=>reply=promise,waitUntil:promise=>background.push(promise)});
   return {reply,background,url:request.url};
 }

 await dispatch('/',{mode:'navigate'}).reply;
 assert.equal(fetches.at(-1)[1],'no-store');

 const fresh={ok:true,clone(){return this;}};
 const onlineFetch=async(request,options)=>{
   fetches.push([request.url,options?.cache]);
   return fresh;
 };
 ctx.fetch=onlineFetch;
 for(const [path,options] of assets){
   const fetchCount=fetches.length,putCount=puts.length;
   const {reply,background}=dispatch(path,options);
   assert.equal(await reply,cached,`${path} returns the exact cached version`);
   assert.equal(fetches.length,fetchCount,'exact cache hit skips the network');
   assert.equal(puts.length,putCount,'exact cache hit skips cache writes');
   assert.equal(background.length,0);
 }

 const unversioned=[
   ['/app-script',{destination:'script'}],
   ['/app.css',{}]
 ];
 for(const [path,options] of unversioned){
   const {reply,background,url}=dispatch(path,options);
   assert.equal(await reply,fresh,`${path} returns the network version despite an old cache entry`);
   assert.deepEqual(fetches.at(-1),[url,'no-cache']);
   assert.equal(puts.at(-1),url);
   assert.equal(background.length,0);
 }

 ctx.fetch=async()=>{throw Error('offline');};
 assert.equal(await dispatch('/',{mode:'navigate'}).reply,cached,'offline shell still available');
 for(const [path,options] of assets){
   assert.equal(await dispatch(path,options).reply,cached,`${path} falls back to cache offline`);
 }

 const unavailable={ok:false,status:503,clone(){return this;}};
 ctx.fetch=async()=>unavailable;
 const putsBeforeError=puts.length;
 assert.equal(await dispatch('/',{mode:'navigate'}).reply,cached,'HTTP 503 falls back to the cached shell');
 for(const [path,options] of assets){
   assert.equal(await dispatch(path,options).reply,cached,`${path} falls back to cache on HTTP 503`);
 }
 const matchCached=cache.match;
 const assetPath='./features/dictionary-practice/dictionary-practice.js';
 const oldUrl=new URL(`${assetPath}?v=previous-build`,pageUrl);
 const newUrl=new URL(`${assetPath}?v=${build}`,pageUrl);
 cache.match=async(request,{ignoreSearch=false}={})=>{
   const url=new URL(request.url);
   const candidate=new URL(oldUrl);
   if(ignoreSearch)url.search=candidate.search='';
   return url.href===candidate.href?cached:undefined;
 };
 ctx.fetch=onlineFetch;
 for(const [path,options] of assets){
   const putCount=puts.length;
   const {reply,background,url}=dispatch(path,options);
   assert.equal(await reply,fresh,`${path} fetches a missing exact version`);
   assert.deepEqual(fetches.at(-1),[url,'no-cache']);
   assert.deepEqual(puts.slice(putCount),[url]);
   assert.equal(background.length,0);
 }
 const putsAfterMisses=puts.length;
 ctx.fetch=async()=>unavailable;
 assert.equal(await dispatch(newUrl.href).reply,cached,'HTTP 503 falls back to the previous asset version');
 const offline=Error('offline');
 ctx.fetch=async()=>{throw offline;};
 assert.equal(await dispatch(newUrl.href).reply,cached,'offline asset cache miss falls back to the previous version');

 cache.match=async()=>undefined;
 await assert.rejects(dispatch(newUrl.href).reply,error=>error===offline);
 ctx.fetch=async()=>unavailable;
 assert.equal(await dispatch(...assets[0]).reply,unavailable,'HTTP 503 is returned when the asset is uncached');
 cache.match=matchCached;
 assert.equal(putsAfterMisses,putsBeforeError+assets.length,'only successful misses are cached');
 assert.equal(puts.length,putsAfterMisses,'HTTP errors are never cached');

 for(const [path,options,httpCacheMode] of [
   ['/data/1-60.json',{},'no-cache'],
   ['/data/answer1-example.json',{},'no-cache'],
   ['/dictionary-assets/exercises/example.png',{destination:'image'},undefined],
   ['https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',{destination:'script'},undefined]
 ]){
   let resolveFetch;
   ctx.fetch=(request,options)=>{
     fetches.push([request.url,options?.cache]);
     return new Promise(resolve=>{resolveFetch=resolve;});
   };
   const {reply,background,url}=dispatch(path,options);
   const pending=Symbol();
   const first=await Promise.race([reply,new Promise(resolve=>setImmediate(()=>resolve(pending)))]);
   assert.equal(first,cached,`${path} returns cache while the network response is pending`);
   assert.deepEqual(fetches.at(-1),[url,httpCacheMode]);
   assert.equal(background.length,1);
   resolveFetch(fresh);
   await background[0];
   assert.equal(puts.at(-1),url);
 }
 assert.equal(dispatch('/sw.js?check=1',{destination:'script'}).reply,undefined);
 assert.equal(dispatch('/data/local/fictional.json').reply,undefined,'private local files bypass caching');
 assert.equal(dispatch('https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel').reply,undefined,'Firestore GETs bypass caching');
 console.log('PASS app update: fresh HTML and app assets, offline fallback, background data refresh, and one-time data purge');
})().catch(e=>{console.error(e);process.exitCode=1;});
