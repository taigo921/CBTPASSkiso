(()=>{
  // 新しいお知らせを先頭に追加する。id は再利用しない。
  const WHATS_NEW = [
    {
      id:'2026-12-26-question-comments',
      date:'2026-12-26',
      title:'問題ごとにコメントできるようになりました',
      body:'各問題の解説の下に「みんなのコメント」ができました。質問や考えを共有できます。'
    },
    {
      id:'2026-12-20-offline-bulk',
      date:'2026-12-20',
      title:'オフライン保存をまとめてできるようになりました',
      body:'ホーム下の「オフライン準備中」の横にある「まとめて保存」を押すと、全部の問題を端末に保存できます。Wi-Fiでの利用がおすすめです。'
    },
    {
      id:'2026-12-20-azabu2027',
      date:'2026-12-20',
      audience:'extra',
      title:'麻布CBT模試2027を追加しました',
      body:'320問をテキスト形式で解けます。模試タブの「年度」から選んでください。ブロック5・6は戻れない連問です。',
      action:{label:'模試を開く',book:'mock'}
    }
  ];
  const READ_PREFIX='togo_whats_new_read_v1_';
  const readThisSession=new Set();

  function isRead(id){
    if(readThisSession.has(id))return true;
    try{return localStorage.getItem(READ_PREFIX+id)==='1';}catch(_){return false;}
  }

  function render(){
    const banner=document.getElementById('whatsNew');
    const today=dateKey();
    const oldest=addPlanDays(today,-30);
    const notice=window.cbtUser?.uid&&WHATS_NEW.find(item=>
      item.date>=oldest&&item.date<=today&&
      (!item.audience||(item.audience==='extra'&&canUseExtraMaterials()))&&
      !isRead(item.id)
    );
    banner.hidden=!notice;
    if(!notice)return;

    const action=document.getElementById('whatsNewAction');
    document.getElementById('whatsNewTitle').textContent=notice.title;
    document.getElementById('whatsNewBody').textContent=notice.body;
    action.hidden=!notice.action;
    action.textContent=notice.action?.label||'';
    const dismiss=()=>{
      readThisSession.add(notice.id);
      try{localStorage.setItem(READ_PREFIX+notice.id,'1');}catch(_){}
      render();
    };
    document.getElementById('whatsNewClose').onclick=dismiss;
    action.onclick=notice.action?()=>{
      dismiss();
      return switchBook(notice.action.book);
    }:null;
  }

  window.whatsNew={render};
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)window.whatsNew?.render();
  });
})();
