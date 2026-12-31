(function(){
  'use strict';

  // 辞典②・③、麻布模試2026、歯科理工Formsの問題と解説を、問題集1と同じ見た目の文章にする。
  // 文章データが無い問題は null を返し、呼び出し側は従来の画像表示へ戻す。
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  // [[下線]]、{左上|右上/左下|右下}（歯式）、<sub>、1̲|（上顎）・1̅|（下顎）だけを整形する。
  function format(value){
    return escape(value)
      .replace(/&lt;(\/?)sub&gt;/g,'<$1sub>')
      .replace(/\[\[([\s\S]+?)\]\]/g,'<u>$1</u>')
      .replace(/\{([^{}|/]*)\|([^{}|/]*)\/([^{}|/]*)\|([^{}|/]*)\}/g,(_,ul,ur,ll,lr)=>`<span class="tq-teeth" role="img" aria-label="上顎 ${ul}|${ur}、下顎 ${ll}|${lr}"><span>${ul}</span><span>${ur}</span><span>${ll}</span><span>${lr}</span></span>`)
      .replace(/(?:[^\s&<>;]\u0332)+/g,teeth=>`<span class="tq-upper">${teeth.replace(/\u0332/g,'')}</span>`)
      .replace(/(?:[^\s&<>;]\u0305)+/g,teeth=>`<span class="tq-lower">${teeth.replace(/\u0305/g,'')}</span>`);
  }

  function figuresHtml(figures,alt){
    if(!figures?.length)return '';
    return `<div class="tq-figures">${figures.map(({src,w,h})=>`<img class="tq-figure" src="${escape(src)}" width="${+w}" height="${+h}" style="width:${Math.min(Math.round(w*1.5),760)}px" alt="${escape(alt)}">`).join('')}</div>`;
  }

  function questionHtml(text,{scope=false,alt='問題の図'}={}){
    return (scope&&text.scope?`<p class="tq-scope">${format(text.scope)}</p>`:'')
      +`<p class="qtext">${format(text.question)}</p>`
      +(text.questionNote?`<p class="tq-note">${format(text.questionNote)}</p>`:'')
      +figuresHtml(text.questionFigures,alt)
      +(text.choiceHead?`<p class="tq-choice-head">${format(text.choiceHead)}</p>`:'');
  }

  function choiceHtml(key,value){
    return `<span class="key">${escape(key)}</span><span class="ctext">${format(value)}</span>`;
  }

  // 回答確定後の見返し用。押せない選択肢として並べる。
  function answeredChoicesHtml(text,picked,answer){
    return `<div class="tq-answered">${Object.entries(text.choices).map(([key,value])=>`<div class="tq-choice${answer.includes(key)?' correct':picked.includes(key)?' wrong':''}">${choiceHtml(key,value)}</div>`).join('')}</div>`;
  }

  function hasExplanation(text){
    return Boolean(text&&(text.explanation_intro||text.explanation?.length||text.note||text.explanationFigures?.length));
  }

  function explanationHtml(text,{scope=false}={}){
    const items=(text.explanation||[]).map(({mark,labels,text:body})=>{
      const kind=mark==='○'?'o':mark==='✗'?'x':'';
      return `<div class="exp-item"><span class="m ${kind}">${escape(mark)}</span><span class="tq-body"><span class="lab">${escape(labels)}：</span>${format(body)}</span></div>`;
    }).join('');
    return figuresHtml(text.explanationFigures,'解説の図')
      +(text.explanation_intro?`<p class="exp-intro tq-body">${format(text.explanation_intro)}</p>`:'')
      +items
      +(text.note?`<p class="exp-intro tq-body">${format(text.note)}</p>`:'')
      +(scope&&text.scope?`<p class="tq-meta">出題範囲：${format(text.scope)}</p>`:'')
      +(text.guide?`<p class="tq-meta">参照：${escape(text.guide)}</p>`:'');
  }

  document.addEventListener?.('click',event=>{
    const image=event.target?.closest?.('img.tq-figure');
    if(image)window.openImageZoom?.(image.currentSrc||image.src,image.alt);
  });

  window.textQuestion={format,questionHtml,choiceHtml,answeredChoicesHtml,hasExplanation,explanationHtml};
})();
