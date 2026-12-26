(() => {
  'use strict';

  const title = '麻布CBT模試2027';
  const counts = {1:60, 2:60, 3:60, 4:60, 5:40, 6:40};
  const total = 320;
  const blockLoading = '問題を読み込み中…';
  let session = null;

  function readerUid(){
    return canUseExtraMaterials() ? window.cbtUser?.uid || null : null;
  }

  function current(view){
    return !!view && session === view && readerUid() === view.uid;
  }

  function updateAccess(){
    const uid = readerUid();
    let examClosed = false;
    if((session?.uid || null) !== uid){
      examClosed = !el('privateMockExam').classList.contains('hidden');
      if(session?.exam && !el('imageZoomViewer').classList.contains('hidden'))closeImageZoom();
      if(session){
        session.blocks.clear();
        session.exam = null;
      }
      session = uid ? {uid, meta:undefined, blocks:new Map(), blockRequests:new Map(), edition:'2026', block:1} : null;
      if(window.questionComments)window.questionComments.unmount(el('privateMockExam').querySelector('[data-question-comments]'));
      el('privateMockExam').replaceChildren();
      el('privateMockExam').classList.add('hidden');
      el('privateMockHome').replaceChildren();
      el('privateMockHome').classList.add('hidden');
      el('mock2026Home').classList.remove('hidden');
      el('privateMockSwitcher').classList.add('hidden');
      el('privateMockEdition').value = '2026';
      el('privateMockStatus').textContent = '';
      el('privateMockStatus').classList.add('hidden');
      el('privateMockFiles').value = '';
      el('privateMockFiles').disabled = false;
      el('privateMockImportStatus').textContent = '';
      el('privateMockImportButton').disabled = false;
    }
    el('privateMockImport').classList.toggle('hidden', !canManageUsers());
    return examClosed;
  }

  function errorText(error){
    const code = String(error?.code || '');
    if(code.endsWith('permission-denied'))return 'アクセス権を確認できません。追加教材の利用許可とログイン状態を確認してください。';
    if(navigator.onLine === false || code.endsWith('unavailable') || code.endsWith('deadline-exceeded')){
      return '接続できません。オンラインに戻ってから再試行してください。';
    }
    return '問題データを処理できませんでした。時間をおいて再試行してください。';
  }

  function status(message){
    const node = el('privateMockStatus');
    node.textContent = message;
    node.classList.toggle('hidden', !message);
  }

  function element(tag, className, text){
    const node = document.createElement(tag);
    node.className = className;
    if(text !== undefined)node.textContent = text;
    return node;
  }

  function button(label, className, action, disabled = false){
    const node = element('button', className, label);
    node.type = 'button';
    node.disabled = disabled;
    node.addEventListener('click', action);
    return node;
  }

  function progressKey(view, block){
    return `togo_mock_azabu2027_block${block}_v1_${view.uid}`;
  }

  function progressFor(view, block){
    return safeGet(progressKey(view, block)) || {index:0, answers:{}};
  }

  function matchCommentQuestion(uid){return uid.match(/^AZB([1-6])-(.+)$/);}

  function describeCommentQuestion(uid){
    const match=matchCommentQuestion(uid);
    if(!match)return null;
    const [,block,number]=match;
    const question=session?.blocks.get(Number(block))?.find(item=>item.uid===uid);
    return {canSolve:true,prompt:question?.question?.split('\n')[0].slice(0,80),label:`麻布模試2027 · ブロック${block} 問${number}`};
  }

  async function prepareImport(files){
    if(files.length !== 6)throw new Error('ブロック1〜6のJSONを1ファイルずつ選んでください。');
    const encoder = new TextEncoder();
    const batches = [];
    const seenBlocks = new Set();
    let batch = [];
    let bytes = 0;
    for(const file of files){
      const block = Number(/^azabu2027-b([1-6])\.json$/.exec(file.name)?.[1]);
      if(!block || seenBlocks.has(block))throw new Error('ファイル名とブロックの重複を確認してください。');
      seenBlocks.add(block);
      let questions;
      try{questions = JSON.parse(await file.text());}
      catch(_){throw new Error(`ブロック${block}のJSONを読み込めません。`);}
      if(!Array.isArray(questions) || questions.length !== counts[block]){
        throw new Error(`ブロック${block}は${counts[block]}問必要です。`);
      }
      const ids = new Set();
      const numbers = new Set();
      for(const [index, question] of questions.entries()){
        const no = Number(question?.display_no);
        const id = question?.uid;
        const choices = question?.choices;
        const explanation = question?.explanation;
        const validExplanation = explanation === undefined || (Array.isArray(explanation)
          && explanation.every(item => item && ['mark','labels','text'].every(key => typeof item[key] === 'string')));
        const validChoices = choices && typeof choices === 'object' && !Array.isArray(choices)
          && Object.entries(choices).every(([key,text]) => /^[A-J]$/.test(key) && typeof text === 'string')
          && Object.hasOwn(choices, question.answer);
        if(typeof id !== 'string' || !/^AZB[1-6]-[0-9]{3}$/.test(id) || id[3] !== String(block) || ids.has(id)
          || !Number.isInteger(no) || no < 1 || no > 999 || numbers.has(no)
          || typeof question.question !== 'string' || !validChoices || !validExplanation){
          throw new Error(`ブロック${block}の${index + 1}件目のUID・問番号・本文・選択肢・正解・解説を確認してください。`);
        }
        ids.add(id);
        numbers.add(no);
        const data = JSON.stringify(question);
        // Budget the escaped JSON sent by Firestore, with room for paths and write metadata.
        const size = encoder.encode(JSON.stringify(data)).length + 1024;
        if(data.length > 900000 || size > 980000)throw new Error(`ブロック${block}の問${no}は保存上限を超えています。`);
        if(batch.length === 20 || bytes + size > 980000){
          batches.push(batch);
          batch = [];
          bytes = 0;
        }
        batch.push({id,block,no,data});
        bytes += size;
      }
    }
    if(batch.length) batches.push(batch);
    return batches;
  }

  async function importQuestions(){
    const view = session;
    if(!current(view) || !canManageUsers() || view.importing || typeof window.cbtCloud?.importPrivateMock !== 'function')return;
    const input = el('privateMockFiles');
    const control = el('privateMockImportButton');
    const message = el('privateMockImportStatus');
    view.importing = true;
    control.disabled = true;
    input.disabled = true;
    message.textContent = 'ファイルを検証中…';
    let batches;
    let completed = 0;
    try{
      batches = await prepareImport(Array.from(input.files));
      if(!current(view) || !canManageUsers())return;
      const cloud = window.cbtCloud;
      if(typeof cloud?.importPrivateMock !== 'function'){
        message.textContent = '';
        return;
      }
      message.textContent = `保存中… 0 / ${total}問`;
      await cloud.importPrivateMock(view.uid,batches,{title,counts,total},count => {
        completed = count;
        if(current(view))message.textContent = `保存中… ${count} / ${total}問`;
      });
      if(!current(view))return;
      invalidateBlocks(view);
      view.meta = undefined;
      view.metaRequest = null;
      input.value = '';
      message.textContent = `取り込み完了（${total}問）`;
      if(atMockHome())void renderPrivateHome();
    }catch(error){
      if(!current(view))return;
      message.textContent = batches
        ? `取り込みを完了できませんでした（保存確認 ${completed} / ${total}問）。${errorText(error)} 6ファイルを再取り込みできます。`
        : error.message;
    }finally{
      view.importing = false;
      if(current(view)){
        control.disabled = false;
        input.disabled = false;
      }
    }
  }

  function paintHome(view){
    if(!atMockHome())return;
    const available = !!view.meta && typeof window.cbtCloud?.fetchPrivateMockMeta === 'function';
    const selected = available && view.edition === '2027';
    el('privateMockSwitcher').classList.toggle('hidden', !available);
    el('mock2026Home').classList.toggle('hidden', selected);
    el('privateMockHome').classList.toggle('hidden', !selected);
    if(!selected){
      el('privateMockHome').replaceChildren();
      if(view.edition === '2027'){
        el('bookTitle').textContent = '2026 9/19 麻布模試';
        el('qcount').textContent = '6ブロック・320問';
      }
      return;
    }
    el('bookTitle').textContent = title;
    el('qcount').textContent = `6ブロック・${view.meta.total}問`;
    const home = el('privateMockHome');
    const blocks = element('div','mock-question-list');
    for(const block of Object.keys(counts).map(Number)){
      const node = button(`ブロック${block}（${view.meta.counts[block]}問）`,'ghost-btn',() => {
        if(!current(view))return;
        view.block = block;
        status('');
        paintHome(view);
      });
      node.setAttribute('aria-pressed',String(view.block === block));
      blocks.append(node);
    }
    const {block} = view;
    const questions = view.blocks.get(block);
    const progress = progressFor(view,block);
    const answered = Object.values(progress.answers).filter(answer => answer.confirmed).length;
    home.replaceChildren(
      element('div','sec-h','ブロックを選ぶ'),
      blocks,
      button(answered === view.meta.counts[block] ? '結果・解説を見る' : answered ? '続きから解く' : 'ブロックを開く','btn',() => openBlock(view,block)),
      element('p','mock-note',`回答済み ${answered} / ${view.meta.counts[block]}問。答え合わせはブロック終了後です。`)
    );
    if(block >= 5){
      home.append(element('p','mock-note','連問ブロックは回答順に進み、途中で前の問題には戻れません。'));
    }else{
      const list = element('div','mock-question-list');
      for(let index = 0; index < view.meta.counts[block]; index++){
        const question = questions?.[index];
        const mark = question && progress.answers[question.uid]?.confirmed ? ' 回答済み' : '';
        const label = question ? `問${question.no}` : `${index + 1}問目`;
        list.append(button(label+mark,'ghost-btn',() => openBlock(view,block,index)));
      }
      home.append(element('div','sec-h','問題一覧'),list);
    }
  }

  function invalidateBlocks(view){
    view.blocks.clear();
    view.blockRequests.clear();
    view.exam = null;
    view.loadingBlock = null;
    if(el('privateMockExam').classList.contains('hidden'))el('privateMockExam').replaceChildren();
  }

  async function renderPrivateHome(refreshMeta = false){
    const view = session;
    if(!current(view) || !atMockHome())return;
    paintHome(view);
    const cloud = window.cbtCloud;
    if(typeof cloud?.fetchPrivateMockMeta !== 'function'){
      view.metaSource = null;
      view.metaRequest = null;
      status('');
      return;
    }
    if(!refreshMeta && (view.metaRequest || (view.metaSource === cloud && view.meta !== undefined)))return;
    const request = (async () => cloud.fetchPrivateMockMeta(view.uid))();
    view.metaRequest = request;
    try{
      const meta = await request;
      if(!current(view) || view.metaRequest !== request || window.cbtCloud !== cloud)return;
      view.metaSource = cloud;
      if(view.meta?.updatedAt !== meta?.updatedAt)invalidateBlocks(view);
      // Keep the same object for in-flight block reads of this generation.
      if(!view.meta || !meta || view.meta.updatedAt !== meta.updatedAt)view.meta = meta;
      status('');
      paintHome(view);
    }catch(error){
      if(current(view) && view.metaRequest === request && window.cbtCloud === cloud)status(errorText(error));
    }finally{
      if(view.metaRequest === request)view.metaRequest = null;
    }
  }

  function atMockHome(){
    return !el('home').classList.contains('hidden') && !el('mockHome').classList.contains('hidden');
  }

  function selectEdition(edition){
    if(!current(session))return;
    session.edition = el('privateMockEdition').value = edition;
    status('');
    paintHome(session);
  }

  async function openCommentQuestion(uid,canStart){
    const block = Number(matchCommentQuestion(uid)?.[1]);
    const view = session;
    if(!block || !current(view) || !canStart())return;
    if(view.metaRequest)status('模試情報を読み込み中…');
    await openBlock(view,block,undefined,{uid,canStart});
  }

  function fetchBlock(view,block,meta,cloud){
    if(!view.blockRequests.has(block)){
      const request = cloud.fetchPrivateMockBlock(view.uid,block,meta.updatedAt).finally(()=>{
        if(view.blockRequests.get(block) === request)view.blockRequests.delete(block);
      });
      view.blockRequests.set(block,request);
    }
    return view.blockRequests.get(block);
  }

  async function openBlock(view,block,index,comment){
    const canOpen = () => current(view) && atMockHome() && (!comment || comment.canStart());
    const fail = message => {
      status(message);
      if(comment)toast('問題を読み込めませんでした');
    };
    while(canOpen() && view.metaRequest){
      const request = view.metaRequest;
      try{await request;}catch(_){/* A cached block can still be used offline. */}
      if(view.metaRequest === request)break;
    }
    if(!canOpen())return;
    if(!view.meta || typeof window.cbtCloud?.fetchPrivateMockBlock !== 'function'){
      if(comment)toast('問題を読み込めませんでした');
      return;
    }
    if(!comment && (view.edition !== '2027' || view.loadingBlock && !view.loadingBlock.comment))return;
    const cloud = window.cbtCloud;
    const meta = view.meta;
    const load = {comment};
    view.loadingBlock = load;
    const isLoading = () => canOpen() && view.loadingBlock === load && view.meta === meta &&
      window.cbtCloud === cloud && (comment || (view.edition === '2027' && view.block === block));
    status('');
    try{
      if(!view.blocks.has(block)){
        status(blockLoading);
        const rows = await fetchBlock(view,block,meta,cloud);
        if(!isLoading())return;
        if(rows.length !== meta.counts[block]){
          fail('このブロックの取り込みが完了していません。管理画面で6ファイルを再取り込みしてください。');
          return;
        }
        const questions = rows.slice().sort((a,b) => a.no - b.no).map(row => ({...JSON.parse(row.data), no:row.no}));
        view.blocks.set(block,questions);
      }
      if(!isLoading() || view.metaRequest)return;
      status('');
      const questions = view.blocks.get(block);
      if(comment){
        index = questions.findIndex(question => question.uid === comment.uid);
        if(index < 0){toast('問題を開けませんでした');return;}
        view.block = block;
        selectEdition('2027');
      }
      const progress = progressFor(view,block);
      const frontier = questions.findIndex(question => !progress.answers[question.uid]?.confirmed);
      if(comment && block >= 5 && frontier >= 0 && index !== frontier)toast('この連問は順番に解くため、続きから開きます');
      const position = block >= 5 && frontier >= 0 ? frontier : (index ?? progress.index);
      const start = Math.max(0,Math.min(questions.length - 1,position));
      const exam = {view,block,questions,progress,index:start,commentUid:comment && start === index ? comment.uid : null};
      view.exam = exam;
      paintExam(exam);
      if(comment)window.scrollTo(0,0);
    }catch(error){
      if(isLoading())fail(errorText(error));
    }finally{
      if(view.loadingBlock === load){
        view.loadingBlock = null;
        if(comment && !comment.canStart() && current(view) && el('privateMockStatus').textContent === blockLoading)status('');
      }
    }
  }

  function activeExam(exam){
    return current(exam.view) && exam.view.exam === exam && !el('privateMockExam').classList.contains('hidden');
  }

  function addImage(parent,src,alt,exam){
    if(typeof src !== 'string' || !/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src))return;
    const image = element('img','qfig');
    image.src = src;
    image.alt = alt;
    parent.append(image,button('タップして拡大','image-zoom-hint',() => {
      if(activeExam(exam))openImageZoom(src,alt);
    }));
  }

  function paintExam(exam){
    const {view,block,questions,progress,index} = exam;
    if(!current(view) || view.exam !== exam)return;
    const question = questions[index];
    const record = progress.answers[question.uid];
    const frontier = questions.findIndex(item => !progress.answers[item.uid]?.confirmed);
    const finished = frontier === -1;
    const locked = block >= 5 && !finished;
    const save = () => safeSet(progressKey(view,block),progress);

    const back = button('‹ 模試ホーム','ghost-btn',() => {
      if(!activeExam(exam))return;
      view.exam = null;
      renderHome();
      el('privateMockExam').replaceChildren();
    });
    const heading = element('h2','sec-h',`ブロック${block}　問${question.no}（${index + 1} / ${questions.length}）`);
    const card = element('div','card');
    if(question.linked_label)card.append(element('p','tag',question.linked_label));
    card.append(element('p','qtext',question.question));
    addImage(card,question.image_base64,'問題の図',exam);
    const choices = element('div','choices');
    for(const key of Object.keys(question.choices).sort()){
      const choice = button('', 'choice', () => {
        if(!activeExam(exam) || progress.answers[question.uid]?.confirmed || (locked && index !== frontier))return;
        progress.answers[question.uid] = {picked:key,confirmed:false};
        save();
        paintExam(exam);
      },!!record?.confirmed);
      choice.classList.toggle('sel',record?.picked === key);
      choice.classList.toggle('correct',finished && key === question.answer);
      choice.classList.toggle('wrong',finished && record?.picked === key && key !== question.answer);
      choice.setAttribute('aria-pressed',String(record?.picked === key));
      choice.append(element('span','key',key),element('span','ctext',question.choices[key]));
      choices.append(choice);
    }
    card.append(choices);
    const screen=el('privateMockExam');
    const comments=window.questionComments&&(screen.querySelector('[data-question-comments]')||element('div'));
    if(comments)comments.setAttribute('data-question-comments','');
    if(!finished&&comments)window.questionComments.unmount(comments);
    if(finished){
      const explanation = element('div','exp');
      explanation.append(
        element('div','verdict',record.picked === question.answer ? '正解' : `不正解（正解 ${question.answer}）`),
        element('h4','','解説')
      );
      if(question.explanation_intro)explanation.append(element('p','exp-intro',question.explanation_intro));
      for(const item of question.explanation || []){
        explanation.append(element('p','',`${item.mark} ${item.labels}　${item.text}`));
      }
      addImage(explanation,question.explanation_image_base64,'解説の図',exam);
      card.append(explanation);
      if(comments)card.append(comments);
    }else{
      card.append(button(record?.confirmed ? '回答済み' : '回答を確定','btn',() => {
        const answer = progress.answers[question.uid];
        if(!activeExam(exam) || !answer?.picked || answer.confirmed || (locked && index !== frontier))return;
        answer.confirmed = true;
        if(locked)exam.index = questions.findIndex(item => !progress.answers[item.uid]?.confirmed);
        if(exam.index < 0)exam.index = 0;
        progress.index = exam.index;
        save();
        paintExam(exam);
        if(locked)window.scrollTo(0,0);
      },!record?.picked || !!record?.confirmed));
    }
    const nav = element('div','row-btns');
    for(const [offset,label] of [[-1,'‹ 前の問題'],[1,'次の問題 ›']]){
      const target = index + offset;
      const blocked = locked || target < 0 || target >= questions.length;
      nav.append(button(label,'ghost-btn',() => {
        if(blocked || !activeExam(exam))return;
        exam.index = progress.index = target;
        save();
        paintExam(exam);
        window.scrollTo(0,0);
      },blocked));
    }
    screen.replaceChildren(back,heading,card,nav);
    if(finished&&comments)window.questionComments.mount(comments,question.uid,{shuffled:false,open:exam.commentUid === question.uid});
    showOnly('privateMockExam');
    el('footer').classList.add('hidden');
    setProgress(100 * questions.filter(item => progress.answers[item.uid]?.confirmed).length / questions.length);
  }

  document.addEventListener('DOMContentLoaded',() => {
    el('privateMockImportButton').addEventListener('click',importQuestions);
    el('privateMockEdition').addEventListener('change',() => {
      if(!current(session) || !session.meta)return;
      session.edition = el('privateMockEdition').value === '2027' ? '2027' : '2026';
      status('');
      // The regular home renderer restores the 2026 title and summary.
      if(session.edition === '2026')renderHome();
      else paintHome(session);
    });
  });

  window.privateMock = {
    describeCommentQuestion,matchCommentQuestion,openCommentQuestion,selectEdition,
    updateAccess,
    isImporting:() => current(session) && session.importing === true,
    renderHome:renderPrivateHome
  };
})();
