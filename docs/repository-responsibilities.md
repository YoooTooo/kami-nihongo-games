# Kami × Nihongo — リポジトリ責務分担メモ

## 基本方針

- `kami-nihongo-games`（以下 games）：ゲーム本体、キャラクター、物理演算、レース演出、描画を担当。
- `nihongo-content-engine`（以下 content-engine）：教材・出題、動画の構成、自動撮影、編集、公開用ファイル生成を担当。
- 動画専用 Quiz Race Mode は games に実装する。通常プレイ・協力プレイとはルールを分離し、描画や素材を可能な範囲で再利用する。
- content-engine は Render API を利用し、ゲームロジックを二重実装しない。

## どちらの Codex に指示するか

| 変更したい内容 | 対象リポジトリ |
|---|---|
| アマテラス・ゾラの走行モーション | games |
| ジャンプ・着地・被弾モーション | games |
| 障害物・当たり判定・物理演算 | games |
| ステージ・背景・スクロール | games |
| レース中の逆転・接戦・ゴール演出 | games |
| レース画面内の表示・カメラ | games |
| 通常ゲーム・協力プレイ・対戦ルール | games |
| WebRTC・マルチプレイ通信 | games |
| ゲームのリザルト画面・SNS共有 | games |
| 動画用の問題選択・難易度 | content-engine |
| アマテラス・ゾラへの回答・勝者の割り当て | content-engine |
| 動画の問題表示・回答提示・カウントダウン | content-engine |
| 動画の冒頭・終了画面・尺・字幕 | content-engine |
| 動画のナレーション・解説・TTS | content-engine |
| 動画内のBGM・SE合成・音量調整 | content-engine |
| ゲームURLへの誘導（CTA） | content-engine |
| Playwrightによる自動撮影・FFmpegによる合成 | content-engine |
| 動画の品質検証・R2保存・定期生成・SNS投稿 | content-engine |
| Render API・イベント形式の変更 | games で仕様を更新 → content-engine で追従 |

※ゲーム内の問題表示・音声・UIは games、動画編集段階で追加する表示や音声は content-engine。動画のレース時間・パターンの指定は content-engine、実際の走行・ゴール処理は games。

## 動画生成の流れ

1. content-engine が問題・回答・勝者・演出条件をシナリオ JSON にする。
2. games が Render API 経由でシナリオを受け取り、自動レースを描画する。
3. content-engine が Playwright で固定時間刻みのフレームと音声イベントを取得する。
4. content-engine が FFmpeg で問題・解説・音声・CTA を合成し、MP4 を生成・検証する。

## games を更新したとき

content-engine は games の Git コミットを固定しているため、games の変更は自動では動画に反映されない。

1. games 側で変更をテストし、コミットする。
2. content-engine 側で参照コミットを更新する。必要に応じて Render API の変更に追従する。
3. `npm run game-video:sample` でサンプルを再生成する。
4. 完成動画・manifest・race-events を確認する。正解と勝者の一致、1080×1920、60秒以内も確認する。

## 実装状況（2026-12-03 時点の Codex 報告）

- ゲーム参照コミット: `3a7da036...`（報告上の短縮表記）
- サンプル動画生成成功: 1080×1920 / 30fps / 38.03秒 / H.264 + AAC
- 起動: `nihongo-content-engine/contents_engine` で `npm run game-video:sample`
- 出力: `output/game-video/sample-kana-a-001/` 内の `game-video.mp4`、`manifest.json`、`race-events.json`
- 既存 Daily / Weekly / Monthly への変更なしとの報告。
- R2アップロード、定期実行、SNS自動投稿は今回の対象外として未実行。

このメモは設計方針と Codex の実装報告を整理したもの。実際のコードや設定ファイルの位置は各リポジトリで確認すること。
