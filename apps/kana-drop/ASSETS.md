# KANA DROP — 新規・専用素材一覧

現在のバージョンでは既存の Kami × Nihongo 共通素材（アマテラススプライト、最適化済み背景 WebP、既存 BGM・SE）および Canvas 描画の仮フレーム・パーティクルで完全に動作します。  
今後の品質向上のために専用素材を差し替える際の仕様一覧は以下の通りです。

## 画像素材

| ファイル名 | 用途 | 推奨サイズ | コマ数 | 透過背景 | 保存先 | 現在の代替実装 |
| --- | --- | --- | --- | --- | --- | --- |
| `player_idle.webp` | プレイヤー待機（正面〜やや斜め、キャッチ待機ポーズ） | 256×256 px / コマ（横並び 1024×256 px） | 4 | 必須 | `asset/charactor/kana-drop/` | `asset/charactor/amaterasu/nomal.png` フレーム1 |
| `player_move.webp` | 左右移動（歩行・小走り。右向き基準で左は反転可） | 256×256 px / コマ（横並び 1536×256 px） | 6 | 必須 | `asset/charactor/kana-drop/` | `asset/charactor/amaterasu/nomal.png` フレーム2–5 |
| `player_catch.webp` | キャッチ成功（両手を上げてキャッチする瞬間） | 256×256 px / コマ（横並び 1024×256 px） | 4 | 必須 | `asset/charactor/kana-drop/` | `asset/charactor/amaterasu/nomal.png` フレーム6 / 11 |
| `player_damage.webp` | ダメージ（不正解キャッチ時のリアクション） | 256×256 px / コマ（横並び 1024×256 px） | 4 | 必須 | `asset/charactor/kana-drop/` | `asset/charactor/amaterasu/nomal.png` フレーム8 |
| `player_joy.webp` | 喜び・高コンボ演出（10/20コンボ・リザルト用） | 256×256 px / コマ（横並び 1536×256 px） | 6 | 必須 | `asset/charactor/kana-drop/` | `nomal.png` / `super.png` フレーム10–11 |
| `player_gameover.webp` | ゲームオーバー（ライフ0時のやられ・しょんぼりポーズ） | 256×256 px / コマ（横並び 512×256 px） | 2 | 必須 | `asset/charactor/kana-drop/` | `asset/charactor/amaterasu/nomal.png` フレーム14 |
| `drop_tile_kana.webp` | 落下文字フレーム（1文字用：絵馬・お守り・木札風、4色バリエーション） | 96×96 px / 種（横並び 384×96 px） | 4種（静止） | 必須 | `asset/object/kana-drop/` | Canvas 描画のドット絵風木札カード |
| `drop_tile_word.webp` | 落下単語フレーム（単語モード用：横長お札・巻物風、4色） | 144×96 px / 種（横並び 576×96 px） | 4種（静止） | 必須 | `asset/object/kana-drop/` | Canvas 描画の横長ドット絵カード |
| `bg_hiragana.webp` | ひらがなモード背景（神社・青空・明るく視認性の高い空） | 1200×1600 px（縦長推奨、WebP q60） | 1 | 不要 | `asset/background/kana-drop/` | `asset/background/1.webp` |
| `bg_katakana.webp` | カタカナモード背景（桜並木・爽やかな昼空） | 1200×1600 px（WebP q60） | 1 | 不要 | `asset/background/kana-drop/` | `asset/background/2.webp` |
| `bg_words.webp` | 単語モード背景（京都の町並み・夕景） | 1200×1600 px（WebP q60） | 1 | 不要 | `asset/background/kana-drop/` | `asset/background/6.webp` |
| `bg_kanji.webp` | 漢字モード背景（仙人の里・金色と雲海） | 1200×1600 px（WebP q60） | 1 | 不要 | `asset/background/kana-drop/` | `asset/background/8.webp` |
| `particles_sheet.webp` | パーティクル素材（星・桜の花びら・閃光・煙） | 32×32 px / 種（横並び 256×32 px） | 8種 | 必須 | `asset/object/kana-drop/` | Canvas ドット描画（星・花びら・四角） |

## 音声素材

| ファイル名 | 用途 | 推奨仕様 | コマ数 | 透過背景 | 保存先 | 現在の代替実装 |
| --- | --- | --- | --- | --- | --- | --- |
| `kana_drop_title.mp3` | タイトル画面 BGM（コミカルで軽快な和風チップチューン、30秒ループ） | MP3 48–96 kbps, 44.1 kHz, ループ対応 | — | — | `asset/audio/BGM/kana-drop/` | `asset/audio/BGM/title.mp3` |
| `kana_drop_play.mp3` | プレイ中 BGM（アップテンポで爽快なミニゲーム曲、45–60秒ループ） | MP3 48–96 kbps, 44.1 kHz, ループ対応 | — | — | `asset/audio/BGM/kana-drop/` | `asset/audio/BGM/stage1.mp3` / `stage2.mp3` |
| `se_catch_ok.mp3` | 正解キャッチ SE（軽快な「ポンッ」「キラッ」系） | MP3 96 kbps, 0.2–0.4秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/audio/SE/correct_answer.mp3` |
| `se_catch_ng.mp3` | 不正解キャッチ SE（コミカルな「ボコッ」「ブッブー」系） | MP3 96 kbps, 0.3–0.5秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/audio/SE/kurai.mp3` |
| `se_miss_drop.mp3` | 正解取り逃し SE（控えめな落下音・コンボ途切れ音） | MP3 96 kbps, 0.2–0.3秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/audio/SE/landing.mp3` |
| `se_combo_3.mp3` | 3コンボ小演出 SE | MP3 96 kbps, 0.4–0.6秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/correct/levelUpLv1.mp3` |
| `se_combo_5.mp3` | 5コンボ倍率アップ SE | MP3 96 kbps, 0.5–0.7秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/correct/levelUpLv2.mp3` |
| `se_combo_10.mp3` | 10コンボ派手演出（FEVER）SE | MP3 96 kbps, 0.6–0.9秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/correct/levelUpLv3.mp3` |
| `se_combo_20.mp3` | 20コンボ特別演出（SUPER 変身）SE | MP3 96 kbps, 0.8–1.2秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/correct/levelUpLv4.mp3` |
| `se_countdown.mp3` | 3・2・1・START カウントダウン SE | MP3 96 kbps, 0.2–0.4秒 | — | — | `asset/audio/SE/kana-drop/` | `asset/audio/SE/timer.mp3` |
| `se_new_best.mp3` | リザルト画面・自己ベスト更新ファンファーレ SE | MP3 96 kbps, 1.0–1.5秒 | — | — | `asset/audio/SE/kana-drop/` | 未設定（今後追加推奨） |
