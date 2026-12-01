# Todo-list

会社 PC で付箋アプリの代わりに使う Todo リスト。`index.html` 1ファイルで完結する（画面の「HTMLをダウンロード」で todo.html として配布する）。
同期・クラウド保存・通知の機能を持つアプリではない。

---

## 絶対的な制約

- 依存ゼロ。`package.json` を作らない。外部ライブラリ・Web フォント・CDN を使わない
- オフラインで動く。実行時にネットワークへアクセスしない
- `file://` で開ける。ダブルクリックで完全に機能する
- 外部サービスを使わない

---

## 構成

```
index.html                   画面本体（HTML / CSS / JS を1ファイルに）。唯一の正
extension/manifest.json      Chrome 拡張機能（サイドパネル）。手書き
extension/background.js      アイコンを押したらサイドパネルを開く設定だけ。手書き
extension/sidepanel.html     生成物。手で編集しない
extension/app.js             生成物。手で編集しない
todo-note-extension.zip      生成物。画面の「拡張機能をダウンロード」が Pages 経由で配る
tools/build-extension.mjs    index.html から extension/ の生成物を作る
.claude/specs/               仕様書（todo-list.md が正）
```

## コマンド

```bash
node tools/build-extension.mjs   # index.html を変えたら必ず実行してから commit する
```

## 拡張機能

- Manifest V3 はインラインの `<script>` を禁止しているので、`index.html` の `<script>` は1個だけに保つ（生成スクリプトが前提にしている）
- `manifest.json` の `key` で拡張機能 ID を `mpkhaimoelbdkkdkkecgfopnidjkhnfk` に固定している。変えるとユーザーのデータが見えなくなる
- 権限は `sidePanel` だけ。ほかは足さない
- サイドパネルは幅が狭い（320〜400px 程度）。`max-width: 560px` のときは「今日｜いつか｜メモ」をタブで切り替えるレイアウトになる。広い画面向けの変更をしたら狭い幅でも確かめる
- 新しいタブの置き換え（v1.0.0）はやめた。サイドパネルだけにする

## データ

- localStorage のキーは `todo-list:v1`
- 形式：`{version, tasks:[{id,text,list,done,starred,createdAt,doneAt}], history:[{taskId,text,doneAt}], memos:[{id,text,createdAt,updatedAt}]}`
- memos は後から足した項目。`load()` で無ければ `[]` にする。追加だけの変更なので version は 1 のまま
- 狭い幅で開いていたタブ（today / someday / memo）は別キー `todo-list:ui-tab` に置く。タスクのデータに混ぜない
- 形式を変えるときは version を上げ、旧形式を読み込めるようにする

## 守ること

- DOM は `document.createElement` と `textContent` で組む。ユーザー入力を `innerHTML` に渡さない
- スタイルは素の CSS
