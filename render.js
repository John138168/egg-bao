#!/usr/bin/env node
/**
 * 今日捡鸡蛋了吗？ —— 把每天的赛博鸡蛋战况渲染成「卡片日报」
 *
 * 输入: ../saibodan/state/<date>.json（scrape.js 产出：changes + freeApis + 链接）
 * 输出:
 *   daily/<date>.md   当天卡片
 *   data/<date>.json  机器可读（含评分、链接）
 *   README.md         首页：最新一期 + 往期索引
 *
 * 用法: node render.js [YYYY-MM-DD]   不传则用今天(UTC+8)
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const STATE_DIR = path.join(ROOT, 'saibodan', 'state');
const DAILY_DIR = path.join(ROOT, 'daily');
const DATA_DIR = path.join(ROOT, 'data');
for (const d of [DAILY_DIR, DATA_DIR]) fs.mkdirSync(d, { recursive: true });

const today = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const src = path.join(STATE_DIR, `${today}.json`);
if (!fs.existsSync(src)) {
  console.error(`没有 ${src}，先跑 saibodan/scrape.js`);
  process.exit(1);
}
const s = JSON.parse(fs.readFileSync(src, 'utf8'));

// ---------- 排序：量大 > 不收费 > 大模型多 ----------
const { rankScore } = require('./lib/rank');
const { keepItem, filterList, modelsFor, isPureFree } = require('./lib/filter'); // 主流模型白名单闸门
const { isMajor } = require('./lib/vendor'); // 大厂 / 中小厂
const score = (item, kind) => rankScore(item, kind).score;

const kindName = { new: '新增', changed: '调整', ended: '结束' };
const all = [];
for (const kind of ['new', 'changed', 'ended']) {
  for (const it of s.changes[kind] || []) {
    const _t = (it.title || '') + ' ' + (it.detail || '');
    if (/opencode/i.test(_t)) continue; // OpenCode 永久过滤
    if (!keepItem(it)) continue; // 主流模型白名单闸门：非 DeepSeek4.1/GLM5.3/Opus5.5/GPT6/Hy4 一律不显示
    all.push({ ...it, kind, kindName: kindName[kind], score: score(it, kind) });
  }
}

// TOP5 = 今天「还能捡」的蛋：免费榜里的 + 今天新增/调整且没结束的，按额度量级排
const pool = [];
const seen = new Set();
const push = (it, kind, extra) => {
  const key = (it.title || it.name || '').replace(/\s+/g, '');
  if (!key || seen.has(key)) return;
  const text = `${it.title || it.name || ''} ${it.detail || it.value || ''}`;
  // OpenCode 永久过滤（委托方指定）
  if (/opencode/i.test(text)) return;
  if (!keepItem(it)) return; // 主流模型白名单闸门
  if (!isPureFree(it)) return; // 纯白嫖：剔订阅/付费档/折扣
  // 订阅制、纯付费的蛋不算「捡」
  if (/订阅/.test(text) && !/免费/.test(text)) return;
  seen.add(key);
  pool.push({
    title: it.title || it.name,
    detail: it.detail || it.value || '',
    deal: it.deal || it.href || '',
    official: it.official || '',
    kindName: extra || kindName[kind] || '在售',
    score: score({ title: it.title || it.name, detail: it.detail || it.value || '' }, kind),
  });
};
for (const it of s.changes.new || []) push(it, 'new');
for (const it of s.changes.changed || []) push(it, 'changed');
// 2026-12-19：TOP5 只收今天有变动的（新增/调整），不再混入在售全量（每天不变的根因）
let topPool = pool.sort((a, b) => b.score - a.score);
if (!topPool.length) {
  for (const it of s.freeApis || []) push(it, 'changed', '在售');
  topPool = pool.sort((a, b) => b.score - a.score);
}
const top5 = topPool.slice(0, 5);

// ---------- 一句话趋势 ----------
const nNew = all.filter(x => x.kind === 'new').length;
const nChg = all.filter(x => x.kind === 'changed').length;
const nEnd = all.filter(x => x.kind === 'ended').length;
const net = nNew - nEnd;
const trend =
  net > 0 ? `免费额度**净流入 +${net}**：${nNew} 条新增，${nEnd} 条结束`
  : net < 0 ? `免费额度**净流出 ${net}**：${nNew} 条新增，${nEnd} 条结束`
  : `免费额度**进出持平**：${nNew} 条新增，${nEnd} 条结束`;

// ---------- 链接 ----------
const link = it => {
  const deal = it.deal || '';
  const off = it.official || '';
  const parts = [];
  if (deal) parts.push(`[站内]( ${deal} )`.replace(/\s+/g, ''));
  if (off && off !== deal) parts.push(`[官方](${off})`);
  return parts.join(' · ') || '—';
};

// ---------- 卡片 ----------
const md = [];
md.push(`# egg•BAO · ${today}`, '');
md.push(`> 每天自动核验全网免费 AI 额度 · 抓取 ${new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} (UTC+8)`, '');
md.push(`**一句话**：${trend}。`, '');

md.push('## 🥚 今日 TOP5', '');
md.push('| # | 项目 | 一句话 | 状态 | 链接 |');
md.push('|---|---|---|---|---|');
top5.forEach((it, i) => {
  let one = (it.detail || '').replace(/\s+/g, ' ').trim() || '—';
  if (one.length > 40) {
    const cut = one.slice(0, 40);
    const at = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('，'), cut.lastIndexOf('；'), cut.lastIndexOf(' '));
    one = (at > 18 ? cut.slice(0, at) : cut) + '…';
  }
  md.push(`| ${String(i + 1).padStart(2, '0')} | ${it.title} | ${one} | ${it.kindName} | ${link(it)} |`);
});
md.push('');

// ---------- 🎁 主流模型 · 全部免费额度（不截断，只留主流模型） ----------
const seenFree = new Set();
const freeAll = [];
for (const it of s.freeApis || []) {
  const nm = it.name || it.title || '';
  if (!nm || /opencode/i.test(nm)) continue;
  const txt = `${nm} ${it.value || ''}`;
  if (/订阅/.test(txt) && !/免费/.test(txt)) continue; // 纯订阅/付费的不算免费额度
  if (!keepItem(it)) continue;
  if (!isPureFree(it)) continue; // 纯白嫖
  const k = nm.replace(/\s+/g, '');
  if (seenFree.has(k)) continue;
  seenFree.add(k);
  freeAll.push(it);
}
const majorFree = freeAll.filter(it => isMajor(it));
const minorFree = freeAll.filter(it => !isMajor(it));
const dumpFree = (title, arr) => {
  if (!arr.length) return;
  md.push(`## ${title}（${arr.length}）`, '');
  arr.forEach(it => {
    const models = modelsFor(it).join('、');
    const deal = it.deal || it.href || '';
    const tag = it._tag ? `【${it._tag}】` : '';
    md.push(`- ${tag}[${it.name}](${deal}) — ${it.value || ''}　可跑：${models}`);
  });
  md.push('');
};
if (freeAll.length) {
  md.push('> 赛博鸡蛋榜里能领到主流大模型（DeepSeek 4.1 / GLM 5.3 / Opus 5.5 / GPT 6 / Hy4）的免费入口，大厂 / 中小厂合并一榜，今天有额度变动的排最前：', '');
  const bs = [...majorFree.map(it => ({ ...it, _tag: '大厂' })), ...minorFree.map(it => ({ ...it, _tag: '小厂' }))];
  bs.sort((a, b) => ((a.change && a.change !== 'flat') ? 0 : 1) - ((b.change && b.change !== 'flat') ? 0 : 1));
  dumpFree('🏢 大小厂福利 · 主流模型免费额度', bs);
}

const section = (kind, emoji, title) => {
  const arr = s.changes[kind] || [];
  if (!arr.length) return;
  md.push(`## ${emoji} ${title}（${arr.length}）`, '');
  arr.forEach(it => {
    md.push(`- **${it.title}**`);
    if (it.detail) md.push(`  - ${it.detail}`);
    md.push(`  - ${link(it)}`);
  });
  md.push('');
};
section('new', '🆕', '新增');
section('changed', '🔧', '调整');
// 已结束（过期）的不再输出，避免一堆死信息占版面

// ---------- 榜单外 · 常驻免费额度 ----------
let EXTRAS = null;
try { EXTRAS = JSON.parse(fs.readFileSync(path.join(__dirname, 'extras.json'), 'utf8')); } catch (e) {}
// 2026-12-19：海外（榜单外常驻）榜已按用户要求删除，md 里不再输出

// ---------- 官方入口（注册就送额度） ----------
let SRC = null;
try { SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources', 'state', `${today}.json`), 'utf8')); } catch (e) {}
const keyedItems = SRC && SRC.keyed ? filterList(SRC.keyed) : [];
if (keyedItems.length) {
  md.push('## 🏛 官方入口 · 注册就送额度', '');
  keyedItems.forEach(s => md.push(`- [${s.name}](${s.signup}) — ${s.status === 'ok' ? '已连通' : '可注册'}`));
  md.push('');
}

// ---------- AIHOT 补充信源 ----------
let AIHOT = null;
try { AIHOT = JSON.parse(fs.readFileSync(path.join(__dirname, 'aihot', `${today}.json`), 'utf8')); } catch (e) {}
const aihotItems = AIHOT ? filterList(AIHOT) : [];
if (aihotItems.length) {
  md.push(`## 🎯 AIHOT 补充 · 全网免费额度（${aihotItems.length}）`, '');
  md.push('赛博鸡蛋没覆盖的平台（GetAI Perks / AI Hive 等），登录/认证即用、不充钱：', '');
  aihotItems.forEach(it => {
    const one = (it.title || '').replace(/\s+/g, ' ').trim();
    md.push(`- [${one}](${it.url}) — 来源：${it.source}`);
  });
  md.push('');
}

// ---------- 博主情报（抖音每日巡检） ----------
let DY = null;
try { DY = JSON.parse(fs.readFileSync(path.join(STATE_DIR, `dy-${today}.json`), 'utf8')); } catch (e) {}
if (DY && Array.isArray(DY.items) && DY.items.length) {
  md.push(`## 🐦 博主情报 · 抖音今日羊毛线索（${DY.items.length}）`, '');
  md.push('抖音上各博主今天发的免费额度/羊毛（按点赞排），点标题跳回抖音看原视频：', '');
  DY.items.forEach(it => {
    const one = (it.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    md.push(`- [${one}](${it.searchUrl}) — @${it.author} · ${it.postedAgo} · 👍${it.likes}`);
  });
  md.push('');
}

md.push('## 📏 口径', '');
md.push('- 来源：赛博鸡蛋（saibodan.com）逐条核验，官方链接原样保留');
md.push('- 窗口：当日 00:00–19:00（UTC+8），以站点当期「新增 / 调整 / 结束」为准');
md.push('- TOP5 排序：只收**今天有变动的（新增 / 调整）**，按 **额度量级 > 是否免费 > 模型数量** 排；当天 0 变动才回退到在售前 5');
md.push('- 排除：OpenCode 系列（委托方指定永久过滤）');
md.push('- **只收主流大模型**：DeepSeek 4.1 / GLM 5.3 / Opus 5.5 / GPT 6 / Hy4（混元 4），其余模型一律不显示');
md.push('');

const dailyFile = path.join(DAILY_DIR, `${today}.md`);
fs.writeFileSync(dailyFile, md.join('\n'));

// ---------- 机器可读 ----------
fs.writeFileSync(
  path.join(DATA_DIR, `${today}.json`),
  JSON.stringify({ date: today, generatedAt: new Date().toISOString(), counts: { new: nNew, changed: nChg, ended: nEnd, net }, top5, all }, null, 2)
);

// ---------- README ----------
const days = fs.readdirSync(DAILY_DIR).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse();
const readme = [];
readme.push('# egg•BAO', '');
readme.push('> 今日捡鸡蛋了吗？每天一份免费 AI 额度日报。', '');
readme.push('**网页版（卡片）**：https://john138168.github.io/egg-bao/', '');
readme.push('每天扫一遍全网免费的 AI 额度：今天有什么新的、什么缩水了、什么悄悄没了。', '');
readme.push('一个模型一条、每一条都带官方链接，不给「听说」这种货。', '');
readme.push(`## 最新一期 · [${today}](daily/${today}.md)`, '');
readme.push(md.slice(2, md.indexOf('## 🥚 今日 TOP5') + 12).join('\n'));
readme.push('');
readme.push('## 往期', '');
days.forEach(d => {
  const date = d.replace('.md', '');
  readme.push(`- [${date}](daily/${d})`);
});
readme.push('');
readme.push('## 怎么更新', '');
readme.push('每天 09:00 由 GitHub Actions 自动抓取 → 渲染 → 提交。数据源脚本在 `saibodan/`，渲染在 `render.js`。');
fs.writeFileSync(path.join(ROOT, 'README.md'), readme.join('\n'));

console.log(`daily/${today}.md · data/${today}.json · README.md 已生成（共 ${all.length} 条变动，TOP5 已排）`);
