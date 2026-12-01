# Todo リストを Chrome 拡張機能（新しいタブの置き換え）にする

## Context
今は `index.html`（ダウンロードすると `todo.html`）を開いて使っている。データはファイルの場所ごとに保存されるため、ファイルを動かすとリストが空に見える。
付箋のように常に目に入るように、Chrome の「新しいタブ」をこの Todo に置き換える拡張機能にする。
ユーザーに確認した結果、会社の PC でデベロッパーモードを使えるので、パッケージ化していない拡張機能として読み込む。

## 方針
- **元のコードは `index.html` だけにする。** 拡張機能用のファイルは、依存ゼロの Node スクリプトで `index.html` から生成する。手で二重に管理しない
- Manifest V3 ではインラインの `<script>` が禁止なので、JS を `newtab.js` に切り出す。CSS と data URI の画像はインラインのままで動く
- 保存は今と同じ localStorage を使う。拡張機能のページは `chrome-extension://<ID>` を固有の保存先として持つので、ファイルの場所に左右されない
- **拡張機能の ID を固定する。** パッケージ化していない拡張機能は、フォルダの場所が変わると ID が変わり、データが見えなくなる。manifest の `key` に公開鍵を入れて ID を固定する。鍵は `node:crypto` で一度だけ作る。秘密鍵は .crx を作るときにしか使わないので、保存もコミットもしない
- 拡張機能の中では「HTMLをダウンロード」ボタンを隠す（`location.protocol === "chrome-extension:"` で判定）

## 触るファイル
| ファイル | 内容 |
|---|---|
| `index.html` | 拡張機能の中ではダウンロードボタンを隠す処理を1か所足す |
| `tools/build-extension.mjs`（新規） | `index.html` から `extension/newtab.html` と `extension/newtab.js` を生成する。`<script>…</script>` を `<script src="newtab.js"></script>` に置き換える |
| `extension/manifest.json`（新規・手書き） | `manifest_version: 3`、`chrome_url_overrides.newtab: "newtab.html"`、`key`、name と version。権限は何も要求しない |
| `extension/newtab.html`, `extension/newtab.js` | 生成物。ZIP でダウンロードしてすぐ読み込めるようにコミットする |
| `README.md` | 拡張機能の入れ方を追記する（Code → Download ZIP → 展開 → `chrome://extensions` でデベロッパーモード → 「パッケージ化されていない拡張機能を読み込む」で `extension` フォルダを選ぶ。初回に出る「このページを変更しましたか？」では「変更を保持」を選ぶ） |
| `.claude/CLAUDE.md` | 構成とビルドコマンド `node tools/build-extension.mjs` を追記する |

## 非目標（作らない）
- Chrome ウェブストアでの公開
- ツールバーのアイコンから開く小窓
- 今の HTML 版のデータを拡張機能へ移す機能（拡張機能では入力し直す）
- 複数の PC 間の同期（`chrome.storage.sync`）
- アイコン画像の作成（Chrome 既定の表示のままにする）
- 権限を要求する機能（通知・アラームなど）

## 検証
1. `node tools/build-extension.mjs` を実行し、`extension/newtab.html` にインラインの `<script>` が残っていないことを grep で確かめる
2. `node -e` で `manifest.json` を JSON として読み込めることを確かめる。公開鍵から ID を計算して控える
3. 簡易サーバーで `extension/newtab.html` を開き、追加・完了・ドラッグ・履歴が動き、コンソールにエラーが出ないことを Playwright で確かめる
4. `index.html` の動作が変わっていないこと（ダウンロードボタンが表示されること）を確かめる
5. Chrome に実際に読み込んで新しいタブを開く確認は、Playwright では拡張機能を読み込めないため、ユーザーに手順を渡して頼む
6. コミットとプッシュはユーザーの指示を受けてから行う
