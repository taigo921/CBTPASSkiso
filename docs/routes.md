# Screen and route map

このアプリにURLルーターはない。すべて `index.html` 上のsectionで、`showOnly(id)` が表示を切り替える。認証・授業制限・viewerはsectionとは別のoverlayである。ブラウザURLで保持する画面状態は問題集選択の `?book=book1|book2|answer1|answer2|answer3|answer4|answer5|answer6`。追加教材権限がない起動時は、追加教材のURLから `book1` へ戻す。

「画像演習」（`answer5`）と「公開問題」（`answer6`）は独立タブで、ANSWER巻セレクタは表示しない。公開問題は通常の `#quiz` で解き、出題中・解答後の出典欄と完了画面の見直しから公式PDFの該当ページを新しいタブで開ける。原本の本文・選択肢本文・図は権利上の理由でアプリ内に表示しない。

|Route / screen|目的|関連Feature|主なUI|使用データ|主要関連箇所|
|---|---|---|---|---|---|
|`#authGate`|Google／メールログイン、パスワード設定・再設定、エラー案内、未許可案内|Access & Identity|`#gbtn`, `#authEmailBox`, `#authErr`|Firebase Auth、許可メールhash|`index.html` auth/Firebase bootstrap、`SETUP-LOGIN.md`|
|`#blockedLoginOverlay`|手動停止・7日間未利用の休止ユーザーへ理由別の停止表示|Access & Identity|`#blockedLoginBack`|`accessControl/{uid}`、`activity/{uid}`、端末notice key|`setBlockedLoginImage()`, `requireAccess()`, `recordActivity()`, `watchAccess()`|
|`#schoolGate`|授業中・メンテナンス中の利用停止と自動解除、管理者プレビュー|Access & Identity|`#schoolGateImage`, `#schoolGateMessage`, logout|`schoolAccess/settings`、配信サーバー基準のJST時間割|`refreshSchoolClock()`, `schoolRestriction()`, `maintenanceRestricted()`, `updateSchoolGate()`, `firestore.rules`|
|`#home` / `#regularHome`|問題集1・2／CBT ANSWER巻選択、成績概要、再開、各機能入口|Question Catalog、Progress|book tabs、`#answerVolumeSelector`、`#resumeCard`、mode buttons|問題JSON、本別成績、session、settings|`renderHome()`, `switchBook()`|
|`#home` / `#mockHome`|模試block・科目選択、問題一覧|Mock Exam|block selector、filters、subject picker|模試assets、block別進捗|`renderMockHome()`|
|`#home` / `#whatsNew`|ホーム上部のお知らせと対象教材への入口|ホーム・教材選択|`#whatsNewAction`、`#whatsNewClose`|`WHATS_NEW`、端末の既読状態、追加教材権限|`window.whatsNew.render()`、`switchBook()`|
|`#home` / `#dictionaryHome`（CBT辞典tab）|辞典②／辞典③模試1／模試2の選択、概要、進捗、領域選択|Dictionary Practice|source selector、全問／未解答／誤答／お気に入りmode、start、領域／block buttons、summary|辞典manifest、教材別端末進捗|辞典Featureの `renderHome('dictionary')`|
|`#home` / `#dictionaryHome`（歯科理工tab）|学校Forms歯科理工の独立入口、概要、進捗|Dental Materials Practice|全問／誤答／お気に入りmode、一覧、並び順、正答率|歯科理工manifest、専用端末進捗|`switchBook('dentalMaterials')`、共用viewerの `renderHome('dentalMaterials')`|
|`#studyPlan`|日次学習ルート、calendar、追加学習、本の進捗|Study Route|plan buttons/calendar/paper form|両問題集、shared plan、成績|`renderStudyPlan()` とplan関数群|
|`#quiz`|通常問題・計画・セクションの共通出題|Practice Session|question/choices/figure/answer/footer|問題、`session`、本別成績|`startSession()`, `renderQuestion()`, `pick()`, `next()`|
|`#finish`|session結果と問題別review|Practice Session|score、review accordion|`session.records`|`finish()`|
|`#stats`|学習時間、全教材の日別問題数、苦手分野、速度分析|Browse & Analysis|勉強時間の棒と問題数の折れ線を重ねたグラフ、rank/slow/fast lists|本別成績、学習時間、辞典・歯科理工・麻布模試の回答記録、settings|`openStats()`, `renderStudyTime()`|
|`#list`|全問題を状態で絞り込み、単問開始|Browse & Analysis|`#filterBar`, `#listBody`|問題、本別成績|`openList()`, `renderList()`|
|`#sectionList`|セクションと出題modeを選択|Browse & Analysis|section mode buttons/list|問題、本別成績、settings|`openSectionList()`, `renderSectionList()`|
|`#sectionStart`|掲載順modeの開始位置を選択|Browse & Analysis|`#sectionStartBody`|問題、端末内section再開位置|`openSectionStart()`, `startSectionModeSession()`|
|`#mockExam`|block別模試、採点、公式解説|Mock Exam|source image、A-E、prev/next、zoom|block問題、写真page、block進捗|`renderMockExam()`, `submitMockExam()`|
|`#mockHome` → `#privateMockExam`|追加教材の許可が必要な2027年版のブロック選択、テキスト演習、完了後のレビュー|Mock Exam|年度切替、ブロック選択、問題一覧、回答確定|Firestoreの非公開バンク、端末進捗|`window.privateMock.renderHome()`|
|`#mockSubjectPractice`|科目をblock横断で順番演習|Mock Exam|subject question/choices/review|科目分類、端末内科目session|`startMockSubjectPractice()`, `renderMockSubjectPractice()`|
|`#dictionaryList`|CBT辞典②・③と歯科理工の問題一覧|Dictionary Practice / Dental Materials Practice|ホームと共通の絞り込み・並び順（未解答は演習から戻ると再判定）、回答履歴・正答率、問題を選択して演習開始|選択教材のmanifestと端末進捗|`features/dictionary-practice/`|
|`#dictionaryPractice`|CBT辞典または独立した歯科理工Formsの共用出題画面。入口ごとの教材以外は混在させない|Dictionary Practice / Dental Materials Practice|お気に入り、問題画像、A〜J、結果、解説画像、固定スナップショット内の前後移動|選択Featureのmanifest／画像、分離した端末進捗|`features/dictionary-practice/` と各教材assets|
|`#leaderboard`|公開集計の順位、名前・写真編集|Leaderboard & Profile|tabs、list、rename、avatar|`leaderboard/{uid}`、本人profile|`openLeaderboard()`, `renderLeaderboard()`|
|`#accessAdmin`|手動停止／休止解除、最終利用日時、授業制限・休校日管理、メンテナンス切替・対象選択と更新・プレビュー|Access Administration|user list、school controls|`users`, `accessControl`, `activity`, `schoolAccess`|`openAccessAdmin()`, `renderAccessAdmin()`, `renderSchoolSettings()`|
|`#guideViewer` overlay|ガイド編の参照と拡大|Guide Viewer|page images、zoom controls|`guide/*.webp`、`guide_ref`|`openGuide()`, `buildGuidePages()`|
|`#imageZoomViewer` overlay|問題・模試画像の拡大|Guide Viewer|zoom/pan stage|表示中の画像URL/data URL|`openImageZoom()` とpointer handlers|
|`#labValuesDialog` overlay|試験中の検査基準値参照|Practice / Mock Exam / Dictionary Practice|`#labValuesButton`、検査値4表|`index.html` 内の静的表|`syncLabValuesButton()`, `openLabValues()`, `closeLabValues()`|
|`#unameModal` / `#avatarCropModal`|プロフィール入力・写真crop|Leaderboard & Profile|text input、canvas、zoom|`users/{uid}` profile|`askUsername()`, avatar関数群|
|`#storageWarning`|端末保存失敗とbackup誘導|Progress & Sync|warning、export button|LocalStorage失敗key|`safeSet()`, `updateStorageWarning()`|

## 主な遷移

- 認証成功 → access確認 → 授業／メンテナンス確認 → cloud merge → `#home`。メンテナンス中は管理者のホームに全員モードまたは選択人数を表示する。対象リストへの追加・解除は既存の購読で反映する。
- `#home` → 通常mode／学習計画／一覧／セクション → 共通 `#quiz` → `#finish` または元画面。
- 全教材タブの `#allRandom` → 共通 `#quiz` → `#finish` またはホーム。途中終了では回答済みなら結果へ進み、未回答ならホームへ戻る。出題中の問題集切替でURLや選択設定は変わらない。追加教材を含む演習中に権限を失うとホームへ戻る。追加教材を使える場合、ANSWER①〜④のホームでは同じ `#allRandom` に「ANSWER①〜④ランダム」も表示する。まだ解いてない問題だけを出す「解いてない問題ランダム」「ANSWERの解いてない問題ランダム」も同じ流れで、表示条件は元のカードと同じ。
- `#list` の低正答率順では、選択行または一括ボタンから表示順で `#quiz` へ進み、演習終了時と「一覧へ」で `#list` に戻る。
- `#home` のANSWER tab → 許可ユーザーだけ4巻selector → 選択巻の通常mode／一覧／セクション／分析 → 共通 `#quiz`。学習計画入口は表示しない。権限喪失時は問題集1のhomeへ戻る。
- `#home` の模試tab → `#mockExam` または `#mockSubjectPractice` → 模試home。
- `#home` のCBT辞典tab → `#dictionaryPractice` → 辞典home。通常問題のfooter・timerは使わない。問題一覧経由では辞典home → `#dictionaryList` → `#dictionaryPractice` → `#dictionaryList` と戻り、一覧の戻るボタンで辞典homeへ戻る。
- `#home` の歯科理工tab → `#dictionaryPractice` → 歯科理工home。一覧経由では歯科理工home → `#dictionaryList` → `#dictionaryPractice` → `#dictionaryList` → 歯科理工home。CBT辞典の教材選択には表示しない。
- `#home` → `#stats`、`#leaderboard`、管理者のみ `#accessAdmin`。
- どの学習画面からでもガイド／画像viewerをoverlay表示でき、閉じると元のscreenを維持する。
- 検査値表は `#quiz`、`#mockExam`、`#mockSubjectPractice`、`#dictionaryPractice` だけからoverlay表示し、タイマー・回答状態を維持したまま閉じると元のscreenへ戻る。認証画面中は入口を表示しない。
- 個別停止または授業制限の通知は現在screenをoverlayし、許可が戻った後に認証・同期を再確認する。

新しいscreenを追加するときは、markup、`showOnly()` のscreen一覧、入口event、戻り先、footer/timerの表示、再開状態、access overlayとの共存を一組で変更する。

## ホームのお知らせ・分析と設定

ホームが操作できる状態になると、未読のお知らせが最大3件モーダルで出る。全教材タブ共通の「📣 お知らせ」から、30日以内のお知らせを読み返せる。「分析・設定」も全教材タブに表示する。学習分析・ランキング・アクセス管理からホームへ戻ると、選択していた教材タブを表示する。

## 問題ごとのコメント

通常演習、辞典・歯科理工、麻布2026のブロック模試／科目別演習、麻布2027の回答後に、解説欄の下から開く。通常演習の完了画面では、見直し項目を開くと表示する。連問で結果を隠している間と、科目別演習の「×だけ」に該当する問題がない場合は表示しない。

ホームの「全問題集ランダム」の下に、全教材タブ共通の「回答募集中の質問」を表示する。「答える」で行の下にコメント欄を開き、該当の質問を返信先にする。既存の下書きは本文と種類を引き継ぐ。質問本文はホームのカードで表示する。「回答募集中の質問」と「教材名のコメント」の両方から「問題を解く」で各教材の問題を開ける。通常問題集・ANSWER・画像演習・公開問題は単問演習を開き、解説でコメント欄を自動展開する。CBT辞典②・③と歯科理工は単問で開き、解答後はホームに戻る。再開位置、絞り込み、並び順は保持する。

管理者は「回答募集中の質問」と「教材名のコメント」の各行から直接削除できる。教材別一覧では返信も対象。確認画面には投稿者名と本文の先頭を表示する。選択中の返信先を削除すると行内返信欄を閉じる。

麻布模試は問題の年度とブロックを開く。進行中の連問は続きの問題へ案内し、全問終了後は選んだ問題の結果・解説を表示する。麻布2027の情報・ブロック読込は模試ホームで表示する。読込中に別操作や画面・権限の変更があれば演習の開始を取り消す。
