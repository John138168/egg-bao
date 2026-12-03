#!/usr/bin/env node
/**
 * 星知然每日巡检：抓他抖音主页的作品列表，只记录文字（标题/日期/标签），不下视频。
 * 输出 state/xz-<date>.json，供 report.js / egg-daily 渲染用。
 * 主页是公开的，但列表由 JS 渲染，curl 拿不到 → 用 alma 自带浏览器抓。
 * 用法：node xingzhiran.js [YYYY-MM-DD]
 */
const fs = require('fs');
const path = require('path');

const STATE = path.join(__dirname, 'state');
fs.mkdirSync(STATE, { recursive: true });

const today = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const PROFILE = 'https://www.douyin.com/user/MS4wLjABAAAAWC29GG_pBKDt9WEFEzURDyUVwyvZW4wlciIdgtFI41ap6CIuVR9ASF2nEsF9q1h-';

// 上一期的记录，用来算 diff
const prevPath = path.join(STATE, 'xingzhiran-latest.json');
let prev = null;
try { prev = JSON.parse(fs.readFileSync(prevPath, 'utf8')); } catch (e) {}

console.log('打开主页（需要浏览器，curl 抓不到 JS 渲染的内容）');
console.log(PROFILE);
console.log('——本脚本只是落盘器；抓取由 Alma 的浏览器完成，把页面文字贴回来后写入——');

// 抓取结果由 Alma 浏览器读取后，通过 stdin 传入 JSON：node xingzhiran.js < xz.json
let input = '';
try { input = fs.readFileSync(0, 'utf8'); } catch (e) {}
if (!input.trim()) {
  console.log('未传入抓取结果，只输出提示，不落盘');
  process.exit(0);
}

try {
  const parsed = JSON.parse(input);
  const out = {
    date: today,
    fetchedAt: new Date().toISOString(),
    profile: PROFILE,
    works: parsed.works || [],
    fans: parsed.fans || null,
    got: (parsed.works || []).length,
  };
  // diff：跟上一期比新增了哪些
  if (prev && Array.isArray(prev.works)) {
    const oldTitles = new Set(prev.works.map(w => w.title));
    out.newWorks = out.works.filter(w => !oldTitles.has(w.title));
  } else {
    out.newWorks = [];
  }
  fs.writeFileSync(path.join(STATE, `xz-${today}.json`), JSON.stringify(out, null, 2), 'utf8');
  fs.writeFileSync(prevPath, JSON.stringify(out, null, 2), 'utf8');
  console.log(`落盘 state/xz-${today}.json：${out.got} 条作品，其中新增 ${out.newWorks.length}`);
} catch (e) {
  console.error('输入不是合法 JSON：' + e.message);
  process.exit(1);
}
