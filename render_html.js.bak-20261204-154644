#!/usr/bin/env node
/**
 * egg•BAO —— 卡片页渲染（对标「GitHub AI 日增星」那套视觉）
 * 输出 docs/index.html + docs/<date>.html，供 GitHub Pages 用
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const STATE_DIR = path.join(ROOT, 'saibodan', 'state');
const OUT = path.join(ROOT, 'docs');
fs.mkdirSync(OUT, { recursive: true });

const today = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const src = path.join(STATE_DIR, `${today}.json`);
if (!fs.existsSync(src)) { console.error('缺 state: ' + src); process.exit(1); }
const s = JSON.parse(fs.readFileSync(src, 'utf8'));

// ---------- 排序：量大 > 不收费 > 大模型多 ----------
const { rankScore } = require('./lib/rank');
const { keepItem, filterList, modelsFor, isPureFree } = require('./lib/filter'); // 主流模型白名单闸门
const { isMajor } = require('./lib/vendor'); // 大厂 / 中小厂
const score = (item, kind) => rankScore(item, kind).score;

// 额度标签（卡片右上角大字）
function quotaLabel(it) {
  const t = `${it.title || it.name || ''} ${it.detail || it.value || ''}`;
  const b = t.match(/(\d+(?:\.\d+)?)\s*亿\s*(?:Tokens?|token)?/i);
  if (b) return { big: b[1] + '亿', sub: 'Tokens' };
  const w = t.match(/(\d+(?:\.\d+)?)\s*万\s*(?:Tokens?|token)?/i);
  if (w) return { big: w[1] + '万', sub: 'Tokens' };
  const d = t.match(/\$\s*(\d+)/);
  if (d) return { big: '$' + d[1], sub: '额度' };
  if (/每日/.test(t)) return { big: '每日', sub: '刷新' };
  return { big: '免费', sub: '在售' };
}

const kindMeta = {
  new: { name: '新增', cls: 'k-new' },
  changed: { name: '调整', cls: 'k-chg' },
  ended: { name: '结束', cls: 'k-end' },
};

// 官方入口索引：deal 链接 → 官方链接（saibodan/fill_official.js 抓的）
const OFFICIAL = new Map();
try {
  const idx = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'deals-index.json'), 'utf8'));
  for (const d of idx) {
    const u = d.deal || d.url;
    if (u && d.official) OFFICIAL.set(u.replace(/\/$/, ''), d.official);
  }
} catch (e) {}
const withOfficial = it => {
  const deal = (it.deal || it.href || '').replace(/\/$/, '');
  return { ...it, deal, official: it.official || OFFICIAL.get(deal) || '' };
};

const all = [];
for (const kind of ['new', 'changed', 'ended']) {
  for (const it of s.changes[kind] || []) {
    if (/opencode/i.test((it.title || '') + ' ' + (it.detail || ''))) continue; // OpenCode 永久过滤
    if (!keepItem(it)) continue; // 主流模型白名单闸门
    const o = withOfficial(it);
    all.push({ ...o, kind, kindName: kindMeta[kind].name, cls: kindMeta[kind].cls, score: score(it, kind) });
  }
}

// 可捡池（TOP 榜用）
const pool = [], seen = new Set();
const push = (it, kind, label) => {
  const o = withOfficial(it);
  const title = o.title || o.name || '';
  const key = title.replace(/\s+/g, '');
  if (!key || seen.has(key)) return;
  const text = `${title} ${o.detail || o.value || ''}`;
  if (/订阅/.test(text) && !/免费/.test(text)) return;
  if (!keepItem(it)) return; // 主流模型白名单闸门
  if (!isPureFree(it)) return; // 纯白嫖：剔订阅/付费档/折扣
  seen.add(key);
  pool.push({
    title, detail: o.detail || o.value || '',
    deal: o.deal || '', official: o.official || '',
    kind, kindName: label || kindMeta[kind].name,
    cls: kindMeta[kind].cls,
    score: score({ title, detail: o.detail || o.value || '' }, kind),
  });
};
for (const it of s.changes.new || []) push(it, 'new');
for (const it of s.changes.changed || []) push(it, 'changed');
for (const it of s.freeApis || []) push(it, 'changed', '在售');
const ranked = pool.sort((a, b) => b.score - a.score);
const top5 = ranked.slice(0, 5);
const next = ranked[5];

const nNew = all.filter(x => x.kind === 'new').length;
const nChg = all.filter(x => x.kind === 'changed').length;
const nEnd = all.filter(x => x.kind === 'ended').length;
const net = nNew - nEnd;
const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

const esc = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const trim = (t, n = 96) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

const linkBtns = it => {
  const a = [];
  if (it.deal) a.push(`<a class="btn" href="${esc(it.deal)}" target="_blank" rel="noopener">站内详情</a>`);
  if (it.official && it.official !== it.deal) a.push(`<a class="btn ghost" href="${esc(it.official)}" target="_blank" rel="noopener">官方入口</a>`);
  return a.join('');
};

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#0a0d13;color:#e6ebf5;font:15px/1.65 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:48px 20px 80px}
.top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:6px}
h1{font-size:44px;line-height:1.05;margin:0;letter-spacing:-1px}
h1 .accent{background:linear-gradient(92deg,#5eead4,#a3e635);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:#8b96ab;font-size:13px;letter-spacing:.14em;text-transform:uppercase;margin:10px 0 0}
.date{color:#8b96ab;font-size:14px}
.verdict{margin:26px 0 22px;padding:16px 18px;border-left:3px solid #5eead4;background:#11161f;border-radius:0 10px 10px 0;color:#c7d2e4}
.verdict b{color:#5eead4}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 34px}
.stat{background:#11161f;border:1px solid #1d2534;border-radius:12px;padding:14px 16px}
.stat .k{font-size:11px;color:#7d8798;letter-spacing:.12em;text-transform:uppercase}
.stat .v{font-size:28px;font-weight:700;margin-top:4px;letter-spacing:-.5px}
.stat .v.up{color:#5eead4}.stat .v.down{color:#fb7185}
h2{font-size:15px;letter-spacing:.16em;text-transform:uppercase;color:#7d8798;margin:38px 0 14px;font-weight:600}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.card{background:linear-gradient(180deg,#141a24,#10151d);border:1px solid #1e2735;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:10px;position:relative;overflow:hidden}
.card.first{grid-column:1/-1;border-color:#2a3b4d}
.card.pool{display:none}
[data-key].gone,.secwrap.gone{display:none!important}
.card .rk{position:absolute;top:14px;left:18px;font:600 11px/1 ui-monospace,monospace;color:#0a0d13;background:#5eead4;padding:5px 8px;border-radius:6px;letter-spacing:.08em}
.card.first .rk{background:#a3e635}
.card h3{margin:0;font-size:17px;line-height:1.4;padding-left:56px;padding-right:110px}
.card h3 a{color:inherit;text-decoration:none}
.card h3 a:hover{color:#5eead4;text-decoration:underline}
.card .num{position:absolute;top:44px;right:18px;text-align:right}
.card .num b{display:block;font-size:26px;line-height:1;color:#5eead4;letter-spacing:-.5px}
.card .num span{font-size:10px;color:#6b7787;letter-spacing:.1em}
.card p{margin:0;color:#9aa6ba;font-size:13.5px}
.card .meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:11.5px;color:#6b7787}
.why{color:#6b7787;font-size:11.5px}
.tag{padding:2px 7px;border-radius:5px;border:1px solid #26303f;color:#93a1b5}
.tag.k-new{color:#5eead4;border-color:#1f4a45}
.tag.k-chg{color:#fbbf24;border-color:#4a3d1c}
.tag.k-end{color:#fb7185;border-color:#4a2028}
.card .acts{margin-top:auto;display:flex;gap:8px;flex-wrap:wrap}
.btn{font-size:12.5px;padding:6px 11px;border-radius:8px;background:#1b2a33;color:#8ee9d8;text-decoration:none;border:1px solid #24404a}
.btn.ghost{background:transparent;color:#93a1b5;border-color:#26303f}
.btn:hover{filter:brightness(1.25)}
.cand{background:#10151d;border:1px dashed #2a3444;border-radius:12px;padding:13px 76px 13px 16px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;font-size:13.5px;color:#9aa6ba}
.list{display:flex;flex-direction:column;gap:0}
.row{display:flex;gap:12px;align-items:baseline;padding:11px 4px;border-bottom:1px solid #161d28}
.row .t{flex:1;min-width:0}
.row .t b{font-weight:600;color:#dfe7f3}
.row .t i{display:block;font-style:normal;color:#7d8798;font-size:12.5px;margin-top:2px}
.row .l{white-space:nowrap}
.src{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.src div{background:#11161f;border:1px solid #1d2534;border-radius:12px;padding:14px 16px;font-size:13px;color:#9aa6ba}
.src h4{margin:0 0 8px;font-size:13px;color:#dfe7f3}
.src a{color:#8ee9d8;text-decoration:none;display:block;line-height:1.9}
.foot{margin-top:44px;color:#5b6675;font-size:12.5px;border-top:1px solid #161d28;padding-top:16px}
.foot a{color:#7d8798}
.srcbadge{position:fixed;right:14px;bottom:14px;z-index:60;background:rgba(15,21,32,.94);border:1px solid #1d2634;border-radius:999px;padding:7px 13px;font-size:12px;color:#8b95a6;box-shadow:0 6px 20px rgba(0,0,0,.5);backdrop-filter:blur(6px);font-family:inherit}
.srcbadge b{color:#dfe7f3;font-weight:600}
.srcbadge i{font-style:normal;color:#5b6675}
.srcbadge .dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#2fbf71;margin-right:5px;vertical-align:middle}
.srcbadge .dot.off{background:#3a4453}
@media(max-width:640px){.srcbadge{right:8px;bottom:8px;font-size:11px;padding:6px 9px}}
.hint{color:#7d8798;font-size:13px;margin:-6px 0 14px;line-height:1.7}
.srcchips{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.schip{padding:6px 12px;border-radius:999px;font-size:12.5px;border:1px solid #1e2735;background:#11161f;color:#8b96ab}
.schip.ok{border-color:#1f4a3f;background:#0f1f1b;color:#5eead4}
.schip.miss{border-color:#3a2b1c;background:#1a140e;color:#d3a26a}
.keygrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin:0 0 8px}
.keyitem{display:flex;flex-direction:column;gap:4px;padding:11px 14px;border:1px solid #1e2735;border-radius:12px;background:#10151d;text-decoration:none;transition:border-color .2s}
.keyitem:hover{border-color:#2a4a52}
.keyitem b{color:#dfe7f3;font-size:13.5px;font-weight:600}
.keyitem i{color:#7d8798;font-size:12px;font-style:normal}
.keyitem i.ok{color:#5eead4}
.keyitem i.err{color:#e08a8a}
.keyitem i.quota{color:#8ee9d8;font-size:12.5px;font-weight:600}
/* 榜单外：左右滑动 */
.exwrap{position:relative;margin:0 -6px}
.exarrows{position:absolute;top:-42px;right:4px;display:flex;gap:6px;z-index:3}
.exarr{width:30px;height:30px;border-radius:50%;border:1px solid #2a3444;background:#11161f;color:#8b96ab;font-size:18px;line-height:1;cursor:pointer}
.exarr:hover{color:#5eead4;border-color:#2a4a52;background:#132029}
.exrail{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scroll-snap-type:x mandatory;padding:2px 6px 14px}
.railitem{flex:0 0 auto;width:252px;scroll-snap-align:start}
.railitem b{display:block;line-height:1.45}
@media(max-width:640px){.railitem{width:76vw}}
.exrail::-webkit-scrollbar{height:8px}
.exrail::-webkit-scrollbar-track{background:#0f1520;border-radius:4px}
.exrail::-webkit-scrollbar-thumb{background:#243040;border-radius:4px}
.exrail .keyitem{flex:0 0 264px;scroll-snap-align:start;min-height:118px}
/* 底部往期历史 */
.hist{display:flex;flex-direction:column;gap:8px;margin:6px 0 4px}
.hrow{display:grid;grid-template-columns:118px 96px 1fr 1.2fr;gap:12px;align-items:center;padding:11px 14px;border:1px solid #1e2735;border-radius:12px;background:#10151d;text-decoration:none;transition:border-color .2s,background .2s}
.hrow:hover{border-color:#2a4a52;background:#131b25}
.hrow.now{border-color:#2a4a52;background:#0f1f1b}
.hdate{color:#dfe7f3;font-size:13.5px;font-family:ui-monospace,monospace}
.hdate i{font-style:normal;color:#5eead4;font-size:11px;margin-left:6px}
.hnum{display:flex;align-items:baseline;gap:6px}
.hnum b{font-size:16px;font-family:ui-monospace,monospace}
.hnum b.up{color:#5eead4}.hnum b.down{color:#e08a8a}.hnum b.flat{color:#7d8798}
.hnum i{font-style:normal;color:#5b6675;font-size:11px}
.hcount{color:#8b96ab;font-size:12.5px}
.htop{color:#7d8798;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:760px){.hrow{grid-template-columns:1fr 88px;gap:6px 10px}.hcount,.htop{grid-column:1/-1}}
.tag.ok{background:#0f1f1b;color:#5eead4;border-color:#1f4a3f}
.card,.cand{position:relative}
.hidebtn{position:absolute;top:10px;right:10px;z-index:3;border:1px solid #243040;background:#0d1219cc;color:#5b6675;font-size:11px;padding:3px 9px;border-radius:999px;cursor:pointer;font-family:inherit;opacity:.6;transition:all .18s;line-height:1.5}
.hidebtn:hover{color:#e08a8a;border-color:#4a2a2a;opacity:1;background:#1a1214}
.hidebtn.static{position:static;margin-left:auto;opacity:.45;flex:0 0 auto}
.railcard .rc-top{display:flex;align-items:center;gap:8px}
.cf-card .rc-top{display:flex;align-items:center;gap:8px}
.cf-card .rc-top .hidebtn.static{opacity:.8;color:#93a0b2;border-color:#33465c}
.hiddenbar{display:none;align-items:center;gap:12px;margin:-6px 0 18px;padding:9px 14px;border:1px dashed #2a3444;border-radius:10px;color:#7d8798;font-size:12.5px}
.hiddenbar b{color:#dfe7f3}
.hiddenbar button{border:1px solid #2a3444;background:#11161f;color:#8ee9d8;font-size:12px;padding:3px 10px;border-radius:999px;cursor:pointer;font-family:inherit}
.hiddenbar button:hover{border-color:#2a4a52}
.railcard.hidden-anim,.card.hidden-anim,.cand.hidden-anim{opacity:0;transform:scale(.97);transition:opacity .2s,transform .2s}
.sechd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:38px 0 14px}
.sechd h2{margin:0}
.sechd .hint{margin:0 0 14px}
.secwrap.hidden-anim{opacity:0;transform:translateY(-6px);transition:opacity .2s,transform .2s}
.sechidebtn{border:1px solid #2f4460;background:#16202e;color:#b9c6d8;font-size:12px;font-weight:600;padding:5px 13px;border-radius:999px;cursor:pointer;font-family:inherit;opacity:1;transition:all .18s;line-height:1.5;flex:0 0 auto;white-space:nowrap}
.sechidebtn:hover{color:#ff9494;border-color:#5c3030;background:#241417}
.railtabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.rtab{background:#11161f;border:1px solid #1d2534;color:#8b96ab;border-radius:999px;padding:7px 14px;font-size:13px;cursor:pointer;font-family:inherit}
.rtab:hover{color:#c7d2e4}
.rtab.active{background:#1b2a33;color:#5eead4;border-color:#2a4a52}
.railwrap{position:relative;margin:0 -6px}
.rail{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 6px 16px;scroll-behavior:smooth}
.rail::-webkit-scrollbar{height:8px}
.rail::-webkit-scrollbar-track{background:#0f1520;border-radius:4px}
.rail::-webkit-scrollbar-thumb{background:#243040;border-radius:4px}
.railcard{flex:0 0 300px;scroll-snap-align:start;background:linear-gradient(180deg,#141a24,#10151d);border:1px solid #1e2735;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;transition:border-color .2s}
.railcard:hover{border-color:#2a4a52}
.railcard h4{margin:0;font-size:15px;line-height:1.45}
.railcard h4 a{color:#dfe7f3;text-decoration:none}
.railcard h4 a:hover{color:#5eead4;text-decoration:underline}
.railcard p{margin:0;color:#8b96ab;font-size:12.5px;line-height:1.6}
.railcard .rc-acts{margin-top:auto;display:flex;gap:6px;flex-wrap:wrap}
.railcard .btn{padding:5px 9px;font-size:12px}
.railcard.hidden{display:none}
.arrow{position:absolute;top:calc(50% - 8px);transform:translateY(-50%);width:38px;height:38px;border-radius:50%;border:1px solid #2a3444;background:#0f1520cc;color:#8b96ab;font-size:22px;line-height:1;cursor:pointer;z-index:3;backdrop-filter:blur(4px)}
.arrow:hover{color:#5eead4;border-color:#2a4a52}
.arrow.l{left:-16px}.arrow.r{right:-16px}
/* 3D 轮播：中间一张，两边斜叠在后 */
.cf{position:relative;margin:6px 0 4px;padding:0 52px;overflow:hidden}
.cf-stage{position:relative;height:322px;perspective:1500px}
.cf-card{position:absolute;top:0;left:50%;width:440px;margin-left:-220px;height:302px;display:flex;flex-direction:column;gap:10px;padding:16px 20px;border-radius:16px;background:linear-gradient(180deg,#171f2b,#10151d);border:1px solid #22303f;box-shadow:0 22px 48px rgba(0,0,0,.5);transition:transform .55s cubic-bezier(.22,.61,.36,1),opacity .4s;will-change:transform,opacity;backface-visibility:hidden}
.cf-card h4{margin:0;font-size:16px;line-height:1.45}
.cf-card h4 a{color:#dfe7f3;text-decoration:none}
.cf-card h4 a:hover{color:#5eead4;text-decoration:underline}
.cf-card p{margin:0;color:#8b96ab;font-size:13px;line-height:1.65;flex:1;overflow:hidden}
.cf-card .rc-acts{margin-top:auto;display:flex;gap:6px;flex-wrap:wrap}
.cf-card .rc-acts .btn{padding:5px 10px;font-size:12px}
.cf-arrow{position:absolute;top:calc(50% - 12px);transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid #2a3444;background:#0f1520cc;color:#8b96ab;font-size:24px;line-height:1;cursor:pointer;z-index:50;backdrop-filter:blur(6px);transition:.2s}
.cf-arrow:hover{color:#5eead4;border-color:#2a4a52;background:#132029}
.cf-arrow.l{left:0}.cf-arrow.r{right:0}
.cf-count{text-align:center;color:#5b6675;font-size:12px;letter-spacing:.12em;margin-top:10px;font-family:ui-monospace,monospace}
.cf-count b{color:#5eead4}
.cf-card.cf-off{opacity:0!important;pointer-events:none!important}
@media(max-width:760px){h1{font-size:32px}.stats{grid-template-columns:1fr 1fr}.cards{grid-template-columns:1fr}.card.first{grid-column:auto}.src{grid-template-columns:1fr}.railcard{flex:0 0 84%}.arrow{display:none}.cf{padding:0}.cf-stage{height:300px}.cf-card{width:84vw;margin-left:-42vw;height:auto;min-height:270px}.cf-arrow{display:none}}
`;

const head = (title) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="egg•BAO · 今日捡鸡蛋了吗？每天一份免费 AI 额度日报">
<style>${CSS}</style></head><body><div class="wrap">`;

const cardHtml = (it, i) => {
  const q = quotaLabel(it);
  const pool = i >= 5 ? ' pool' : '';
  return `<div class="card${i === 0 ? ' first' : ''}${pool}" data-key="${esc(it.title)}" data-title="${esc(it.title)}" data-detail="${esc(trim(it.detail, 70))}" data-quota="${esc(q.big)}">
  <button class="hidebtn" title="隐藏 7 天">隐藏</button>
  <span class="rk">#${String(i + 1).padStart(2, '0')}</span>
  <div class="num"><b>${esc(q.big)}</b><span>${esc(q.sub)}</span></div>
  <h3>${it.deal ? `<a href="${esc(it.deal)}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</h3>
  <p>${esc(trim(it.detail, 120))}</p>
  <div class="meta"><span class="tag ${it.cls}">${esc(it.kindName)}</span>${(rankScore(it, 'changed').why || []).map(w => `<span class="why">${esc(w)}</span>`).join('')}</div>
  <div class="acts">${linkBtns(it)}</div>
</div>`;
};

// 跨浏览器隐藏清单（仓库内维护，不受 localStorage 限制）
let SERVER_HIDDEN = {};
try { SERVER_HIDDEN = (JSON.parse(fs.readFileSync(path.join(__dirname, 'hidden.json'), 'utf8')).items) || {}; } catch (e) {}

const page = [];
page.push(head(`egg•BAO · ${today}`));
page.push(`<div class="top"><div><h1>egg<span class="accent">•BAO</span></h1>
<p class="sub">今日捡鸡蛋了吗？</p></div><div class="date">${today} · 抓取 ${now} (UTC+8)</div></div>`);

const verdict = net > 0
  ? `今天免费额度<b>净流入 +${net}</b>：${nNew} 条新增、${nEnd} 条结束，另有 ${nChg} 条口径变动。`
  : net < 0
    ? `今天免费额度<b>净流出 ${net}</b>：${nNew} 条新增、${nEnd} 条结束，另有 ${nChg} 条口径变动。`
    : `今天免费额度<b>进出持平</b>：${nNew} 条新增、${nEnd} 条结束，另有 ${nChg} 条口径变动。`;
page.push(`<div class="verdict">${verdict}</div>`);

page.push(`<div class="stats">
<div class="stat"><div class="k">今日变动</div><div class="v">${nNew + nChg + nEnd}</div></div>
<div class="stat"><div class="k">新增</div><div class="v up">+${nNew}</div></div>
<div class="stat"><div class="k">结束</div><div class="v down">-${nEnd}</div></div>
<div class="stat"><div class="k">净流入</div><div class="v ${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : ''}${net}</div></div>
</div>`);

page.push(`<div class=\"hiddenbar\" id=\"hiddenbar\"><span>已隐藏 <b class=\"cnt\">0</b> 项（卡片/板块），7 天内不再出现</span><button id=\"restoreall\">全部恢复</button></div>`);

// 统一的大卡片轮播板块：标题 + 隐藏按钮 + 3D 轮播（中间一张大卡 + 左右箭头）
const cfCard = (inner, key, kind) => `<article class="cf-card"${key ? ` data-key="${esc(key)}"` : ''}${kind ? ` data-kind="${esc(kind)}"` : ''}>${inner}</article>`;
const carouselSection = (title, hint, items, renderInner, opts = {}) => {
  if (!items.length) return;
  const sec = title.replace(/[（）()]/g, '');
  page.push(`<div class="secwrap" data-seckey="${esc(sec)}"><div class="sechd"><h2>${title}（${items.length}）</h2><button class="sechidebtn" title="隐藏整个板块 7 天">✕ 隐藏板块</button></div>`);
  if (hint) page.push(`<p class="hint">${hint}</p>`);
  if (opts.tabs) page.push(opts.tabs);
  page.push(`<div class="cf"><button class="cf-arrow l" data-dir="-1" aria-label="上一张">‹</button><div class="cf-stage">`);
  items.forEach((it, i) => page.push(cfCard(renderInner(it, i), opts.keyOf ? opts.keyOf(it) : '', opts.kindOf ? opts.kindOf(it) : '')));
  page.push(`</div><button class="cf-arrow r" data-dir="1" aria-label="下一张">›</button><div class="cf-count"><b class="cfnow">01</b> / <span class="cftotal">${items.length}</span></div></div>`);
  page.push(`</div>`);
};

// TOP5 网格 + 10 张替补（隐藏后自动顶上）；没内容整节不显示
if (ranked.length) {
page.push('<h2>今日 TOP 5 · 按额度量级</h2><div class="cards">');
ranked.slice(0, 15).forEach((it, i) => page.push(cardHtml(it, i)));
page.push('</div>');
}

// ===== 博主情报（抖音每日巡检）—— 放前面，别让人滚半天 =====
let DY = null;
try { DY = JSON.parse(fs.readFileSync(path.join(ROOT, 'saibodan', 'state', `dy-${today}.json`), 'utf8')); } catch (e) {}
if (DY && Array.isArray(DY.items) && DY.items.length) {
  carouselSection('🐦 博主情报 · 抖音今日羊毛线索', '抖音上各博主 24 小时内发的免费额度/羊毛，按点赞排。点标题跳回抖音看原视频。', DY.items, it => {
    const one = (it.title || '').replace(/\s+/g, ' ').trim();
    return `<div class="rc-top"><span class="tag">抖音</span><button class="hidebtn static" title="隐藏这条 7 天">隐藏</button></div>
    <h4><a href="${esc(it.searchUrl)}" target="_blank" rel="noopener">${esc(one.slice(0, 64))}</a></h4>
    <p>@${esc(it.author)} · ${esc(it.postedAgo)} · 👍${it.likes}</p>
    <div class="rc-acts"><a class="btn" href="${esc(it.searchUrl)}" target="_blank" rel="noopener">去抖音看</a></div>`;
  }, { keyOf: it => it.title });
}

if (next) {
  const q = quotaLabel(next);
  page.push(`<div class="cand" id="candstrip" data-key="${esc(next.title)}"><button class="hidebtn" title="隐藏 7 天">隐藏</button><div><span class="tag">下一顺位</span> &nbsp;<b class="candtitle" style="color:#dfe7f3">${esc(next.title)}</b><br><span class="canddetail" style="color:#7d8798;font-size:12.5px">${esc(trim(next.detail, 70))}</span></div><div class="candquota" style="color:#5eead4;font-weight:700">${esc(q.big)}</div></div>`);
}

// 全部变动：横向滚动的卡片带 + 类型筛选
// 已结束（过期）的不进列表，只在统计里留个数字
const live = all.filter(x => x.kind !== 'ended');
const cnt = k => live.filter(x => x.kind === k).length;
if (live.length) {
  const tabs = `<div class="railtabs">
  <button class="rtab active" data-f="all">全部 ${live.length}</button>
  <button class="rtab" data-f="new">新增 ${cnt('new')}</button>
  <button class="rtab" data-f="changed">调整 ${cnt('changed')}</button>
</div>`;
  carouselSection('今日全部变动', '', live, it => `
  <div class="rc-top"><span class="tag ${it.cls}">${esc(it.kindName)}</span><button class="hidebtn static" title="隐藏 7 天">隐藏</button></div>
  <h4>${it.deal ? `<a href="${esc(it.deal)}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</h4>
  <p>${esc(trim(it.detail, 120))}</p>
  <div class="rc-acts">${linkBtns(it)}</div>`, { tabs, keyOf: it => it.title, kindOf: it => it.kind });
}

// ===== 🎁 主流模型 · 全部免费额度（不截断） =====
const seenFree = new Set();
const freeAll = [];
for (const it of s.freeApis || []) {
  const nm = it.name || it.title || '';
  if (!nm || /opencode/i.test(nm)) continue;
  const txt = `${nm} ${it.value || ''}`;
  if (/订阅/.test(txt) && !/免费/.test(txt)) continue;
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
  carouselSection(title, '', arr, it => {
    const models = modelsFor(it).join('、');
    const deal = it.deal || it.href || '';
    return `<div class="rc-top"><button class="hidebtn static" title="隐藏这条 7 天">隐藏</button></div>
    <h4><a href="${esc(deal)}" target="_blank" rel="noopener">${esc(it.name)}</a></h4>
    <p><span style="color:#5eead4;font-weight:700">${esc(it.value || '')}</span><br>可跑：${esc(models)}</p>
    <div class="rc-acts"><a class="btn" href="${esc(deal)}" target="_blank" rel="noopener">去领取</a></div>`;
  }, { keyOf: it => it.name });
};
if (freeAll.length) {
  page.push(`<p class="hint">赛博鸡蛋榜里能领到主流大模型（DeepSeek 4.1 / GLM 5.3 / Opus 5.5 / GPT 6 / Hy4）的免费入口，按大厂 / 中小厂分开。</p>`);
  dumpFree('🏢 大厂官方 · 主流模型免费额度', majorFree);
  dumpFree('🏪 中小厂福利 · 主流模型免费额度', minorFree);
}

// ===== 榜单外 · 常驻免费额度 =====
let EXTRAS = null;
try { EXTRAS = JSON.parse(fs.readFileSync(path.join(__dirname, 'extras.json'), 'utf8')); } catch (e) {}
const exItems = EXTRAS && EXTRAS.items ? filterList(EXTRAS.items) : [];
if (exItems.length) {
  carouselSection('榜单外 · 常驻免费额度', `赛博鸡蛋没覆盖到的官方源，长期有效那种。额度以官网为准，核验日期 ${esc(EXTRAS.checked || '')}。`, exItems, it => {
    return `<div class="rc-top"><button class="hidebtn static" title="隐藏这条 7 天">隐藏</button></div>
    <h4><a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(it.name)}</a></h4>
    <p><span style="color:#5eead4;font-weight:700">${esc(it.quota)}</span><br>${esc(it.note || '')}${it.needKey ? ' · 要注册' : ' · 免注册'}</p>
    <div class="rc-acts"><a class="btn" href="${esc(it.link)}" target="_blank" rel="noopener">去官网</a></div>`;
  }, { keyOf: it => it.name });
}

// ===== 官方源头直查（真实抓取，不经赛博鸡蛋） =====
let SRC = null;
try { SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources', 'state', `${today}.json`), 'utf8')); } catch (e) {}

const fmtCtx = n => n >= 1000000 ? (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'K' : String(n);

const keyedSrc = SRC ? filterList(SRC.keyed || []) : [];
if (keyedSrc.length) {
  carouselSection('官方入口 · 注册就送额度', '榜单里的额度都是从这些官方站领的。直接点进去注册，不用等我这边。', keyedSrc, s => {
    const st = s.status === 'ok' ? `<span class="tag ok">已连通</span>` : s.status === 'error' ? `<span class="tag">接口异常</span>` : `<span class="tag">可注册</span>`;
    return `<div class="rc-top">${st}<button class="hidebtn static" title="隐藏这条 7 天">隐藏</button></div>
    <h4>${esc(s.name)}</h4>
    <div class="rc-acts"><a class="btn" href="${esc(s.signup)}" target="_blank" rel="noopener">去注册</a></div>`;
  }, { keyOf: s => s.name });
}

// ===== AIHOT 补充信源 =====
let AIHOT = null;
try { AIHOT = JSON.parse(fs.readFileSync(path.join(__dirname, 'aihot', `${today}.json`), 'utf8')); } catch (e) {}
const aihotItems = AIHOT ? filterList(AIHOT) : [];
if (aihotItems.length) {
  carouselSection('AIHOT 补充 · 全网免费额度', '赛博鸡蛋没覆盖的平台（GetAI Perks / AI Hive 等），登录/认证即用、不充钱。', aihotItems, it => {
    const one = (it.title || '').replace(/\s+/g, ' ').trim();
    return `<div class="rc-top"><span class="tag">AIHOT</span><button class="hidebtn static" title="隐藏这条 7 天">隐藏</button></div>
    <h4><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(one.slice(0, 60))}</a></h4>
    <p>${esc(it.source)}</p>
    <div class="rc-acts"><a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">去领取</a></div>`;
  }, { keyOf: it => it.title });
}

page.push(`<h2>信息来源</h2><div class="src">
<div><h4>每天真实抓取</h4>
<a href="https://saibodan.com/" target="_blank">赛博鸡蛋（变动 + 免费榜）</a>
<span style="color:#5b6675">每条额度都回链到官方页面核验</span></div>
<div><h4>官方注册入口</h4>
<a href="https://open.bigmodel.cn/" target="_blank">智谱 BigModel</a>
<a href="https://cloud.siliconflow.cn/" target="_blank">硅基流动</a>
<a href="https://bailian.console.aliyun.com/" target="_blank">阿里百炼</a>
<a href="https://console.volcengine.com/ark" target="_blank">火山方舟</a>
<a href="https://console.bce.baidu.com/qianfan/" target="_blank">百度千帆</a>
<a href="https://console.groq.com/keys" target="_blank">Groq</a>
<a href="https://aistudio.google.com/apikey" target="_blank">Google AI Studio</a></div>
<div><h4>口径</h4>
<span>窗口：当日 00:00–19:00 (UTC+8)</span><br>
<span>排序：额度量级 &gt; 是否免费 &gt; 模型数量</span><br>
<span>排除：订阅制、纯付费、OpenCode 系列</span><br>
<span>只收主流大模型：DeepSeek 4.1 / GLM 5.3 / Opus 5.5 / GPT 6 / Hy4（混元 4）</span><br>
<span>零价判定：输入/输出价格都 = 0</span></div>
</div>`);

// ===== 底部：往期历史（看有没有错过） =====
let HIST = [];
try {
  HIST = fs.readdirSync(path.join(ROOT, 'data'))
    .filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort().reverse()
    .map(f => {
      const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
      const c = j.counts || {};
      return { date: f.slice(0, 10), n: c.new || 0, ch: c.changed || 0, e: c.ended || 0, net: c.net || 0, top: (j.top5 && j.top5[0] && j.top5[0].title) || '' };
    });
} catch (e) {}

if (HIST.length) {
  page.push(`<h2>往期 · 一共 ${HIST.length} 期</h2>`);
  page.push(`<p class="hint">点日期看那天的卡片。净流入的数字是「新增 − 结束」，正数说明那天有新的免费额度进来。</p>`);
  page.push(`<div class="hist">`);
  HIST.forEach(h => {
    const cls = h.net > 0 ? 'up' : h.net < 0 ? 'down' : 'flat';
    const isToday = h.date === today;
    page.push(`<a class="hrow${isToday ? ' now' : ''}" href="./${h.date}.html">
  <span class="hdate">${h.date}${isToday ? '<i>今天</i>' : ''}</span>
  <span class="hnum"><b class="${cls}">${h.net > 0 ? '+' : ''}${h.net}</b><i>净流入</i></span>
  <span class="hcount">新增 ${h.n} · 调整 ${h.ch} · 结束 ${h.e}</span>
  <span class="htop">${esc(trim(h.top, 34))}</span>
</a>`);
  });
  page.push(`</div>`);
}

// ===== 右下角信源角标 =====
const srcBits = [];
srcBits.push(`<span class="dot"></span><b>赛博鸡蛋</b>`);
if (typeof DY !== 'undefined' && DY && Array.isArray(DY.items) && DY.items.length) {
  srcBits.push(`<span class="dot"></span><b>抖音博主</b> <i>${DY.items.length}</i>`);
} else {
  srcBits.push(`<span class="dot off"></span><i>抖音博主</i>`);
}
if (typeof aihotItems !== 'undefined' && aihotItems && aihotItems.length) {
  srcBits.push(`<span class="dot"></span><b>AIHOT</b> <i>${aihotItems.length}</i>`);
} else {
  srcBits.push(`<span class="dot off"></span><i>AIHOT</i>`);
}
page.push(`<div class="srcbadge" title="本期实际用到的信源">信源 ${srcBits.join('<span style="color:#2b3444"> · </span>')}</div>`);

page.push(`<div class="foot">自动生成 · 数据源 <a href="https://saibodan.com/">赛博鸡蛋</a> · 每条均附官方链接 · <a href="./index.html">往期</a> · 仓库 <a href="https://github.com/John138168/egg-bao">egg-bao</a></div>`);
const SCRIPT = `<script>
// ---- 隐藏 7 天 ----
(function(){
  const KEY='eggbao:hidden:v1', TTL=7*24*3600*1000;
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){return{}}};
  const save=m=>{try{localStorage.setItem(KEY,JSON.stringify(m))}catch(e){}};
  // 仓库清单优先，本地记录叠加；本地可临时恢复（写入过期时间戳覆盖）
  const SERVER = ${JSON.stringify(SERVER_HIDDEN)};
  let H=Object.assign({}, SERVER, load());
  let dirty=false;
  Object.keys(H).forEach(k=>{ if(!(H[k]>Date.now())){ delete H[k]; dirty=true; } });
  if(dirty) save(H);

  // TOP5 网格：隐藏后由替补顶上，并重排编号
  const renumber=()=>{
    const grid=document.querySelector('.cards'); if(!grid) return;
    const cards=[...grid.querySelectorAll('.card')].filter(c=>!c.classList.contains('gone'));
    let shown=0;
    cards.forEach(c=>{
      if(shown<5){
        c.classList.remove('pool'); c.classList.toggle('first', shown===0);
        const rk=c.querySelector('.rk'); if(rk) rk.textContent='#'+String(shown+1).padStart(2,'0');
        shown++;
      } else c.classList.add('pool');
    });
    const cand=document.getElementById('candstrip');
    const np=cards.find(c=>c.classList.contains('pool'));
    if(cand){
      if(np){
        cand.classList.remove('gone');
        cand.dataset.key=np.dataset.key;
        const t=cand.querySelector('.candtitle'), d=cand.querySelector('.canddetail'), q=cand.querySelector('.candquota');
        if(t) t.textContent=np.dataset.title||'';
        if(d) d.textContent=np.dataset.detail||'';
        if(q) q.textContent=np.dataset.quota||'';
      } else cand.classList.add('gone');
    }
  };

  const apply=()=>{
    let n=0;
    document.querySelectorAll('[data-key]').forEach(el=>{
      const hid=H[el.dataset.key]&&H[el.dataset.key]>Date.now();
      el.classList.toggle('gone', !!hid);
      if(hid)n++;
    });
    // 板块级隐藏（sec: 前缀，和卡片 key 分开存）
    document.querySelectorAll('.secwrap[data-seckey]').forEach(el=>{
      const k='sec:'+el.dataset.seckey;
      const hid=H[k]&&H[k]>Date.now();
      el.classList.toggle('gone', !!hid);
      if(hid)n++;
    });
    const bar=document.getElementById('hiddenbar');
    if(bar){
      const uniq=new Set(); document.querySelectorAll('[data-key].gone').forEach(e=>uniq.add(e.dataset.key));
      document.querySelectorAll('.secwrap[data-seckey].gone').forEach(e=>uniq.add(e.dataset.seckey));
      bar.style.display=uniq.size?'flex':'none';
      const c=bar.querySelector('.cnt'); if(c)c.textContent=uniq.size;
    }
    renumber();
    window.dispatchEvent(new Event('eggbao:relayout'));
  };
  apply();

  document.querySelectorAll('.hidebtn').forEach(b=>{
    b.addEventListener('click',ev=>{
      ev.preventDefault(); ev.stopPropagation();
      const el=b.closest('[data-key]'); if(!el) return;
      H[el.dataset.key]=Date.now()+TTL; save(H);
      setTimeout(apply,60);
    });
  });
  document.querySelectorAll('.sechidebtn').forEach(b=>{
    b.addEventListener('click',ev=>{
      ev.preventDefault(); ev.stopPropagation();
      const el=b.closest('.secwrap'); if(!el) return;
      H['sec:'+el.dataset.seckey]=Date.now()+TTL; save(H);
      setTimeout(apply,60);
    });
  });
  const r=document.getElementById('restoreall');
  if(r) r.addEventListener('click',()=>{
    H={}; Object.keys(SERVER).forEach(k=>{ H[k]=Date.now()-1; }); // 本地覆盖仓库清单
    save(H); apply();
  });
})();

// ---- 3D 轮播（中间一张，两边斜叠）—— 支持页面上多个 .cf 板块 ----
(function(){
  const scopes=[];
  document.querySelectorAll('.cf').forEach(cf=>{
  const stage=cf.querySelector('.cf-stage'); if(!stage) return;
  const cards=[...stage.querySelectorAll('.cf-card')];
  const nowEl=cf.querySelector('.cfnow'), totEl=cf.querySelector('.cftotal');
  const tabs=[...(cf.closest('.secwrap')||cf.parentElement).querySelectorAll('.rtab')];
  let active=0, filter='all';

  const vis=()=>cards.filter(c=>!c.classList.contains('gone') && !c.classList.contains('cf-hide'));

  function layout(){
    const v=vis(), n=v.length;
    if(!n){ if(nowEl) nowEl.textContent='00'; if(totEl) totEl.textContent='0'; return; }
    active=Math.max(0,Math.min(active,n-1));
    // 位移按实际宽度算，窄屏自动收窄
    const W=stage.clientWidth||900;
    const cw=(v[0]&&v[0].offsetWidth)||440;
    const gap1=Math.min(cw*0.62, W*0.30);
    const gap2=Math.min(cw*0.98, W*0.42);
    cards.forEach(c=>{ if(!v.includes(c)){ c.classList.add('cf-off'); c.style.transform='translateX(0px) rotateY(0deg) scale(.8)'; c.style.zIndex=1; } });
    v.forEach((c,i)=>{
      const off=i-active, abs=Math.abs(off);
      c.classList.toggle('cf-off', abs>3);
      let x,ry,sc,op,z;
      const sg=off>0?1:-1;
      if(off===0){x=0;ry=0;sc=1;op=1;z=40;}
      else if(abs===1){x=sg*gap1;ry=-sg*24;sc=.87;op=.92;z=30;}
      else if(abs===2){x=sg*gap2;ry=-sg*32;sc=.77;op=.55;z=20;}
      else {x=sg*(W*0.55);ry=-sg*38;sc=.7;op=0;z=10;}
      c.style.transform='translateX('+x+'px) rotateY('+ry+'deg) scale('+sc+')';
      c.style.opacity=op;
      c.style.zIndex=z;
      c.style.pointerEvents=abs>2?'none':'auto';
    });
    if(nowEl) nowEl.textContent=String(active+1).padStart(2,'0');
    if(totEl) totEl.textContent=n;
  }

  const go=d=>{ const n=vis().length; if(!n) return; active=(active+d+n)%n; layout(); };
  cf.querySelectorAll('.cf-arrow').forEach(b=>b.addEventListener('click',e=>{ e.preventDefault(); go(Number(b.dataset.dir)); }));

  // 点侧边卡翻到那张
  cards.forEach(c=>c.addEventListener('click',e=>{
    if(e.target.closest('a,button')) return;
    const v=vis(), i=v.indexOf(c);
    if(i>=0 && i!==active){ active=i; layout(); }
  }));

  // 触摸滑动
  let sx=0;
  stage.addEventListener('touchstart',e=>{ sx=e.touches[0].clientX; },{passive:true});
  stage.addEventListener('touchend',e=>{
    const dx=e.changedTouches[0].clientX-sx;
    if(Math.abs(dx)>40) go(dx<0?1:-1);
  },{passive:true});

  // 筛选标签（只有「今日全部变动」有这个）
  tabs.forEach(t=>t.addEventListener('click',()=>{
    tabs.forEach(x=>x.classList.remove('active'));
    t.classList.add('active');
    filter=t.dataset.f;
    cards.forEach(c=>c.classList.toggle('cf-hide', filter!=='all' && c.dataset.kind!==filter));
    active=0; layout();
  }));

  cf._go=go;
  scopes.push(cf);
  window.addEventListener('eggbao:relayout',()=>{ active=Math.min(active, Math.max(0,vis().length-1)); layout(); });
  layout();
  });

  // 键盘：作用于鼠标所在（或视口中央）的那个轮播
  let cur=null;
  scopes.forEach(c=>{ c.addEventListener('mouseenter',()=>{cur=c;}); c.addEventListener('touchstart',()=>{cur=c;},{passive:true}); });
  document.addEventListener('keydown',e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight') return;
    let c=cur || scopes.find(s=>{ const r=s.getBoundingClientRect(); return r.top<innerHeight*0.6 && r.bottom>innerHeight*0.25; }) || scopes[0];
    if(c && c._go) c._go(e.key==='ArrowLeft'?-1:1);
  });
})();
</script>`;
page.push(SCRIPT);
page.push('</div></body></html>');

fs.writeFileSync(path.join(OUT, `${today}.html`), page.join('\n'));

// index.html：最新一期 + 往期
const files = fs.readdirSync(OUT).filter(f => /^\d{4}-\d{2}-\d{2}\.html$/.test(f)).sort().reverse();
const idx = [];
idx.push(head('egg•BAO · 今日捡鸡蛋了吗？'));
idx.push(`<div class="top"><div><h1>egg<span class="accent">•BAO</span></h1><p class="sub">今日捡鸡蛋了吗？</p></div><div class="date">最新 ${files[0] ? files[0].replace('.html', '') : today}</div></div>`);
idx.push(`<div class="verdict">每天扫一遍全网免费的 AI 额度：今天有什么新的、什么缩水了、什么悄悄没了。一个模型一条，每条都带官方链接。</div>`);
if (files.length) {
  idx.push(`<h2>最新一期</h2><div class="cand"><div><b style="color:#dfe7f3">${files[0].replace('.html', '')}</b><br><span style="color:#7d8798;font-size:12.5px">点右侧进入今日卡片</span></div><a class="btn" href="./${files[0]}">打开 →</a></div>`);
}
idx.push('<h2>往期</h2><div class="list">');
files.forEach(f => {
  idx.push(`<div class="row"><div class="t"><b><a href="./${f}" style="color:#dfe7f3;text-decoration:none">${f.replace('.html', '')}</a></b></div><div class="l"><a class="btn" href="./${f}">查看</a></div></div>`);
});
idx.push('</div>');
idx.push(`<div class="foot">自动生成 · 数据源 <a href="https://saibodan.com/">赛博鸡蛋</a> · 仓库 <a href="https://github.com/John138168/egg-bao">egg-bao</a></div>`);
idx.push('</div></body></html>');
fs.writeFileSync(path.join(OUT, 'index.html'), idx.join('\n'));

console.log(`docs/${today}.html · docs/index.html 已生成（${all.length} 条变动，TOP5 + 下一顺位）`);
