# CLAUDE.md — popup_sales

共通ルールは親フォルダの `CLAUDE.md`（自動で読み込まれる）。ここには、このプロジェクト固有のことだけを書く。

## このプロジェクトについて

- 翠咲コーヒー（Suisho coffee）のポップアップ出店で使う、販売個数・売上の記録ソフト（スマホ・PC のブラウザで動く。ネットなしで使える）。2026-12-04 作成。
- 機能: 出店ごとに商品名・値段を設定（前の出店の商品をコピーできる）→ 売れたら商品をタップして個数を選び「記録する」→ 集計（商品ごと・合計）と販売の履歴（取り消し可）。ホームに過去の出店の一覧。
- 技術: HTML + CSS + JavaScript（ビルドなし・外部ライブラリなし）。データはブラウザの localStorage（端末・ブラウザごとに別々）。
- 実行: `index.html` をブラウザで開く。Web サーバーに置くと `sw.js` が働き、一度開けば次からネットなしで開ける（スマホではこの形で使う）。
- テスト: `npm test`（Node のテスト機能。`tests/` に計算部分のテスト）
- 構成: `js/logic.js`（計算。画面に依存しない。テストの対象）/ `js/storage.js`（保存）/ `js/app.js`（画面と操作。URL の `#/...` で画面を切り替え）/ `css/style.css`（見た目）/ `logo.jpeg`（ロゴ。元の `インスタグラム画像_翠咲コーヒー.jpeg` を英字名でコピーしたもの）/ `sw.js`・`manifest.webmanifest`（オフライン・ホーム画面への追加）
- デザイン: ロゴに寄せすぎない（ユーザーの希望）。ロゴはホームの左上に小さく置くだけ。ロゴの色・模様をまねしない。見やすいゴシック体（BIZ UDPゴシックなど端末のフォント。Web フォントは使わない）。明るい灰色の地・濃い灰色の文字、緑 `#23885A` は選んだ商品と「記録する」だけ、赤は取り消し・削除。

## skill

- `.claude/skills/`: `frontend-design`, `webapp-testing`, `agent-browser`, `react-best-practices`, `composition-patterns`, `web-design-guidelines`, `theme-factory`, `canvas-design`, `algorithmic-art`
- 改良したものをほかでも使いたいときは、`..\_skills_library\save_skill.ps1 -Project popup_sales -Skill <skill名>` でライブラリに戻す。

## やってはいけないこと（このプロジェクト固有）

- 保存データの形（localStorage のキー `popup_sales.events.v1` と中身）を、移しかえの処理なしに変えない（過去の記録が読めなくなる）。
- 販売の記録には、売ったときの商品名・値段を入れておく（設定を変えても過去の売上が変わらないように）。
- ネットにつながる処理（外部のフォント・ライブラリ・送信）を入れない。
- `sw.js` の対象ファイルを変えたら、`CACHE` の番号を上げる。
