#!/usr/bin/env node
/**
 * 给链接索引补「官方入口」：逐个抓站内详情页，读「官方入口」那一格。
 * 索引里已有 official 的跳过；抓不到的保持空，不乱填。
 * 用法: node fill_official.js [并发=4]
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const IDX = path.join(__dirname, 'state', 'deals-index.json');
const CONC = Number(process.argv[2] || 4);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';

const idx = JSON.parse(fs.readFileSync(IDX, 'utf8'));
const todo = idx.filter(x => (x.deal || x.url) && !x.official);

function fetch(url) {
  return new Promise(resolve => {
    execFile('curl', ['-sS', '-L', '--ipv4', '--max-time', '25', '-A', UA, url],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (err, out) => resolve(err ? '' : out));
  });
}

function officialOf(html) {
  // <span class="lb">官方入口</span><span class="vl"><a href="...">...</a></span>
  const m = html.match(/<span class="lb">官方入口<\/span>\s*<span class="vl">\s*<a href="([^"]+)"/);
  if (m) return m[1];
  // 有的详情页只给了裸链接
  const n = html.match(/<span class="lb">官方入口<\/span>\s*<span class="vl">([^<]+)</);
  if (n) return n[1].trim();
  return '';
}

(async () => {
  console.log(`待补 ${todo.length} / 共 ${idx.length}`);
  let done = 0, filled = 0;
  const queue = todo.slice();
  async function worker() {
    while (queue.length) {
      const it = queue.shift();
      const u = it.deal || it.url;
      const html = await fetch(u);
      if (html) {
        const off = officialOf(html);
        if (off) { it.official = off; filled++; }
      }
      done++;
      if (done % 20 === 0) console.log(`… ${done} / ${todo.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  fs.writeFileSync(IDX, JSON.stringify(idx, null, 2));
  console.log(`补全完成：新填 ${filled} 条官方入口，索引现有 ${idx.filter(x => x.official).length}/${idx.length} 条带官方入口`);
})();
