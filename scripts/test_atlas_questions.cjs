// ANSWER⑤「画像演習」(data/atlas-patho-radio.json) のデータ規則と、画像リンク表示の安全確認。
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const data=JSON.parse(fs.readFileSync(path.join(root,'data/atlas-patho-radio.json'),'utf8'));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const ATLAS='https://www.jsop.or.jp/atlas/';

assert.ok(html.includes('"data/atlas-patho-radio.json"'),'BOOKS.answer5 registers the file');
const count=Number((html.match(/answer5:\{[^}]*questionCount:(\d+)/)||[])[1]);
assert.equal(count,data.length,'BOOKS.answer5.questionCount matches the data');

const uids=new Set(),perSection={};
for(const q of data){
  assert.match(q.uid,/^ANS5-(XR|PA)-\d{3}$/,q.uid);
  assert.ok(!uids.has(q.uid),'duplicate uid '+q.uid);uids.add(q.uid);
  const sec=q.uid.split('-')[1];perSection[sec]=(perSection[sec]||0)+1;
  assert.equal(q.display_no,String(perSection[sec]).padStart(3,'0'),'display_no is sequential '+q.uid);
  assert.deepEqual(Object.keys(q.choices),['A','B','C','D','E'],q.uid);
  assert.ok(q.choices[q.answer],q.uid+' answer exists');
  const correct=q.explanation.filter(e=>e.mark.includes('○')).map(e=>e.labels);
  assert.deepEqual(correct,[q.answer],q.uid+' ○ matches answer');
  assert.equal(q.has_image,true,q.uid);
  assert.ok(q.image_link.startsWith(ATLAS)&&/\.(jpg|png)(\?|$)/.test(q.image_link),q.uid+' image_link is an atlas image');
  assert.ok(q.atlas_page.startsWith(ATLAS),q.uid+' atlas_page is on the atlas');
  assert.ok(q.source.includes(q.atlas_page),q.uid+' source cites the page');
  assert.equal(q.image_base64,undefined,q.uid+' must not embed the copyrighted image');
  assert.equal(q.image,undefined,q.uid+' must not copy the image into the app');
}

// atlasUrl は口腔病理基本画像アトラス以外のURLを開かない
const start=html.indexOf('function atlasUrl(');
const ctx={};vm.createContext(ctx);
vm.runInContext(html.slice(start,html.indexOf('\n',start)),ctx);
assert.equal(ctx.atlasUrl(ATLAS+'cyst/x/img/image01.jpg'),ATLAS+'cyst/x/img/image01.jpg');
for(const bad of ['javascript:alert(1)','https://evil.example/atlas/','http://www.jsop.or.jp/atlas/x.jpg','https://www.jsop.or.jp.evil.example/atlas/',null,42])
  assert.equal(ctx.atlasUrl(bad),'',String(bad));

console.log(`PASS atlas image questions: ${data.length}問 (XR ${perSection.XR}, PA ${perSection.PA}), links restricted to the atlas`);
