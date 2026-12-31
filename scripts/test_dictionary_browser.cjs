const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const feature=fs.readFileSync(path.join(root,'features/dictionary-practice/dictionary-practice.js'),'utf8');
const textModule=fs.readFileSync(path.join(root,'features/text-question/text-question.js'),'utf8');
const groups=['A','B','C','D','E1','E2','E3','E4'].map(group=>`<button data-dictionary-group="${group}">${group}<span></span></button>`).join('');
const fixture=`<!doctype html><html><head><style>.hidden{display:none}</style></head><body>
<div id="dictionaryHome"><h2 id="dictionaryHomeTitle"></h2><p id="dictionaryHomeDescription"></p><div class="dictionary-sources"><button data-dictionary-source="dictionary2"></button><button data-dictionary-source="mock1"></button><button data-dictionary-source="mock2"></button></div><span id="dictionaryAnswered"></span><span id="dictionaryCorrect"></span><span id="dictionaryAttempts"></span><span id="dictionaryAccuracy"></span><div id="dictionaryModes"><button data-dictionary-mode="all" class="on">all</button><button data-dictionary-mode="wrong">wrong<span></span></button><button data-dictionary-mode="fav">fav<span></span></button></div><button id="dictionaryStart" disabled></button><div id="dictionaryGroups">${groups}</div><p id="dictionaryStatus"></p></div>
<section id="dictionaryPractice"><h1 id="dictionaryPracticeTitle"></h1><button id="dictionaryHomeBack"></button><span id="dictionaryNumber"></span><button id="dictionaryFavBtn"></button><span id="dictionaryProgress"></span><div id="dictionaryQuestionText"></div><img id="dictionaryQuestionImage"><p id="dictionaryHistory" class="hidden"></p><div id="dictionaryChoices"></div><button id="dictionaryPrev"></button><button id="dictionarySubmit"></button><button id="dictionaryNext"></button><div id="dictionaryResult" class="hidden"></div><div id="dictionaryExplanation" class="hidden"><h2><span id="dictionaryExplanationTitle"></span></h2><div id="dictionaryExplanationText"></div><img id="dictionaryExplanationImage"></div></section>
<div id="footer"></div><div id="timerChip"></div><div id="routeBackBtn"></div><div id="pbarFill"></div>
<script>window.cbtUser={uid:'dictionary-test'};window.showOnly=()=>{};window.renderHome=()=>{};window.openImageZoom=src=>{window.zoomed=src;};window.syncCalls=0;window.cloudSyncSoon=()=>window.syncCalls++;</script><script>${textModule}</script><script>${feature}</script></body></html>`;
const server=http.createServer((request,response)=>{
  const pathname=decodeURIComponent(new URL(request.url,'http://local').pathname);
  if(pathname==='/'){response.setHeader('Content-Type','text/html; charset=utf-8');response.end(fixture);return;}
  const file=path.join(root,pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){response.writeHead(404);response.end();return;}
  response.setHeader('Content-Type',file.endsWith('.json')?'application/json':file.endsWith('.webp')?'image/webp':'application/octet-stream');
  response.end(fs.readFileSync(file));
});

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
    const browserErrors=[];page.on('pageerror',error=>browserErrors.push(error.message));page.on('requestfailed',request=>browserErrors.push(`${request.url()} ${request.failure()?.errorText}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(()=>window.dictionaryPractice.renderHome());
    try{await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('956'));}
    catch(error){throw new Error(`${error.message}; status=${await page.locator('#dictionaryStatus').textContent()}; debug=${JSON.stringify(await page.evaluate(()=>({ready:document.readyState,feature:typeof window.dictionaryPractice,startDisabled:document.getElementById('dictionaryStart').disabled})))}; browser=${browserErrors.join(' | ')}`);}
    assert.equal(await page.locator('#dictionaryStart').isEnabled(),true);
    assert.equal(await page.locator('#dictionaryAccuracy').textContent(),'—');
    assert.equal(await page.locator('[data-dictionary-group="E3"] span').textContent(),'300問');
    await page.locator('#dictionaryStart').click();
    assert.equal(await page.locator('#dictionaryNumber').textContent(),'A001');
    assert.match(await page.locator('#dictionaryQuestionText .qtext').textContent(),/どれか。/,'question is shown as text');
    assert.equal(await page.locator('#dictionaryQuestionImage').isVisible(),false,'page scan is not used when text exists');
    assert.equal(await page.locator('#dictionaryChoices button').count(),5);
    assert.match(await page.locator('#dictionaryChoices button[data-choice="A"] .ctext').textContent(),/./);
    await page.locator('#dictionaryChoices button[data-choice="B"]').click();await page.locator('#dictionarySubmit').click();
    assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
    assert.match(await page.locator('#dictionaryExplanationText').textContent(),/./);
    assert.equal(await page.locator('#dictionaryExplanationImage').isVisible(),false);
    assert.equal(await page.locator('#dictionaryExplanation').evaluate(node=>node.classList.contains('hidden')),false);
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary2_progress_v1_dictionary-test')));
    assert.ok(await page.evaluate(()=>window.syncCalls)>0);
    assert.equal(stored.answers.A001.lastCorrect,true);assert.equal(stored.answers.A001.attempts.length,1);
    await page.locator('#dictionaryFavBtn').click();assert.equal(await page.locator('#dictionaryFavBtn').textContent(),'★');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary2_progress_v1_dictionary-test')).favorites.A001.on),true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary2_progress_v1_dictionary-test')).answers.A001.attempts.length),1);
    await page.locator('[data-dictionary-group="E4"]').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'E4001');
    await page.reload();await page.evaluate(()=>window.dictionaryPractice.renderHome());await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('956'));
    assert.equal(await page.locator('#dictionaryAnswered').textContent(),'1');
    assert.equal(await page.locator('#dictionaryAccuracy').textContent(),'100%');
    await page.locator('#dictionaryStart').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'E4001');
    await page.locator('[data-dictionary-source="mock1"]').click();
    await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('320'));
    assert.equal(await page.locator('[data-dictionary-group="B6"] span').textContent(),'40問');
    await page.locator('#dictionaryStart').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'001');
    assert.equal(await page.locator('#dictionaryPracticeTitle').textContent(),'辞典③ 模試1');
    assert.match(await page.locator('#dictionaryQuestionText .qtext').textContent(),/./);
    await page.locator('#dictionaryChoices button[data-choice="B"]').click();await page.locator('#dictionarySubmit').click();
    assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
    const mock1Stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary3_mock1_progress_v1_dictionary-test')));
    assert.equal(mock1Stored.answers['001'].lastCorrect,true);
    const d2Stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary2_progress_v1_dictionary-test')));
    assert.equal(d2Stored.answers.A001.lastCorrect,true);
    await page.locator('[data-dictionary-source="mock2"]').click();
    await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('304'));
    assert.equal(await page.locator('[data-dictionary-group="B6"] span').textContent(),'24問');
    assert.match(await page.locator('#dictionaryStatus').textContent(),/原本PDFに存在しない16問は未収録/);
    await page.locator('#dictionaryStart').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'001');
    assert.equal(await page.locator('#dictionaryPracticeTitle').textContent(),'辞典③ 模試2');
    await page.locator('#dictionaryChoices button[data-choice="E"]').click();await page.locator('#dictionarySubmit').click();
    assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
    const mock2Stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary3_mock2_progress_v1_dictionary-test')));
    assert.equal(mock2Stored.answers['001'].lastCorrect,true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary3_mock1_progress_v1_dictionary-test')).answers['001'].lastCorrect),true);
    await page.evaluate(()=>window.dictionaryPractice.renderHome('dentalMaterials'));
    await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('47'));
    assert.equal(await page.locator('.dictionary-sources').evaluate(node=>node.classList.contains('hidden')),true);
    assert.equal(await page.locator('[data-dictionary-group="2024 Forms"] span').textContent(),'47問');
    assert.match(await page.locator('#dictionaryStatus').textContent(),/正答表示のない3問は未収録/);
    await page.locator('#dictionaryStart').click();assert.equal(await page.locator('#dictionaryNumber').textContent(),'FORM-003');
    assert.equal(await page.locator('#dictionaryPracticeTitle').textContent(),'歯科理工 Forms');
    assert.equal(await page.locator('#dictionaryHomeBack').textContent(),'歯科理工へ');
    assert.equal(await page.locator('#dictionaryExplanationTitle').textContent(),'学校Formsの正答参照画像');
    await page.locator('#dictionaryChoices button[data-choice="D"]').click();await page.locator('#dictionarySubmit').click();
    assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
    for(let index=0;index<16;index++)await page.locator('#dictionaryNext').click();
    assert.equal(await page.locator('#dictionaryNumber').textContent(),'FORM-019');
    await page.locator('#dictionaryChoices button[data-choice="B"]').click();
    assert.equal(await page.locator('#dictionarySubmit').isDisabled(),true);
    await page.locator('#dictionaryChoices button[data-choice="D"]').click();
    assert.equal(await page.locator('#dictionarySubmit').isEnabled(),true);
    await page.locator('#dictionarySubmit').click();
    assert.match(await page.locator('#dictionaryResult').textContent(),/○ 正解/);
    assert.match(await page.locator('#dictionaryResult').textContent(),/正解：BD/);
    const materialsStored=await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dental_materials_forms_progress_v1_dictionary-test')));
    assert.equal(materialsStored.answers['FORM-003'].lastCorrect,true);
    assert.equal(materialsStored.answers['FORM-019'].lastCorrect,true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('togo_dictionary2_progress_v1_dictionary-test')).answers.A001.lastCorrect),true);
    await page.evaluate(()=>window.dictionaryPractice.renderHome('dictionary'));
    await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('956'));
    assert.equal(await page.locator('.dictionary-sources').evaluate(node=>node.classList.contains('hidden')),false);
    assert.equal(await page.locator('#dictionaryHomeTitle').textContent(),'📚 CBTの辞典② 基礎臨床');
    assert.equal(await page.locator('[data-dictionary-source="dentalMaterials"]').count(),0);
    // 図は文章の下に表示し、押すと拡大する。
    await page.evaluate(()=>window.dictionaryPractice.open(2,'all'));assert.equal(await page.locator('#dictionaryNumber').textContent(),'A003');
    await page.waitForFunction(()=>document.querySelector('#dictionaryQuestionText .tq-figure')?.naturalWidth>0);
    await page.locator('#dictionaryQuestionText .tq-figure').click();assert.match(await page.evaluate(()=>window.zoomed),/figures\/a003-q1b\.webp$/);
    // 文章が無い問題（FORM-049）と、文章データを読めないときは従来の画像に戻る。
    await page.evaluate(()=>window.dictionaryPractice.renderHome('dentalMaterials'));
    await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('47'));
    await page.evaluate(()=>window.dictionaryPractice.open(44,'all'));assert.equal(await page.locator('#dictionaryNumber').textContent(),'FORM-049');
    await page.waitForFunction(()=>document.getElementById('dictionaryQuestionImage').naturalWidth>0);
    assert.equal(await page.locator('#dictionaryQuestionText').isVisible(),false);
    await page.route('**/exercises/text.json',route=>route.fulfill({status:404,body:''}));
    await page.reload();await page.evaluate(()=>window.dictionaryPractice.renderHome());await page.waitForFunction(()=>document.getElementById('dictionaryStatus').textContent.includes('956'));
    await page.evaluate(()=>window.dictionaryPractice.open(0,'all'));
    await page.waitForFunction(()=>document.getElementById('dictionaryQuestionImage').naturalWidth>0);
    await page.locator('#dictionaryChoices button[data-choice="B"]').click();await page.locator('#dictionarySubmit').click();
    await page.waitForFunction(()=>document.getElementById('dictionaryExplanationImage').naturalWidth>0);
    console.log('PASS dictionary browser: three dictionary sources plus separate dental-materials entry, text questions with zoomable figures and image fallback, single/multiple grading, explanations, source gaps, and isolated resume progress.');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
