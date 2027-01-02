(()=>{
  // 新しいお知らせを先頭に追加する。id は再利用しない。
  const WHATS_NEW = [
    {
      id:'2027-01-03-unanswered-random',
      date:'2027-01-03',
      emoji:'🎲',
      title:'解いてない問題だけを混ぜて解けます',
      body:'ホームの「解いてない問題ランダム」では、一度解いた問題は出ません。残りの問題数も見られます。途中からの再開もできます。'
    },
    {
      id:'2027-01-02-answer-random',
      date:'2027-01-02',
      emoji:'🎲',
      audience:'extra',
      title:'ANSWER①〜④を混ぜて解けます',
      body:'ANSWERのタブの「ANSWER①〜④ランダム」で、4冊の問題をまとめてシャッフルできます。途中からの再開もできます。',
      action:{label:'ANSWERを開く',book:'answer'}
    },
    {
      id:'2026-12-31-sort-random',
      date:'2026-12-31',
      emoji:'🔀',
      title:'並び順で「ランダム」を選べます',
      body:'教材のホームや「問題一覧」の並び順で使えます。間違えた問題だけをランダムに解くこともできます。'
    },
    {
      id:'2026-12-31-question-accuracy',
      date:'2026-12-31',
      emoji:'📊',
      title:'みんなの正答率が出るようになりました',
      body:'解答後に、その問題をみんながどれくらい正解しているか見られます。新しい回答は少し遅れて反映されます。'
    },
    {
      id:'2026-12-31-all-random',
      date:'2026-12-31',
      emoji:'🎲',
      title:'全問題集を混ぜて解けます',
      body:'ホームの「全問題集ランダム」で、使える問題集の問題をまとめてシャッフルできます。途中からの再開もできます。'
    },
    {
      id:'2026-12-30-resolve-question',
      date:'2026-12-30',
      emoji:'✅',
      title:'解決した質問を「回答募集中」から外せます',
      body:'ホームの「回答募集中の質問」で、自分の質問の「解決した」を押すと一覧から消えます。コメント欄には残ります。'
    },
    {
      id:'2026-12-30-dictionary-unanswered',
      date:'2026-12-30',
      emoji:'📝',
      audience:'extra',
      title:'CBT辞典でまだ解いてない問題を選べます',
      body:'CBT辞典・歯科理工のホームや問題一覧で「まだ解いてない問題」に絞り込めます。'
    },
    {
      id:'2026-12-29-cato-public',
      date:'2026-12-29',
      emoji:'📄',
      audience:'extra',
      title:'CATOの公開問題188問を追加しました',
      body:'問題は公式PDFで読み、アプリで解答と解説を確認できます。',
      action:{label:'公開問題を開く',book:'answer6'}
    },
    {
      id:'2026-12-26-comment-list',
      date:'2026-12-26',
      emoji:'💬',
      title:'問題集ごとのコメント一覧ができました',
      body:'ホームの出題モードの下で、質問も考えもまとめて読めます。その場で返信でき、その問題にも移動できます。'
    },
    {
      id:'2026-12-26-open-questions',
      date:'2026-12-26',
      emoji:'❓',
      title:'回答募集中の質問がホームに出ます',
      body:'質問を探してその場で返信できます。「分析・設定」もすべての教材タブから開けます。'
    },
    {
      id:'2026-12-26-question-comments',
      date:'2026-12-26',
      emoji:'💬',
      title:'問題ごとにコメントできるようになりました',
      body:'各問題の解説の下に「みんなのコメント」ができました。質問や考えを共有できます。'
    },
    {
      id:'2026-12-20-offline-bulk',
      date:'2026-12-20',
      emoji:'📥',
      title:'オフライン保存をまとめてできるようになりました',
      body:'ホーム下の「オフライン準備中」の横にある「まとめて保存」を押すと、全部の問題を端末に保存できます。Wi-Fiでの利用がおすすめです。'
    },
    {
      id:'2026-12-20-azabu2027',
      date:'2026-12-20',
      emoji:'📝',
      audience:'extra',
      title:'麻布CBT模試2027を追加しました',
      body:'320問をテキスト形式で解けます。模試タブの「年度」から選んでください。ブロック5・6は戻れない連問です。',
      action:{label:'模試を開く',book:'mock'}
    }
  ];
  const READ_PREFIX='togo_whats_new_read_v1_';
  const seen=new Set();
  const get=id=>document.getElementById(id);
  const modalIds=['unameModal','pushPromptModal','avatarCropModal','guideViewer','imageZoomViewer','labValuesDialog'];
  let displayed=null,queued=false;

  function marked(key){
    if(seen.has(key))return true;
    try{return localStorage.getItem(key)==='1';}catch(_){return false;}
  }
  function mark(key){
    seen.add(key);
    try{localStorage.setItem(key,'1');}catch(_){}
  }
  const autoKey=()=>`togo_whats_new_auto_v1_${SERVICE_WORKER_BUILD}`;
  function eligible(){
    const today=dateKey(),oldest=addPlanDays(today,-30);
    return WHATS_NEW.filter(item=>item.date>=oldest&&item.date<=today&&
      (!item.audience||(item.audience==='extra'&&canUseExtraMaterials())))
      .sort((a,b)=>b.date.localeCompare(a.date));
  }
  function homeAvailable(){
    return window.cbtAppReady&&window.cbtUser?.uid&&get('authGate').classList.contains('ok')&&
      !get('home').classList.contains('hidden')&&get('schoolGate').hidden&&get('blockedLoginOverlay').hidden;
  }
  function anotherModal(){
    return modalIds.some(id=>{
      const element=get(id);
      return element?.classList.contains('show')||
        (element?.getAttribute('aria-hidden')==='false'&&!element.classList.contains('hidden'))||
        (id==='guideViewer'&&element&&!element.classList.contains('hidden'));
    });
  }
  function node(tag,text){
    const element=document.createElement(tag);
    element.textContent=text;
    return element;
  }
  function close(read){
    if(!displayed)return;
    const {notices,automatic,opener}=displayed;
    displayed=null;
    if(read){
      for(const item of notices)mark(READ_PREFIX+item.id);
      if(automatic)mark(autoKey());
    }
    get('whatsNew').close();
    get('whatsNewItems').replaceChildren();
    if(homeAvailable()&&!anotherModal()){
      const target=opener?.isConnected&&opener!==document.body&&!opener.closest('[hidden],.hidden,[inert]')?opener:get('whatsNewButton');
      target.focus({preventScroll:true});
    }
    autoUpdateMaybeApply('detected');
    render();
  }
  function open(notices,automatic){
    if(displayed||document.hidden||!homeAvailable()||anotherModal()||!appHomeIsIdle()||autoUpdateApplying)return;
    const items=get('whatsNewItems');
    items.replaceChildren();
    for(const item of notices){
      const article=document.createElement('article');
      article.append(node('h3',`${item.emoji||'📣'} ${item.title}`),node('p',item.body));
      if(item.action){
        const action=node('button',item.action.label);
        action.type='button';
        action.className='ghost-btn';
        action.onclick=()=>{close(true);void switchBook(item.action.book);};
        article.append(action);
      }
      items.append(article);
    }
    if(!notices.length)items.append(node('p','最近のお知らせはありません。'));
    displayed={notices,automatic,opener:document.activeElement,uid:window.cbtUser.uid};
    get('whatsNew').showModal();
    items.scrollTop=0;
    get('whatsNewClose').focus({preventScroll:true});
  }
  function update(){
    const entry=get('whatsNewButton');
    const available=homeAvailable();
    const notices=available?eligible():[];
    const unread=notices.filter(item=>!marked(READ_PREFIX+item.id));
    entry.hidden=!available;
    entry.setAttribute('aria-label',unread.length?`📣 お知らせ（未読${unread.length}件）`:'📣 お知らせ');
    get('whatsNewUnread').hidden=!unread.length;
    if(displayed){
      if(!available||anotherModal()||displayed.uid!==window.cbtUser?.uid||
        displayed.notices.some(item=>!notices.includes(item)))close(false);
      return;
    }
    if(unread.length&&!marked(autoKey()))open(unread.slice(0,3),true);
  }
  function render(){
    if(queued)return;
    queued=true;
    queueMicrotask(()=>{queued=false;update();});
  }
  window.whatsNew={render};
  document.addEventListener('DOMContentLoaded',()=>{
    const dialog=get('whatsNew');
    get('whatsNewButton').onclick=()=>open(eligible(),false);
    get('whatsNewClose').onclick=()=>close(true);
    dialog.addEventListener('cancel',event=>{event.preventDefault();close(true);});
    dialog.addEventListener('keydown',event=>{
      if(event.key!=='Tab')return;
      const controls=dialog.querySelectorAll('button,[tabindex="0"]');
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey?document.activeElement===first:document.activeElement===last){
        event.preventDefault();
        (event.shiftKey?last:first).focus();
      }
    });
    const observer=new MutationObserver(render);
    for(const id of ['home','authGate','schoolGate','blockedLoginOverlay',...modalIds]){
      const element=get(id);
      if(element)observer.observe(element,{attributes:true,attributeFilter:['class','hidden','aria-hidden']});
    }
    render();
  });
  document.addEventListener('visibilitychange',render);
  document.addEventListener('focusout',render);
})();
