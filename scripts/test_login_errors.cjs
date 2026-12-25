const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const slice=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};

const errEl={textContent:''};
const auth={};
const firebase={auth:{GoogleAuthProvider:{credential:token=>token}}};
const ctx=vm.createContext({errEl,auth,firebase,console:{warn(){}}});
vm.runInContext(slice('function authErrorMessage(','async function emailPasswordLogin(')+
  slice('function onGoogleCredential(','function initGis('),ctx);

const fallback='ログインできませんでした。もう一度お試しください。';
const passwordMessage='パスワードが違うか、まだ設定されていません。「パスワード設定・再設定」から設定し直せます。';
const commonMessages={
  'auth/network-request-failed':'通信できませんでした。電波の良いところで、もう一度お試しください。',
  'auth/too-many-requests':'試した回数が多いため、一時的に制限されています。しばらく待ってからお試しください。',
  'auth/user-disabled':'このアカウントは使えません。管理者に連絡してください。',
  'auth/invalid-email':'メールアドレスの形が正しくありません。入力を確認してください。'
};
for(const [code,message] of Object.entries(commonMessages)){
  assert.equal(ctx.authErrorMessage({code,message:'SDK detail'},fallback,true),message);
  assert.equal(ctx.authErrorMessage({code},fallback),message);
}
const credentialErrors=['invalid-credential','invalid-login-credentials','wrong-password','user-not-found']
  .map(code=>({code:'auth/'+code,message:'SDK detail'}));
credentialErrors.push({code:'auth/internal-error',message:'Firebase: INVALID_LOGIN_CREDENTIALS'});
for(const error of credentialErrors){
  assert.equal(ctx.authErrorMessage(error,fallback,true),passwordMessage);
  assert.equal(ctx.authErrorMessage(error,fallback),fallback+'（エラー：'+error.code+'）');
}
for(const code of ['auth/internal-error','auth/unrecognized-error']){
  assert.equal(ctx.authErrorMessage({code,message:'SDK detail'},fallback,true),fallback+'（エラー：'+code+'）');
}
for(const code of [undefined,null,123,'','other/error','auth/INVALID','auth/<unsafe>','auth/network-request-failed\n']){
  assert.equal(ctx.authErrorMessage({code,message:'SDK detail'},fallback,true),fallback);
}
assert.equal(ctx.authErrorMessage(undefined,fallback,true),fallback);

const authMarkup=slice('<div class="auth-card">','<p class="auth-foot">');
const authHandlers=slice('function authErrorMessage(','function initGis(');
assert.doesNotMatch(authMarkup+authHandlers.replace(/^\s*\/\/.*$/gm,''),/初回設定/);
assert.match(authMarkup,/<button id="emailSetupBtn" type="button">パスワード設定・再設定<\/button>/);

(async()=>{
  for(const error of credentialErrors){
    auth.signInWithCredential=()=>Promise.reject(error);
    ctx.onGoogleCredential({credential:'test-token'});
    await Promise.resolve();
    assert.equal(errEl.textContent,'ログインに失敗しました。もう一度お試しください。（エラー：'+error.code+'）');
  }
  console.log('PASS login errors: Firebase code mapping, safe fallback, Google sign-in and setup button label');
})().catch(error=>{console.error(error);process.exitCode=1;});
