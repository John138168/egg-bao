#!/usr/bin/env node
/**
 * 抖音条目「真实发布时间」核验（2026-12-15 新增）
 * 搜索页卡片只有「13小时前」这种相对文案，且缓存会跨天复用 → 会反复吐旧新闻。
 * 这里用 awemeId 打开真视频页，抓「发布时间：YYYY-MM-DD HH:MM」，只保留 24h 内的。
 *
 * 用法：
 *   node dy_stamp.js list [YYYY-MM-DD]   → 输出 "下标<TAB>awemeId"（供 bash 逐条取时间）
 *   node dy_stamp.js apply [YYYY-MM-DD]  ← 读 .cache/_stamps.tsv（"下标<TAB>2026-12-14 20:55"）
 */
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const mode = process.argv[2] || 'list';
const today = process.argv[3] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const file = path.join(DIR, 'state', `dy-${today}.json`);
if (!fs.existsSync(file)) { console.error('没有 ' + file); process.exit(1); }
const j = JSON.parse(fs.readFileSync(file, 'utf8'));
const items = j.items || [];

function idOf(it) {
  if (it.awemeId) return String(it.awemeId);
  const m = /\/video\/(\d{10,25})/.exec(it.searchUrl || '');
  return m ? m[1] : null;
}

if (mode === 'list') {
  const out = [];
  items.forEach((it, i) => { const id = idOf(it); if (id) out.push(i + '\t' + id); });
  process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
  process.exit(0);
}

// apply
const tsv = path.join(DIR, '.cache', '_stamps.tsv');
const stamps = new Map();
if (fs.existsSync(tsv)) {
  for (const line of fs.readFileSync(tsv, 'utf8').split('\n')) {
    const m = /^(\d+)\t(.+)$/.exec(line.trim());
    if (m) stamps.set(+m[1], m[2].trim());
  }
}
const now = Date.now();
const kept = [], dropped = [];
items.forEach((it, i) => {
  const s = stamps.get(i) || '';
  const m = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
  if (!m) { dropped.push({ ...it, why: '取不到发布时间' }); return; }
  const ts = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`).getTime();
  const h = (now - ts) / 3600e3;
  it.publishedAt = `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
  it.ageHours = Math.round(h * 10) / 10;
  if (h <= 24 && h >= -2) kept.push(it); else dropped.push({ ...it, why: `${it.ageHours}h 超 24h` });
});

j.items = kept;
j.count = kept.length;
j.verifiedAt = new Date().toISOString();
j.droppedByAge = dropped.length;
fs.writeFileSync(file, JSON.stringify(j, null, 2));
console.log(`[时间核验] 保留 ${kept.length} 条（≤24h，已用真实发布时间）· 剔除 ${dropped.length} 条`);
kept.forEach(it => console.log(`  ✓ ${it.publishedAt} (${it.ageHours}h) ${it.author}｜${(it.title || '').slice(0, 50)}`));
dropped.forEach(it => console.log(`  ✗ ${it.why}｜${it.author}｜${(it.title || '').slice(0, 40)}`));
