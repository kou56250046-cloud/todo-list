// index.html から Chrome 拡張機能（新しいタブ）用のファイルを生成する。依存ゼロ。
//   node tools/build-extension.mjs
// Manifest V3 はインラインの <script> を禁止しているので、JS だけ newtab.js に切り出す。
// extension/manifest.json は手書き。ここでは触らない。

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "index.html");
const outDir = join(root, "extension");

if (!existsSync(src)) {
  console.error(`見つかりません: ${src}`);
  process.exit(1);
}

const html = readFileSync(src, "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scripts.length !== 1) {
  console.error(`インラインの <script> が ${scripts.length} 個あります。1 個であることを前提にしています。`);
  process.exit(1);
}

const [whole, js] = scripts[0];
const page = html.replace(whole, () => '<script src="newtab.js"></script>');

if (!existsSync(outDir)) mkdirSync(outDir);
writeFileSync(join(outDir, "newtab.html"), page);
writeFileSync(join(outDir, "newtab.js"), js.replace(/^\r?\n/, ""));

console.log("生成しました: extension/newtab.html, extension/newtab.js");
