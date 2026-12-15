#!/usr/bin/env node
// 把 .cache/creator_stamped.json（带真实发布时间）并入 state/dy-<D>.json，只留 24h 内。
// 用法：node dy_merge_creators.js [YYYY-MM-DD]
const fs = require('fs');
const D = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const p = 'state/dy-' + D + '.json';

let stamped = [];
try { stamped = JSON.parse(fs.readFileSync('.cache/creator_stamped.json', 'utf8')); } catch (e) { console.log('[merge] 无 creator_stamped.json，跳过'); process.exit(0); }

const now = Date.now();
const seen = new Set();
const fresh = [];
for (const it of stamped) {
  const m = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(it.publishedAt || '');
  if (!m) continue;
  const ts = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`).getTime();
  const h = (now - ts) / 3600e3;
  it.ageHours = Math.round(h * 10) / 10;
  it.publishedAt = `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
  it.postedAgo = h < 1 ? `${Math.max(1, Math.round(h * 60))}分钟前` : `${Math.round(h)}小时前`;
  it.awemeId = it.id;
  it.searchUrl = 'https://www.douyin.com/video/' + it.id;
  if (h > 24 || h < -2) continue;          // 真实发布时间超 24h，一律不要
  if (seen.has(it.id)) continue;
  seen.add(it.id);
  fresh.push(it);
}
fresh.sort((a, b) => a.ageHours - b.ageHours);

let j = { items: [] };
try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {}
const keepExisting = (j.items || []).filter(it => typeof it.publishedAt === 'string' && it.publishedAt);
const merged = [...fresh];
for (const it of keepExisting) {
  if (seen.has(it.awemeId)) continue;
  merged.push(it); seen.add(it.awemeId);
}
j.date = D;
j.source = '博主主页 + 真视频页发布时间核验（24h 硬过滤）';
j.count = merged.length;
j.items = merged;
j.mergedAt = new Date().toISOString();
fs.writeFileSync(p, JSON.stringify(j, null, 2));
console.log(`[merge] 24h 内真实发布 ${fresh.length} 条 → 合计 ${merged.length} 条 (${p})`);
merged.forEach(it => console.log(`  · ${it.publishedAt} (${it.ageHours}h) ${it.author}｜${(it.title || '').slice(0, 45)}`));
