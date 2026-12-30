(()=>{
  const mounted=new Map();
  const countTtl=10*60*1000;
  const standard=id=>/^[A-E][0-9](?:-[0-9]+)+$/.test(id);
  const countCache=()=>({counts:null,request:null,expires:0});
  let all,extra,owner;
  let generation=0;
  let profileFailures=new WeakMap(), authors=new WeakMap();
  let changedCounts=new Map(), mutations=new Map(), reads=new Map(), threads=new Map();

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
    profileFailures=new WeakMap();
    authors=new WeakMap();
    changedCounts=new Map();
    mutations=new Map();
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
      for(const id of mutations.keys())if(!standard(id))mutations.delete(id);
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
  function publish(state,rows,count,needsCheck=false,deletedId,resolvedId){
    if(canPublish(state))window.openQuestions.record(state.id,rows,count,{needsCheck,deletedId,resolvedId});
  }
  function publishMutation(state,rows,count,delta,{deletedId,resolvedId,
    needsCheck=state.total==null||state.total+delta!==count||!rows||rows.length<Math.min(200,count)}={}){
    state.total=needsCheck?null:count;
    applyCount(state,count);
    reads.delete(state.id);
    if(needsCheck)threads.delete(state.id);
    else rememberThread(state.id,rows,count);
    publish(state,rows,count,needsCheck,deletedId,resolvedId);
    window.bookComments?.changed(state.id,rows,count,deletedId);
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
      if(pending.get(id)!==request&&pending===reads&&owner===window.cbtUser?.uid)throw {code:'superseded'};
      if(pending!==reads||owner!==window.cbtUser?.uid||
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
  function paintSend(state){
    state.send.disabled=state.form.disabled||mutations.has(state.id)||!state.input.value.trim();
  }
  function paintReplyLabel(state){
    const parent=state.rows.find(row=>row.id===state.replyTo);
    state.cancelReply.hidden=!state.replyTo;
    state.replyLabel.hidden=!state.replyTo;
    const preview=parent&&state.showReplyPreview?`「${Array.from(parent.text).slice(0,24).join('')}」`:'';
    state.replyLabel.textContent=parent?`${commentProfile(parent).username}さんへ返信${preview}`:'コメントへ返信';
  }
  function paintForm(state){
    state.counter.textContent=`${state.input.value.length} / 500`;
    paintReplyLabel(state);
    const writing=mutations.get(state.id)==='post';
    const disabled=state.busy||writing||!state.ready||!!accessError(state.id);
    state.form.disabled=disabled;
    paintSend(state);
    state.reload.disabled=state.busy;
    for(const control of state.list.querySelectorAll('button')){
      control.disabled=disabled||!!mutations.get(state.id)?.controls?.has(control);
    }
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
  function commentProfile(row){
    const user=window.cbtUser;
    if(row.uid===user?.uid)return {username:user.username||row.username,avatar:user.avatar};
    return window.cbtCloud?.fetchCommentProfile?.(row.uid,{cachedOnly:true})??{username:row.username,avatar:''};
  }
  function paintAuthor(name,binding){
    const {username,avatar}=commentProfile(binding.row);
    if(binding.username===username&&binding.photo===avatar)return;
    name.textContent=username;
    setAvatar(binding.icon,node('span',Array.from(username)[0]??''),avatar);
    Object.assign(binding,{username,photo:avatar});
  }
  function appendAuthor(meta,row){
    const name=node('strong',undefined,'qc-author');
    const icon=node('span',undefined,'qc-avatar');
    icon.setAttribute('aria-hidden','true');
    const binding={row,icon};
    authors.set(name,binding);
    paintAuthor(name,binding);
    meta.append(icon,name);
  }
  function updateProfiles(uid){
    for(const name of document.querySelectorAll('.qc-author')){
      const binding=authors.get(name);
      if(binding&&(!uid||binding.row.uid===uid))paintAuthor(name,binding);
    }
    for(const state of mounted.values())if(active(state)&&state.replyTo){
      const parent=state.rows.find(row=>row.id===state.replyTo);
      if(parent&&(!uid||parent.uid===uid))paintReplyLabel(state);
    }
  }
  function refreshProfiles(list,{failed,forced}={}){
    if(!list.isConnected||accessError())return;
    const fetchProfile=window.cbtCloud?.fetchCommentProfile;
    if(!fetchProfile)return;
    failed??=profileFailures.get(list);
    if(!failed)profileFailures.set(list,failed=new Set());
    const uids=new Set();
    for(const name of list.querySelectorAll('.qc-author')){
      const binding=authors.get(name);
      if(!binding||name.closest?.('[hidden], .hidden'))continue;
      paintAuthor(name,binding);
      uids.add(binding.row.uid);
    }
    for(const uid of uids){
      const force=!!forced&&!forced.has(uid);
      if(uid===window.cbtUser.uid||(!force&&failed.has(uid)))continue;
      if(force)forced.add(uid);
      Promise.resolve(fetchProfile(uid,{force})).catch(()=>failed.add(uid));
    }
  }
  function renderRows(list,rows,{kind='',actions,failedProfiles,forcedProfiles}={}){
    list.replaceChildren();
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
      appendAuthor(meta,row);
      meta.append(node('span',row.kind==='question'?'❓質問':'💡考え','qc-badge'));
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
    refreshProfiles(list,{failed:failedProfiles,forced:forcedProfiles});
  }
  function paintRows(state,rows){
    if(!rows.length){
      state.list.replaceChildren(node('p','まだコメントはありません。最初の質問や考えを書いてみよう','qc-note'));
      return;
    }
    renderRows(state.list,rows,{forcedProfiles:state.forcedProfiles,actions(article,row){
      if(!row.replyTo)article.append(button('返信',()=>setReply(state,row.id),'qc-text-button'));
      const remove=deleteButton(state.id,row,state.status,state.deleteScope??(()=>()=>active(state)));
      if(remove)article.append(remove);
    }});
  }
  function deleteButton(id,row,status,scope){
    if(!canManageUsers())return;
    return mutationButton('削除',id,row,control=>removeComment(id,row,status,control,scope()),'qc-text-button qc-delete');
  }
  function canResolve(row){
    return row.uid===window.cbtUser?.uid||canManageUsers();
  }
  function resolveButton(id,row,status,scope){
    if(!canResolve(row))return;
    return mutationButton('解決した',id,row,control=>resolveComment(id,row,status,control,scope()));
  }
  const mutationControls=new WeakSet();
  function mutationButton(label,id,row,action,className){
    const control=button(label,()=>action(control),className);
    mutationControls.add(control);
    control.onpointerdown=event=>{
      if(document.activeElement?.tagName==='TEXTAREA')event.preventDefault();
    };
    const pending=mutations.get(id);
    if(pending?.commentId===row.id&&pending.current()){
      pending.controls.add(control);
      control.disabled=true;
    }
    return control;
  }
  function startMutation(id,row,control,status,inScope,{lockAcrossVisits=false}={}){
    const uid=owner,revision=generation,pending=mutations,extraAccess=extra;
    const sameAccount=()=>revision===generation&&uid===window.cbtUser?.uid&&
      (standard(id)||(extraAccess===extra&&canUseExtraMaterials()));
    const current=()=>sameAccount()&&inScope();
    const controls=new Set([control]);
    for(const item of control.parentElement?.children??[]){
      if(mutationControls.has(item))controls.add(item);
    }
    const mutation={commentId:row.id,current:lockAcrossVisits?sameAccount:current,controls};
    pending.set(id,mutation);
    for(const item of controls)item.disabled=true;
    status.textContent='';
    function updateSendButtons(){
      for(const view of mounted.values())if(view.id===id&&active(view))paintSend(view);
    }
    updateSendButtons();
    return {uid,sameAccount,current,finish(){
      if(pending.get(id)===mutation){
        pending.delete(id);
        if(sameAccount())updateSendButtons();
      }
      if(sameAccount())for(const item of controls)item.disabled=false;
    }};
  }
  function preserveTextareaPosition(){
    const focused=document.activeElement;
    const top=focused?.tagName==='TEXTAREA'?focused.getBoundingClientRect().top:undefined;
    return ()=>{
      if(top>=0&&top<window.innerHeight&&document.activeElement===focused&&focused.isConnected){
        const offset=focused.getBoundingClientRect().top-top;
        if(offset)window.scrollBy({top:offset,behavior:'instant'});
      }
    };
  }
  async function removeComment(id,row,status,control,inScope){
    syncAccess();
    if(!inScope()||!control.isConnected||control.disabled||mutations.has(id)||!canManageUsers())return;
    const chars=Array.from(row.text.trim().replace(/\s+/g,' '));
    const preview=chars.slice(0,30).join('')+(chars.length>30?'…':'');
    if(!window.confirm(`このコメントを削除しますか？\n\n${commentProfile(row).username}さん\n「${preview}」`))return;

    const {uid,sameAccount,current,finish}=startMutation(id,row,control,status,inScope);
    const total=indexedCount(id)??threads.get(id)?.expected;
    const prior=cachedThread(id,total);
    let rows=prior?.filter(item=>item.id!==row.id);
    let count,missing=false;
    function commit(needsCheck){
      const restorePosition=preserveTextareaPosition();
      try{
        const key=draftKey({id,uid});
        const draft=JSON.parse(sessionStorage.getItem(key));
        if(draft?.replyTo===row.id)sessionStorage.setItem(key,JSON.stringify({...draft,replyTo:''}));
      }catch(_){}
      for(const view of mounted.values())if(view.id===id&&active(view)){
        view.rows=rows??view.rows.filter(item=>item.id!==row.id);
        view.total=needsCheck?null:count;
        if(view.replyTo===row.id){
          view.replyTo='';
          view.onReplyDeleted?.();
          if(!active(view))continue;
        }
        if(!view.panel.hidden&&(view.ready||rows)){
          view.ready=true;
          paintRows(view,view.rows);
        }
        paintForm(view);
      }
      publishMutation({id,uid,total},rows,count,-1,{deletedId:row.id,needsCheck});
      restorePosition();
    }
    try{
      const api=cloud(id);
      try{
        count=await api.deleteQuestionComment(id,row.id);
      }catch(error){
        if(error?.code!=='reply-unavailable')throw error;
        missing=true;
      }
      if(!sameAccount())return;
      reads.delete(id);
      threads.delete(id);
      if(!current()){
        (standard(id)?all:extra).expires=0;
        changedCounts.delete(id);
        return;
      }
      const needsRead=missing||!prior?.some(item=>item.id===row.id)||
        total!==count+1||rows.length<Math.min(count,200);
      if(!missing)commit(needsRead);
      if(needsRead&&current()){
        const fresh=await fetchThread(id,{count,force:true});
        if(!current())return;
        rows=fresh.filter(item=>item.id!==row.id);
        if(missing||rows.length<200)count=rows.length;
        else count=Math.max(count,rows.length);
        if(missing&&rows.length===200){
          const counts=await api.fetchQuestionCommentCounts(standard(id)?'all':'extra');
          if(!current())return;
          count=Math.max(count,counts[id]??0);
        }
        commit(false);
      }
    }catch(error){
      if(current())status.textContent=errorText(error);
    }finally{
      finish();
    }
  }
  async function resolveComment(id,row,status,control,inScope){
    syncAccess();
    if(!inScope()||!control.isConnected||control.disabled||control.hidden||mutations.has(id)||!canResolve(row))return;
    if(!window.confirm('この質問を解決済みにしますか？\n\n「回答募集中」から消え、コメント欄には残ります。'))return;

    const {uid,sameAccount,current,finish}=startMutation(id,row,control,status,inScope,{lockAcrossVisits:true});
    try{
      let rows=await fetchThread(id,{force:true});
      if(!sameAccount())return;
      const total=threadTotal(id,rows);
      let count=total??rows.length;
      let delta=0;
      if(openQuestions(rows).some(question=>question.id===row.id)){
        const result=await cloud(id).addQuestionComment(id,{kind:'thought',text:'✅ 解決しました',replyTo:row.id});
        if(!sameAccount())return;
        rows=[...rows,result.comment].slice(-200);
        count=result.count;
        delta=1;
      }
      const restorePosition=preserveTextareaPosition();
      const state={id,uid,total};
      publishMutation(state,rows,count,delta,{resolvedId:row.id});
      for(const view of mounted.values())if(view.id===id&&active(view)){
        view.rows=rows;
        view.total=state.total;
        if(!view.panel.hidden){
          view.ready=true;
          paintRows(view,view.rows);
        }
        paintForm(view);
      }
      restorePosition();
    }catch(error){
      if(current())status.textContent=errorText(error);
    }finally{
      finish();
    }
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
    if(committed)pending.set(state.id,'post');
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
      state.status.textContent=error?.code==='superseded'?'':errorText(error);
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
  function threadTotal(id,rows){
    const indexed=indexedCount(id);
    return rows.length<200?rows.length:indexed>=200?indexed:null;
  }
  async function load(state,force=false){
    if(!active(state)||state.busy||state.panel.hidden)return;
    state.forcedProfiles=force?new Set():undefined;
    if(!accessError(state.id))refreshProfiles(state.list,{forced:state.forcedProfiles});
    await run(state,async ()=>{
      if(force)await fetchCounts({force:true});
      if(!active(state))throw {code:'access'};
      return fetchThread(state.id,{force});
    },rows=>{
      state.rows=rows;
      state.ready=true;
      state.total=threadTotal(state.id,rows);
      const count=state.total??rows.length;
      if(state.total!==null)window.bookComments?.changed(state.id,rows,count);
      if(canPublish(state)){
        if(state.total!==null)applyCount(state,count);
        publish(state,rows,count,state.total===null);
      }
    });
    state.forcedProfiles=undefined;
  }

  function mount(container,id,{shuffled=false,open=false,replyTo='',onClose,onReplyDeleted,deleteScope}={}){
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
    const state={container,id,uid,root,panel,rows:[],busy:false,ready:false,total:null,replyTo:'',showReplyPreview:!!replyTo,onReplyDeleted,deleteScope};
    const toggle=state.toggle=button('',()=>{
      panel.hidden=!panel.hidden;
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden){
        profileFailures.delete(state.list);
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

  window.questionComments={mount,unmount,fetchCounts,fetchThread,cachedThread,renderRows,deleteButton,resolveButton,appendAuthor,refreshProfiles,updateProfiles,openQuestions,commentTime,updateAccess,unavailable,refreshAvailability};
})();
