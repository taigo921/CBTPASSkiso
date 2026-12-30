(()=>{
  const ttl=24*60*60*1000;
  const batchSize=20,previewLimit=200;
  const storagePrefix='togo_open_questions_v1_';
  const storageKey=uid=>storagePrefix+uid;
  const standard=id=>/^[A-E][0-9](?:-[0-9]+)+$/.test(id);
  let account=null,visit=null,view=null,solveToken=null;

  function beginSolve(){
    const token=solveToken=Symbol();
    return ()=>solveToken===token;
  }
  function cancelSolve(){solveToken=null;}

  function node(tag,text,className){
    const element=document.createElement(tag);
    if(text!==undefined)element.textContent=text;
    if(className)element.className=className;
    return element;
  }
  function button(text,action,className){
    const element=node('button',text,className);
    element.type='button';
    element.onclick=action;
    return element;
  }
  function read(uid){
    const ownKey=storageKey(uid);
    try{
      for(let i=localStorage.length-1;i>=0;i--){
        const key=localStorage.key(i);
        if(key?.startsWith(storagePrefix)&&key!==ownKey)localStorage.removeItem(key);
      }
    }catch(_){}
    try{return new Map(Object.entries(JSON.parse(localStorage.getItem(ownKey))||{}));}
    catch(_){return new Map();}
  }
  function save(state){
    try{
      const entries=[...state.cache];
      const previews=entries.flatMap(([,entry])=>entry?.open||[]);
      const kept=new Set(previews.sort((a,b)=>b.at-a.at).slice(0,previewLimit));
      const snapshot=Object.fromEntries(entries.map(([id,entry])=>
        [id,{...entry,open:(entry?.open||[]).filter(question=>kept.has(question))}]));
      localStorage.setItem(storageKey(state.uid),JSON.stringify(snapshot));
    }catch(_){}
  }
  function closeInline(){
    if(!view?.inline)return;
    const {id,key,slot,trigger,badge,replied,resolve}=view.inline;
    view.inline=null;
    window.questionComments.unmount(slot);
    trigger.setAttribute('aria-expanded','false');
    trigger.textContent='答える';
    badge.hidden=true;
    if(resolve)resolve.hidden=false;
    if(replied&&!account?.cache.get(id)?.open.some(question=>JSON.stringify([id,question.id])===key)){
      view.rows=view.rows.filter(item=>{
        if(item.key!==key)return true;
        item.row.remove();
        return false;
      });
    }
  }
  function reset(){
    cancelSolve();
    closeInline();
    if(view){
      view.host.hidden=true;
      view.host.replaceChildren();
    }
    account=null;
    visit=null;
    view=null;
  }
  function syncAccess(){
    const uid=window.cbtUser?.uid;
    if(account?.uid!==uid){
      reset();
      if(uid)account={uid,cache:read(uid),observed:new Map(),extra:null,revision:0};
    }
    if(!account)return null;
    const extra=canUseExtraMaterials()?true:window.cbtUser.extraMaterials===false?false:null;
    if(account.extra!==extra){
      if(account.extra===true)cancelSolve();
      account.extra=extra;
      account.revision++;
      if(extra===false){
        let changed=false;
        for(const id of account.cache.keys())if(!standard(id)){
          account.cache.delete(id);
          changed=true;
        }
        if(changed)save(account);
        if(visit)for(const id of visit.attempted)if(!standard(id))visit.attempted.delete(id);
      }
      if(extra!==true){
        if(view?.inline&&!standard(view.inline.id))closeInline();
        for(const id of account.observed.keys())if(!standard(id))account.observed.delete(id);
        if(view){
          view.rows=view.rows.filter(item=>{
            if(standard(item.id))return true;
            item.row.remove();
            return false;
          });
        }
      }
    }
    return account;
  }
  function allows(id){return !!window.cbtUser?.uid&&(standard(id)||canUseExtraMaterials());}
  function available(){
    const user=window.cbtUser;
    return navigator.onLine!==false&&user?.allowed&&user.emailVerified&&
      !schoolRestriction(user)&&document.getElementById('schoolGate')?.hidden!==false;
  }
  function record(id,rows,count,{repaint=true,needsCheck=false,deletedId,resolvedId}={}){
    const state=syncAccess();
    if(!state||!allows(id))return;
    state.observed.set(id,{});
    if(needsCheck)visit?.attempted.add(id);
    const removedId=deletedId||resolvedId;
    if(view?.inline?.id===id&&view.inline.questionId===removedId)closeInline();
    if(view?.inline?.id===id&&rows){
      const inline=view.inline;
      inline.replied=rows.some(row=>row.replyTo===inline.questionId);
      inline.badge.hidden=!inline.replied;
      if(inline.resolve)inline.resolve.hidden=inline.replied;
      inline.trigger.textContent='閉じる';
    }
    const provisionalRemoval=removedId&&needsCheck;
    if(count<=0&&!provisionalRemoval)state.cache.delete(id);
    else{
      const open=rows&&!provisionalRemoval?window.questionComments.openQuestions(rows).filter(row=>row.id!==resolvedId).map(row=>{
        const date=row.createdAt?.toDate?.()??row.createdAt;
        return {id:row.id,uid:row.uid,username:row.username,
          text:Array.from(row.text).slice(0,80).join(''),at:Number(date)||0};
      }):(state.cache.get(id)?.open||[]).filter(question=>question.id!==removedId);
      state.cache.set(id,{count,checkedAt:needsCheck?null:Date.now(),open});
    }
    save(state);
    if(visit&&repaint){
      if(removedId)view.showEmpty=true;
      paint(!!removedId,!!removedId);
    }
  }

  function initView(host){
    const card=node('div',undefined,'open-questions-card');
    const label=node('span');
    const toggle=button('',()=>{
      view.expanded=!view.expanded;
      if(!view.expanded)closeInline();
      else view.failedProfiles=new Set();
      paint();
    },'qc-toggle');
    toggle.append(label,node('span',undefined,'qc-chevron'));
    const list=node('div');
    const more=button('もっと見る',()=>{view.limit+=10;paint(false,true);});
    more.onpointerdown=event=>{
      if(view.inline?.slot.contains(document.activeElement))event.preventDefault();
    };
    const panel=node('div');
    const status=node('p',undefined,'qc-note qc-delete-status');
    status.setAttribute('role','status');
    const empty=node('p','回答募集中の質問はありません。','qc-note');
    panel.append(status,list,empty,more);
    card.append(toggle,panel);
    const check=button('さらに確認する',()=>{
      if(!visit||visit.running)return;
      visit.allowance=batchSize;
      void refresh(visit);
    });
    host.replaceChildren(card,check);
    view={host,card,label,toggle,list,panel,more,check,status,empty,expanded:false,failedProfiles:new Set(),limit:10,rows:[]};
  }
  function renderRow(id,question){
    const info=view.describe(id);
    const row=node('article',undefined,'qc-thread');
    const summary=node('div');
    summary.append(node('strong',info.label));
    if(info.prompt)summary.append(node('p',info.prompt,'oq-preview'));
    const meta=node('div',undefined,'qc-meta');
    window.questionComments.appendAuthor(meta,question);
    if(question.at)meta.append(node('time',window.questionComments.commentTime(new Date(question.at))));
    const own=question.uid===account.uid;
    if(own)meta.append(node('span','自分の質問','qc-badge'));
    const replied=node('span','返信済み','qc-badge');
    replied.hidden=true;
    meta.append(replied);
    const body=node('p',question.text,'oq-preview');
    const actions=node('div',undefined,'oq-buttons');
    const slot=node('div');
    const key=JSON.stringify([id,question.id]);
    const rendered=view;
    const deleteScope=()=>{
      const page=visit,revision=account?.revision;
      return ()=>!!page&&visit===page&&view===rendered&&account?.revision===revision&&allows(id);
    };
    const answer=button('答える',()=>{
      if(!visit||!allows(id)||window.cbtUser?.uid!==account?.uid)return;
      const wasOpen=view.inline?.slot===slot;
      closeInline();
      if(wasOpen){paint();return;}
      view.inline={id,key,slot,trigger:answer,questionId:question.id,badge:replied,replied:false,resolve};
      answer.textContent='閉じる';
      answer.setAttribute('aria-expanded','true');
      window.questionComments.mount(slot,id,{open:true,replyTo:question.id,shuffled:!!info.book,deleteScope,onClose:()=>{
        closeInline();
        paint();
      }});
    });
    answer.setAttribute('aria-expanded','false');
    actions.append(answer);
    if(info.book||info.canSolve)actions.append(button('問題を解く',()=>view.solve(id,info.book)));
    const resolve=window.questionComments.resolveButton(id,question,view.status,deleteScope);
    if(resolve)actions.append(resolve);
    const remove=window.questionComments.deleteButton(id,question,view.status,deleteScope);
    if(remove)actions.append(remove);
    summary.append(meta,body,actions);
    row.append(summary,slot);
    return {id,key,row,summary};
  }
  function paint(reconcile=false,appendMore=false){
    if(!view||!account)return;
    const rows=[...account.cache].flatMap(([id,entry])=>allows(id)&&Array.isArray(entry?.open)
      ?entry.open.map(question=>({id,question})):[]).sort((a,b)=>b.question.at-a.question.at);
    const continuation=!!visit?.remaining&&available();
    const showEmpty=view.showEmpty&&!rows.length;
    view.host.hidden=!rows.length&&!continuation&&!view.inline&&!showEmpty;
    view.card.hidden=!rows.length&&!view.inline&&!showEmpty;
    view.empty.hidden=!showEmpty;
    view.label.textContent=`❓ 回答募集中の質問（${rows.length}件）`;
    view.toggle.setAttribute('aria-expanded',String(view.expanded));
    view.panel.hidden=!view.expanded;
    view.check.hidden=!continuation;
    view.check.disabled=!!visit?.running;
    view.more.hidden=rows.length<=view.limit;
    // Remove resolved summaries on re-render without detaching the active reply form.
    if(view.inline){
      if(reconcile){
        const remaining=new Set(rows.map(({id,question})=>JSON.stringify([id,question.id])));
        view.rows=view.rows.filter(item=>{
          if(item.key===view.inline.key){
            item.summary.hidden=!view.inline.replied&&!remaining.has(item.key);
            return true;
          }
          if(remaining.has(item.key))return true;
          item.row.remove();
          return false;
        });
      }
      if(appendMore){
        const shown=new Set(view.rows.map(item=>item.key));
        for(const {id,question} of rows.slice(0,view.limit)){
          if(shown.has(JSON.stringify([id,question.id])))continue;
          const item=renderRow(id,question);
          view.rows.push(item);
          view.list.append(item.row);
        }
      }
      if(visit&&view.expanded)window.questionComments.refreshProfiles(view.list,{failed:view.failedProfiles});
      return;
    }
    view.rows=view.expanded?rows.slice(0,view.limit).map(({id,question})=>renderRow(id,question)):[];
    view.list.replaceChildren(...view.rows.map(item=>item.row));
    if(visit&&view.expanded)window.questionComments.refreshProfiles(view.list,{failed:view.failedProfiles});
  }
  async function refresh(page){
    if(!account||account.running||!available())return;
    const state=account,revision=state.revision;
    const current=()=>visit===page&&account===state&&state.uid===window.cbtUser?.uid&&state.revision===revision;
    state.running=page.running=true;
    try{
      const result=await window.questionComments.fetchCounts();
      if(!current()||!available())return;
      if(!result){page.remaining=false;return;}
      const {counts,extraLoaded}=result;
      let removed=false;
      for(const [id,entry] of state.cache)if(allows(id)&&(standard(id)||extraLoaded)&&!(counts[id]>0)){
        if(entry?.checkedAt===null&&page.attempted.has(id))continue;
        state.cache.delete(id);
        removed=true;
      }
      if(removed)save(state);
      const pending=Object.entries(counts).filter(([id,count])=>{
        const entry=state.cache.get(id);
        return count>0&&allows(id)&&!page.attempted.has(id)&&
          (entry?.count!==count||Date.now()-entry.checkedAt>=ttl||!Number.isFinite(entry.checkedAt));
      });
      const batch=pending.slice(0,page.allowance);
      page.remaining=pending.length>batch.length;
      let next=0;
      async function worker(){
        while(next<batch.length&&current()&&available()){
          const [id,count]=batch[next++];
          if(!allows(id))continue;
          const previous=state.observed.get(id);
          page.attempted.add(id);
          page.allowance--;
          try{
            const rows=await window.questionComments.fetchThread(id,{count});
            if(current()&&available()&&allows(id)&&state.observed.get(id)===previous){
              record(id,rows,count,{repaint:false});
            }
          }catch(_){
            // Keep the last successful result for this question.
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(4,batch.length)},worker));
      if(current())page.remaining=pending.some(([id])=>allows(id)&&!page.attempted.has(id));
    }finally{
      state.running=page.running=false;
      if(visit===page)paint();
      if(visit&&account===state&&!current())void refresh(visit);
    }
  }
  function render(host,describe,solve){
    if(!host||!syncAccess())return;
    if(!view)initView(host);
    Object.assign(view,{describe,solve});
    if(!visit){
      visit={allowance:batchSize,attempted:new Set(),remaining:false,running:false};
      view.failedProfiles=new Set();
    }
    paint(true);
    void refresh(visit);
  }
  function leave(){
    cancelSolve();
    if(!visit)return;
    visit=null;
    if(view){
      view.status.textContent='';
      view.showEmpty=false;
    }
    closeInline();
  }
  function updateAccess(){
    const previous=account?.revision;
    syncAccess();
    if(visit&&previous!==account?.revision){
      visit.remaining=false;
      paint();
      void refresh(visit);
    }
  }
  window.addEventListener('question-comments-auth-reset',reset);
  window.addEventListener('online',()=>{if(visit)void refresh(visit);});
  window.openQuestions={render,leave,updateAccess,record,allows,beginSolve,cancelSolve};
})();
