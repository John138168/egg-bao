#!/usr/bin/env node
/**
 * 生成当天战报 markdown
 * 输入: state/<date>.json + state/probe-<date>.json
 * 输出: reports/<date>.md
 *
 * 规矩：免费模型不打包成路由组，一个模型一条明细，各自单独点名。
 */
const fs = require('fs');
const path = require('path');

const today = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const statePath = path.join(__dirname, 'state', `${today}.json`);
const probePath = path.join(__dirname, 'state', `probe-${today}.json`);
const outDir = path.join(__dirname, 'reports');
fs.mkdirSync(outDir, { recursive: true });

const s = JSON.parse(fs.readFileSync(statePath, 'utf8'));
let probe = [];
try { probe = JSON.parse(fs.readFileSync(probePath, 'utf8')); } catch (e) {}

// 永久过滤名单（委托方指定）：命中的线路不扫描、不接入、不进战报
const EXCL = JSON.parse(fs.readFileSync(path.join(__dirname, 'exclude.json'), 'utf8'));
const exclProviders = EXCL.providers || [];
const exclKeywords = EXCL.keywords || [];
const isExcludedModel = m => exclProviders.some(p => m.startsWith(p + '/'));
const isExcludedText = t => exclKeywords.some(k => t.toLowerCase().includes(k.toLowerCase()));

probe = probe.filter(p => !isExcludedModel(p.model));
s.freeApis = s.freeApis.filter(x => !isExcludedText(x.name));
for (const k of ['new', 'changed', 'ended']) {
  s.changes[k] = s.changes[k].filter(x => !isExcludedText(x.title) && !isExcludedText(x.detail || ''));
}

// ---- deal 链接索引：标题 → 站点详情页 ----
let DEALS = [];
try { DEALS = JSON.parse(fs.readFileSync(path.join(__dirname, 'state', 'deals-index.json'), 'utf8')); } catch (e) {}

const normTitle = t => t
  .replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '')
  .replace(/[\s：:，,。.、·｜|—\-–_/]/g, '')
  .toLowerCase();

function linkFor(title) {
  if (!DEALS.length) return '';
  const n = normTitle(title);
  if (!n) return '';
  let best = null, bestScore = 0;
  for (const d of DEALS) {
    const dn = normTitle(d.title);
    let score = 0;
    if (dn === n) score = 1;
    else if (n.startsWith(dn) || dn.startsWith(n)) score = 0.9;
    else if (n.includes(dn) || dn.includes(n)) score = 0.75;
    else {
      let k = 0;
      while (k < Math.min(n.length, dn.length) && n[k] === dn[k]) k++;
      score = k / Math.max(6, Math.min(n.length, dn.length)) * 0.6;
    }
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return bestScore >= 0.55 ? (best.deal || best.url) : '';
}

// 每条都带链接：优先抓取时配到的站内详情页，其次全站索引，最后回落到期号页
const linkMd = (item) => {
  const title = typeof item === 'string' ? item : item.title;
  const deal = (item && item.deal) || linkFor(title) || (s && s.episode) || '';
  const off = (item && item.official) || '';
  const parts = [];
  if (deal) parts.push(`[站内详情](${deal})`);
  if (off && off !== deal) parts.push(`[官方入口](${off})`);
  return parts.length ? '· ' + parts.join(' · ') : '';
};

// 每个模型的用途备注（按模型名尾段匹配）
const NOTES = {
  'deepseek-v4.1-flash-free': '中文正文/对白主力，短句直白',
  'mimo-v2.6-flash-free': '轻量快答，适合批量小任务',
  'iceman-free': '通用问答，输出干净',
  'hy4-flash-free': '混元兜底，中文稳',
  'nemotron-3.5-lightning-free': '速度型，摘要/改写',
  'big-pickle': '通用推理，偏啰嗦',
  'beam-free': '最快档，草稿/分类',
  'flint-40b-free': '开源 40B，长一点的推理',
  'tidepool-alpha-free': '实验档，随时可能下线',
  'nemotron-3.5-super-vl-free': '视觉，读图/截图查穿帮',
  'deepseek': '中文正文，Today 线路',
  'glm-5.3': '中文行文顺，Today 线路',
  'GLM-5.3-Flash': '中文行文顺，ZCode 每日免费额度',
  'GLM-5.4': '1M 上下文，ZCode 最新档',
};

const ok = probe.filter(p => p.http === '200');
const bad = probe.filter(p => p.http !== '200');
const md = [];
const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

md.push(`# 赛博鸡蛋战报 · ${s.date}`, '');
md.push(`> 来源：[saibodan.com](${s.episode || 'https://saibodan.com/'}) · 抓取 ${now} (UTC+8)`, '');
if (s.error) md.push(`> ⚠️ 今日站点抓取失败：${s.error} —— 变动与榜单为空，下面只有本机线路实测结果`, '');

md.push('## 一、今日变动', '');
md.push(`新增 **${s.changes.new.length}** · 调整 **${s.changes.changed.length}** · 结束 **${s.changes.ended.length}**`, '');
if (s.changes.new.length) {
  md.push('**新增**');
  s.changes.new.forEach(x => md.push(`- ${x.title}${x.detail ? ' —— ' + x.detail : ''} ${linkMd(x)}`.trim()));
  md.push('');
}
if (s.changes.ended.length) {
  md.push('**结束/下架**');
  s.changes.ended.forEach(x => md.push(`- ${x.title} ${linkMd(x)}`.trim()));
  md.push('');
}
if (s.changes.changed.length) {
  md.push('**调整**');
  s.changes.changed.forEach(x => md.push(`- ${x.title}：${x.detail.slice(0, 110)} ${linkMd(x)}`.trim()));
  md.push('');
}

md.push('## 二、免费线路明细（一个模型一条，各自点名）', '');
if (exclProviders.length) md.push(`> 已永久过滤：${exclProviders.join(' · ')}（不扫描、不接入、不进战报）`, '');
if (!probe.length) {
  md.push('> 今天没有可探测的免费线路：原有线路已删（找不到就删，不留着），等新接入。', '');
}
md.push(`实测 ${probe.length} 条：**${ok.length} 通 / ${bad.length} 挂**`, '');
if (probe.length) {
md.push('| # | 线路 | 模型全名（填这个） | 状态 | 耗时 | 备注 |');
md.push('|---|---|---|---|---|---|');
probe.forEach((p, i) => {
  const [prov, ...rest] = p.model.split('/');
  const mid = rest.join('/');
  const note = NOTES[mid] || '';
  if (p.http === '200') {
    md.push(`| ${i + 1} | ${prov} | \`${p.model}\` | ✅ 200 | ${Number(p.secs).toFixed(1)}s | ${note} |`);
  } else {
    let why = p.snippet.replace(/.*"message":"?/, '').replace(/".*/, '').slice(0, 50);
    md.push(`| ${i + 1} | ${prov} | \`${p.model}\` | ❌ ${p.http} | — | ${why} |`);
  }
});
md.push('');
if (ok.length) {
  const fast = [...ok].sort((a, b) => Number(a.secs) - Number(b.secs)).slice(0, 3);
  md.push(`最快三条：${fast.map(f => `${f.model.split('/').pop()} (${Number(f.secs).toFixed(1)}s)`).join(' · ')}`, '');
}
}

md.push('## 三、怎么用', '');
md.push('- 不建路由组，也不混池：每个模型单独一条，工具里直接把模型 id 填成上表的全名（含线路前缀）');
md.push('- 某个模型 429 / 挂了，就手动换下一条，不自动串线');
md.push('- 线路已删（404 / provider 不存在）的，直接从 models.txt 删掉，不留着等恢复');
md.push('');

md.push('## 四、免费 API 榜 Top 10', '');
md.push('| # | 条目 | 额度 | 标签 | 链接 |');
md.push('|---|---|---|---|---|');
s.freeApis.slice(0, 10).forEach((x, i) => {
  const u = x.href || linkFor(x.name);
  md.push(`| ${i + 1} | ${x.name} | ${x.value} | ${x.tag} | ${u ? `[打开](${u})` : '—'} |`);
});
md.push('');

md.push('## 五、还差一步（需要账号/key）', '');
md.push('白拿但必须本人注册拿 key，我过不了验证码。每条都带链接，先看官方口径再注册：', '');
// 关键词 → 从链接索引里找站内详情和官方入口，找不到就不列（不带链接的条目不进战报）
const NEED_KEY = [
  ['商汤日日新 Token Plan', '公测免费，12 万积分/5h，最多 20 个 key'],
  ['星火 X2.6 新用户', '新用户 10 亿 Tokens'],
  ['智谱 Flash 系列免费模型', 'GLM-4.5-Flash / GLM-4-Flash 等文本与视觉 Flash 模型免费'],
  ['硅基流动 免费模型', 'Embedding / OCR / 语音 / 图像一批免费模型'],
  ['OpenRouter 免费模型', ':free 变体，注册即可调用，提额需历史充值'],
];
let needLines = 0;
for (const [kw, desc] of NEED_KEY) {
  const hit = DEALS.find(d => normTitle(d.title).includes(normTitle(kw)));
  if (!hit) continue;
  const u = hit.deal || hit.url;
  const off = hit.official ? ` · [官方入口](${hit.official})` : '';
  md.push(`- ${hit.title}：${desc} · [站内详情](${u})${off}`);
  needLines++;
}
if (!needLines) md.push('- （今天没配到链接，去期号页的「国内 / 国外」全量清单里看）');
md.push('');
md.push('给我 key 我当场 `magpie provider add` 接进来，接完同样一个模型一条明细，不打包。');
md.push('');

const file = path.join(outDir, `${today}.md`);
fs.writeFileSync(file, md.join('\n'));
console.log(file);
