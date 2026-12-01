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
const STATE_DIR = path.join(ROOT, '..', 'saibodan', 'state');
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

// ---------- 评分：新鲜度 + 额度量级 ----------
const BIG = /(\d+(\.\d+)?)\s*亿/;
const WAN = /(\d+(\.\d+)?)\s*万/;
const USD = /\$\s*\d/;

function score(item, kind) {
  let v = 0;
  const t = `${item.title || ''} ${item.detail || ''}`;
  if (kind === 'new') v += 40;
  else if (kind === 'changed') v += 15;
  else v -= 20; // 结束

  const b = t.match(BIG);
  if (b) v += Math.min(40, 20 + Number(b[1]));
  else if (WAN.test(t)) v += 12;
  if (USD.test(t)) v += 8;
  if (/免费|免单|0\s*元|¥0/.test(t)) v += 10;
  if (/token/i.test(t)) v += 5;
  if (/限时|截止|到期/.test(t)) v += 3;
  return v;
}

const kindName = { new: '新增', changed: '调整', ended: '结束' };
const all = [];
for (const kind of ['new', 'changed', 'ended']) {
  for (const it of s.changes[kind] || []) {
    const _t = (it.title || '') + ' ' + (it.detail || '');
    if (/opencode/i.test(_t)) continue; // OpenCode 永久过滤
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
for (const it of s.freeApis || []) push(it, 'changed', '在售');
const top5 = pool.sort((a, b) => b.score - a.score).slice(0, 5);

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
section('ended', '💀', '结束');

// ---------- 官方源头直查 ----------
let SRC = null;
try { SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources', 'state', `${today}.json`), 'utf8')); } catch (e) {}
if (SRC) {
  const or = SRC.openrouter || {}, ca = SRC.coolai || {}, keyed = SRC.keyed || [];
  const okKeyed = keyed.filter(x => x.status === 'ok').length;
  const fctx = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'K' : String(n);
  md.push('## 🔍 官方源头直查（不经过赛博鸡蛋）', '');
  if (or.status === 'ok') {
    md.push(`- **OpenRouter**：${or.total} 个模型里 ${or.free.length} 个零价（输入输出价格都为 0）`);
    or.free.slice(0, 8).forEach(m => md.push(`  - [${m.name}](${m.link}) — ${m.id}${m.ctx ? ` · 上下文 ${fctx(m.ctx)}` : ''}`));
    if (or.free.length > 8) md.push(`  - 其余 ${or.free.length - 8} 个见[定价页](https://openrouter.ai/models?max_price=0)`);
  } else md.push(`- **OpenRouter**：抓取失败（${or.error}）`);
  if (ca.status === 'ok') {
    md.push(`- **cool-ai-stuff**：${ca.total} 家免费 API 服务（社区维护）`);
    ca.list.slice(0, 5).forEach(s => md.push(`  - [${s.name}](${s.link})${s.users ? ` — ${s.users.toLocaleString()} 用户` : ''}`));
  } else md.push(`- **cool-ai-stuff**：抓取失败（${ca.error}）`);
  md.push(`- **需 key 的源头**：${okKeyed}/${keyed.length} 已连通`);
  keyed.forEach(s => md.push(`  - [${s.name}](${s.signup}) — ${s.status === 'ok' ? `已连通，${s.count} 个模型` : s.status === 'error' ? 'key 无效/接口变更' : '缺 key'}`));
  md.push('');
}

md.push('## 📏 口径', '');
md.push('- 来源：赛博鸡蛋（saibodan.com）逐条核验 + OpenRouter 定价表 + cool-ai-stuff 社区清单，官方链接原样保留');
md.push('- 窗口：当日 00:00–19:00（UTC+8），以站点当期「新增 / 调整 / 结束」为准');
md.push('- TOP5 排序：新鲜度（新增 > 调整 > 结束）+ 额度量级（亿/万 tokens、美元额度）粗排，不是精确估值');
md.push('- 排除：OpenCode 系列（委托方指定永久过滤）');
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
readme.push('每天 19:00 由本机计划任务自动抓取 → 渲染 → 提交。数据源脚本在 `../saibodan/`，渲染在 `render.js`。');
fs.writeFileSync(path.join(ROOT, 'README.md'), readme.join('\n'));

console.log(`daily/${today}.md · data/${today}.json · README.md 已生成（共 ${all.length} 条变动，TOP5 已排）`);
