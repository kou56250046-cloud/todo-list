// index.html から Chrome 拡張機能（サイドパネル）用のファイルを生成する。依存ゼロ。
//   node tools/build-extension.mjs
// Manifest V3 はインラインの <script> を禁止しているので、JS だけ app.js に切り出す。
// extension/manifest.json と background.js は手書き。ここでは触らない。

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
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
const page = html.replace(whole, () => '<script src="app.js"></script>');

if (!existsSync(outDir)) mkdirSync(outDir);
writeFileSync(join(outDir, "sidepanel.html"), page);
writeFileSync(join(outDir, "app.js"), js.replace(/^\r?\n/, ""));

console.log("生成しました: extension/sidepanel.html, extension/app.js");

// ---------- 配布用 ZIP ----------
// 画面の「拡張機能をダウンロード」から GitHub Pages 経由で落とす。展開すると todo-note-extension/ フォルダになる。
// 中身が同じなら毎回同じバイト列になるよう、日時は固定する。
const ZIP_NAME = "todo-note-extension.zip";
const ZIP_DIR = "todo-note-extension/";
const FILES = ["manifest.json", "background.js", "sidepanel.html", "app.js"];
const DOS_TIME = 0;                                   // 00:00:00
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 2026-01-01

function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const body = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);          // 展開に必要なバージョン
    local.writeUInt16LE(0x0800, 6);      // ファイル名は UTF-8
    local.writeUInt16LE(8, 8);           // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const entries = FILES.map((f) => {
  const p = join(outDir, f);
  if (!existsSync(p)) {
    console.error(`見つかりません: ${p}`);
    process.exit(1);
  }
  return { name: ZIP_DIR + f, data: readFileSync(p) };
});
writeFileSync(join(root, ZIP_NAME), zip(entries));
console.log(`生成しました: ${ZIP_NAME}`);
