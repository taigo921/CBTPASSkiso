# Feature map

自然言語の仕様変更から最初の確認先を決めるための逆引き表。`index.html` は単一ファイルなので、関数名・DOM IDを安定した境界として記す。

## 認証・利用制限

- 機能: Google／メールログイン、許可ユーザー判定、個別アクセス停止、7日間未利用時の自動休止、追加教材の利用許可、授業時間制限、大型アップデート中の全画面制限（全員／選んだ人だけ）と自動復帰。
- Route / 画面: `#authGate`、`#blockedLoginOverlay`、`#schoolGate`。通常画面にoverlayする。
- 主なUI: `#gbtn`、`#authEmailBox`、`#schoolGateImage`、`#schoolLogout`。
- state / hooks相当: `window.cbtUser`、`canUseExtraMaterials()`、`schoolPolicy`、`handleAuthState()`、`requireAccess()`、`recordActivity()`、`watchAccess()`、`watchMaterialAccess()`、`watchSchoolPolicy()`、`refreshSchoolClock()`、`schoolRestriction()`。
- API / service: Firebase Auth、`window.cbtCloud.fetchSchoolPolicy()`、GitHub PagesのHTTP `Date` header（授業判定用サーバー時刻）。
- DB: `accessControl/{uid}`、`activity/{uid}`、`materialAccess/{uid}`、`schoolAccess/settings`、初回プロフィール用 `users/{uid}`。activity未作成ユーザーは利用可能で、解除の `accessControl.updatedAt` から7日間は古いactivityによる休止を猶予する。
- 関連ファイル: `index.html` のaccess/auth/Firebase bootstrap、`assets/blocked-login.gif`、`firestore.rules`、`ACCESS_CONTROL_SETUP.md`、`CLASS_HOURS_ACCESS.md`、`SETUP-LOGIN.md`。
- 他Featureとの依存: すべての認証後Featureの前提。Web／ホーム画面アプリともログイン時に配信サーバー時刻へ固定し、Firestoreルール側でも `request.time` で同じ制限を再評価する。

## ホーム・問題集選択・教材読込

- アップデートのお知らせ: `features/whats-new/whats-new.js` の `WHATS_NEW` に固有の `id`、`date`（YYYY-MM-DD）、`emoji`、`title`、`body` を追加する。操作可能なホームで、当日から30日前までの未読を新着順に最大3件、ビルドごとに1回まとめて自動表示する。ホームの「📣 お知らせ」から既読分も読み返せる。`audience: 'extra'` は追加教材許可が必要。OK・Esc・記事のアクションで表示分を既読にし、`togo_whats_new_read_v1_<id>` に保存する。記事の `action: {label, book}` は `switchBook(book)` を呼ぶ。
- 分析・設定: `#homeSettings` に全教材共通の学習分析、アクセス管理、通知、ランキング、オフライン保存、同期、バックアップ、表示版、基準時間を置く。問題一覧、JSON読込、成績リセット、中断データ削除は通常問題集・ANSWER・画像演習・公開問題だけに表示する。

- 機能: 問題集1/2/CBT ANSWER 4巻/画像演習/公開問題/模試/CBT辞典/歯科理工Formsの切替、概要、再開、オフライン準備状況。
- Route / 画面: `#home` 内の `#regularHome`、`#mockHome`、`#dictionaryHome`。URLは `?book=book1|book2|answer1|answer2|answer3|answer4|answer5|answer6` を保持。
- 主なUI: `.book-tab`、`#answerVolumeSelector`、`#resumeCard`、`#offlineStatus`、`#cloudStatus`。
- state / hooks相当: `BOOKS`、`activeBook`、`QUESTIONS`、`mockHomeSelected`、`dictionaryHomeSelected`、`dentalMaterialsHomeSelected`、`renderHome()`、`switchBook()`、`loadBookQuestions()`。
- API / service: `fetch()`、Cache Storage、Service Worker。
- DB: 問題本文はDB不使用。選択中の本と最後に選んだANSWER巻はLocalStorage `cbt_settings_v2`。CBT ANSWER・画像演習・公開問題・麻布模試・CBT辞典・歯科理工の表示許可は `materialAccess/{uid}`。
- 関連ファイル: `index.html` の `BOOKS`/question loading/home、`data/*.json`、`sw.js`。
- 公開問題（`answer6`）はCATOの2007・2009・2010年度188問を扱う独立タブ。権利上の理由で原本の問題文・選択肢本文・図は持たず、許可した公式PDFへのリンクを通常演習の出題中・解答後と完了画面の見直しに表示する。
- 他Featureとの依存: Question CatalogとしてPractice、Study Route、Browse & Analysisへ問題を供給する。CBT ANSWERは通常Practice・分析へ供給するがStudy Routeへは供給しない。追加教材は管理者または `extra=true` の本人だけ表示・遷移でき、権限喪失時は問題集1ホームへ戻す。

## 通常問題演習

- 機能: 順番、ランダム、復習、お気に入り、図・画像、連問、単問、途中再開、採点・解説。
- 解説が選択肢の記号を名指しする問題は、選択肢を並べ替えずに原本の順で表示する。
- Route / 画面: `#quiz`、完了時 `#finish`。
- 主なUI: `#qProgress`（回答後の解説画面に表示する、問題別の正解数・直近回答・ルート終了進捗）、`#qText`、`#qChoices`、`#qFig`、`#resultBlock`、`#prevBtn`、`#nextBtn`、`#favBtn`。
- state / hooks相当: `session`、`timer`、`startSession()`、`renderQuestion()`、`pick()`、`next()`、`finish()`、`saveSession()`。
- API / service: `saveStats()`、`saveStudyPlans()`、`addStudyTime()`、`cloudSyncSoon()`。
- DB: LocalStorageの本別session・成績。Firestore `users/{uid}` の `progressDataV2` manifest・要約と `users/{uid}/progressChunks/*` の詳細記録。
- 関連ファイル: `index.html` のtimer/session/quiz/result、`data/*.json`、`guide/*.webp`。
- 他Featureとの依存: Question Catalogを読む。Progress、Study Route、Gamificationへ結果を渡す。

### 全問題集ランダム

- ホームの教材タブ直下から共通の `#quiz` を開く。問題集1・2の1,952問をまとめてシャッフルし、追加教材の許可がある場合はCBT ANSWER・画像演習・公開問題も含む4,856問を出題する。回答前の分類は隠し、回答・スキップ後に表示する。
- `features/all-random/all-random.js` の `window.allRandom` が入口、読込後の利用可否確認、UID索引、開始・再開を担当する。回答・XP・学習時間・ランキングは出題元の問題集の既存経路で記録し、演習を抜けると選択していた問題集に戻る。
- 中断は専用の端末内保存から再開する。解答済みUIDを保持し、残りを現在使える問題と突き合わせる。結果は累計、見直しは直近100問。回帰テストは `scripts/test_all_random.cjs`。
- 追加教材を使える場合、ANSWER①〜④のホームに同じ演習基盤の「ANSWER①〜④ランダム」を表示する。対象は4巻の2,656問で、中断は全問題集ランダムと別に保持する。
- それぞれに、まだ解いてない問題だけを出す「解いてない問題ランダム」「ANSWERの解いてない問題ランダム」がある。判定は問題一覧と同じ `latestQuestionOutcome` で、不正解・スキップは解いた扱い、お気に入りや評価だけの記録は解いてない扱い。カードに残り問題数を出す。再開時は、中断中に解いた問題を外し、履歴のリセットで未解答に戻った問題を加える。残りが無ければ通知だけを出す。

## 学習ルート・忘却曲線

- 機能: 試験日からの日次割当、1/3/7日間隔の復習、当日の課題で間違えた問題を正解するまで同日中に再出題、問題ごとに1日1回（その日の最初の回答）だけ更新する3回連続正解または解説内容を説明できる自己確認による終了判定、追加・無限学習、休み／軽め設定、本で進めた範囲登録。
- Route / 画面: `#studyPlan`。出題は共通の `#quiz`。
- 主なUI: `#planStartBtn`、`#planReviewBtn`、`#planCalendarDays`、`#planExtraBox`、`#paperApply`、`#planWhitePassOpen`。
- state / hooks相当: `studyPlans.shared`、`planFor()`、`studyPlanSummary()`、`renderStudyPlan()`、`startStudyPlan()`、`startExtraStudy()`、`startRouteReview()`、`paperProgress`。
- API / service: `saveStudyPlans()`、共通Practice session、`cloudSyncSoon()`。
- DB: LocalStorage `cbt_study_plan_v1` とshared-plan/route-review session。ルート項目の `streakDay` は連続正解を最後に更新したローカル日付、日次割当の `retry` は問題UIDごとの最終誤答時刻と解消時刻を保持する。Firestoreの圧縮進捗内 `studyPlans`、`sessions`。
- 関連ファイル: `index.html` のstudy plan/paper progress、`scripts/test_paper_progress.cjs`、`scripts/test_route_review.cjs`、`scripts/test_study_plan_load.cjs`、`scripts/test_plan_wrong_retry.cjs`、`scripts/test_question_progress.cjs`。
- 他Featureとの依存: 問題集1・2のQuestion Catalog、Practice、Progress。CBT ANSWER（`ANS1-`〜`ANS6-`）は計画作成、今日の課題、総復習、間違い直し、本の進捗登録へ含めない。学習ルートが有効な間は対象2冊の共通Practiceで各問題のその日最初の回答だけが連続正解数を更新し、3連続に達した問題を既存割当からも完了扱いにする。回答数、正解数、XP、ランキング、学習時間、履歴は同日再回答でも従来どおり記録する。割当自体は `studyPlans.shared` が所有する。

## 問題一覧・セクション演習

- 機能: 状態で絞り込む一覧、ランダム・累計正答率が低い順の一覧と表示順を固定した連続演習、掲載順で「間違えた問題」に絞った全問の連続演習、セクション選択、モード選択、掲載順の再開位置。
- Route / 画面: `#list`、`#sectionList`、`#sectionStart`、出題は `#quiz`。
- 主なUI: `#filterBar`、`#listBody`、`#sectionListBody`、`[data-section-mode]`、`#sectionStartBody`。
- state / hooks相当: `listFilter`、`pickedSection`、`settings.sectionMode`、`renderList()`、`startWrongListSession()`、`renderSectionList()`、`openSectionStart()`、`startSectionModeSession()`。
- API / service: 共通Practice session、`saveSectionUid()`。
- DB: LocalStorage `cbt_section_progress_v1`、`cbt_settings_v2`、本別成績。クラウドへは成績とsessionが同期されるが、セクション再開位置自体は端末保存。
- 関連ファイル: `index.html` のbrowse/section grouping、`scripts/test_list_question_stats.cjs`、`scripts/test_list_low_accuracy_sort.cjs`。
- 他Featureとの依存: Question Catalog、Practice、Progress。

## 学習分析・学習時間・XP

- 機能: 問題集1・2とCBT ANSWER各巻の現在正答率、苦手分野、回答時間、日別・教材別学習時間、全教材の日別問題数と教材別累計、XP、レベル、ランク、連続正解・連続使用。現在正答率は、回答済みの各問題について最新回答だけを1件ずつ集計する。
- Route / 画面: `#stats` とホームのgame card、完了画面。
- 主なUI: `#studyTimeChart`（勉強時間の棒と問題数の折れ線を同じ日付軸に表示）、`#rankList`、`#slowList`、`#fastList`、`#levelUp`。
- state / hooks相当: `statsByBook`、`studyTime`、`game`、`openStats()`、`renderStudyTime()`、`awardXp()`、`rankInfo()`、`levelInfo()`。
- API / service: `saveStats()`、`saveGame()`、`addStudyTime()`、`cloudSyncSoon()`。
- DB: LocalStorage `cbt_stats_books_v1`、`cbt_study_time_v1`、`cbt_game_v1`。Firestoreの個人進捗。
- 関連ファイル: `index.html` のgamification/stats、`scripts/test_rank_progression.cjs`。
- 他Featureとの依存: Practice、辞典・歯科理工、麻布模試の保存済み回答から問題数を集計する。Leaderboardへは集計値だけを提供する。

## 麻布模試・科目別演習

- 正答率: 問題一覧はブロック本番と科目別演習の回答を合算し、連問ブロックと科目別の本番形式は全問終了後に反映する。ブロック選択・概要はブロック本番、科目選択は科目別演習を集計する。
- 機能: 6ブロックの問題画像、回答、連問の前進制御、公式解説、別冊写真、科目横断演習。科目別演習は、各問の確定直後に正誤・公式解説を確認する「1問ずつ答え合わせ」（初期値）と、全問終了後にまとめて確認する「本番形式」を選べる。回答開始後は保存済みのモードを固定し、完了後は前後移動・不正解だけの絞り込みで見直す。
- Route / 画面: `#mockHome`、`#mockExam`、`#mockSubjectPractice`。
- 主なUI: `#mockBlockSelector`、`#mockQuestionList`、`#mockExamChoices`、`#mockExamResult`、`#mockSubjectSelect`、`[data-mock-subject-mode]`、`#mockSubjectResult`、`#mockSubjectReviewNav`。
- state / hooks相当: `selectedMockBlock`、`mockProgress`、`mockSubjectSession`（`mode`、画面内だけの `feedbackKey`、`wrongOnly` を含む）、`renderMockHome()`、`renderMockExam()`、`startMockSubjectPractice()`。
- API / service: `saveMockProgress()`、`saveMockSubjectPractice()`、画像拡大viewer。
- DB: ブロック別 `togo_mock_azabu2026_block*_v1_{uid}` は圧縮進捗の `mockExams` として同期し、回答成績をランキング集計へ渡す。科目別 `togo_mock_subject_v1_{uid}_{subject}` は端末のみで、`mode` と確定回答ごとの `updatedAt` を持つ。旧回答の時刻は科目保存データの `updatedAt` を使う。`mode` のない回答済み旧データは本番形式として扱う。
- 関連ファイル: `index.html` のmock部分、`mock-assets/azabu-2026/blocks.js`、`subjects.js`、`photo-pages.js`、`text.js`（問題・解説の文章）と `figures/`、`features/text-question/`、`scripts/test_mock_exam.cjs`、`scripts/test_mock_subjects.cjs`。
- 他Featureとの依存: 通常問題集・通常成績・XPとは分離。Progressはブロック別進捗を同期し、Leaderboardはその公開集計だけを使う。

### 麻布CBT模試2027（追加教材の許可制）

- 起点はアクセス管理の「非公開問題の取り込み」と、模試タブの年度切替。管理者と追加教材の利用を許可されたユーザーが登録済みの2027年版を選べる。許可を取り消すと画面を閉じ、読み込み済みの問題をメモリから破棄する。取り込みは管理者専用。
- ブロック1〜4は問題一覧と前後移動、5〜6は回答確定順に進む連問形式。全問確定後に正誤と解説を表示する。
- 問題はFirestoreからブロック単位で取得し、ログインセッションのメモリに保持する。回答は端末に保存し、同期・通常成績・XP・ランキングの集計対象外。
- 関連ファイルは `features/private-mock/private-mock.js`、`index.html`、`firestore.rules`、`scripts/test_private_mock.cjs`。

## CBT辞典演習

- 機能: 辞典② 956問、辞典③の誌上模試1（320問）・模試2（304問）を選び、原本ID順または領域／ブロック別に解く。正誤確定後に公式解説を表示し、教材別・端末別に再開する。問題別お気に入りと、まだ解いてない問題／間違えた問題／お気に入りに絞った固定スナップショット演習を持つ。
- Route / 画面: `#dictionaryHome`、`#dictionaryList`、`#dictionaryPractice`。問題一覧はホームと絞り込み・並び順を共有し、一覧の順序を固定した演習を選択行から開始する。ランダム順は教材ごとに保持し、ホームの領域から開始すると対象領域だけを出題する。
- 主なUI: `[data-dictionary-source]`、`#dictionaryModes`、`#dictionaryStart`、`[data-dictionary-group]`、`#dictionaryFavBtn`、`#dictionaryQuestionImage`、`#dictionaryChoices`、`#dictionaryResult`、`#dictionaryExplanationImage`。
- state / hooks相当: `features/dictionary-practice/dictionary-practice.js` 内の `SOURCES`、`sourceKey`、`manifest`、`progress`、`mode`、`sessionMode`、`sessionIndices`、`currentIndex`、`renderHome()`、`open()`、`renderQuestion()`、`submit()`。
- API / service: 各教材manifestの静的fetch、LocalStorage、共通 `openImageZoom()`、`cloudSyncSoon()`。
- DB: 辞典②、辞典③模試1、模試2で異なるLocalStorage keyを使い、圧縮進捗の `practiceSets` として本人のFirestoreへ同期する。
- 表示: 問題・選択肢・解説は `text.json` の文章を `features/text-question/` で描画し、写真・図・表だけを `figures/` の画像で出す。文章が無いとき、または読み込めないときは従来の問題／解説画像へ戻る。
- 関連ファイル: `features/dictionary-practice/`、`features/text-question/`、`dictionary-assets/exercises/`、`dictionary-assets/mock-exams/`、`scripts/import_cbt_dictionary.py`、`scripts/import_cbt_dictionary3.py`、各静的テスト、`scripts/test_dictionary_browser.cjs`。
- 他Featureとの依存: Access後に利用し、画面切替と画像viewerを共用する。通常問題集、Study Route、Gamificationとは分離し、Progress & Syncへ専用履歴、Leaderboardへ公開集計だけを渡す。

## 歯科理工Forms演習

- 機能: 学校配布の歯科理工Formsで正答確認済みの47問を、CBT辞典とは別のホームタブから解く。問題と選択肢は文章で表示し（FORM-049だけは画像）、単一選択と複数選択を採点して正解を示す。共用UIで問題別お気に入りと、まだ解いてない問題／間違えた問題／お気に入りに絞った演習も行う。
- Route / 画面: ホームの `[data-book="dentalMaterials"]`、共用UIの `#dictionaryHome`、`#dictionaryList`、`#dictionaryPractice`。一覧は掲載順・ランダム・正答率が低い順に切り替えられる。
- 主なUI: 歯科理工tab、`#dictionaryStart`、`#dictionaryQuestionImage`、`#dictionaryChoices`、`#dictionaryResult`、`#dictionaryExplanationImage`。
- state / hooks相当: `dentalMaterialsHomeSelected` と、共用viewer内の `SOURCES.dentalMaterials`、manifest、専用progress。
- API / service: 歯科理工manifestの静的fetch、LocalStorage、共通 `openImageZoom()`、`cloudSyncSoon()`。
- DB: `togo_dental_materials_forms_progress_v1_{uid}` を使い、辞典進捗と分けたまま圧縮進捗の `practiceSets` として本人のFirestoreへ同期する。
- 関連ファイル: `index.html`、`features/dictionary-practice/`、`features/text-question/`、`dictionary-assets/dental-materials/`、`scripts/import_dental_materials_forms.py`、`scripts/test_dental_materials_forms.cjs`、`scripts/test_dictionary_browser.cjs`。
- 他Featureとの依存: Dictionary Practiceとは表示基盤だけを共用する。通常問題集、Study Route、Gamificationとは分離し、Progress & Syncへ専用履歴、Leaderboardへ公開集計だけを渡す。

## ガイド編・画像viewer・検査値参照

- 機能: 問題のガイド参照、複数ページ表示、pinch/drag/zoom、問題・模試画像の拡大、出題中に開ける検査基準値表。
- Route / 画面: overlay `#guideViewer`、`#imageZoomViewer`、`#labValuesDialog`。検査値表は `#quiz`、`#mockExam`、`#mockSubjectPractice`、`#dictionaryPractice` だけで利用する。
- 主なUI: `#guidePages`、guide zoom controls、`#imageZoomStage`、`#labValuesButton`、`#labValuesScroll`。
- state / hooks相当: `guideZoomState`、`imageZoomState`、`openGuide()`、`openImageZoom()`、`labValuesAvailable()`、`openLabValues()`、`closeLabValues()`。
- API / service: なし。
- DB: なし。
- 関連ファイル: `index.html` のguide/image/reference viewer、`guide/*.webp`、問題JSONの `guide_ref`/`image_base64`、模試画像、`scripts/test_lab_values.cjs`。
- 他Featureとの依存: Practice、Study Route、Mock Exam、Dictionary Practiceから一方向に呼ばれる共通UI基盤。検査値表は参照専用で回答・成績・タイマーを変更しない。

## 進捗保存・複数端末同期・バックアップ

- 機能: 即時端末保存、保存失敗警告、進捗export、Firestore transaction、古い形式移行、リアルタイム統合。
- Route / 画面: 全画面共通。ホームの `#cloudStatus`、`#syncNowBtn`、`#exportProgressBtn`、`#storageWarning`。
- 主なUI / state: `safeGet/Set/Remove()`、`progressBackupData()`、`fullStatsPayload()`、`mergeCloudPayloads()`、`encodeCloudProgress()`、`decodeCloudProgress()`、`runCloudSync()`、`abandonCloudSyncAttempt()`、`cbtMergeCloud()`。
- API / service: `window.cbtCloud.save/readLatest/subscribe`。
- DB: `users/{uid}`。詳細は `database.md`。
- 関連ファイル: `index.html` のstorage/sync/Firebase gateway、`scripts/README-sync.md`、sync/progress browser tests。
- 他Featureとの依存: 学習Featureの保存先となる横断基盤。`books.answer1`〜`answer6` は回答・お気に入り・rank attemptsがある巻だけ送信し、存在しない旧payloadも有効として統合する。模試は `mockExams`、辞典・歯科理工は `practiceSets` の専用merge規則で統合する。保存Promiseが120秒で終わらない試行は世代を無効化して再試行し、古い完了結果で現在の同期状態を巻き戻さない。

## プロフィール・ランキング

- 機能: 表示名、アバター、許可ユーザー全員の集計ランキング、管理者による既存ユーザー集計更新。問題集1・2、CBT ANSWER、麻布模試、CBT辞典、歯科理工について、回答数・正解数は全回答の累計、正答率は各問題の最新回答だけを合算する。
- Route / 画面: `#leaderboard`、`#unameModal`、`#avatarCropModal`。
- 主なUI: `#rankBtn`、`#lbBody`、`#lbRename`、`#lbAvatarInput`、ランキングtab。
- state / hooks相当: `lbMetric`、`leaderboardUsersCache`、`openLeaderboard()`、`renderLeaderboard()`、`leaderboardPublicSummary()`。
- API / service: `window.cbtCloud.publishLeaderboard/refreshLeaderboardMembers/fetchLeaderboard`、`cbtRename()`、`cbtSetAvatar()`。
- DB: private `users/{uid}` からpublic summary `leaderboard/{uid}` を派生。
- 関連ファイル: `index.html` のavatar/leaderboard/Firebase gateway、`firestore.rules`、`MEMBER_LEADERBOARD_SETUP.md`。
- 他Featureとの依存: Access、Progress/Gamificationの集計。個別問題、メール、計画を公開summaryへ入れない。

## 管理者画面

- 機能: ユーザーの手動停止／解除、休止ロックの状態確認／解除、最終利用日時表示、追加教材の許可／取り消し、授業制限on/off、休校日、現在授業だけの解除、メンテナンスのオン／オフ、対象の選択と更新、端末内プレビュー。
- Route / 画面: `#accessAdmin`。
- 主なUI: `#accessAdminList`、`#schoolEnabled`、`#schoolExemptList`、`#schoolReleaseClass`。
- state / hooks相当: `renderAccessAdmin()`、`renderSchoolSettings()`、`saveSchoolSettings()`、`canManageUsers()`。
- API / service: `window.cbtCloud.fetchAccessUsers/setUserBlocked/setMaterialAccess/fetchSchoolPolicy/setSchoolPolicy/releaseSchoolClass`。
- DB: `users` の管理者list読取、`accessControl/{uid}`、`activity/{uid}`、`materialAccess/{uid}`、`schoolAccess/settings`、手動停止時の `leaderboard/{uid}` 削除。
- 関連ファイル: `index.html` のadmin/school/Firebase gateway、`firestore.rules`、アクセス・授業資料。
- 他Featureとの依存: Accessを管理する専用Feature。個人進捗の内容は編集しない。

## 配信・オフライン更新

- 機能: 最新HTML優先、取得済み問題・画像のstale-while-revalidate、オフライン起動、Pages公開。
- Route / 画面: 全体。ホームにキャッシュ状態を表示。オンライン時は公開問題JSONの未保存分を「まとめて保存」から最大3件ずつ取得できる。
- 主なUI / state: `setupOfflineSupport()`、`offlineQuestionCacheStatus()`、`saveOfflineQuestions()`、`sw.js` のinstall/fetch handler。
- API / service: Cache Storage、Service Worker、GitHub Actions。
- DB: なし。
- 関連ファイル: `sw.js`、`index.html` のservice worker登録、`.github/workflows/pages.yml`、`.github/workflows/tests.yml`。
- 他Featureとの依存: Question CatalogとFirebase CDN SDK。新しい実行時必須ファイルはアプリシェルまたは取得戦略を決める。

## 問題ごとのコメント

- 回答後の解説で質問と考えを共有する。完了画面の見直しでは個別の項目を開いたときに入口を表示する。
- `features/question-comments/` の `window.questionComments.mount/unmount` を通常演習・見直し・辞典／歯科理工・麻布2026／2027から呼ぶ。回答・成績の保存経路は独立している。
- 解説下・教材別一覧・回答募集中カードの投稿者表示を共用し、現在の表示名と写真をプロフィール更新時にその場で差し替える。返信先と削除確認にも現在の名前を使う。ホームへの復帰・欄の展開で期限を確認し、教材別一覧と解説下の「再読み込み」ではプロフィールも取得し直す。
- 権限と保存先は [database.md](database.md#問題ごとのコメント) を参照。回帰テストは `scripts/test_question_comments.cjs` と `scripts/test_question_comments_rules.cjs`。

ホームの「回答募集中の質問」は全教材タブ共通。 `open-questions.js` は既存コメント欄と件数・スレッド取得・回答募集中の判定を共用する。追加教材の許可が確認できるまでは、問題集1・2の質問だけを集計・表示する。ホームでは回答状況にかかわらず質問本文を表示する。「問題を解く」は教材別コメントと共通の遷移処理を使う。返信中の行は投稿後に「返信済み」と表示し、閉じると一覧から消える。投稿後に件数が合わない場合は次回のホーム表示で再確認する。管理者の削除操作は両カードと解説下で共用し、件数、スレッド、開いているコメント欄へ反映する。回帰テストは `scripts/test_open_questions.cjs`。

質問者と管理者は、ホームの「解決した」で通常の返信「✅ 解決しました」を投稿し、質問を回答募集中から外せる。質問と返信はコメント欄に残り、Firestoreルールと保存形状は従来どおり。


ホームの「教材名のコメント」は出題モードまたは各教材の内容の下にある。 `book-comments.js` が選択中の教材のコメントを新着問題順に10問ずつ表示し、質問・考えの絞り込みと行内返信を提供する。麻布模試2027の問題文は読込済みブロックから表示する。ホームでは回答状況にかかわらず各問題の最新200件を表示する。「再読み込み」で件数索引も取り直す。演習中のコメント欄は回答後に表示する。両カードの「問題を解く」は通常問題集・ANSWER・画像演習・公開問題、CBT辞典②・③、歯科理工の単問演習と、麻布模試2026・2027のブロック内遷移に対応する。読込後に開始できるかは `openQuestions.beginSolve` と共通の権限確認で判定する。回帰テストは `scripts/test_book_comments.cjs`。

## 問題ごとの「みんなの正答率」

- `features/question-accuracy/question-accuracy.js` は解答後と完了画面の見直しで、コメントと同じ問題UIDの正答率・人数・回答回数を表示する。麻布2026の科目別演習にはブロック模試の同期済み回答による集計を表示する。科目別の回答と麻布2027の回答は端末内に保存され、集計対象外。麻布2027には欄を出さない。
- `window.cbtCloud` が教材区分ごとに取得し、表示側は取得済みの数字をメモリに保持し、30分経過後の再取得中や取得失敗時も表示する。初回取得に失敗した場合や集計文書が存在しない場合は欄を隠し、1分後の表示時に再取得する。集計文書に対象問題がない場合だけ「まだ集計がありません」を表示し、追加教材の利用権限がない場合は欄を表示しない。管理者の集計・権限は [database.md](database.md#questionaccuracyscope) を参照。
- 辞典・歯科理工の正答を訂正したときは、保存済みの選択肢を現在の正答で採点できるよう `correctedAnswers` にも追加する。
- 共通の `#quiz` を使う全問題集ランダムでも、解答後に同じ欄を表示する。
