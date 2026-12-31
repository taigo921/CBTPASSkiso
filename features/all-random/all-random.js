(()=>{
  const title='全問題集ランダム';
  const recordLimit=100;
  let loading=false;
  let requestVersion=0;
  let requestedExtra;
  let catalog=new Map();
  let origin=null;

  const storageKey=uid=>uid?STORE_SES_PREFIX+'all-random_'+uid:null;
  const targetBooks=(extra=canUseExtraMaterials())=>extra?QUESTION_BOOK_KEYS:ROUTE_BOOK_KEYS;
  function savedSession(){
    const uid=window.cbtUser?.uid;
    const key=storageKey(uid);
    const saved=key?safeGet(key):null;
    return saved?.mode==='allRandom'&&saved.ownerUid===uid?saved:null;
  }
  function clear(){
    cancelStart();
    const key=storageKey(window.cbtUser?.uid);
    if(key)safeRemove(key);
  }

  function render(){
    const root=el('allRandom');
    if(!root)return;
    const saved=savedSession();
    const total=targetBooks().reduce((sum,book)=>sum+BOOKS[book].questionCount,0);
    if(!root.firstChild){
      root.innerHTML='<button type="button" class="mode"><span class="ic" aria-hidden="true">🎲</span><span class="t"><b></b><span></span></span><span class="arr" aria-hidden="true">›</span></button><div><button type="button" class="ghost-btn">最初からシャッフルし直す</button></div>';
      root.firstElementChild.onclick=()=>start();
      root.querySelector('.ghost-btn').onclick=()=>{
        if(!loading&&confirm('全問題集ランダムを最初からシャッフルし直しますか？'))return start(true);
      };
    }
    const button=root.firstElementChild;
    const position=saved?Math.min(saved.resumeIdx+1,saved.uids.length):0;
    button.querySelector('b').textContent=loading?'問題を準備中…':saved?`${title} · 続きから（${position} / ${saved.uids.length}問目）`:title;
    button.querySelector('.t > span').textContent=`${total.toLocaleString('ja-JP')}問 ・ 分類に関係なく混ぜて出題`;
    button.disabled=loading;
    root.lastElementChild.hidden=!saved;
    root.querySelector('.ghost-btn').disabled=loading;
  }

  function reconcile(saved,available){
    // 解答済みのUIDは権限・データ変更後も保持し、再出題を防ぐ。
    const idx=saved.resumeIdx;
    const completed=saved.uids.slice(0,idx);
    const known=new Set(saved.uids);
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

  async function start(restart=false){
    const owner=window.cbtUser;
    const extra=canUseExtraMaterials();
    const version=requestVersion;
    const canStart=()=>version===requestVersion&&owner?.uid&&window.cbtUser===owner&&owner.allowed!==false&&
      canUseExtraMaterials()===extra&&visibleAppScreen()==='home'&&el('authGate').classList.contains('ok')&&el('schoolGate').hidden;
    if(loading||!canStart())return;
    const saved=restart?null:savedSession();
    const books=targetBooks(extra);
    loading=true;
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
      loading=false;
      render();
    }
    if(!canStart())return;

    catalog=new Map();
    loaded.forEach((questions,index)=>questions.forEach(question=>catalog.set(qkey(question),{question,book:books[index]})));
    const uids=saved?reconcile(saved,catalog):shuffle([...catalog.keys()]);
    const idx=saved?.resumeIdx??0;
    origin={book:activeBook,logo:document.querySelector('.logo small')?.textContent};
    session={
      ...(saved||{records:[],sessionCorrect:0,answeredCount:0,answerTime:0,explanationTime:0}),
      mode:'allRandom',ownerUid:owner.uid,includesExtra:extra,uids,idx,resumeIdx:idx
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
    if(loading&&allowed!==requestedExtra)cancelStart();
    const closed=!allowed&&session?.mode==='allRandom'&&session.includesExtra&&close();
    render();
    return closed;
  }

  function showClassification(question,reveal){
    el('qBadge').textContent=reveal?qno(question):`${session.idx+1}問目`;
    el('qSection').textContent=reveal?`${BOOKS[activeBook].title} ・ ${question.section||'—'}`:title;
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
    title,storageKey,clear,render,start,activate,leave,showClassification,recordAnswer,
    cancelStart,close,updateAccess,
    question:uid=>catalog.get(uid)?.question
  };
})();
