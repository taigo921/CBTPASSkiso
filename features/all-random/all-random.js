(()=>{
  const scopes={
    all:{
      title:'全問題集ランダム',
      description:'分類に関係なく混ぜて出題',
      books:extra=>extra?QUESTION_BOOK_KEYS:ROUTE_BOOK_KEYS,
      keyPrefix:'all-random_',
      visible:()=>true
    },
    answer:{
      title:'ANSWER①〜④ランダム',
      description:'①〜④を混ぜて出題',
      books:()=>ANSWER_BOOK_KEYS.filter(isAnswerVolume),
      keyPrefix:'all-random_answer_',
      visible:extra=>extra&&isAnswerVolume(activeBook)&&!mockHomeSelected&&!dictionaryHomeSelected&&!dentalMaterialsHomeSelected
    }
  };
  scopes.unanswered={
    ...scopes.all,
    title:'解いてない問題ランダム',
    description:'全問題集から混ぜて出題',
    keyPrefix:'all-random_unanswered_',
    unansweredOnly:true
  };
  scopes.answerUnanswered={
    ...scopes.answer,
    title:'ANSWERの解いてない問題ランダム',
    description:'①〜④から混ぜて出題',
    keyPrefix:'all-random_answer_unanswered_',
    unansweredOnly:true
  };
  const scopeKeys=['all','unanswered','answer','answerUnanswered'];
  const title=(scope='all')=>scopes[scope].title;
  const recordLimit=100;
  let loadingScope=null;
  let requestVersion=0;
  let requestedExtra;
  let catalog=new Map();
  let origin=null;

  // 問題一覧と同じ判定。お気に入りや評価だけの記録は「解いてない」に入る。
  const isAnswered=(book,uid)=>!!latestQuestionOutcome(statsByBook[book].perQ?.[uid]);
  const answeredCount=book=>Object.keys(statsByBook[book].perQ||{}).filter(uid=>isAnswered(book,uid)).length;

  const storageKey=(uid,scope='all')=>uid?STORE_SES_PREFIX+scopes[scope].keyPrefix+uid:null;
  function savedSession(scope){
    const uid=window.cbtUser?.uid;
    const key=storageKey(uid,scope);
    const saved=key?safeGet(key):null;
    return saved?.mode==='allRandom'&&saved.ownerUid===uid&&(saved.scope??'all')===scope?saved:null;
  }
  function clear(scope='all'){
    cancelStart();
    const key=storageKey(window.cbtUser?.uid,scope);
    if(key)safeRemove(key);
  }
  function clearAll(){
    scopeKeys.forEach(scope=>clear(scope));
  }

  function render(){
    const root=el('allRandom');
    if(!root)return;
    if(!root.firstChild){
      const card='<button type="button" class="mode"><span class="ic" aria-hidden="true">🎲</span><span class="t"><b></b><span></span></span><span class="arr" aria-hidden="true">›</span></button><div><button type="button" class="ghost-btn">最初からシャッフルし直す</button></div>';
      root.innerHTML=card.repeat(scopeKeys.length);
    }
    const extra=canUseExtraMaterials();
    scopeKeys.forEach((scope,index)=>{
      const config=scopes[scope];
      const visible=config.visible(extra);
      const saved=visible?savedSession(scope):null;
      const total=config.books(extra).reduce((sum,book)=>sum+BOOKS[book].questionCount-(config.unansweredOnly?answeredCount(book):0),0);
      const button=root.children[index*2];
      const restartRow=root.children[index*2+1];
      const restartButton=restartRow.firstElementChild;
      button.onclick=()=>start(false,scope);
      restartButton.onclick=()=>{
        if(!loadingScope&&confirm(config.title+'を最初からシャッフルし直しますか？'))return start(true,scope);
      };
      const position=saved&&!config.unansweredOnly?`（${Math.min(saved.resumeIdx+1,saved.uids.length)} / ${saved.uids.length}問目）`:'';
      button.querySelector('b').textContent=loadingScope===scope?'問題を準備中…':saved?`${config.title} · 続きから${position}`:config.title;
      button.querySelector('.t > span').textContent=`${config.unansweredOnly?'残り':''}${Math.max(0,total).toLocaleString('ja-JP')}問 ・ ${config.description}`;
      button.classList.toggle('hidden',!visible);
      button.disabled=!!loadingScope;
      restartRow.hidden=!saved||!!config.unansweredOnly;
      restartButton.disabled=!!loadingScope;
    });
  }

  function reconcile(saved,available){
    // 解答済みのUIDは権限・データ変更後も保持し、再出題を防ぐ。
    const idx=saved.resumeIdx;
    const completed=saved.uids.slice(0,idx);
    // 解いてない問題だけの演習では、履歴を消して未解答に戻った問題をもう一度出す。
    const known=new Set(scopes[saved.scope??'all'].unansweredOnly?saved.uids.slice(idx):saved.uids);
    const remaining=saved.uids.slice(idx).filter(uid=>available.has(uid));
    const added=[...available.keys()].filter(uid=>!known.has(uid));
    if(!added.length)return [...completed,...remaining];
    shuffle(added);
    // 保存時に表示していた次の問題が残っていれば、その位置から再開する。
    const first=remaining.shift();
    const positions=new Set(shuffle(Array.from({length:remaining.length+added.length},(_,i)=>i)).slice(0,added.length));
    let index=0;
    const tail=Array.from({length:remaining.length+added.length},(_,i)=>positions.has(i)?added.pop():remaining[index++]);
    return [...completed,...(first?[first]:[]),...tail];
  }

  async function start(restart=false,scope='all'){
    if(!scopeKeys.includes(scope))return;
    const config=scopes[scope];
    const owner=window.cbtUser;
    const extra=canUseExtraMaterials();
    const version=requestVersion;
    const canStart=()=>version===requestVersion&&owner?.uid&&window.cbtUser===owner&&owner.allowed!==false&&
      canUseExtraMaterials()===extra&&config.visible(extra)&&visibleAppScreen()==='home'&&el('authGate').classList.contains('ok')&&el('schoolGate').hidden;
    if(loadingScope||!canStart())return;
    const saved=restart?null:savedSession(scope);
    const books=config.books(extra);
    loadingScope=scope;
    requestedExtra=extra;
    render();
    let loaded;
    try{
      loaded=await loadDefaultQuestions(books);
      if(loaded.some((questions,index)=>!questions.length&&BOOKS[books[index]].questionCount))throw new Error('Empty question catalog');
    }catch(_){
      if(canStart())toast('問題データを読み込めませんでした。通信を確認して再度お試しください');
      return;
    }finally{
      loadingScope=null;
      render();
    }
    if(!canStart())return;

    catalog=new Map();
    loaded.forEach((questions,index)=>questions.forEach(question=>catalog.set(qkey(question),{question,book:books[index]})));
    const available=config.unansweredOnly?new Map([...catalog].filter(([uid,{book}])=>!isAnswered(book,uid))):catalog;
    if(!saved&&!available.size){
      catalog.clear();
      toast('解いてない問題はありません');
      return;
    }
    const uids=saved?reconcile(saved,available):shuffle([...available.keys()]);
    const idx=saved?.resumeIdx??0;
    origin={book:activeBook,logo:document.querySelector('.logo small')?.textContent};
    session={
      ...(saved||{records:[],sessionCorrect:0,answeredCount:0,answerTime:0,explanationTime:0}),
      mode:'allRandom',scope,ownerUid:owner.uid,includesExtra:extra,uids,idx,resumeIdx:idx
    };
    if(idx>=uids.length){finish();return;}
    renderQuestion();
    saveSession();
    el('footer').classList.remove('hidden');
  }

  function setBook(book){
    if(book!==activeBook){
      saveStats();
      activeBook=book;
    }
    stats=statsByBook[book];
    QUESTIONS=resolveQuestions();
  }
  function activate(uid){
    setBook(catalog.get(uid).book);
    const logo=document.querySelector('.logo small');
    if(logo)logo.textContent='ランダム';
  }
  function leave(keepReview=false){
    if(session?.mode!=='allRandom')return;
    commitExplanationTime();
    if(!session.finished)saveSession();
    if(origin){
      setBook(origin.book);
      const logo=document.querySelector('.logo small');
      if(logo)logo.textContent=origin.logo;
      origin=null;
    }
    if(!keepReview){
      session=null;
      catalog.clear();
    }
    stopTimer();
    el('timerChip').classList.remove('show');
    el('footer').classList.add('hidden');
  }

  function cancelStart(){requestVersion++;}
  function close(){
    cancelStart();
    if(session?.mode!=='allRandom')return false;
    if(!el('imageZoomViewer').classList.contains('hidden'))closeImageZoom();
    if(!el('guideViewer').classList.contains('hidden'))closeGuide();
    leave();
    return true;
  }
  function updateAccess(allowed){
    if(loadingScope&&allowed!==requestedExtra)cancelStart();
    const closed=!allowed&&session?.mode==='allRandom'&&session.includesExtra&&close();
    render();
    return closed;
  }

  function showClassification(question,reveal){
    el('qBadge').textContent=reveal?qno(question):`${session.idx+1}問目`;
    el('qSection').textContent=reveal?`${BOOKS[activeBook].title} ・ ${question.section||'—'}`:title(session.scope);
    el('qCat').textContent=reveal?question.category||'':'';
    const subject=reveal?subjectLabel(question):'';
    el('qSub').textContent=subject?'科目: '+subject:'';
    el('qSub').classList.toggle('hidden',!subject);
    el('qPlanRemaining').textContent=`残り ${session.uids.length-session.idx-Number(reveal)}問`;
  }
  function recordAnswer(){
    session.answeredCount++;
    session.answerTime+=session.records.at(-1).time;
    if(session.records.length>recordLimit)session.records.shift();
  }

  window.allRandom={
    title,storageKey,clear,clearAll,render,start,activate,leave,showClassification,recordAnswer,
    cancelStart,close,updateAccess,
    question:uid=>catalog.get(uid)?.question
  };
})();
