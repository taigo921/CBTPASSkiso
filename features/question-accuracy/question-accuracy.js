(()=>{
  const validId=/^(?=.{1,24}$)[A-Z0-9]+(-[A-Z0-9]+)+$/;
  const standardId=/^[A-E][0-9](?:-[0-9]+)+$/;
  const practicePrefixes={dictionary2:'DICT2-',dictionary3Mock1:'DICT3-M1-',dictionary3Mock2:'DICT3-M2-',dentalMaterials:'DENTAL-MATERIALS-'};
  // 公開後に正答を訂正した問題は、保存された選択肢を現在の正答で採点する。
  const correctedAnswers={
    'ANS3-E-2-4-11-008':'B','ANS3-E-2-4-11-009':'D',
    'DENTAL-MATERIALS-031':'B','DENTAL-MATERIALS-039':'B','DENTAL-MATERIALS-040':'A',
    'DICT3-M1-021':'C','DICT3-M1-111':'C','DICT3-M1-151':'A','DICT3-M1-248-1':'E','DICT3-M1-267-2':'C',
    'DICT3-M2-047':'B','DICT3-M2-063':'A','DICT3-M2-115':'D','DICT3-M2-137':'B','DICT3-M2-186':'C',
    'DICT3-M2-197':'E','DICT3-M2-203':'C','DICT3-M2-218':'C','DICT3-M2-224':'D'
  };
  const cache=new Map(),mounted=new Map();
  const ttl=30*60*1000,retry=60*1000;
  // 実在する問題は約6,900問。大きく超える記録は壊れているとみなし、その人の分だけ除く。
  const maxMemberIds=10000;

  function aggregate(memberDataList){
    const result={all:{},extra:{}};
    const count=value=>safeQuestionStatCount(typeof value==='object'?0:value);
    for(const member of memberDataList){
      const memberRows={all:new Map(),extra:new Map()};
      const add=(scope,id,correct,total)=>{
        if(!total||!validId.test(id)||/^AZB/.test(id))return;
        const rows=memberRows[scope];
        let row=rows.get(id);
        if(!row){row=[0,0];rows.set(id,row);}
        row[0]+=correct;
        row[1]+=total;
      };
      const addBook=(perQ,scope)=>{
        for(const [id,record] of Object.entries(perQ||{})){
          const bookScope=scope||(standardId.test(id)?'all':'extra');
          const answer=correctedAnswers[id];
          if(answer){
            const history=record?.history;
            const latest=record?.h??(Array.isArray(history)?history[history.length-1]:null);
            if(latest?.skip===true)add(bookScope,id,0,1);
            else if(typeof latest?.picked==='string'&&latest.picked)add(bookScope,id,Number(latest.picked===answer),1);
            continue;
          }
          const correct=count(record?.c??record?.correct),wrong=count(record?.w??record?.wrong);
          add(bookScope,id,correct,correct+wrong);
        }
      };
      if(member.books){
        for(const book of QUESTION_BOOK_KEYS)addBook(member.books[book]?.perQ,ROUTE_BOOK_KEYS.includes(book)?'all':'extra');
      }else addBook(member.perQ);
      for(const [source,prefix] of Object.entries(practicePrefixes)){
        for(const [id,record] of Object.entries(member.practiceSets?.[source]?.answers||{})){
          if(source==='dentalMaterials'&&!/^FORM-[0-9]{3}$/.test(id))continue;
          const uid=prefix+(source==='dentalMaterials'?id.slice(5):id);
          const answer=correctedAnswers[uid];
          const attempts=Array.isArray(record?.attempts)?record.attempts:[];
          const outcomes=attempts.length?attempts.filter(attempt=>typeof attempt?.correct==='boolean')
            .map(attempt=>answer?attempt.picked===answer:attempt.correct):
            typeof record?.lastCorrect==='boolean'?[answer?record.lastPicked===answer:record.lastCorrect]:[];
          add('extra',uid,outcomes.filter(Boolean).length,outcomes.length);
        }
      }
      for(const [block,value] of Object.entries(member.mockExams||{})){
        if(!/^[1-6]$/.test(block))continue;
        const answers=new Map(mockQuestions(Number(block)).map(question=>[String(question.no),question.answer]));
        for(const [no,answer] of Object.entries(value?.answers||{})){
          if(answer?.answered===true&&answers.has(no))add('extra',`AZA-${block}-${no}`,Number(answer.picked===answers.get(no)),1);
        }
      }
      if(memberRows.all.size+memberRows.extra.size>maxMemberIds)continue;
      for(const [scope,rows] of Object.entries(memberRows)){
        for(const [id,[correct,total]] of rows){
          const row=result[scope][id]??=[0,0,0];
          row[0]+=correct;
          row[1]+=total;
          row[2]++;
        }
      }
    }
    return result;
  }

  function available(scope){
    return (scope==='all'||canUseExtraMaterials())&&!!window.cbtCloud?.fetchQuestionAccuracy;
  }
  function render(container,entry){
    const data=cache.get(entry.scope);
    container.hidden=!available(entry.scope)||!data||(!data.rows&&data.failed===true);
    if(container.hidden)return;
    const row=data.rows?.[entry.id];
    const ready=data.rows!==undefined;
    entry.title.textContent=row?`みんなの正答率 ${Math.round(row[0]/row[1]*100)}%`:ready?'みんなの正答率 —':'みんなの正答率';
    entry.detail.textContent=row?`${row[2]}人・${row[1]}回中${row[0]}回正解`:ready?'まだ集計がありません':'読み込み中…';
  }
  function updateAccess(){
    for(const [container,entry] of mounted){
      if(!container.isConnected)unmount(container);
      else render(container,entry);
    }
  }
  function load(scope){
    const current=cache.get(scope);
    if(current&&Date.now()<current.until)return;
    const data={rows:current?.rows,until:Date.now()+retry};
    cache.set(scope,data);
    window.cbtCloud.fetchQuestionAccuracy(scope).then(rows=>{
      if(!rows)throw Error('集計がありません');
      data.rows=rows;
      data.until=Date.now()+ttl;
    }).catch(()=>{data.failed=true;}).finally(()=>{
      if(cache.get(scope)===data)updateAccess();
    });
  }
  function unmount(container){
    if(!container)return;
    mounted.delete(container);
    container.hidden=true;
    container.replaceChildren();
  }
  function mount(container,id){
    if(!container)return;
    unmount(container);
    if(typeof id!=='string'||!validId.test(id)||/^AZB/.test(id))return;
    const scope=standardId.test(id)?'all':'extra';
    if(!available(scope))return;
    const head=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('span');
    head.className='question-progress-head';
    head.append(title,detail);
    container.classList.add('question-progress');
    container.setAttribute('data-question-accuracy','');
    container.appendChild(head);
    const entry={id,scope,title,detail};
    mounted.set(container,entry);
    load(scope);
    updateAccess();
  }

  window.addEventListener('question-comments-auth-reset',()=>{
    cache.clear();
    for(const container of mounted.keys())unmount(container);
  });
  window.questionAccuracy={aggregate,mount,unmount,updateAccess};
})();
