(()=>{
  const batchSize=50;
  const pageSize=10;
  let view=null,visit=null,running=null,queued=false;

  const api=()=>window.questionComments;
  const allowed=state=>state.uid===window.cbtUser?.uid&&(!state.extra||canUseExtraMaterials());
  const date=row=>Number(row.createdAt?.toDate?.()??row.createdAt)||0;

  function node(tag,value,className){
    const element=document.createElement(tag);
    if(value!==undefined)element.textContent=value;
    if(className)element.className=className;
    return element;
  }
  function button(label,action,className){
    const element=node('button',label,className);
    element.type='button';
    element.onclick=action;
    return element;
  }
  function closeInline(state,focus=false){
    const item=state.inline;
    if(!item)return;
    state.inline=null;
    api().unmount(item.slot);
    item.body.hidden=false;
    item.reply.textContent='返信・コメントする';
    item.reply.setAttribute('aria-expanded','false');
    if(focus)item.reply.focus();
  }
  function reset(){
    if(view){
      closeInline(view);
      view.host.hidden=true;
      view.host.replaceChildren();
    }
    view=null;
  }
  function invalidate(){
    if(view)view.revision++;
    queued=false;
  }
  function updateAccess(){
    if(view&&!allowed(view)){
      invalidate();
      reset();
    }
  }
  function leave(){
    visit=null;
    invalidate();
    if(view){
      view.deleteStatus.textContent='';
      closeInline(view);
    }
  }
  function init(host,key,title,extra,describe,solve,materialFor){
    const state={host,key,title,extra,describe,solve,materialFor,uid:window.cbtUser.uid,
      expanded:false,failedProfiles:new Set(),kind:'',limit:pageSize,counts:null,rows:new Map(),failed:new Set(),
      items:new Map(),requested:new Set(),refresh:new Set(),revision:0};
    const card=node('div',undefined,'open-questions-card');
    state.label=node('span');
    state.toggle=button('',()=>{
      state.expanded=!state.expanded;
      if(!state.expanded){invalidate();closeInline(state);}
      else state.failedProfiles=new Set();
      paint(state);
      if(state.expanded)void load('open');
    },'qc-toggle');
    state.toggle.append(state.label,node('span',undefined,'qc-chevron'));
    state.panel=node('div');
    const filters=node('div',undefined,'oq-buttons');
    state.filters=new Map();
    for(const [kind,label] of [['','すべて'],['question','❓質問'],['thought','💡考え']]){
      const control=button(label,()=>{
        if(state.kind===kind)return;
        closeInline(state);
        state.kind=kind;
        state.limit=pageSize;
        paint(state);
      });
      state.filters.set(kind,control);
      filters.append(control);
    }
    state.status=node('p',undefined,'qc-note');
    state.status.setAttribute('role','status');
    state.deleteStatus=node('p',undefined,'qc-note qc-delete-status');
    state.deleteStatus.setAttribute('role','status');
    state.list=node('div');
    state.more=button('もっと見る',()=>{state.limit+=pageSize;paint(state);});
    state.next=button('さらに読み込む',()=>load('next'));
    state.reload=button('再読み込み',()=>load('reload'));
    state.panel.append(filters,state.status,state.deleteStatus,state.list,state.more,state.next,state.reload);
    card.append(state.toggle,state.panel);
    host.replaceChildren(card);
    return state;
  }
  function deleteScope(state){
    const page=visit;
    return ()=>!!page&&visit===page&&view===state&&allowed(state);
  }
  function createItem(state,id){
    const article=node('article',undefined,'qc-thread');
    const heading=node('strong'),prompt=node('p',undefined,'oq-preview');
    const body=node('div'),list=node('div'),slot=node('div');
    const limitNote=node('p','最新200件を表示しています','qc-note');
    body.append(list);
    const actions=node('div',undefined,'oq-buttons');
    const item={article,heading,prompt,body,list,slot,limitNote};
    const reply=item.reply=button('返信・コメントする',()=>{
      if(api().unavailable()||!allowed(state))return;
      const wasOpen=state.inline===item;
      closeInline(state,wasOpen);
      if(!wasOpen){
        state.inline=item;
        body.hidden=true;
        reply.textContent='閉じる';
        reply.setAttribute('aria-expanded','true');
        api().mount(slot,id,{open:true,shuffled:!!item.book,deleteScope:()=>deleteScope(state),onReplyDeleted:()=>{
          closeInline(state);
          paint(state);
        },onClose:()=>{
          closeInline(state,true);
          paint(state);
        }});
      }
      paint(state);
    });
    reply.setAttribute('aria-expanded','false');
    item.solve=button('問題を解く',()=>state.solve(id,item.book));
    actions.append(reply,item.solve);
    article.append(heading,prompt,limitNote,body,actions,slot);
    return item;
  }
  function paint(state){
    const blocked=api().unavailable();
    const total=state.counts&&Object.values(state.counts).reduce((sum,count)=>sum+count,0);
    state.label.textContent=`💬 ${state.title}のコメント`+(total===null||blocked?'':`（${total}件）`);
    state.toggle.setAttribute('aria-expanded',String(state.expanded));
    state.panel.hidden=!state.expanded;
    if(!state.expanded)return;
    const keepOfflineRows=navigator.onLine===false&&state.rows.size>0;
    if(blocked&&!keepOfflineRows)closeInline(state);
    state.list.hidden=!!blocked&&!keepOfflineRows;
    for(const [kind,control] of state.filters)control.setAttribute('aria-pressed',String(kind===state.kind));
    const sorted=[...state.rows].filter(([,rows])=>rows.length&&(!state.kind||rows.some(row=>row.kind===state.kind)))
      .map(([id,rows])=>({id,rows,latest:rows.reduce((max,row)=>Math.max(max,date(row)),0)}))
      .sort((a,b)=>b.latest-a.latest||a.id.localeCompare(b.id));
    const busy=running?.state===state;
    const moreToRead=state.counts&&(state.pending||state.refresh.size||Object.keys(state.counts).some(id=>!state.requested.has(id)));
    state.status.textContent=blocked||(state.failed.size?'一部を読み込めませんでした':
      busy?'読み込み中…':state.indexError?'コメントを読み込めませんでした。':
      total===0?'まだコメントはありません。問題を解いたあと、解説の下から書けます':
      !sorted.length&&state.kind?(moreToRead?'読み込んだ中に該当するコメントはありません。':'該当するコメントはありません。'):'');
    state.more.hidden=!!blocked||sorted.length<=state.limit;
    state.next.hidden=!!blocked||busy||!moreToRead;
    state.reload.hidden=!!blocked;
    state.reload.disabled=busy;
    if(blocked)return;

    const shown=sorted.slice(0,state.limit);
    // Keep the open form in place while the rest of the list updates.
    if(state.inline){
      const inlineId=[...state.items].find(([,item])=>item===state.inline)?.[0];
      if(inlineId&&!shown.some(group=>group.id===inlineId))shown.push({id:inlineId,rows:state.rows.get(inlineId)||[]});
    }
    const kept=new Set(shown.map(group=>group.id));
    for(const [id,item] of state.items)if(!kept.has(id)){
      item.article.remove();
      state.items.delete(id);
    }
    for(const {id,rows} of shown){
      const info=state.describe(id);
      let item=state.items.get(id);
      if(!item){
        item=createItem(state,id);
        state.items.set(id,item);
        state.list.append(item.article);
      }
      item.heading.textContent=info.label;
      item.prompt.textContent=info.prompt||'';
      item.prompt.hidden=!info.prompt;
      item.book=info.book;
      item.solve.hidden=!(info.book||info.canSolve);
      item.limitNote.hidden=!(state.counts?.[id]>200);
      if(state.inline!==item&&(item.rows!==rows||item.kind!==state.kind||item.manager!==canManageUsers())){
        api().renderRows(item.list,rows,{kind:state.kind,failedProfiles:state.failedProfiles,forcedProfiles:state.forcedProfiles,actions(article,row){
          const remove=api().deleteButton(id,row,state.deleteStatus,()=>deleteScope(state));
          if(remove)article.append(remove);
        }});
        Object.assign(item,{rows,kind:state.kind,manager:canManageUsers()});
      }
    }
    if(!state.inline){
      shown.forEach(({id},index)=>{
        const article=state.items.get(id).article;
        const at=state.list.children[index];
        if(at!==article)state.list.insertBefore(article,at||null);
      });
    }
  }
  async function load(mode){
    const state=view;
    if(!visit||!state||!allowed(state))return;
    if(api().unavailable()){paint(state);return;}
    if(running){
      if(running.state!==state||running.revision!==state.revision)queued=true;
      return;
    }
    const revision=state.revision;
    const current=()=>visit&&view===state&&state.revision===revision&&allowed(state)&&!api().unavailable();
    running={state,revision};
    state.forcedProfiles=mode==='reload'&&state.expanded?new Set():undefined;
    paint(state);
    if(state.expanded)api().refreshProfiles(state.list,{failed:state.failedProfiles,forced:state.forcedProfiles});
    try{
      const result=await api().fetchCounts({force:mode==='reload'});
      if(!current())return;
      state.indexError=!result||(state.extra&&!result.extraLoaded);
      if(state.indexError){state.counts=null;return;}
      const counts=Object.fromEntries(Object.entries(result.counts).filter(([id,count])=>count>0&&state.materialFor(id)===state.key));
      state.counts=counts;
      for(const id of state.rows.keys())if(!counts[id])state.rows.delete(id);
      for(const id of state.failed)if(!counts[id])state.failed.delete(id);
      if(!state.expanded)return;
      for(const id of state.requested)if(!counts[id])state.requested.delete(id);
      for(const id of state.refresh)if(!counts[id])state.refresh.delete(id);
      if(mode==='reload'){
        state.refresh=new Set(Object.keys(counts));
        state.failed.clear();
      }
      const first=state.requested.size===0;
      const pending=[];
      for(const [id,count] of Object.entries(counts)){
        const cached=api().cachedThread(id,count);
        if(cached){
          state.rows.set(id,cached);
          state.requested.add(id);
          state.failed.delete(id);
        }
        if(state.refresh.has(id))pending.push({id,count,force:true,isNew:!state.requested.has(id)});
        else if(!cached&&!state.failed.has(id)&&(state.requested.has(id)||mode==='next'||first)){
          pending.push({id,count,force:false});
        }
      }
      if(state.refresh.size)pending.sort((a,b)=>Number(!!b.isNew)-Number(!!a.isNew));
      const batch=pending.slice(0,batchSize);
      state.pending=pending.length>batch.length;
      for(const {id} of batch)state.requested.add(id);
      let next=0;
      async function worker(){
        while(next<batch.length&&current()){
          const {id,count,force}=batch[next++];
          const previous=state.rows.get(id);
          try{
            const rows=await api().fetchThread(id,{count,force});
            if(current()){
              state.rows.set(id,rows);
              state.refresh.delete(id);
              state.failed.delete(id);
            }
          }catch(_){
            if(current()){
              state.refresh.delete(id);
              if(state.rows.get(id)===previous)state.failed.add(id);
            }
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(4,batch.length)},worker));
      if(current()&&state.rows.size&&window.dictionaryPractice?.prepareCommentPrompts&&
        ['dictionary','dentalMaterials'].includes(state.key)){
        void window.dictionaryPractice.prepareCommentPrompts(state.key).then(()=>{if(current())paint(state);});
      }
    }catch(_){
      if(current())state.indexError=true;
    }finally{
      running=null;
      if(view===state&&visit)paint(state);
      state.forcedProfiles=undefined;
      if(queued){queued=false;void load('open');}
    }
  }
  function changed(id,rows,count,deletedId){
    if(!view||!allowed(view)||view.materialFor(id)!==view.key)return;
    if(view.counts){
      if(count>0)view.counts[id]=count;
      else delete view.counts[id];
    }
    if(view.expanded){
      if(deletedId&&count===0&&rows?.length===0&&view.inline===view.items.get(id))closeInline(view);
      rows??=view.rows.get(id)?.filter(row=>row.id!==deletedId);
      if(rows){
        view.requested.add(id);
        if(rows.length)view.rows.set(id,rows);
        else view.rows.delete(id);
      }
      view.failed.delete(id);
    }
    if(visit)paint(view);
  }
  function render(host,key,title,extra,describe,solve,materialFor){
    if(!host)return;
    if(!visit&&view)view.failedProfiles=new Set();
    visit??={};
    updateAccess();
    if(!window.cbtUser?.uid||(extra&&!canUseExtraMaterials())){invalidate();reset();return;}
    if(!view||view.key!==key){
      invalidate();
      reset();
      view=init(host,key,title,extra,describe,solve,materialFor);
    }
    host.hidden=false;
    paint(view);
    void load('open');
  }
  function refreshAvailability(){
    if(!view||!visit)return;
    if(api().unavailable()){invalidate();paint(view);}
    else void load('open');
  }
  window.addEventListener('question-comments-auth-reset',()=>{leave();reset();});
  window.addEventListener('online',refreshAvailability);
  window.addEventListener('offline',refreshAvailability);
  window.bookComments={render,leave,updateAccess,refreshAvailability,changed};
})();
