(()=>{
  const mounted=new Map();
  const countTtl=10*60*1000;
  const standard=id=>/^[A-E][0-9](?:-[0-9]+)+$/.test(id);
  const countCache=()=>({counts:null,request:null,expires:0});
  let all,extra,owner;
  let generation=0;
  let avatarFailures=new WeakMap();
  let changedCounts=new Map(), mutations=new Set(), reads=new Map(), threads=new Map();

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
  function unmount(container){
    const state=mounted.get(container);
    if(!state)return;
    mounted.delete(container);
    state.root.remove();
  }
  function reset(){
    for(const container of mounted.keys())unmount(container);
    owner=window.cbtUser?.uid;
    all=countCache();
    extra=canUseExtraMaterials()?countCache():null;
    generation++;
    avatarFailures=new WeakMap();
    changedCounts=new Map();
    mutations=new Set();
    reads=new Map();
    threads=new Map();
  }
  window.addEventListener('question-comments-auth-reset',reset);

  function syncAccess(){
    if(!all||owner!==window.cbtUser?.uid)reset();
    if(canUseExtraMaterials()){
      extra??=countCache();
    }else if(extra){
      extra.counts=null;
      extra=null;
      for(const [container,state] of mounted)if(!standard(state.id)){
        state.rows=[];
        state.list.replaceChildren();
        unmount(container);
      }
      for(const id of changedCounts.keys())if(!standard(id))changedCounts.delete(id);
      for(const id of threads.keys())if(!standard(id))threads.delete(id);
      for(const id of reads.keys())if(!standard(id))reads.delete(id);
      for(const id of mutations)if(!standard(id))mutations.delete(id);
    }
  }
  function updateAccess(){
    const previous=extra;
    syncAccess();
    if(extra&&extra!==previous&&mounted.size)void fetchCounts();
    refreshAvailability();
  }
  function active(state){
    return mounted.get(state.container)===state&&state.container.isConnected&&state.uid===window.cbtUser?.uid&&
      (standard(state.id)||canUseExtraMaterials());
  }
  function indexedCount(id){
    const change=changedCounts.get(id);
    const cache=standard(id)?all:extra;
    const extraFailed=!standard(id)&&cache?.counts===null&&Date.now()<cache.expires;
    if(extraFailed)return undefined;
    if(change?.expires>Date.now())return change.count;
    if(cache?.counts&&Date.now()<cache.expires)return cache.counts[id]??0;
  }
  function paintCount(state){
    const count=indexedCount(state.id);
    state.toggleLabel.textContent='💬 みんなのコメント'+(count===undefined?'':`（${count}件）`);
  }
  function extraCountsAvailable(){
    return !!extra?.counts&&Date.now()<extra.expires&&canUseExtraMaterials();
  }
  function currentCounts(){
    if(!all.counts||Date.now()>=all.expires)return null;
    const includeExtra=extraCountsAvailable();
    const result={...all.counts,...(includeExtra?extra.counts:null)};
    for(const [id,change] of changedCounts){
      if(change.expires>Date.now()&&(standard(id)||includeExtra))result[id]=change.count;
    }
    return result;
  }
  function fetchIndex(scope,cache,force){
    if(cache.request)return cache.request;
    if(!force&&Date.now()<cache.expires)return;
    const isStandard=scope==='all';
    const current=()=>cache===(isStandard?all:extra)&&(isStandard||canUseExtraMaterials())&&owner===window.cbtUser?.uid;
    const previousChanges=[...changedCounts].filter(([id])=>standard(id)===isStandard);
    cache.request=window.cbtCloud.fetchQuestionCommentCounts(scope).then(result=>{
      if(!current())return;
      for(const [id,change] of previousChanges)if(changedCounts.get(id)===change)changedCounts.delete(id);
      cache.counts=result;
    }).catch(()=>{
      if(current())cache.counts=null;
    }).finally(()=>{
      cache.request=null;
      if(!current())return;
      cache.expires=Date.now()+countTtl;
      for(const state of mounted.values())if(active(state)&&standard(state.id)===isStandard)paintCount(state);
    });
    return cache.request;
  }
  async function fetchCounts({force=false}={}){
    syncAccess();
    if(!owner||!window.cbtCloud?.fetchQuestionCommentCounts)return null;
    const standardCache=all;
    await Promise.all([fetchIndex('all',all,force),extra&&fetchIndex('extra',extra,force)]);
    if(standardCache!==all||owner!==window.cbtUser?.uid)return null;
    const counts=currentCounts();
    return counts?{counts,extraLoaded:extraCountsAvailable()}:null;
  }
  function openQuestions(rows){
    const replied=new Set(rows.map(row=>row.replyTo));
    return rows.filter(row=>row.replyTo===''&&row.kind==='question'&&!replied.has(row.id));
  }
  function canPublish(state){
    return state.uid===window.cbtUser?.uid&&window.openQuestions?.allows(state.id);
  }
  function publish(state,rows,count,needsCheck=false){
    if(canPublish(state))window.openQuestions.record(state.id,rows,count,{needsCheck});
  }
  function publishMutation(state,rows,count,delta){
    // A deletion from a capped window may expose an older row.
    const needsCheck=state.total==null||state.total+delta!==count||rows.length<Math.min(200,count);
    state.total=needsCheck?null:count;
    applyCount(state,count);
    reads.delete(state.id);
    if(needsCheck)threads.delete(state.id);
    else rememberThread(state.id,rows,count);
    publish(state,rows,count,needsCheck);
    window.bookComments?.changed(state.id,rows,count);
  }
  function errorText(error){
    if(navigator.onLine===false||['offline','unavailable'].includes(error?.code))return 'オフラインではコメントを利用できません。';
    switch(error?.code){
      case 'email-unverified':return 'コメントを利用するにはメール確認が必要です。';
      case 'access':return 'コメントを利用する権限がありません。';
      case 'school':return '授業時間中はコメントを利用できません。';
      case 'permission-denied':return 'コメントを利用できません。利用権限またはルールの公開状況を確認してください。';
      case 'reply-unavailable':return '返信先を確認できません。再読み込みしてください。';
      default:return 'コメントの処理に失敗しました。もう一度お試しください。';
    }
  }
  function accessError(id){
    const user=window.cbtUser;
    if(navigator.onLine===false)return 'offline';
    if(!user?.uid||!user.allowed||(id&&!standard(id)&&!canUseExtraMaterials()))return 'access';
    if(!user.emailVerified)return 'email-unverified';
    if(schoolRestriction(user)||document.getElementById('schoolGate')?.hidden===false)return 'school';
  }
  function unavailable(id){
    const code=accessError(id);
    return code?errorText({code}):'';
  }
  function cloud(id){
    const code=accessError(id);
    if(code)throw {code};
    if(!window.cbtCloud?.fetchQuestionComments)throw {code:'access'};
    return window.cbtCloud;
  }
  function refreshAvailability(){
    for(const state of mounted.values()){
      if(!active(state)||state.panel.hidden)continue;
      const blocked=unavailable(state.id);
      if(blocked||state.status.textContent===state.blocked)state.status.textContent=blocked;
      state.blocked=blocked;
      paintForm(state);
    }
  }
  window.addEventListener('online',refreshAvailability);
  window.addEventListener('offline',refreshAvailability);
  function rememberThread(id,rows,expected){
    threads.set(id,{rows,expected,expires:Date.now()+countTtl});
  }
  function cachedThread(id,count){
    syncAccess();
    if(accessError(id))return;
    const entry=threads.get(id);
    if(!entry)return;
    if(entry.expires<=Date.now()){
      threads.delete(id);
      return;
    }
    const expected=count??indexedCount(id);
    // A server read against this exact index count also confirms a discrepancy.
    // If the read had no count to compare, only a matching window can be reused.
    if(expected===undefined||entry.expected===expected||
      (entry.expected===undefined&&entry.rows.length===Math.min(expected,200)))return entry.rows;
  }
  async function fetchThread(id,{count,force=false}={}){
    syncAccess();
    const extraAccess=extra,isStandard=standard(id);
    const code=accessError(id);
    if(code)throw {code};
    const cached=!force&&cachedThread(id,count);
    if(cached)return cached;
    const pending=reads;
    if(pending.has(id))return pending.get(id);
    const expected=count??indexedCount(id);
    const request=cloud(id).fetchQuestionComments(id).then(rows=>{
      if(pending!==reads||owner!==window.cbtUser?.uid||pending.get(id)!==request||
        (!isStandard&&(extraAccess!==extra||!canUseExtraMaterials())))throw {code:'access'};
      const blocked=accessError(id);
      if(blocked)throw {code:blocked};
      rememberThread(id,rows,expected);
      return rows;
    }).finally(()=>{
      if(pending.get(id)===request)pending.delete(id);
    });
    pending.set(id,request);
    return request;
  }
  function draftKey(state){return `togo_question_comment_draft_v1_${state.uid}_${state.id}`;}
  function draftValue(state){return JSON.stringify({text:state.input.value,kind:state.kind.value,replyTo:state.replyTo});}
  function syncDraft(state,write=false){
    if(!state.uid)return;
    const key=draftKey(state);
    try{
      if(write){
        if(state.input.value)sessionStorage.setItem(key,draftValue(state));
        else sessionStorage.removeItem(key);
      }else{
        const draft=JSON.parse(sessionStorage.getItem(key));
        if(draft){
          state.input.value=draft.text;
          state.kind.value=draft.kind;
          state.replyTo=draft.replyTo;
        }
      }
    }catch(_){}
  }
  function paintForm(state){
    state.counter.textContent=`${state.input.value.length} / 500`;
    const parent=state.rows.find(row=>row.id===state.replyTo);
    state.cancelReply.hidden=!state.replyTo;
    state.replyLabel.hidden=!state.replyTo;
    const preview=parent&&state.showReplyPreview?`「${Array.from(parent.text).slice(0,24).join('')}」`:'';
    state.replyLabel.textContent=parent?`${parent.username}さんへ返信${preview}`:'コメントへ返信';
    const writing=mutations.has(state.id);
    const disabled=state.busy||writing||!state.ready||!!accessError(state.id);
    state.form.disabled=disabled;
    state.send.disabled=disabled||!state.input.value.trim();
    state.reload.disabled=state.busy;
    for(const control of state.list.querySelectorAll('button'))control.disabled=disabled;
  }
  function setReply(state,id,focus=true){
    if(!state.input.value){
      if(!id&&state.replyTo){
        state.kind.value='question';
        state.kindChosen=false;
      }else if(id&&!state.kindChosen)state.kind.value='thought';
    }
    state.replyTo=id;
    syncDraft(state,true);
    paintForm(state);
    if(id&&focus)state.input.focus();
  }
  function commentTime(date){
    const year=date.getFullYear();
    const pad=value=>String(value).padStart(2,'0');
    return (year===new Date().getFullYear()?'':`${year}/`)+
      `${date.getMonth()+1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  function setAvatar(avatar,initial,value){
    const src=value?safeAvatar(value):'';
    if(!src){
      avatar.replaceChildren(initial);
      return;
    }
    const image=node('img');
    image.alt='';
    image.onerror=()=>{if(image.parentNode===avatar)avatar.replaceChildren(initial);};
    image.src=src;
    avatar.replaceChildren(image);
  }
  function updateOwnAvatar(){
    for(const avatar of document.querySelectorAll('.qc-avatar[data-own-initial]')){
      setAvatar(avatar,node('span',avatar.getAttribute('data-own-initial')),window.cbtUser?.avatar);
    }
  }
  function renderRows(list,rows,{kind='',actions,failedAvatars}={}){
    list.replaceChildren();
    const owner=window.cbtUser,revision=generation;
    let failed=failedAvatars??avatarFailures.get(list);
    if(!failed)avatarFailures.set(list,failed=new Set());
    const unanswered=new Set(openQuestions(rows).map(row=>row.id));
    const parents=new Set(rows.filter(row=>!row.replyTo).map(row=>row.id));
    const replies=new Map();
    for(const row of rows){
      if(!row.replyTo)continue;
      if(!replies.has(row.replyTo))replies.set(row.replyTo,[]);
      replies.get(row.replyTo).push(row);
    }
    function render(row){
      const article=node('article',undefined,row.replyTo?'qc-reply':'');
      const meta=node('div',undefined,'qc-meta');
      const initial=node('span',Array.from(row.username)[0]??'');
      const avatar=node('span',undefined,'qc-avatar');
      avatar.append(initial);
      if(owner&&row.uid===owner.uid){
        avatar.setAttribute('data-own-initial',initial.textContent);
        if(owner.avatar)setAvatar(avatar,initial,owner.avatar);
      }else if(owner){
        window.cbtCloud?.fetchQuestionCommentAvatar?.(row.uid,{cachedOnly:failed.has(row.uid)}).then(value=>{
          if(value&&revision===generation&&owner===window.cbtUser&&avatar.isConnected)setAvatar(avatar,initial,value);
        },()=>failed.add(row.uid));
      }
      avatar.setAttribute('aria-hidden','true');
      meta.append(avatar,node('strong',row.username),node('span',row.kind==='question'?'❓質問':'💡考え','qc-badge'));
      const date=row.createdAt?.toDate?.()??row.createdAt;
      if(date)meta.append(node('time',commentTime(date)));
      if(unanswered.has(row.id))meta.append(node('span','回答募集中','qc-badge qc-unanswered'));
      article.append(meta,node('p',row.text,'qc-text'));
      actions?.(article,row);
      return article;
    }
    for(const row of rows){
      if(row.replyTo&&parents.has(row.replyTo))continue;
      const children=row.replyTo?[]:replies.get(row.id)||[];
      if(kind&&row.kind!==kind&&!children.some(reply=>reply.kind===kind))continue;
      const thread=node('div',undefined,'qc-thread');
      if(row.replyTo)thread.append(node('p','削除されたコメントへの返信','qc-note'));
      thread.append(render(row));
      for(const reply of children)thread.append(render(reply));
      list.append(thread);
    }
  }
  function paintRows(state,rows){
    if(!rows.length){
      state.list.replaceChildren(node('p','まだコメントはありません。最初の質問や考えを書いてみよう','qc-note'));
      return;
    }
    renderRows(state.list,rows,{actions(article,row){
      if(!row.replyTo)article.append(button('返信',()=>setReply(state,row.id),'qc-text-button'));
      if(row.uid===state.uid||(window.cbtUser?.email==='itaigo921@gmail.com'&&window.cbtUser.emailVerified)){
        article.append(button('削除',()=>{
          if(!state.busy&&window.confirm('このコメントを削除しますか？')){
            void run(state,api=>api.deleteQuestionComment(state.id,row.id),()=>{
              state.rows=state.rows.filter(item=>item.id!==row.id);
              if(state.replyTo===row.id)setReply(state,'');
            },count=>publishMutation(state,state.rows.filter(item=>item.id!==row.id),count,-1));
          }
        },'qc-text-button qc-delete'));
      }
    }});
  }
  function applyCount(state,count){
    changedCounts.set(state.id,{count,expires:Date.now()+countTtl});
    for(const view of mounted.values())if(view.id===state.id&&active(view))paintCount(view);
  }
  async function run(state,operation,apply,committed){
    if(!active(state)||state.busy||(committed&&mutations.has(state.id)))return;
    const revision=generation;
    const pending=mutations,extraAccess=extra;
    const current=()=>revision===generation&&state.uid===window.cbtUser?.uid&&
      (standard(state.id)||(extraAccess===extra&&canUseExtraMaterials()));
    if(committed)pending.add(state.id);
    state.busy=true;
    state.status.textContent='通信中…';
    paintForm(state);
    try{
      const result=await operation(cloud(state.id));
      if(current())committed?.(result);
      if(!current()||!active(state))return;
      const blocked=accessError(state.id);
      if(!committed&&blocked)throw {code:blocked};
      apply(result);
      state.status.textContent='';
      if(!state.panel.hidden)paintRows(state,state.rows);
    }catch(error){
      if(!active(state))return;
      state.status.textContent=errorText(error);
      if(['offline','access','email-unverified','school','permission-denied'].includes(error?.code)){
        state.rows=[];
        state.total=null;
        state.ready=false;
        state.list.replaceChildren();
      }
    }finally{
      if(committed&&current())pending.delete(state.id);
      if(active(state)){
        state.busy=false;
        paintForm(state);
      }
      if(committed&&current())for(const view of mounted.values())if(view.id===state.id&&active(view))paintForm(view);
    }
  }
  function load(state,force=false){
    return run(state,async ()=>{
      if(force)await fetchCounts({force:true});
      if(!active(state))throw {code:'access'};
      return fetchThread(state.id,{force});
    },rows=>{
      state.rows=rows;
      state.ready=true;
      const indexed=indexedCount(state.id);
      state.total=rows.length<200?rows.length:indexed>=200?indexed:null;
      const count=state.total??rows.length;
      if(state.total!==null)window.bookComments?.changed(state.id,rows,count);
      if(canPublish(state)){
        if(state.total!==null)applyCount(state,count);
        publish(state,rows,count,state.total===null);
      }
    });
  }

  function mount(container,id,{shuffled=false,open=false,replyTo='',onClose}={}){
    if(!container)return;
    const uid=window.cbtUser?.uid;
    syncAccess();
    if(!standard(id)&&!extra){unmount(container);return;}
    const existing=mounted.get(container);
    if(existing?.id===id)return;
    unmount(container);
    const root=node('div',undefined,'question-comments');
    const panel=node('div');
    panel.hidden=true;
    const state={container,id,uid,root,panel,rows:[],busy:false,ready:false,total:null,replyTo:'',showReplyPreview:!!replyTo};
    const toggle=state.toggle=button('',()=>{
      panel.hidden=!panel.hidden;
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden){
        avatarFailures.delete(state.list);
        paintCount(state);
        fetchCounts();
        void load(state);
      }else onClose?.();
    },'qc-toggle');
    state.toggleLabel=node('span');
    const chevron=node('span',undefined,'qc-chevron');
    chevron.setAttribute('aria-hidden','true');
    toggle.append(state.toggleLabel,chevron);
    toggle.setAttribute('aria-expanded','false');
    const list=state.list=node('div');
    const status=state.status=node('p');
    status.setAttribute('role','status');
    const form=state.form=node('fieldset');
    const kind=state.kind=node('select');
    kind.setAttribute('aria-label','コメントの種類');
    for(const [value,label] of [['question','❓質問'],['thought','💡考え']]){
      const option=node('option',label);
      option.value=value;
      kind.append(option);
    }
    kind.value='question';
    kind.onchange=()=>{state.kindChosen=true;syncDraft(state,true);};
    const input=state.input=node('textarea');
    input.setAttribute('aria-label','コメント本文');
    input.maxLength=500;
    input.rows=3;
    input.oninput=()=>{syncDraft(state,true);paintForm(state);};
    input.addEventListener('keydown',event=>event.stopPropagation());
    const counter=state.counter=node('span');
    const cancelReply=state.cancelReply=button('返信をやめる',()=>setReply(state,''));
    const replyLabel=state.replyLabel=node('p');
    const send=state.send=button('投稿する',()=>{
      const text=input.value.trim();
      if(!state.ready||!text||text.length>500)return;
      const draft=draftValue(state);
      void run(state,api=>api.addQuestionComment(id,{kind:kind.value,text,replyTo:state.replyTo}),({comment})=>{
        input.value='';
        setReply(state,'');
        state.rows=[...state.rows,comment].slice(-200);
      },({comment,count})=>{
        try{
          const key=draftKey(state);
          if(sessionStorage.getItem(key)===draft)sessionStorage.removeItem(key);
        }catch(_){}
        for(const view of mounted.values()){
          if(view!==state&&view.id===id&&active(view)&&draftValue(view)===draft){
            view.input.value='';
            view.replyTo='';
            paintForm(view);
          }
        }
        publishMutation(state,[...state.rows,comment].slice(-200),count,1);
      });
    },'qc-send');
    if(shuffled)form.append(node('p','選択肢の並びは人によって違います。A〜Eではなく内容で書いてください'));
    const actions=node('div',undefined,'qc-actions');
    actions.append(counter,send);
    form.append(kind,replyLabel,cancelReply,input,actions);
    const reload=state.reload=button('再読み込み',()=>load(state,true));
    panel.append(status,list,form,reload);
    root.append(toggle,panel);
    container.append(root);
    mounted.set(container,state);
    syncDraft(state);
    if(replyTo)setReply(state,replyTo,false);
    else paintForm(state);
    paintCount(state);
    fetchCounts();
    if(open)toggle.onclick();
  }

  window.questionComments={mount,unmount,fetchCounts,fetchThread,cachedThread,renderRows,updateOwnAvatar,openQuestions,commentTime,updateAccess,unavailable,refreshAvailability};
})();
