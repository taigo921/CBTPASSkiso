const APP_BUILD='20261231-question-accuracy';
const CACHE_NAME='cbtpass-offline-v1';
const APP_SHELL=[
  './',
  './index.html',
  `./mock-assets/azabu-2026/blocks.js?v=${APP_BUILD}`,
  `./mock-assets/azabu-2026/subjects.js?v=${APP_BUILD}`,
  `./mock-assets/azabu-2026/photo-pages.js?v=${APP_BUILD}`,
  `./mock-assets/azabu-2026/text.js?v=${APP_BUILD}`,
  `./features/text-question/text-question.css?v=${APP_BUILD}`,
  `./features/text-question/text-question.js?v=${APP_BUILD}`,
  `./features/dictionary-practice/dictionary-practice.css?v=${APP_BUILD}`,
  `./features/dictionary-practice/dictionary-practice.js?v=${APP_BUILD}`,
  `./features/private-mock/private-mock.js?v=${APP_BUILD}`,
  `./features/question-comments/question-comments.js?v=${APP_BUILD}`,
  `./features/question-accuracy/question-accuracy.js?v=${APP_BUILD}`,
  `./features/question-comments/open-questions.js?v=${APP_BUILD}`,
  `./features/question-comments/book-comments.js?v=${APP_BUILD}`,
  `./features/question-comments/question-comments.css?v=${APP_BUILD}`,
  `./features/whats-new/whats-new.js?v=${APP_BUILD}`,
  `./features/all-random/all-random.js?v=${APP_BUILD}`,
  './dictionary-assets/exercises/manifest.json',
  './dictionary-assets/mock-exams/manifest.json',
  './dictionary-assets/dental-materials/manifest.json',
  './dictionary-assets/exercises/text.json',
  './dictionary-assets/mock-exams/text.json',
  './dictionary-assets/dental-materials/text.json',
  // Refresh the replaced figures during updates.
  './dictionary-assets/exercises/figures/e3133-q1b.webp',
  './dictionary-assets/exercises/figures/e3173-q1b.webp'
];
// Clear legacy source-image data once per cache. Later installs preserve downloaded books.
const UPDATED_DATA_PURGE_MARKER='./__purged-updated-data-v1';
const UPDATED_DATA_FILES=[
  './data/1-60.json','./data/61-90.json','./data/91-120.json','./data/121-144.json',
  './data/145-174.json','./data/175-204.json','./data/C3-034-118.json','./data/C3-119-204.json',
  './data/C4-001-094.json','./data/C5-001-055.json','./data/C6-001-088.json',
  './data/D1-001-034.json','./data/D2-001-076.json','./data/E1.json','./data/E2.json',
  './data/E3.json','./data/E4.json','./data/E5.json'
];
const FIREBASE_SDKS=[
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js'
];

async function putIfCacheable(cache,request,response){
  if(response&&(response.ok||response.type==='opaque'))await cache.put(request,response.clone());
  return response;
}

async function warmCache(urls){
  const cache=await caches.open(CACHE_NAME);
  await Promise.all(urls.map(async url=>{
    const request=new Request(url);
    if(!APP_SHELL.includes(url)&&await cache.match(request))return;
    try{await putIfCacheable(cache,request,await fetch(request,{cache:'reload'}));}catch(_){}
  }));
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    await warmCache([...APP_SHELL,...FIREBASE_SDKS]);
    const cache=await caches.open(CACHE_NAME);
    const marker=new Request(new URL(UPDATED_DATA_PURGE_MARKER,self.location.href));
    if(!await cache.match(marker)){
      await Promise.all(UPDATED_DATA_FILES.map(url=>cache.delete(new Request(new URL(url,self.location.href)))));
      await cache.put(marker,new Response('1'));
    }
    await self.skipWaiting();
  })());
});

async function deleteCachedUpdateChecks(){
  const cache=await caches.open(CACHE_NAME);
  const requests=await cache.keys();
  await Promise.all(requests.filter(request=>{
    const url=new URL(request.url);
    return /\/sw\.js$/.test(url.pathname)&&url.searchParams.has('check');
  }).map(request=>cache.delete(request)));
}

self.addEventListener('activate',event=>event.waitUntil(Promise.all([deleteCachedUpdateChecks(),self.clients.claim()])));

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  const sameOrigin=url.origin===self.location.origin;
  // Update probes must bypass runtime caching; their timestamp query would otherwise grow the cache forever.
  if(sameOrigin&&/\/sw\.js$/.test(url.pathname))return;
  // Private files and Firestore payloads never enter Cache Storage.
  if(url.hostname==='firestore.googleapis.com'||(sameOrigin&&/\/data\/local\//.test(url.pathname)))return;
  // Runtime question data, including data/answer1-*.json ... data/answer4-*.json,
  // uses the same stale-while-revalidate cache as the original question books.
  const questionData=sameOrigin&&/\/data\/(?:answer[1-4]-[^/]+|[^/]+)\.json$/.test(url.pathname);
  const firebaseSdk=url.origin==='https://www.gstatic.com'&&url.pathname.startsWith('/firebasejs/');
  if(!sameOrigin&&!firebaseSdk)return;

  // Versioned assets are immutable once cached under their exact URL.
  const navigation=request.mode==='navigate';
  const appAsset=sameOrigin&&(request.destination==='script'||request.destination==='style'||/\.(?:js|css)$/.test(url.pathname));
  if(navigation||appAsset){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const versioned=!navigation&&appAsset&&url.searchParams.has('v');
      if(versioned){
        const cached=await cache.match(request);
        if(cached)return cached;
      }
      let response,fetchError;
      try{response=await fetch(request,{cache:navigation?'no-store':'no-cache'});}catch(error){fetchError=error;}
      if(!response?.ok){
        const cached=versioned?undefined:await cache.match(request);
        if(cached)return cached;
        if(navigation)return (await cache.match('./index.html'))||response;
        const fallback=await cache.match(request,{ignoreSearch:true});
        if(fallback)return fallback;
        if(versioned&&!response)throw fetchError;
        return response;
      }
      try{await putIfCacheable(cache,request,response);}catch(_){}
      return response;
    })());
    return;
  }

  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const cached=await cache.match(request);
    const refreshOptions=questionData?{cache:'no-cache'}:undefined;
    if(cached){
      event.waitUntil(fetch(request,refreshOptions).then(response=>putIfCacheable(cache,request,response)).catch(()=>{}));
      return cached;
    }
    return putIfCacheable(cache,request,await fetch(request,refreshOptions));
  })());
});

// 毎日の通知（GitHub ActionsからFirebase Cloud Messaging経由で届く）。
// iPhoneは届いた通知を必ず表示しないと通知権限を失うため、内容が読めなくても既定の文面で表示する。
function reminderFromPush(event){
  let payload={};
  try{payload=event.data?event.data.json():{};}catch(_){payload={};}
  const data=payload.data||{},notification=payload.notification||{};
  return {
    title:String(data.title||notification.title||'toGO'),
    body:String(data.body||notification.body||'今日の学習を始めよう'),
    url:String(data.url||'./'),
    tag:String(data.tag||'togo-reminder')
  };
}
self.addEventListener('push',event=>{
  const reminder=reminderFromPush(event);
  event.waitUntil(self.registration.showNotification(reminder.title,{
    body:reminder.body,tag:reminder.tag,icon:'./icon-192.png',badge:'./icon-192.png',data:{url:reminder.url}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||'./',self.registration.scope);
  if(target.origin!==self.location.origin)return;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){
      if(new URL(client.url).origin===target.origin&&'focus' in client)return client.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
