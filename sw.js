const APP_BUILD='20270101-answer4-explanations';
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
  './dictionary-assets/exercises/figures/a003-q1b.webp',
  './dictionary-assets/exercises/figures/b002-q1b.webp',
  './dictionary-assets/exercises/figures/b003-q1b.webp',
  './dictionary-assets/exercises/figures/b025-q1b.webp',
  './dictionary-assets/exercises/figures/b044-q1b.webp',
  './dictionary-assets/exercises/figures/b055-e1b.webp',
  './dictionary-assets/exercises/figures/b065-e1b.webp',
  './dictionary-assets/exercises/figures/c003-q1b.webp',
  './dictionary-assets/exercises/figures/c014-q1b.webp',
  './dictionary-assets/exercises/figures/c052-e1b.webp',
  './dictionary-assets/exercises/figures/c120-e1b.webp',
  './dictionary-assets/exercises/figures/d002-e1b.webp',
  './dictionary-assets/exercises/figures/e1002-e1b.webp',
  './dictionary-assets/exercises/figures/e1015-e1b.webp',
  './dictionary-assets/exercises/figures/e1017-e1b.webp',
  './dictionary-assets/exercises/figures/e1050-q1b.webp',
  './dictionary-assets/exercises/figures/e1059-q1b.webp',
  './dictionary-assets/exercises/figures/e1069-e1b.webp',
  './dictionary-assets/exercises/figures/e1080-e1b.webp',
  './dictionary-assets/exercises/figures/e2031-q1b.webp',
  './dictionary-assets/exercises/figures/e2038-q1b.webp',
  './dictionary-assets/exercises/figures/e2039-q1b.webp',
  './dictionary-assets/exercises/figures/e2051-e1b.webp',
  './dictionary-assets/exercises/figures/e2056-q1b.webp',
  './dictionary-assets/exercises/figures/e2066-q1b.webp',
  './dictionary-assets/exercises/figures/e2067-e1b.webp',
  './dictionary-assets/exercises/figures/e2078-e1b.webp',
  './dictionary-assets/exercises/figures/e2081-e1b.webp',
  './dictionary-assets/exercises/figures/e2086-e1b.webp',
  './dictionary-assets/exercises/figures/e2091-e1b.webp',
  './dictionary-assets/exercises/figures/e2097-e1b.webp',
  './dictionary-assets/exercises/figures/e2111-e1b.webp',
  './dictionary-assets/exercises/figures/e2117-e1b.webp',
  './dictionary-assets/exercises/figures/e2122-e1b.webp',
  './dictionary-assets/exercises/figures/e2134-e1b.webp',
  './dictionary-assets/exercises/figures/e2136-q1b.webp',
  './dictionary-assets/exercises/figures/e2137-e1b.webp',
  './dictionary-assets/exercises/figures/e2137-q1b.webp',
  './dictionary-assets/exercises/figures/e2138-e1b.webp',
  './dictionary-assets/exercises/figures/e2151-q1b.webp',
  './dictionary-assets/exercises/figures/e2154-q1b.webp',
  './dictionary-assets/exercises/figures/e2174-e1b.webp',
  './dictionary-assets/exercises/figures/e3006-q1b.webp',
  './dictionary-assets/exercises/figures/e3011-q1b.webp',
  './dictionary-assets/exercises/figures/e3015-q1b.webp',
  './dictionary-assets/exercises/figures/e3021-q1b.webp',
  './dictionary-assets/exercises/figures/e3024-q1b.webp',
  './dictionary-assets/exercises/figures/e3031-q1b.webp',
  './dictionary-assets/exercises/figures/e3043-q1b.webp',
  './dictionary-assets/exercises/figures/e3067-e1b.webp',
  './dictionary-assets/exercises/figures/e3072-q1b.webp',
  './dictionary-assets/exercises/figures/e3074-q1b.webp',
  './dictionary-assets/exercises/figures/e3091-q1b.webp',
  './dictionary-assets/exercises/figures/e3097-q1b.webp',
  './dictionary-assets/exercises/figures/e3101-q1b.webp',
  './dictionary-assets/exercises/figures/e3115-e1b.webp',
  './dictionary-assets/exercises/figures/e3116-q1b.webp',
  './dictionary-assets/exercises/figures/e3118-q1b.webp',
  './dictionary-assets/exercises/figures/e3128-q1b.webp',
  './dictionary-assets/exercises/figures/e3130-q1b.webp',
  './dictionary-assets/exercises/figures/e3132-q1b.webp',
  './dictionary-assets/exercises/figures/e3133-q1b.webp',
  './dictionary-assets/exercises/figures/e3134-q1b.webp',
  './dictionary-assets/exercises/figures/e3142-q1b.webp',
  './dictionary-assets/exercises/figures/e3157-q1b.webp',
  './dictionary-assets/exercises/figures/e3161-q1b.webp',
  './dictionary-assets/exercises/figures/e3166-q1b.webp',
  './dictionary-assets/exercises/figures/e3167-q1b.webp',
  './dictionary-assets/exercises/figures/e3168-q1b.webp',
  './dictionary-assets/exercises/figures/e3170-q1b.webp',
  './dictionary-assets/exercises/figures/e3171-q1b.webp',
  './dictionary-assets/exercises/figures/e3173-q1b.webp',
  './dictionary-assets/exercises/figures/e3187-e1b.webp',
  './dictionary-assets/exercises/figures/e3195-e1b.webp',
  './dictionary-assets/exercises/figures/e3195-q1b.webp',
  './dictionary-assets/exercises/figures/e3199-q1b.webp',
  './dictionary-assets/exercises/figures/e3200-q1b.webp',
  './dictionary-assets/exercises/figures/e3206-e1b.webp',
  './dictionary-assets/exercises/figures/e3209-q1b.webp',
  './dictionary-assets/exercises/figures/e3214-q1b.webp',
  './dictionary-assets/exercises/figures/e3215-e1b.webp',
  './dictionary-assets/exercises/figures/e3216-q1b.webp',
  './dictionary-assets/exercises/figures/e3220-q1b.webp',
  './dictionary-assets/exercises/figures/e3254-q1b.webp',
  './dictionary-assets/exercises/figures/e3256-q1b.webp',
  './dictionary-assets/exercises/figures/e3262-e1b.webp',
  './dictionary-assets/exercises/figures/e3262-q1b.webp',
  './dictionary-assets/exercises/figures/e3266-q1b.webp',
  './dictionary-assets/exercises/figures/e3274-q1b.webp',
  './dictionary-assets/exercises/figures/e3276-q1b.webp',
  './dictionary-assets/exercises/figures/e3280-q1b.webp',
  './dictionary-assets/exercises/figures/e3283-q1b.webp',
  './dictionary-assets/exercises/figures/e3285-q1b.webp',
  './dictionary-assets/exercises/figures/e3287-q1b.webp',
  './dictionary-assets/exercises/figures/e3289-e1b.webp',
  './dictionary-assets/exercises/figures/e3289-q1b.webp',
  './dictionary-assets/exercises/figures/e3292-q2b.webp',
  './dictionary-assets/exercises/figures/e3293-e1b.webp',
  './dictionary-assets/exercises/figures/e3294-q1b.webp',
  './dictionary-assets/exercises/figures/e4001-q1b.webp',
  './dictionary-assets/exercises/figures/e4003-q1b.webp',
  './dictionary-assets/exercises/figures/e4009-q1b.webp',
  './dictionary-assets/exercises/figures/e4027-q1b.webp',
  './dictionary-assets/exercises/figures/e4030-e1b.webp',
  './dictionary-assets/exercises/figures/e4030-q1b.webp',
  './dictionary-assets/exercises/figures/e4034-q1b.webp',
  './dictionary-assets/exercises/figures/e4035-q1b.webp',
  './dictionary-assets/exercises/figures/e4047-e1b.webp',
  './dictionary-assets/exercises/figures/e4051-q1b.webp',
  './dictionary-assets/exercises/figures/e4052-q2b.webp',
  './dictionary-assets/exercises/figures/e4053-e1b.webp',
  './dictionary-assets/exercises/figures/e4055-q1b.webp',
  './dictionary-assets/exercises/figures/e4057-e1b.webp',
  './dictionary-assets/exercises/figures/e4063-q1b.webp',
  './dictionary-assets/exercises/figures/e4065-q1b.webp',
  './dictionary-assets/exercises/figures/e4069-e1b.webp',
  './dictionary-assets/exercises/figures/e4071-q1b.webp',
  './dictionary-assets/exercises/figures/e4074-q1b.webp',
  './dictionary-assets/exercises/figures/e4075-e1b.webp',
  './dictionary-assets/exercises/figures/e4076-q1b.webp',
  './dictionary-assets/exercises/figures/e4081-q1b.webp',
  './dictionary-assets/exercises/figures/e4084-q1b.webp',
  './dictionary-assets/exercises/figures/e4086-e1b.webp',
  './dictionary-assets/exercises/figures/e4088-q1b.webp',
  './dictionary-assets/exercises/figures/e4090-q1b.webp',
  './dictionary-assets/exercises/figures/e4094-q1b.webp',
  './dictionary-assets/exercises/figures/e4099-q1b.webp',
  './dictionary-assets/exercises/figures/e4104-q1b.webp',
  './dictionary-assets/exercises/figures/e4108-e1b.webp',
  './dictionary-assets/mock-exams/figures/m1-005-e1b.webp',
  './dictionary-assets/mock-exams/figures/m1-130-q1b.webp',
  './dictionary-assets/mock-exams/figures/m1-263-1-q2b.webp',
  './dictionary-assets/mock-exams/figures/m2-092-q1b.webp',
  './dictionary-assets/mock-exams/figures/m2-253-1-q2b.webp',
  './mock-assets/azabu-2026/figures/b1-016-q1b.webp',
  './mock-assets/azabu-2026/figures/b3-032-q1b.webp',
  './mock-assets/azabu-2026/figures/b5-004-q1b.webp',
  './mock-assets/azabu-2026/figures/b6-023-q1b.webp',
  './mock-assets/azabu-2026/figures/b6-024-q1b.webp'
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
