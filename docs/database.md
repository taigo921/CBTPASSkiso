# Data and database map

## Source of truth

- Firestoreの認可、必須フィールド、型、上限: `firestore.rules`。
- 個人進捗の現行wire形式、migration、merge: `index.html` の `fullStatsPayload()`、`encodeCloudProgress()`、`decodeCloudProgress()`、`mergeCloudPayloads()`。
- 同期形式の背景と制限: `scripts/README-sync.md`。
- 通常問題: `data/*.json`。登録対象は `index.html` の `BOOKS`。
- 模試: `mock-assets/azabu-2026/blocks.js`、`subjects.js`、`photo-pages.js`、文章は `text.js`。
- 画像教材: CBT辞典は `dictionary-assets/exercises/manifest.json` と `dictionary-assets/mock-exams/manifest.json`。別Featureの学校Forms歯科理工は `dictionary-assets/dental-materials/manifest.json`。各manifestの隣の `text.json` が問題・解説の文章を持つ。原本PDFからの生成規則は各import script。

この文書は索引であり、schema全文を複製しない。フィールドを変える場合は上記実装とルールを先に更新する。

## Firestore

### `users/{uid}`

- 役割: 本人のプロフィールと詳細学習進捗。UIDはFirebase Auth UID。
- 主なフィールド:
  - profile: `username`、`email`、`avatar`、`updatedAt`
  - root summary: `activeBook`、`answered`、`correct`、`accuracy`、`distinct`、`bestStreak`、`dayStreak`
  - shared summary/state: `game`、`studyTime`、本別summaryの `books`（`book1`、`book2`、記録がある `answer1`〜`answer6`）
  - packed detail manifest: `progressDataV2`。version、generation、chunk数、文字数を保持
- リレーション: Firebase Auth userと1対1。本人の内容から `leaderboard/{uid}` を派生する。`accessControl/{uid}` がblockedなら本人の読書きを拒否する。
- 使用Feature: Progress & Sync、プロフィール、通常演習、学習ルート、模試、分析、ランキング集計元。
- DBアクセス: `window.cbtCloud.save/readLatest/subscribe`、`cbtMergeCloud()`、`cbtRename()`、`cbtSetAvatar()`。
- 権限: 本人は非停止かつ利用可能時間のみget/write。管理者はget/list。一般ユーザーは他人の文書を読めない。`email` の新規設定・変更はメール確認済みの本人メール（小文字）のみ許可し、保存済みと同じ値なら通る。未確認の間は `save` が `email` を書かず、メール未登録の利用者はランキングと正答率の集計に入らない。
- 本人が書き込める内容を扱うため、管理者側は文字列と数値を確認し、1人ずつ処理する。読み取れない記録だけを集計から外す。管理者が詳細記録を読むときは、users文書に直接ある記録も含め、4階層までの件数が10万件、または全階層の値が80万件を超えると読み取れない記録として扱う。詳細を読み取れない場合も、users文書が上限内なら、そこに残っている勉強時間と問題数を表示する。本人の同期にはこの上限を適用しない。
- 進捗の保存transactionは欠けている名前・写真を端末の値で初期化する。空文字や空白のみの名前も初期化する。既存の写真は空でも保持する。改名の書き込みに失敗した場合、表示がその変更のままなら元の名前に戻す。ランキングへの公開に失敗した場合は警告を記録する。本人のプロフィールはサーバー確定済みの文書変更イベントで反映し、空の名前は現在の名前を保持する。

`perQ`、`rankAttempts`、`studyPlans`、`mockExams`、`sessions`、`progressDataV1` は旧形式として読込・統合できるが、新形式の保存transactionでは削除する。

`studyPlans.shared.items[questionUid]` の学習終了判定は `correctStreak >= 3` または、解説画面の理解確認による `explained === true`。`correctStreak` は問題ごとにローカル日付の最初の回答だけで更新し、`streakDay` に更新日を保持する。`mastered` / `completed` は互換用の派生値で、旧 `finalReview*` や回答回数は終了条件に使わない。旧「最低5回＋仕上げ確認」の端末データは `streakOnlyV` migrationでこの判定へ揃え、既存の連続数を下げない。

本別compact成績の問題記録は、連続正解数を `s`、その更新日を `sd` として保持する。mergeは採用した最新回答側の `s` / `sd` を使い、回答時刻が同じ場合は `s` の大きい値と `sd` の新しい日付を保持する。`sd` のない旧payloadも有効である。

### `users/{uid}/progressChunks/chunk{index}`

- 役割: 問題別記録・rank attempts・学習計画・模試・中断sessionを含む詳細JSONを、Firestoreの1MiB制限を超えない600KB以下の文字列へ分割保存する。
- 主なフィールド: `version: 2`、`generation`、`index`、`data`。詳細JSONには本別記録、学習計画、`mockExams`、辞典・歯科理工の `practiceSets`、中断sessionを含む。ルートの `progressDataV2` とgeneration・chunk数が一致するものだけ採用する。
- リレーション: `users/{uid}` に従属。ルートmanifestと全チャンクを同じtransactionで更新する。
- 使用Feature: Progress & Sync、通常演習、学習ルート、模試。
- DBアクセス: `encodeCloudProgressV2()`、`decodeCloudProgressV2()`、`transactionCloudProgress()`、`readCloudProgress()`、`window.cbtCloud.save/readLatest/subscribe`。
- 権限: 本人は非停止かつ利用可能時間のみ個別get/write/delete。管理者は個別get。collection listは禁止。

### `leaderboard/{uid}`

- 役割: 許可ユーザーへ公開できるランキング用summaryだけを保持。
- 主なフィールド: `username`、`avatar`、`answered`、`correct`、`accuracy`、`bestStreak`、`dayStreak`、`lastDay`、`game: {xp}`、`updatedAt`。問題集1・2、CBT ANSWER、麻布模試、CBT辞典、歯科理工について、`answered`／`correct` は全回答の累計、`accuracy` は各問題の最新回答だけから派生する。個別問題や教材別詳細は公開しない。
- リレーション: `users/{uid}` と同じUID。コピー元はprivate user documentだが、詳細進捗・メール・学習計画は含めない。
- 使用Feature: Leaderboard & Profile、問題ごとのコメント。
- DBアクセス: `leaderboardPublicSummary()`、`publishLeaderboard()`、`refreshLeaderboardMembers()`、`fetchLeaderboard()`、`window.cbtCloud.fetchCommentProfile()`。
- 管理者の一括更新は、Firestoreルールが1行につき文書を最大5回参照し、1コミットの上限が20回のため、更新と削除を合わせて最大4行ずつ書き込む。
- 権限: メール確認済み・許可済み・非停止・利用可能時間のmemberがlist/get。本人または管理者が厳密なfield schemaで書込。管理者が削除。

### `questionAccuracy/{scope}`

- `all` は問題集1・2、`extra` は追加教材の集計。文書は `data`（JSON文字列）と `updatedAt`（サーバー時刻）を保持する。JSONはコメントと同じ問題UIDをキーとし、値は `[正解回数, 回答回数, 人数]`。氏名・ユーザーUIDは含まない。
- 管理者端末はランキングと同じ条件で許可メールかつ非停止のメンバーを選び、同期済みの `users/{uid}` と `progressChunks` を集計する。ランキングの管理者更新時と、管理者の同期成功後（同じページ内で30分に1回まで、集計から6時間未満なら省略）に2文書をまとめて更新する。分割記録を読めない場合は本人の文書をサーバーから1回読み直し、それでも読めない人はその回の集計から外す。旧形式の展開に失敗した記録もその人だけ除外する。Firestoreのエラーコードがある読み取りエラーでは集計を中止する。
- `all` は管理者と許可メンバー、`extra` は追加教材を利用できるメンバーと管理者が個別取得できる。集計文書を一度も取得できていない状態で、文書が存在しないと確認した場合は欄を表示しない。作成・更新は管理者専用。list・deleteは禁止。
- 25文字以上の問題IDは集計せず、`all` と `extra` の問題ID件数の合計が1人で10,000件を超える記録は、その人の分だけ集計から外す。

### `accessControl/{uid}`

- 役割: UID単位のアクセス停止。学習記録とは分離する。
- 主なフィールド: `blocked`、`updatedAt`、`updatedBy`。
- リレーション: 対象 `users/{uid}` が存在するときだけ管理者が作成・更新。停止時は対応するleaderboard行をクライアントtransactionで削除する。
- 使用Feature: Access & Identity、Access Administration。
- DBアクセス: `requireAccess()`、`watchAccess()`、`fetchAccessUsers()`、`setUserBlocked()`。
- 権限: 本人は自分のgetのみ、管理者はget/listと他人のcreate/update。deleteは禁止。

`blocked:false` の `updatedAt` から7日間は、古いactivityによる休止ロックを猶予する。解除時も既存どおり3フィールドを厳密に書き、activityや学習記録は削除しない。猶予中にクライアントがactivityを更新できなければ、7日後に再び休止する。

### `activity/{uid}`

- 役割: 最終利用時刻をサーバー時刻で保持し、7日間未利用の一般ユーザーをFirestore Rulesで自動休止する。
- 主なフィールド: `lastSeenAt`（timestamp）のみ。
- 更新: 本人がログイン後の起動時と前面復帰時に確認し、約1時間に1回まで `serverTimestamp()` でcreate/updateする。管理者は自動更新対象外。
- 休止判定: 文書が存在し `lastSeenAt` が `request.time - 7d` より古く、かつ `accessControl/{uid}` の解除から7日以内でなければ休止。文書未作成ユーザーと管理者は対象外。
- 権限: 本人は自分のgetと、休止前の厳密な1フィールドwriteのみ。管理者はget/list/write可。deleteは禁止。

### `materialAccess/{uid}`

- 役割: 問題集1・2以外の追加教材（CBT ANSWER、麻布模試、CBT辞典、歯科理工）の利用許可。学習記録とは分離し、取り消しても記録は削除しない。
- 主なフィールド: `extra` (bool)、`updatedAt`、`updatedBy`。
- リレーション: 対象 `users/{uid}` が存在するときだけ管理者が作成・更新。管理者本人は文書の有無にかかわらず常に利用できる。
- 使用Feature: Access & Identity、Access Administration、ホーム・教材選択。
- DBアクセス: `watchMaterialAccess()`、`fetchAccessUsers()`、`setMaterialAccess()`。
- 権限: 本人は自分のgetのみ、管理者はget/list/create/update。厳密な3フィールド以外は禁止し、deleteは禁止。

### `privateBanks/{bankId}` と `privateBanks/{bankId}/questions/{questionId}`

- 取得・一覧は既存の `isAdmin()` を満たす管理者、または `approvedMember()` と `materialAccess/{uid}.extra == true` を満たす利用者に許可する。作成・更新・削除は管理者のみ。承認利用者の読み取り評価が参照する文書は `accessControl`、`activity`、`schoolAccess`、`materialAccess` の4件で、キャッシュを数えなくても `exists()` と `get()` は合計最大10回。
- `azabu2027` のメタデータは `title`、`counts`、`total`、`updatedAt`。問題は `block`、`no`、JSON文字列の `data`、`updatedAt`。問題UIDを文書IDに使う。
- 6ファイルを検証してから、認証付きFirestore REST APIでバッチ保存する。全バッチ成功後にメタデータを保存し、読み込み時は同じ `updatedAt` の問題だけを使う。再取り込みが途中で止まったブロックは、6ファイルを再取り込みして復旧する。
- 問題本文と画像はブラウザーのメモリに保持する。回答は `togo_mock_azabu2027_block{1..6}_v1_{uid}` に端末保存する。

### `schoolAccess/settings`

- 役割: 授業時間制限の全体設定、休校日、現在授業だけの解除、大型アップデート中の制限。
- 主なフィールド: `enabled`、`exemptDates`、任意の `releasedPeriod`、任意の `maintenance`（全員モードのbool）、任意の `maintenanceSelected`（選択モードのbool）、任意の `maintenanceTargets`（重複なしのUID文字列リスト、最大200件）、`updatedAt`、`updatedBy`。
- リレーション: `firestore.rules` の `schoolOpen()` が個人進捗・ランキング・追加教材の読み取りなどの判定で参照する。全員モードは管理者以外の全員を、選択モードはリスト内の非管理者を時間割に関係なく制限する。両モードの初期値はオフで、同時には有効化できない。活動記録など `schoolOpen()` を使わない書き込みの条件は従来どおり。
- 使用Feature: Access & Identity、Access Administration。
- DBアクセス: `fetchSchoolPolicy()`、`setSchoolPolicy()`、`releaseSchoolClass()`、`setMaintenance()`、`watchSchoolPolicy()`。メンテナンス切替はトランザクションで両モードと対象を保存する。授業設定の保存と一時解除は授業用フィールドを部分更新する。全員モードがオンの間は `maintenance`、選択モードがオンの間は `maintenanceSelected` と `maintenanceTargets` を消す書き込みを拒否する。既存文書に `maintenanceTargets` がある場合は、オフ中も更新後の文書にこのフィールドが必要。作成時と対象リストを保存する前は、従来どおり旧形式を使える。選択モード中は `maintenance` が false のため、旧ビルドの端末は全員モードとして扱わない。
- 権限: 認証ユーザーはgetのみ。確認済み管理者だけが制約付きでcreate/update。list/deleteは禁止。

## LocalStorage

|key / pattern|内容|クラウド同期|
|---|---|---|
|`togo_whats_new_read_v1_{id}`|閉じるボタンまたは教材へのボタンを押したお知らせの既読状態（端末共通、値は `1`）|いいえ。export対象外|
|`cbt_stats_books_v1`|`book1`、`book2`、`answer1`〜`answer6` の本別問題履歴・集計・rank attempts|はい。`users/{uid}/progressChunks` と本別summary|
|`cbt_settings_v2`|選択中の本、最後に選んだANSWER巻、遅い回答の秒数、セクションmode|いいえ|
|`cbt_session_v3_book1`, `_book2`, `_answer1`〜`_answer6`|通常演習の中断session|はい|
|`cbt_session_v3_shared-plan`, `_route-review`|計画・総復習の中断session|はい|
|`cbt_session_v3_all-random_<UID>`|全問題集ランダムの中断。ログインUIDごとに出題順、再開位置、累計、直近100件の回答を保持|いいえ|
|`cbt_session_v3_all-random_answer_<UID>`|ANSWER①〜④ランダムの中断。ログインUIDごとに全問題集ランダムと別に保持|いいえ|
|`cbt_session_v3_all-random_unanswered_<UID>`|解いてない問題ランダムの中断。内容は全問題集ランダムと同じ|いいえ|
|`cbt_session_v3_all-random_answer_unanswered_<UID>`|ANSWERの解いてない問題ランダムの中断。内容は全問題集ランダムと同じ|いいえ|
|`cbt_section_progress_v1`|セクション掲載順の端末内再開位置|いいえ|
|`cbt_study_plan_v1`|shared study plan、日次割当、本の自己申告進捗|はい|
|`cbt_game_v1`|XP、日次bonus日|はい|
|`cbt_study_time_v1`|日別秒数・問題数・本別時間|はい|
|`togo_mock_azabu2026_block{1..6}_v1_{uid}`|ブロック別模試の位置・回答|はい|
|`togo_mock_subject_v1_{uid}_{subject}`|科目別模試session|いいえ。export対象外|
|`togo_dictionary2_progress_v1_{uid}`|辞典②の現在位置、問題別回答履歴・最終正誤、お気に入り（解除tombstoneを含む）|はい。`practiceSets.dictionary2`。通常成績・学習ルート・XPとは分離|
|`togo_dictionary3_mock1_progress_v1_{uid}`|辞典③模試1の現在位置、問題別回答履歴・最終正誤、お気に入り（解除tombstoneを含む）|はい。`practiceSets.dictionary3Mock1`。通常成績・学習ルート・XPとは分離|
|`togo_dictionary3_mock2_progress_v1_{uid}`|辞典③模試2の現在位置、問題別回答履歴・最終正誤、お気に入り（解除tombstoneを含む）|はい。`practiceSets.dictionary3Mock2`。通常成績・学習ルート・XPとは分離|
|`togo_dental_materials_forms_progress_v1_{uid}`|学校Forms歯科理工の現在位置、問題別回答履歴・最終正誤、お気に入り（解除tombstoneを含む）|はい。`practiceSets.dentalMaterials`。通常成績・学習ルート・XPとは分離|
|`togo_sync_backup_20260923_{uid}`|同期形式移行前の端末backup|いいえ|
|`togo_blocked_login_notice_v1`|停止画面mediaの再表示状態|いいえ|
|`togo_activity_written_v1_{uid}`|activity書込を約1時間に間引くための端末時刻。保存失敗時はメモリ値を使用|いいえ|

旧key `cbt_stats_v2` は本別形式へのmigration入力としてのみ読む。`cbt_questions_v1` と `cbt_session_v2` は定数が残るが、現行の主要保存先ではない。

LocalStorageが失敗した場合は最新値を `_memStore` に保持して警告を出す。容量問題を解決するために学習記録を自動削除してはいけない。

## 問題データ

通常問題の1要素は、`uid`、`display_no`、`section`、`category`、`subject`、`guide_ref`、`has_image`、`question`、`choices`、`answer`、`explanation_intro`、`explanation` を基本とし、図がある問題は `image_base64` または画像参照を持つ。UIDが回答履歴、計画、セクション、同期の結合keyであるため、公開後のUID変更はmigrationなしで行わない。

CBT ANSWER、画像演習、公開問題は `answer1`〜`answer6` の通常演習用Question Catalogとして同じ問題形式を使い、UIDを `ANS1-`〜`ANS6-` で始めて既存問題と衝突させない。成績・session・XP・学習時間・ランキングは通常問題と同じ経路へ保存するが、`studyPlans.shared` には入れない。ファイル未登録の巻はpayloadへ空の詳細を送らない。

模試問題はblockと問番号の組で識別し、正解、選択肢key、問題画像、解説画像を持つ。科目分類は `(block, no)` から `subjects.js` で引く。通常問題のUID空間や成績へ混ぜない。

辞典②は `DICT2-{sourceId}` をUIDとし、manifestが原本ID、正答、問題画像、公式解説画像の対応を持つ。manifestは956問、ID一意、未解決0件を公開条件とし、原本PDFそのものはリポジトリや配信物へ含めない。

辞典③は `DICT3-M{mock}-{sourceId}` をUIDとし、manifestが模試番号、ブロック、原本ID、A〜Jの選択肢範囲、正答、問題／公式解説画像を持つ。公開条件は模試1が320問、模試2が304問、未解決0件。模試2ブロック6の表紙記載40問に対し、原本本文は24問で終了するため、不足16問を `sourceGap` に記録し推測補完しない。

学校Forms歯科理工は `DENTAL-MATERIALS-{Forms問題番号}` をUIDとする。原本50問中、正答画面またはユーザー確認で確定できた47問を採点対象とし、残る3問はmanifestの `unresolved` にForms問題番号と理由を保持する。複数選択の正答は選択肢順の文字列（例: `BD`）で保持し、選択途中の状態だけから正答を推測しない。

## データフロー上の不変条件

- クラウド保存はread-merge-writeを同じFirestore transactionで行う。
- 回答回数、XP、best streakなど既存の累積値を古い端末で減らさない。
- 文章データは、辞典・歯科理工では `text.json` の `items[uid]`、麻布模試2026では `text.js` の `TOGO_MOCK_TEXT["ブロック-問番号"]`。`question`、`questionNote`（原本の欠落などを伝える任意の注記。写真の中身の説明や解答のヒントは書かない）、`choices`、`questionFigures`（`src`・`w`・`h`）、`explanation_intro`、`explanation`（`mark`・`labels`・`text`）、`explanationFigures`、`scope`、`guide`、`choiceHead` を持つ。正答はmanifest／`blocks.js` だけに置く。本文では `[[下線]]`、`{4|4/4|4}`（上下左右の歯式）、`<sub>` だけを記号として使い、ほかはエスケープする。文章が無い問題（`DENTAL-MATERIALS-049` は原本画面に問題文が写っていない）は従来の画像を表示する。 図を差し替えるときは、画像がURL単位でキャッシュされるため別ファイル名にする。
- 辞典・歯科理工の `favorites[sourceId]` は `{on, at}` とし、端末間では新しい `at` を採用する。同時刻はlocalを維持し、解除も `on:false` のtombstoneとして同期する。
- malformedな `progressDataV1`、欠損・不一致の `progressDataV2` chunkは空データとして上書きせず、保存を止める。
- leaderboard公開失敗はprivate progress同期の失敗として扱わない。
- access停止や授業制限で個人進捗を削除しない。
- 許可メールhashは `index.html` の `ALLOW` と `firestore.rules` の `approvedHashes()` を一致させる。

画像演習（内部キー `answer5`、ホームではANSWERとは別の独立タブ。成績・同期・追加教材権限はANSWERと同じ経路。`data/atlas-patho-radio.json`、UID `ANS5-XR-`／`ANS5-PA-`）は画像を持たない。`image_link`（問題画像）と `atlas_page`（解答後の解説ページ）は日本臨床口腔病理学会「口腔病理基本画像アトラス」（`https://www.jsop.or.jp/atlas/`）のURLだけを許可して新しいタブで開く。同学会の利用条件では不特定多数への公開に許諾が必要なため、画像を `image_base64` などでリポジトリへ取り込まない。問題文は `scripts/atlas_questions_data.py`、URL対応は `scripts/atlas_image_map.json` を正とし、`scripts/build_atlas_questions.py` で再生成する。

公開問題（内部キー `answer6`、独立タブ、`data/cato-public.json`）は、権利上の理由で原本の問題文・選択肢本文・図・写真・PDFを保持しない。公式PDFを参照するための年度・問題番号・テーマ、記号だけの選択肢・正答、自作解説を保持する。`has_image:true` により紙面の選択肢順を維持する。`ANS6-2010-04` や `ANS6-2010-47-1` のコメントは `questionCommentIndex/extra` を使い、従来の追加教材権限を適用する。

## 問題ごとのコメント

- `questionComments/{questionId}/comments/{autoId}` に投稿者UID、表示名、種類、本文、返信先ID、作成日時を保存する。教材の既存UIDを使い、麻布2026のブロック模試と科目別演習は `AZA-<block>-<no>` を共有する。
- 通常問題集は確認済みの許可ユーザーと管理者が利用できる。ANSWER・辞典・歯科理工・麻布2026／2027は追加教材の権限も必要。削除は管理者のみ可能で、返信は親の削除後も保持する。
- すべてのコメント取得は問題ごとに作成日時の降順で最新200件に制限し、表示用に昇順へ戻す。教材別コメント一覧は索引件数が200件を超える問題に「最新200件を表示しています」と案内する。件数索引は `questionCommentIndex/all` が問題集1・2専用、`questionCommentIndex/extra` が追加教材専用。いずれも `counts`、`lastId`、`updatedAt` を持つ。各文書で対応する問題IDだけを更新できる。追加教材索引の読み書きは `canReadPrivateBank()` を満たす利用者に限る。索引の一覧と削除は禁止。
- 件数は索引ごとにメモリに10分キャッシュする。追加教材の許可を確認してから `extra` を読み、`all` と合わせる。`extra` だけ取得に失敗したときは問題集1・2の件数を更新し、追加教材の件数表示を省いて確認済みの質問プレビューを保持する。`extra` の取得に成功し、索引から消えた問題のプレビューは除く。許可を取り消すと追加教材の件数と表示中のコメントを破棄し、取り消し前に始まった取得結果も反映しない。
- 投稿・削除のAPIはコメントと件数の±1を同じtransactionで更新する。+1は従来の教材別アクセス権限で許可し、-1は管理者のみに許可する。削除APIは管理者以外をFirestoreの読み書き前に拒否する。削除時に件数が未登録または0以下の場合はコメントだけを削除し、APIは件数0を返す。ルールは各書き込みの認可と形状、件数の単一キーの増減を検証する。現行のインデックス形状にはコメントIDがないため、ルール単体では件数と個々のコメント操作の対応を検証しない。
- ホームの「解決した」は最新のスレッドを取得し、未回答の場合だけ `kind: thought`、本文「✅ 解決しました」、`replyTo` に質問のコメントIDを指定した通常の返信として保存する。既存の件数加算を利用し、Firestoreルールと保存形状は従来どおり。
- コメントの表示名と写真は `leaderboard/{uid}` の現在値をランキングと同じ正規化で表示する。本人は `window.cbtUser` を使う。公開文書が取得できない場合は投稿時に保存した名前と頭文字を使う。公開プロフィールは10分の共用メモリキャッシュに保持し、期限切れの表示を保ったまま同じUIDの取得をまとめる。失敗時は前回の値を保持し、開き直しなど次回の表示機会に再確認する。ランキングの全件取得はキャッシュと表示済みの投稿者情報を更新し、ログアウト・アカウント変更はキャッシュと遅延応答を破棄する。公開プロフィールはコメント文書や端末ストレージに保存しない。
- 下書きは `sessionStorage` の `togo_question_comment_draft_v1_<uid>_<questionId>` に保存し、投稿成功時に削除する。
- ホームも同じ10分の件数キャッシュを使う。件数が正で、未確認・前回から件数が変化・確認から24時間経過のいずれかに該当する問題だけ、1回のホーム表示につき最大20問、4問並列でスレッドを読む。「さらに確認する」で次の最大20問を読む。既存の各スレッド取得は最大200コメント文書を読む。
- ホームの確認結果は `localStorage` の `togo_open_questions_v1_<uid>` に問題ID別で保存する。件数、確認時刻と、返信のない質問のID・投稿者・時刻・本文先頭80字を持つ。取得失敗時は保存済みの結果を使う。件数が0、索引から消失、または追加教材の権限を失った問題は除く。コメント欄での取得・投稿・返信・削除の結果も使う。投稿後の件数に差が出た場合は次のホーム表示で再確認する。削除時にスレッドが未取得、件数に差がある、または取得上限の外から繰り上がる可能性がある場合はその場で取得し直す。既に削除済みの場合も取り直して表示を更新する。取得に失敗した場合は削除が確定した行だけを外し、残りを次回確認する。

- 教材別コメント一覧は、閉じている間は共用の件数索引だけを使う。開くと選択中の教材のうち件数がある問題だけを、1回最大50問・4並列で取得する。スレッドは同じ期待件数で確認済みなら、実際の行数と索引件数がずれていてもログイン中のメモリで10分間再利用する。期待件数が変わった場合はサーバーから取り直す。「再読み込み」は索引と本文を取り直し、進行中の再読み込みを重複実行しない。取得・投稿・削除の結果を既存のコメント欄や回答募集中カードと共用する。全コメント本文の端末保存は行わない。ホームを離れると後続取得を止め、追加教材の許可が未確認または取り消された場合は追加教材のメモリを破棄する。ログアウト・ユーザー切替時は全教材のメモリを破棄する。
