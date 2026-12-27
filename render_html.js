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

// ===== 比对隐藏：默认只渲染「今天新增/调整」的，历史老条目一律不出（--all 生成全量页） =====
const SHOW_ALL = process.argv.includes('--all');
const visibleKeys = new Set();
for (const k of ['new', 'changed']) {
  for (const it of (s.changes && s.changes[k]) || []) {
    visibleKeys.add(stableKey(it.deal || it.href, it.title || it.name));
  }
}
// 2026-12-10 改回：全部照常显示，只靠 SERVER_HIDDEN + 用户标题隐藏来藏
const isFresh = (href, title) => true;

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

// ===== 2026-12-26 改：今日 TOP 榜改读赛博鸡蛋「免费额度」页签 =====
// 数据源：https://jidan.si/c/credit（站内「最新」顺序，scrape.js 写入 s.credit）
// 不再用 saibodan.com 的「今日新增 / 调整」（那套每天几乎不变，已被否掉）。
const credit = Array.isArray(s.credit) ? s.credit : [];
const daysLeft = d => {
  if (!d) return null;
  const t = Date.parse(`${d}T23:59:59+08:00`);
  if (!isFinite(t)) return null;
  return Math.ceil((t - Date.now()) / 864e5);
};
const ranked = credit.slice(0, 30).map(it => ({
  title: it.title || '',
  detail: it.sum || '',
  deal: it.href || '',
  official: '',
  provider: it.provider || '',
  access: it.access || '',
  deadline: it.deadline || '',
  kind: 'new',
  kindName: it.provider || '免费额度',
  cls: kindMeta.new.cls,
  score: 0,
}));
const topFallback = !ranked.length;
const top5 = ranked.slice(0, 5);
const next = ranked[5];

const nNew = all.filter(x => x.kind === 'new').length;
const nChg = all.filter(x => x.kind === 'changed').length;
const nEnd = all.filter(x => x.kind === 'ended').length;
const net = nNew - nEnd;
// 「抓取」时间取当日数据文件的 generatedAt（真实抓取时刻），重渲染不会把它改成现在
const now = (() => {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', `${today}.json`), 'utf8'));
    if (j && j.generatedAt) return new Date(Date.parse(j.generatedAt) + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  } catch (e) {}
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
})();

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
body{margin:0;background:#f3ecdd;color:#3a2f1c;font:15px/1.65 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:48px 20px 80px}
.top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:6px}
h1{font-size:44px;line-height:1.05;margin:0;letter-spacing:-1px}
h1 .accent{background:linear-gradient(92deg,#b8860b,#d0a020);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:#7a6a4a;font-size:13px;letter-spacing:.14em;text-transform:uppercase;margin:10px 0 0}
.date{color:#7a6a4a;font-size:14px}
.verdict{margin:26px 0 22px;padding:16px 18px;border-left:3px solid #b8860b;background:#fffdf6;border-radius:0 10px 10px 0;color:#5a4a2e}
.verdict b{color:#b8860b}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 34px}
.stat{background:#fffdf6;border:1px solid #e8dcc0;border-radius:12px;padding:14px 16px}
.stat .k{font-size:11px;color:#7a6a4a;letter-spacing:.12em;text-transform:uppercase}
.stat .v{font-size:28px;font-weight:700;margin-top:4px;letter-spacing:-.5px}
.stat .v.up{color:#b8860b}.stat .v.down{color:#c0603a}
h2{font-size:15px;letter-spacing:.16em;text-transform:uppercase;color:#7a6a4a;margin:38px 0 14px;font-weight:600}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.card{background:linear-gradient(180deg,#fffdf6,#fdf9ef);border:1px solid #e6d9bd;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:10px;position:relative;overflow:hidden}
.card.first{grid-column:1/-1;border-color:#cdb890}
.card.pool{display:none}
[data-key].gone,.secwrap.gone{display:none!important}
.card .rk{position:absolute;top:14px;left:18px;font:600 11px/1 ui-monospace,monospace;color:#f3ecdd;background:#b8860b;padding:5px 8px;border-radius:6px;letter-spacing:.08em}
.card.first .rk{background:#d0a020}
.card h3{margin:0;font-size:17px;line-height:1.4;padding-left:56px;padding-right:110px}
.card h3 a{color:inherit;text-decoration:none}
.card h3 a:hover{color:#b8860b;text-decoration:underline}
.card .num{position:absolute;top:44px;right:18px;text-align:right}
.card .num b{display:block;font-size:26px;line-height:1;color:#b8860b;letter-spacing:-.5px}
.card .num span{font-size:10px;color:#8a7654;letter-spacing:.1em}
.card p{margin:0;color:#6b5b3e;font-size:13.5px}
.card .meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:11.5px;color:#8a7654}
.why{color:#8a7654;font-size:11.5px}
.tag{padding:2px 7px;border-radius:5px;border:1px solid #ddceb0;color:#8a7654}
.tag.k-new{color:#b8860b;border-color:#d9c08a}
.tag.k-chg{color:#c9971f;border-color:#d4b06a}
.tag.k-end{color:#c0603a;border-color:#d9a08a}
.card .acts{margin-top:auto;display:flex;gap:8px;flex-wrap:wrap}
.btn{font-size:12.5px;padding:6px 11px;border-radius:8px;background:#f4e8d2;color:#a8801f;text-decoration:none;border:1px solid #d2b878}
.btn.ghost{background:transparent;color:#8a7654;border-color:#ddceb0}
.btn:hover{filter:brightness(1.25)}
.cand{background:#fdf9ef;border:1px dashed #ddceb0;border-radius:12px;padding:13px 76px 13px 16px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;font-size:13.5px;color:#6b5b3e}
.list{display:flex;flex-direction:column;gap:0}
.row{display:flex;gap:12px;align-items:baseline;padding:11px 4px;border-bottom:1px solid #e6d9bd}
.row .t{flex:1;min-width:0}
.row .t b{font-weight:600;color:#3a2f1c}
.row .t i{display:block;font-style:normal;color:#7a6a4a;font-size:12.5px;margin-top:2px}
.row .l{white-space:nowrap}
.src{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.src div{background:#fffdf6;border:1px solid #e8dcc0;border-radius:12px;padding:14px 16px;font-size:13px;color:#6b5b3e}
.src h4{margin:0 0 8px;font-size:13px;color:#3a2f1c}
.src a{color:#a8801f;text-decoration:none;display:block;line-height:1.9}
/* 羊毛入口卡片 */
.entry{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.entry .ecard{background:linear-gradient(180deg,#fffdf6,#fdf9ef);border:1px solid #e8dcc0;border-radius:14px;padding:14px 16px;font-size:13px;color:#6b5b3e;display:flex;flex-direction:column;gap:8px}
.entry .ecard h4{margin:0;font-size:14px;color:#3a2f1c}
.entry .ecard .etag{display:inline-block;font:600 10.5px/1 ui-monospace,monospace;color:#f3ecdd;background:#b8860b;padding:4px 7px;border-radius:6px;letter-spacing:.06em;align-self:flex-start}
.entry .ecard p{margin:0;color:#7a6a4a;font-size:12.5px;line-height:1.6}
.entry .ecard .acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:auto}
.entry .ecard .btn{padding:5px 10px;font-size:12px}
.entry .wb-list{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:180px;overflow-y:auto}
.entry .wb-list li{font-size:12px;line-height:1.5;display:flex;justify-content:space-between;gap:8px;align-items:center}
.entry .wb-list .dl{font-style:normal;font-size:11px;color:#b8860b;white-space:nowrap}
.entry .wb-list a{color:#2f6fb0;text-decoration:none;border-bottom:1px dotted #9fc3e0}
.entry .wb-list a:hover{color:#b8860b;border-bottom-color:#b8860b}
.entry .wbtabs{display:flex;gap:6px;margin:4px 0 0}
.entry .wbtab{background:#fffdf6;border:1px solid #e8dcc0;color:#7a6a4a;border-radius:999px;padding:3px 11px;font-size:12px;cursor:pointer;font-family:inherit;transition:.15s}
.entry .wbtab i{font-style:normal;color:#a8801f;margin-left:3px}
.entry .wbtab:hover{border-color:#d2b878;color:#b8860b}
.entry .wbtab.active{border-color:#c9a24b;color:#b8860b;font-weight:700;background:#fff7e2}
.entry .wb-list.wbpanel{display:none}
.entry .wb-list.wbpanel.active{display:flex}
.entry .muted{color:#a99a7d;font-size:12px}
@media(max-width:760px){.entry{grid-template-columns:1fr}}
.foot{margin-top:44px;color:#9c8a66;font-size:12.5px;border-top:1px solid #e6d9bd;padding-top:16px}
.foot a{color:#7a6a4a}
.srcbadge{position:fixed;right:14px;bottom:14px;z-index:60;background:rgba(250,244,230,.96);border:1px solid #e8dcc0;border-radius:999px;padding:7px 13px;font-size:12px;color:#7a6a4a;box-shadow:0 6px 20px rgba(120,90,40,.16);backdrop-filter:blur(6px);font-family:inherit}
.srcbadge b{color:#3a2f1c;font-weight:600}
.srcbadge i{font-style:normal;color:#9c8a66}
.srcbadge .dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#6a9a3a;margin-right:5px;vertical-align:middle}
.srcbadge .dot.off{background:#cbb98f}
@media(max-width:640px){.srcbadge{right:8px;bottom:8px;font-size:11px;padding:6px 9px}}
.hint{color:#7a6a4a;font-size:13px;margin:-6px 0 14px;line-height:1.7}
.srcchips{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.schip{padding:6px 12px;border-radius:999px;font-size:12.5px;border:1px solid #e6d9bd;background:#fffdf6;color:#7a6a4a}
.schip.ok{border-color:#d9c08a;background:#f8f0dc;color:#b8860b}
.schip.miss{border-color:#d4b06a;background:#f8efdd;color:#a8801f}
.keygrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin:0 0 8px}
.keyitem{display:flex;flex-direction:column;gap:4px;padding:11px 14px;border:1px solid #e6d9bd;border-radius:12px;background:#fdf9ef;text-decoration:none;transition:border-color .2s}
.keyitem:hover{border-color:#c9a24b}
.keyitem b{color:#3a2f1c;font-size:13.5px;font-weight:600}
.keyitem i{color:#7a6a4a;font-size:12px;font-style:normal}
.keyitem i.ok{color:#b8860b}
.keyitem i.err{color:#b85a3a}
.keyitem i.quota{color:#a8801f;font-size:12.5px;font-weight:600}
/* 榜单外：左右滑动 */
.exwrap{position:relative;margin:0 -6px}
.exarrows{position:absolute;top:-42px;right:4px;display:flex;gap:6px;z-index:3}
.exarr{width:30px;height:30px;border-radius:50%;border:1px solid #ddceb0;background:#fffdf6;color:#7a6a4a;font-size:18px;line-height:1;cursor:pointer}
.exarr:hover{color:#b8860b;border-color:#c9a24b;background:#f6ecd6}
.exrail{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scroll-snap-type:x mandatory;padding:2px 6px 14px}
.railitem{flex:0 0 auto;width:252px;scroll-snap-align:start}
.railitem b{display:block;line-height:1.45}
@media(max-width:640px){.railitem{width:76vw}}
.exrail::-webkit-scrollbar{height:8px}
.exrail::-webkit-scrollbar-track{background:#efe4cf;border-radius:4px}
.exrail::-webkit-scrollbar-thumb{background:#d8c6a4;border-radius:4px}
.exrail .keyitem{flex:0 0 264px;scroll-snap-align:start;min-height:118px}
/* 底部往期历史 */
.hist{display:flex;flex-direction:column;gap:8px;margin:6px 0 4px}
.hrow{display:grid;grid-template-columns:118px 96px 1fr 1.2fr;gap:12px;align-items:center;padding:11px 14px;border:1px solid #e6d9bd;border-radius:12px;background:#fdf9ef;text-decoration:none;transition:border-color .2s,background .2s}
.hrow:hover{border-color:#c9a24b;background:#faf4e6}
.hrow.now{border-color:#c9a24b;background:#f8f0dc}
.hdate{color:#3a2f1c;font-size:13.5px;font-family:ui-monospace,monospace}
.hdate i{font-style:normal;color:#b8860b;font-size:11px;margin-left:6px}
.hnum{display:flex;align-items:baseline;gap:6px}
.hnum b{font-size:16px;font-family:ui-monospace,monospace}
.hnum b.up{color:#b8860b}.hnum b.down{color:#b85a3a}.hnum b.flat{color:#7a6a4a}
.hnum i{font-style:normal;color:#9c8a66;font-size:11px}
.hcount{color:#7a6a4a;font-size:12.5px}
.htop{color:#7a6a4a;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:760px){.hrow{grid-template-columns:1fr 88px;gap:6px 10px}.hcount,.htop{grid-column:1/-1}}
.tag.ok{background:#f8f0dc;color:#b8860b;border-color:#d9c08a}
.card,.cand{position:relative}
.hidebtn{position:absolute;top:10px;right:10px;z-index:3;border:1px solid #d8c6a4;background:#efe4cfcc;color:#9c8a66;font-size:11px;padding:3px 9px;border-radius:999px;cursor:pointer;font-family:inherit;opacity:.6;transition:all .18s;line-height:1.5}
.hidebtn:hover{color:#b85a3a;border-color:#d9a08a;opacity:1;background:#f7e6dc}
.hidebtn.static{position:static;margin-left:auto;opacity:.45;flex:0 0 auto}
.railcard .rc-top{display:flex;align-items:center;gap:8px}
.cf-card .rc-top{display:flex;align-items:center;gap:8px}
.cf-card .rc-top .hidebtn.static{opacity:.8;color:#7a6a4a;border-color:#c9b48c}
.hiddenbar{display:none;align-items:center;gap:12px;margin:-6px 0 18px;padding:9px 14px;border:1px dashed #ddceb0;border-radius:10px;color:#7a6a4a;font-size:12.5px}
.kbflash{position:fixed;left:50%;bottom:30px;transform:translateX(-50%) translateY(12px);background:#3a2f1c;color:#fff8e8;font-size:13px;line-height:1.4;padding:9px 16px;border-radius:999px;opacity:0;pointer-events:none;transition:opacity .22s,transform .22s;z-index:99;box-shadow:0 10px 28px rgba(58,47,28,.22);max-width:88vw;text-align:center}
.kbflash.on{opacity:1;transform:translateX(-50%) translateY(0)}
.hiddenbar b{color:#3a2f1c}
.hiddenbar button{border:1px solid #ddceb0;background:#fffdf6;color:#a8801f;font-size:12px;padding:3px 10px;border-radius:999px;cursor:pointer;font-family:inherit}
.hiddenbar button:hover{border-color:#c9a24b}
.railcard.hidden-anim,.card.hidden-anim,.cand.hidden-anim{opacity:0;transform:scale(.97);transition:opacity .2s,transform .2s}
.sechd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:38px 0 14px}
.sechd h2{margin:0}
.sechd .hint{margin:0 0 14px}
.secwrap.hidden-anim{opacity:0;transform:translateY(-6px);transition:opacity .2s,transform .2s}
.sechidebtn{border:1px solid #c9a24b;background:#f0e6d2;color:#5a4a2e;font-size:12px;font-weight:600;padding:5px 13px;border-radius:999px;cursor:pointer;font-family:inherit;opacity:1;transition:all .18s;line-height:1.5;flex:0 0 auto;white-space:nowrap}
.sechidebtn:hover{color:#c0603a;border-color:#c46a4a;background:#f0d8cc}
.railtabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.rtab{background:#fffdf6;border:1px solid #e8dcc0;color:#7a6a4a;border-radius:999px;padding:7px 14px;font-size:13px;cursor:pointer;font-family:inherit}
.rtab:hover{color:#5a4a2e}
.rtab.active{background:#f4e8d2;color:#b8860b;border-color:#c9a24b}
.railwrap{position:relative;margin:0 -6px}
.rail{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 6px 16px;scroll-behavior:smooth}
.rail::-webkit-scrollbar{height:8px}
.rail::-webkit-scrollbar-track{background:#efe4cf;border-radius:4px}
.rail::-webkit-scrollbar-thumb{background:#d8c6a4;border-radius:4px}
.railcard{flex:0 0 300px;scroll-snap-align:start;background:linear-gradient(180deg,#fffdf6,#fdf9ef);border:1px solid #e6d9bd;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;transition:border-color .2s}
.railcard:hover{border-color:#c9a24b}
.railcard h4{margin:0;font-size:15px;line-height:1.45}
.railcard h4 a{color:#3a2f1c;text-decoration:none}
.railcard h4 a:hover{color:#b8860b;text-decoration:underline}
.railcard p{margin:0;color:#7a6a4a;font-size:12.5px;line-height:1.6}
.railcard .rc-acts{margin-top:auto;display:flex;gap:6px;flex-wrap:wrap}
.railcard .btn{padding:5px 9px;font-size:12px}
.railcard.hidden{display:none}
.arrow{position:absolute;top:calc(50% - 8px);transform:translateY(-50%);width:38px;height:38px;border-radius:50%;border:1px solid #ddceb0;background:#efe4cfcc;color:#7a6a4a;font-size:22px;line-height:1;cursor:pointer;z-index:3;backdrop-filter:blur(4px)}
.arrow:hover{color:#b8860b;border-color:#c9a24b}
.arrow.l{left:-16px}.arrow.r{right:-16px}
/* 3D 轮播：中间一张，两边斜叠在后 */
.cf{position:relative;margin:6px 0 4px;padding:0 52px;overflow:hidden}
.cf-stage{position:relative;height:322px;perspective:1500px}
.cf-card{position:absolute;top:0;left:50%;width:440px;margin-left:-220px;height:302px;display:flex;flex-direction:column;gap:10px;padding:16px 20px;border-radius:16px;background:linear-gradient(180deg,#fdf9ef,#fdf9ef);border:1px solid #ddceb0;box-shadow:0 22px 48px rgba(120,90,40,.16);transition:transform .55s cubic-bezier(.22,.61,.36,1),opacity .4s;will-change:transform,opacity;backface-visibility:hidden}
.cf-card h4{margin:0;font-size:16px;line-height:1.45}
.cf-card h4 a{color:#3a2f1c;text-decoration:none}
.cf-card h4 a:hover{color:#b8860b;text-decoration:underline}
.cf-card p{margin:0;color:#7a6a4a;font-size:13px;line-height:1.65;flex:1;overflow:hidden}
.cf-card .rc-acts{margin-top:auto;display:flex;gap:6px;flex-wrap:wrap}
.cf-card .rc-acts .btn{padding:5px 10px;font-size:12px}
.cf-arrow{position:absolute;top:calc(50% - 12px);transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid #ddceb0;background:#efe4cfcc;color:#7a6a4a;font-size:24px;line-height:1;cursor:pointer;z-index:50;backdrop-filter:blur(6px);transition:.2s}
.cf-arrow:hover{color:#b8860b;border-color:#c9a24b;background:#f6ecd6}
.cf-arrow.l{left:0}.cf-arrow.r{right:0}
.cf-count{text-align:center;color:#9c8a66;font-size:12px;letter-spacing:.12em;margin-top:10px;font-family:ui-monospace,monospace}
.cf-count b{color:#b8860b}
.cf-card.cf-off{opacity:0!important;pointer-events:none!important}
@media(max-width:760px){h1{font-size:32px}.stats{grid-template-columns:1fr 1fr}.cards{grid-template-columns:1fr}.card.first{grid-column:auto}.src{grid-template-columns:1fr}.railcard{flex:0 0 84%}.arrow{display:none}.cf{padding:0}.cf-stage{height:300px}.cf-card{width:84vw;margin-left:-42vw;height:auto;min-height:270px}.cf-arrow{display:none}}
/* ---- 万花筒主容器：6 个榜切换 + 竖向明细（全部为新增规则，不改上面任何旧规则/颜色） ---- */
.kb{max-width:820px;margin:28px auto;position:relative;padding:0 56px}
.kbtabs{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-bottom:18px}
.kbtab{background:#fffdf6;border:1px solid #e8dcc0;color:#7a6a4a;border-radius:999px;padding:8px 16px;font-size:13px;cursor:pointer;font-family:inherit;transition:.18s}
.kbtab i{font-style:normal;color:#a8801f;margin-left:4px}
.kbtab:hover{border-color:#d2b878;color:#b8860b}
.kbtab.active{background:#fffdf6;border-color:#c9a24b;color:#b8860b;font-weight:700;box-shadow:0 4px 14px rgba(120,90,40,.14)}
.kbnav{position:relative}
.kbcard{background:linear-gradient(180deg,#fffdf6,#fdf9ef);border:1px solid #e8dcc0;border-radius:20px;padding:24px 28px;box-shadow:0 18px 44px rgba(120,90,40,.14);min-height:560px;display:flex;flex-direction:column}
.kbhd{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 0 2px}
.kbhd h2{font-size:19px;letter-spacing:.02em;color:#b8860b;margin:0;font-weight:700;text-transform:none}
.kbhd .kbcnt{font-size:12.5px;color:#9c8a66}
.kbhint{color:#8a7654;font-size:12.5px;margin:0 0 10px;line-height:1.6}
.kbpanel{display:none}.kbpanel.active{display:block}
.kblist{display:flex;flex-direction:column;margin-top:10px;overflow-y:auto;max-height:560px}
.krow{display:flex;gap:14px;align-items:flex-start;padding:14px 6px;border-bottom:1px solid #efe4cf;position:relative}
.krow:hover{background:#faf4e6;border-radius:10px}
.knum{flex:0 0 auto;width:26px;height:26px;border-radius:8px;background:#b8860b;color:#fffdf6;font:700 11px/26px ui-monospace,monospace;text-align:center;letter-spacing:.04em}
.kbody{flex:1;min-width:0}
.ktitle{font-size:15px;font-weight:600;line-height:1.45}
.ktitle a{color:#3a2f1c;text-decoration:none}
.ktitle a:hover{color:#b8860b;text-decoration:underline}
.kmeta{font-size:12.5px;color:#7a6a4a;margin-top:3px;line-height:1.6}
.kside{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:6px;padding-right:44px}
.kquota{color:#b8860b;font-weight:700;font-size:13px}
.kbtn{font-size:12px;padding:4px 11px;border-radius:8px;border:1px solid #d2b878;color:#a8801f;text-decoration:none;white-space:nowrap}
.kbtn:hover{background:#faf4e6;border-color:#c9a24b}
.krowhide{position:absolute;top:12px;right:6px;border:1px solid #efe4cf;background:#fffdf6;color:#9c8a66;font-size:11px;padding:2px 8px;border-radius:999px;cursor:pointer;font-family:inherit;opacity:.55;transition:.18s}
.krowhide:hover{color:#c0603a;border-color:#d9a08a;opacity:1}
.kbarrow{position:absolute;top:calc(50% - 22px);transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid #ddceb0;background:#fffdf6;color:#a8801f;font-size:24px;line-height:1;cursor:pointer;z-index:5;box-shadow:0 6px 18px rgba(120,90,40,.12)}
.kbarrow:hover{border-color:#c9a24b;color:#b8860b}
.kbarrow.l{left:0}.kbarrow.r{right:0}
/* 箭头移进 .kb 的 56px 侧沟里，否则会盖住没有序号的行标题 */
.kb .kbarrow.l{left:-50px}
.kb .kbarrow.r{right:-50px}
.kbcounter{text-align:center;color:#9c8a66;font-size:12px;letter-spacing:.1em;margin-top:12px;font-family:ui-monospace,monospace}
.kbcounter b{color:#b8860b}
/* 追加补充：榜签名 / 长额度不挤爆整行 / 整行可点 */
.ktag{display:inline-block;font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid #d9c08a;background:#f8f0dc;color:#b8860b;margin-bottom:6px;letter-spacing:.04em}
.kb .kside{max-width:190px}
/* 大小厂榜的 value 是一整句说明，金色列给宽一点，免得被切成四五截 */
.kb .kbpanel[data-board="bigsmall"] .kside{max-width:280px}
.kb .kquota{word-break:break-word;text-align:right}
.kb .krow{cursor:pointer}
@media(max-width:760px){.kb{padding:0 8px}.kbarrow{display:none}.kbcard{padding:18px 16px;min-height:auto}.krowhide{display:none}.kblist{max-height:none}.kbtabs{gap:6px}.kbtab{padding:6px 11px;font-size:12px}}
@media(max-width:760px){.kb .kside{max-width:116px;padding-right:0}.kb .kbtn{font-size:11px;padding:3px 9px}}
/* ==== coverflow 覆写（追加，后置覆盖 .kb 容器布局；颜色沿用暖米金，不改任何 color 值） ==== */
.kb{width:100vw;position:relative;left:50%;margin-left:-50vw;padding:0;max-width:none}
body{overflow-x:hidden}
.kbtabs{margin-bottom:14px}
.kb-stage{position:relative;height:642px;overflow:hidden;perspective:1900px}
.kb-stage-inner{position:absolute;inset:0;perspective:1500px;transform-style:preserve-3d}
.kbcard{position:absolute;top:20px;left:50%;width:480px;height:600px;margin-left:-240px;min-height:0;padding:22px 24px;background:linear-gradient(180deg,#fffdf6,#fdf9ef);border:1px solid #e8dcc0;border-radius:20px;box-shadow:0 26px 60px rgba(120,90,40,.20);display:flex;flex-direction:column;transform-origin:center center;transition:transform .5s cubic-bezier(.22,.61,.36,1),opacity .45s;will-change:transform,opacity;backface-visibility:hidden}
.kbcard .kbhd{margin:0 0 2px}
.kbcard .kblist{flex:1;min-height:0;overflow-y:auto;margin-top:10px;max-height:none}
.kb-stage .kbarrow{position:absolute;top:calc(50% - 22px);transform:translateY(-50%);width:46px;height:46px;border-radius:50%;border:1px solid #ddceb0;background:#fffdf6;color:#a8801f;font-size:24px;line-height:1;cursor:pointer;z-index:80;box-shadow:0 8px 22px rgba(120,90,40,.16);transition:.18s}
.kb-stage .kbarrow:hover{border-color:#c9a24b;color:#b8860b;background:#ffffff}
.kb-stage .kbarrow.l{left:10px}.kb-stage .kbarrow.r{right:10px}
@media(max-width:760px){
  .kb{max-width:100%;padding:0 10px}
  .kb-stage{height:auto;overflow:visible;perspective:none}
  .kb-stage-inner{position:static}
  .kbcard{position:static;width:auto;height:auto;margin:0;min-height:0;transform:none!important;opacity:1!important;display:none;box-shadow:0 10px 26px rgba(120,90,40,.12)}
  .kbcard.kb-active{display:flex}
  .kb-stage .kbarrow{display:none}
}
/* ==== 每榜主题色（不同榜不同配色，整页背景随之渐变）==== */
.kbcard[data-board="top"]{--cardTop:#fdf8e6;--cardBot:#f9efce;--bd:#ecdcae;--acc:#b8860b;--bd2:#e3cd8a;--tagbg:#faf1d4;--rowhover:#faf3df;--rowbd:#f0e6cc;--ink:#3a2f1c;--meta:#8a7654;--knf:#fffdf6;--pagebg:#f7f0d8}
.kbcard[data-board="dy"]{--cardTop:#f1f8f0;--cardBot:#e4f0e2;--bd:#cfe3cf;--acc:#4f8a5b;--bd2:#b9d8bb;--tagbg:#eef7ee;--rowhover:#eef6ed;--rowbd:#dcebdb;--ink:#24402a;--meta:#5e7e64;--knf:#f7fcf6;--pagebg:#e7f2e6}
.kbcard[data-board="bigsmall"]{--cardTop:#f5f0fa;--cardBot:#ece4f5;--bd:#d8cbe8;--acc:#7a5ba8;--bd2:#c9b6e0;--tagbg:#f1eaf8;--rowhover:#f2ecf9;--rowbd:#e4d9f0;--ink:#33264a;--meta:#6f5c86;--knf:#faf7fd;--pagebg:#ece6f4}
.kbcard{background:linear-gradient(180deg,var(--cardTop,#fffdf6),var(--cardBot,#fdf9ef));border-color:var(--bd,#e8dcc0)}
.kbcard .kbhd h2{color:var(--acc,#b8860b)}
.kbcard .knum{background:var(--acc,#b8860b);color:var(--knf,#fffdf6)}
.kbcard .kquota{color:var(--acc,#b8860b)}
.kbcard .kbtn{border-color:var(--bd2,#d2b878);color:var(--acc,#a8801f)}
.kbcard .kbtn:hover{background:var(--rowhover,#faf4e6);border-color:var(--acc,#c9a24b)}
.kbcard .ktag{border-color:var(--bd2,#d9c08a);background:var(--tagbg,#f8f0dc);color:var(--acc,#b8860b)}
.kbcard .krow{border-bottom-color:var(--rowbd,#efe4cf)}
.kbcard .krow:hover{background:var(--rowhover,#faf4e6)}
.kbcard .ktitle a{color:var(--ink,#3a2f1c)}
.kbcard .ktitle a:hover{color:var(--acc,#b8860b)}
.kbcard .kmeta{color:var(--meta,#7a6a4a)}
.kbcard .kbcnt{color:var(--meta,#9c8a66)}
.kbcard .kbhint{color:var(--meta,#8a7654)}
.kbcard .krowhide{border-color:var(--bd,#efe4cf);background:var(--cardTop,#fffdf6);color:var(--meta,#9c8a66)}
.kbcard .krowhide:hover{color:#c0603a;border-color:#d9a08a;opacity:1}
body{transition:background .7s ease}
/* 紧凑行 + 左侧彩色标题带 + 右侧小箭头（对齐参考 赛博鸡蛋） */
.kbcard .kbhd{border-left:4px solid var(--acc,#b8860b);background:linear-gradient(90deg,rgba(120,90,40,.07),transparent);padding:7px 10px;border-radius:6px;margin:-6px -6px 10px}
.kbcard .kbhd h2{font-size:20px}
.kbcard .krow{padding:11px 4px;align-items:center;cursor:pointer}
.kbcard .kside{flex-direction:row;align-items:center;gap:10px;padding-right:34px}
.kgo{color:var(--acc,#b8860b);font-size:18px;line-height:1;opacity:.85}
`;

const head = (title) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="egg•BAO · 今日捡鸡蛋了吗？每天一份免费 AI 额度日报">
<style>${CSS}</style></head><body><div class="wrap">`;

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

page.push(`<div class=\"hiddenbar\" id=\"hiddenbar\"><span>全部条目照常显示 · 本机已隐藏 <b class=\"cnt\">0</b> 项</span><button type=\"button\" id=\"restoreall\" title=\"清空本机隐藏记录，恢复全部条目\">恢复隐藏</button>${SHOW_ALL ? `<a href=\"./${today}.html\" style=\"border:1px solid #ddceb0;background:#fffdf6;color:#a8801f;font-size:12px;padding:3px 10px;border-radius:999px;text-decoration:none\">返回今日</a>` : `<a href=\"./${today}-all.html\" style=\"border:1px solid #ddceb0;background:#fffdf6;color:#a8801f;font-size:12px;padding:3px 10px;border-radius:999px;text-decoration:none\">看全部</a>`}</div>`);
page.push(`<div class="kbflash" id="kbflash" role="status" aria-live="polite"></div>`);

// 万花筒主容器：一个容器装 6 个榜（数据在下面统一装配，不再一屏堆多个横向轮播）

// ===== 博主情报（抖音每日巡检）—— 进「抖音羊毛榜」 =====
let DY = null;
try { DY = JSON.parse(fs.readFileSync(path.join(ROOT, 'saibodan', 'state', `dy-${today}.json`), 'utf8')); } catch (e) {}

// ===== 🎁 主流模型 · 全部免费额度（不截断，按大厂 / 中小厂分两个榜） =====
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
  if (!isFresh(it.deal || it.href, nm)) continue; // 老条目默认不出
  seenFree.add(k);
  freeAll.push(it);
}
const majorFree = freeAll.filter(it => isMajor(it));
const minorFree = freeAll.filter(it => !isMajor(it));
// 2026-12-19：大厂 + 小厂合并成一个「大小厂福利榜」（删掉海外榜，只留 3 个榜）。
// 今天有额度变动的（up / down / new）排最前面，其余保持原顺序。
const CHG_LABEL = { new: '新增', up: '上调', down: '下调' };
const bsAll = [...majorFree.map(it => ({ ...it, _size: '大厂' })), ...minorFree.map(it => ({ ...it, _size: '小厂' }))];
bsAll.sort((a, b) => {
  const ma = a.change && a.change !== 'flat' ? 0 : 1;
  const mb = b.change && b.change !== 'flat' ? 0 : 1;
  return ma - mb;
});

// ===== 榜单外（海外）· 常驻免费额度 —— 用原始数组，不过 keepItem/filterList 闸门 =====
let EXTRAS = null;
try { EXTRAS = JSON.parse(fs.readFileSync(path.join(__dirname, 'extras.json'), 'utf8')); } catch (e) {}
// 海外榜是常驻清单（非新闻），不参与「只显示今天新增」过滤，整块常显
const exItems = EXTRAS && Array.isArray(EXTRAS.items) ? EXTRAS.items : [];

// ===== AIHOT 补充信源 =====
let AIHOT = null;
try { AIHOT = JSON.parse(fs.readFileSync(path.join(__dirname, 'aihot', `${today}.json`), 'utf8')); } catch (e) {}
const aihotItems = (AIHOT ? filterList(AIHOT) : []).filter(it => isFresh(it.url, it.title));

// ===== 万花筒主容器：6 个榜（今日TOP / 抖音羊毛 / 大厂 / 小厂 / 海外 / AIHOT） =====
// 每行：序号或标签 + 可点标题 + 描述 + 右侧金色额度/标签 + 一个去处按钮 + 隐藏 7 天
// 隐藏用的稳定 key：优先用链接里的固定 ID（deal slug / 视频 id / 域名路径），标题怎么改都不变
function stableKey(href, title){
  try{
    const u = new URL(String(href||''));
    let m = u.pathname.match(/\/deals?\/([^\/?#]+)/i); if(m) return 'd:'+m[1].toLowerCase();
    m = u.pathname.match(/\/video\/(\d+)/); if(m) return 'v:'+m[1];
    if(u.host) return 'u:'+u.host.toLowerCase()+(u.pathname||'').toLowerCase().replace(/\/$/,'');
  }catch(e){}
  return 't:'+String(title||'').replace(/\s+/g,'').replace(/[（(][^）)]*[)）]/g,'').slice(0,50);
}
// data-norm：服务端预先算好的归一化 key，客户端直接用，省得前端重写一遍规则
// data-vendor="1"：厂商 / 平台入口行（如 console.groq.com、zed.dev/pricing），只做标记，隐藏同样生效
// ===== data-norm：归一化后的隐藏 key —— 解决「抖音/长链接 key 一变就失配」 =====
// 存在的问题：stableKey 对抖音生成 'u:www.douyin.com/search/<作者> <标题>'，
// 作者改名或标题改一个字整条 key 就变了，老的隐藏记录永远匹配不上 →
// 表现为「我明明隐藏过，它今天又冒出来了」。这里把 key 先归一化再比。
function normKey(k){
  const s = String(k || '');
  const m = s.match(/^([a-z]):([\s\S]*)$/);
  const tag = m ? m[1] : 't';
  const body = m ? m[2] : s;

  // d:（deal slug）/ v:（视频 id）/ t:（标题）—— 本身就是稳定标识，只做轻量归一
  if (tag === 'd' || tag === 'v') return s.toLowerCase();
  if (tag === 't') return 't:' + normTitle(body);

  // u: —— host + path；抖音搜索链接另有说法
  let host = '', p = '';
  try {
    const u = new URL(body.includes('://') ? body : 'https://' + body);
    host = u.hostname.toLowerCase().replace(/^www\./, '');
    p = (u.pathname || '').replace(/\/+$/, '');
    if (host === 'douyin.com' && /^\/search\/?/i.test(p)) {
      // 抖音：整串先解码再归一。页面里的 key 是 URL 编码的 %e9%9d%a0…，
      // 而人存的是中文原文，不解码就永远对不上 —— 这是「隐藏了又冒出来」的直接原因
      let dec = body;
      try { dec = decodeURIComponent(body); } catch (e) {}
      // 剥掉协议 / www. / douyin.com/search 前缀，只留「作者 + 标题」，再归一
      let kw = dec.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '');
      kw = kw.replace(/^douyin\.com\/search\/?/i, '');
      kw = normTitle(kw);
      // 前 10 字 + 总长：作者名一致、标题改了也能对上；同名不同条不会误伤
      return 'dyA:' + (kw.match(/^[a-z][a-z0-9_.\-]{1,15}/i) ? kw.match(/^[a-z][a-z0-9_.\-]{1,15}/i)[0].replace(/[^a-z0-9.]/gi, '').toLowerCase() : kw.slice(0, 3));
    }
    if (host === 'douyin.com' && /^\/user\//i.test(p)) return 'dyu:' + p.toLowerCase();
    if (host === 'douyin.com' && /^\/video\//i.test(p)) return 'dyv:' + p.toLowerCase();
  } catch (e) {
    return 'u:' + normTitle(body);
  }
  return 'u:' + host + p.toLowerCase();
}

// 标题归一：去空白、去括号内容、去话题标签、去 @作者 / ｜作者 后缀、去标点与千分位逗号
function normTitle(s){
  return String(s || '')
    .replace(/[（(][^）)]*[)）]/g, '')
    .replace(/#[^\s#]+/g, '')
    .replace(/\s*[｜|]\s*@?[^\s｜|]{1,24}\s*$/g, '')
    .replace(/@[^\s@]{1,32}/g, '')
    .replace(/[\s,，.。!！?？:：;；、\-—_/"'“”‘’《》<>\[\]【】~·]/g, '')
    .toLowerCase();
}

// ===== 厂商 / 平台入口行识别 —— 仅用于打标记，隐藏功能对它们同样生效 =====
// 判据：① 标题就是一个厂商名（不带额度/时长/领取等具体权益描述）② 链接是官网 / 控制台根路径
// 命中后给这行打 data-vendor=1（留作统计/调试），前端隐藏不再区别对待
const VENDORS = [
  ['zed', /^(zed|zedindustries)(inc|ltd)?$/],
  ['groq', /^(groq|groqcloud|groq云)$/],
  ['nscale', /^(nscale|nscaleai)$/],
  ['volcengine', /^(火山引擎|volcengine|火山方舟|方舟大模型服务平台|ark)$/],
  ['aliyun-bailian', /^(阿里云百炼|百炼|bailian|dashscope)$/],
  ['infini', /^(无问芯穹|infini|infinigence|infini[-\s]?ai|无穹)$/],
  ['xai', /^(xai|x\.ai|grok)$/],
  ['openrouter', /^(openrouter)$/],
  ['siliconflow', /^(硅基流动|siliconflow)$/],
  ['modelscope', /^(魔搭|modelscope)$/],
  ['deepseek', /^(深度求索|deepseek)$/],
  ['moonshot', /^(月之暗面|moonshot|kimi)$/],
  ['zhipu', /^(智谱|zhipu|智谱ai)$/],
  ['stepfun', /^(阶跃星辰|stepfun|阶跃)$/],
  ['minimax', /^(minimax|稀宇)$/],
  ['baichuan', /^(百川智能|baichuan)$/],
  ['sensetime', /^(商汤|sensetime|日日新)$/],
  ['bytedance', /^(字节跳动|bytedance)$/],
  ['hunyuan', /^(腾讯混元|混元|hunyuan)$/],
  ['qwen', /^(通义千问|通义|qwen|千问)$/],
];
// 标题里出现这些词 → 是「某条具体权益」，不算厂商行
const RIGHTS = /(额度|token|Token|Tokens|万|亿|元|免费|领取|注册|新用户|每日|每天|体验|试用|赠送|送|券|权益|活动|优惠|上线|开放|支持|接入|模型|上下文|调用|积分|礼包|套餐|计划|版本|限时|截止)/;

// 根路径白名单：官网首页 / 控制台首页 / pricing 这类「入口页」
const ROOTPATH = /^\/?$|^\/(pricing|plans?|console|dashboard|billing|models?|docs)\/?$/i;

function vendorOf(key, title){
  const t = String(title || '').trim();
  const s = String(key || '');
  // 只对 'u:'（host+path）判定，d:/v:/t: 都是具体条目，不参与
  let host = '', p = '';
  if (s.startsWith('u:')) {
    try {
      const raw = s.slice(2);
      const u = new URL(raw.includes('://') ? raw : 'https://' + raw);
      host = u.hostname.toLowerCase().replace(/^www\./, '');
      p = u.pathname || '/';
    } catch (e) { return null; }
  } else if (!t) {
    return null;
  }

  // ① 标题侧：纯厂商名，且不带任何具体权益字样
  if (t && !RIGHTS.test(t)) {
    const flat = t.replace(/[\s·—_\-（）()]/g, '').toLowerCase();
    for (const [id, re] of VENDORS) {
      if (re.test(flat)) return { id, vendor: true, reason: '标题为厂商名' };
    }
  }

  // ② 链接侧：host 命中已知厂商，且路径是入口页（/、/pricing、/console…）
  if (host) {
    const hk = host.replace(/[^a-z0-9]/g, '');
    for (const [id, re] of VENDORS) {
      const r = id.replace(/[^a-z]/g, '');
      if (r && (hk === r || hk === r + 'com' || hk.startsWith(r + '.'))) {
        if (ROOTPATH.test(p)) return { id, vendor: true, reason: '链接为厂商入口页' };
      }
    }
    // 通用：控制台首页 + 标题无权益词 → 厂商行
    if (!RIGHTS.test(t) && /^(console|dashboard|platform|cloud|open)\./.test(host) && ROOTPATH.test(p)) {
      return { id: host, vendor: true, reason: '控制台入口页' };
    }
  }
  return null;
}

const krowHtml = o => `<div class="krow" data-key="${esc(o.key || '')}" data-norm="${esc(o.norm || '')}" data-vendor="${o.vendor ? 1 : 0}" data-title="${esc(String(o.title||'').replace(/"/g,''))}">
  ${o.num ? `<span class="knum">${esc(o.num)}</span>` : ''}
  <div class="kbody">${o.tag ? `<span class="ktag">${esc(o.tag)}</span>` : ''}<div class="ktitle">${o.href ? `<a href="${esc(o.href)}" target="_blank" rel="noopener">${esc(o.title)}</a>` : esc(o.title)}</div>${o.meta ? `<div class="kmeta">${esc(o.meta)}</div>` : ''}</div>
  <div class="kside">${o.quota ? `<span class="kquota">${esc(o.quota)}</span>` : ''}<span class="kgo">›</span></div>
  <button class="krowhide" title="永久隐藏这条">隐藏</button>
</div>`;

const krow = (o, key) => krowHtml(Object.assign({}, o, tailOf(key)));
const tailOf = key => {
  const v = vendorOf(key);
  return { key, norm: normKey(key), vendor: !!(v && v.vendor) };
};

// 1) 今日 TOP：s.credit（免费额度页签；序号 + 站内详情链 + 一句话 + 剩余天数）
const topRows = ranked.map((it, i) => {
  const dl = daysLeft(it.deadline);
  const quota = dl == null ? '长期' : (dl > 0 ? `剩 ${dl} 天` : '已截止');
  return krow({
    num: String(i + 1).padStart(2, '0'),
    tag: [it.provider, it.access].filter(Boolean).join(' · ') || '免费额度',
    title: it.title,
    href: it.deal,
    meta: trim(it.detail, 120),
    quota,
    btns: it.deal ? `<a class="kbtn" href="${esc(it.deal)}" target="_blank" rel="noopener">看详情</a>` : '',
  }, stableKey(it.deal, it.title));
});

// 2) 抖音羊毛：DY.items
const dyItems = DY && Array.isArray(DY.items) ? DY.items : [];
const dyRows = dyItems.map(it => krow({
  tag: '抖音',
  title: trim(it.title, 64),
  href: it.searchUrl,
  meta: `@${it.author || ''} · ${it.postedAgo || ''} · 👍${it.likes || 0}`,
  btns: it.searchUrl ? `<a class="kbtn" href="${esc(it.searchUrl)}" target="_blank" rel="noopener">去抖音看</a>` : '',
}, stableKey(it.searchUrl, it.title)));

// 3) / 4) 大厂 · 小厂：freeAll 拆分，行里带可跑模型
const freeRows = arr => arr.map(it => {
  const deal = it.deal || it.href || '';
  const models = modelsFor(it).join('、');
  const chgTxt = it.change && it.change !== 'flat' ? ` · ${CHG_LABEL[it.change] || it.changeMark || it.change}` : '';
  return krow({
    tag: `${it._size || ''}${chgTxt}`,
    title: it.name || it.title || '',
    href: deal,
    meta: models ? `可跑：${models}` : '',
    quota: it.value || '',
    btns: deal ? `<a class="kbtn" href="${esc(deal)}" target="_blank" rel="noopener">去领取</a>` : '',
  }, stableKey(deal, it.name || it.title));
});

// 5) 海外：EXTRAS.items 原始数组
const exRows = exItems.map(it => krow({
  title: it.name || '',
  href: it.link,
  meta: [it.note || '', it.needKey ? '要注册' : '免注册'].filter(Boolean).join(' · '),
  quota: it.quota || '',
    btns: it.link ? `<a class="kbtn" href="${esc(it.link)}" target="_blank" rel="noopener">去官网</a>` : '',
}, stableKey(it.link, it.name)));

// 6) AIHOT：filterList 之后的结果
const aihotRows = aihotItems.map(it => krow({
  tag: 'AIHOT',
  title: trim(it.title, 60),
  href: it.url,
  meta: it.source || '',
  btns: it.url ? `<a class="kbtn" href="${esc(it.url)}" target="_blank" rel="noopener">去领取</a>` : '',
}, stableKey(it.url, it.title)));

// 空榜整块不输出（tab + panel 都不出），总数按实际非空榜算
// 例外：抖音羊毛榜常显（2026-12-16）。它一空整块消失，看起来像「功能没了」，
// 实际是当天没有 24h 内的新内容；留一个空态提示比整块消失清楚。
const boards = [];
const addBoard = (id, name, hint, items, rows, alwaysShow) => {
  if (items.length || alwaysShow) boards.push({ id, name, hint, items, rows, empty: !items.length });
};
addBoard('top', '今日 TOP 榜', topFallback ? '免费额度页签今天没抓到内容，稍后重试。' : '赛博鸡蛋「免费额度」页签（jidan.si/c/credit）最新 30 条，新增在前；右侧是剩余天数，点标题进站内详情。', ranked, topRows);
addBoard('dy', '抖音羊毛榜', '抖音博主 24 小时内发的免费额度 / 羊毛，按点赞排。点标题跳回抖音看原视频。', dyItems, dyRows, true);
addBoard('bigsmall', '大小厂福利榜', '大厂 + 中小厂的免费额度合并一榜，今天有额度变动的排最前（带 上调 / 下调 标）。', bsAll, freeRows(bsAll));
const boardSummary = boards.map(b => `${b.name} ${b.items.length}`).join(' / ') || '0 个非空榜';

if (boards.length) {
  const tabs = boards.map((b, i) => `<button class="kbtab${i === 0 ? ' active' : ''}" data-idx="${i}">${esc(b.name)} <i>${b.items.length}</i></button>`).join('\n');
  const cards = boards.map((b, i) => `<section class="kbcard${i === 0 ? ' kb-active' : ''}" data-board="${b.id}" data-idx="${i}">
<div class="kbhd"><h2>${esc(b.name)}</h2><span class="kbcnt">${b.items.length} 条</span></div>
<p class="kbhint">${esc(b.hint)}</p>
<div class="kblist">
${b.rows.join('\n')}
</div>
</section>`).join('\n');
  page.push(`<div class="kb">
<div class="kbtabs">${tabs}</div>
<div class="kb-stage">
<button class="kbarrow l" aria-label="上一个榜">‹</button>
<div class="kb-stage-inner">${cards}</div>
<button class="kbarrow r" aria-label="下一个榜">›</button>
</div>
<div class="kbcounter"><b class="kbnow">1</b> / <span class="kbtotal">${boards.length}</span></div>
</div>`);
}

// ===== 羊毛入口（薅羊毛导航：从哪进、干什么） =====
// 读取微博参与记录（URL|博主|奖品），每条生成可点链接
const WB_JOINED = path.join(ROOT, '..', 'wb_lottery', 'wb_joined.txt');
// 开奖结果：wb_results.js 查的抽奖详情页（status=1 已开奖，result_url=看中奖名单）
const WB_RESULTS = path.join(ROOT, '..', 'wb_lottery', 'wb_results.json');
let wbRes = {};
try {
  const r = JSON.parse(fs.readFileSync(WB_RESULTS, 'utf8'));
  for (const it of (r.items || [])) if (it.bid) wbRes[it.bid] = it;
} catch (e) { /* 无结果文件则只显示参与链接 */ }
let wbActive = [], wbDrawn = [];
try {
  const wbLines = fs.readFileSync(WB_JOINED, 'utf8').split('\n').filter(Boolean);
  for (const line of wbLines) {
    const [u, author, prize] = line.split('|');
    const bid = (u || '').split('/').pop();
    const r = wbRes[bid];
    const isDrawn = !!(r && r.drawn);
    const res = (isDrawn && r.resultUrl)
      ? ` <a href="${r.resultUrl}" target="_blank" rel="noopener">🎉 看中奖名单</a>`
      : '';
    const row = `<li><a href="${u}" target="_blank" rel="noopener">${author || '微博抽奖'} · ${prize || ''}</a>${res}</li>`;
    (isDrawn ? wbDrawn : wbActive).push(row);
  }
} catch (e) { /* 无记录文件则留空 */ }
const wbCount = wbActive.length + wbDrawn.length;
const wbList = `<div class="wbtabs">
<button class="wbtab active" data-wbt="active">进行中 <i>${wbActive.length}</i></button>
<button class="wbtab" data-wbt="drawn">已开奖 <i>${wbDrawn.length}</i></button>
</div>
<ul class="wb-list wbpanel active" data-wbp="active">${wbActive.length ? wbActive.join('') : '<li class="muted">暂无进行中</li>'}</ul>
<ul class="wb-list wbpanel" data-wbp="drawn">${wbDrawn.length ? wbDrawn.join('') : '<li class="muted">暂无已开奖</li>'}</ul>`;

// 微博羊毛：读 wb_deals.json（巡检落盘的抓取活动，含 deadline 开奖时间），过了开奖时间自动隐藏
const WB_DEALS = path.join(ROOT, '..', 'wb_lottery', 'wb_deals.json');
let woolRows = [];
try {
  const d = JSON.parse(fs.readFileSync(WB_DEALS, 'utf8'));
  const now = Date.now();
  woolRows = (d.posts || [])
    .filter(p => p.deadline && Date.parse(p.deadline) > now)   // 过了开奖时间 → 不显示
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .map(p => {
      const dl = new Date(Date.parse(p.deadline) + 8 * 3600e3); // UTC+8 显示
      const dls = `${dl.getUTCMonth() + 1}/${dl.getUTCDate()} ${String(dl.getUTCHours()).padStart(2, '0')}:${String(dl.getUTCMinutes()).padStart(2, '0')}`;
      return `<li><a href="${p.url}" target="_blank" rel="noopener">${p.author || '微博'} · ${p.prize || '抽奖'}</a><i class="dl">开奖 ${dls}</i></li>`;
    });
} catch (e) { /* 无落盘文件则留空 */ }

page.push(`<h2>羊毛入口</h2><div class="entry">
<div class="ecard">
<span class="etag">微博抽奖</span>
<h4>关注 + 转发抽实物礼品</h4>
<p>自动参与微博品牌官号「关注+转发送实物」抽奖。已自动参与 <b>${wbCount}</b> 场，中奖后填收货信息即可。分「进行中 / 已开奖」两个页签，已开奖的点「🎉 看中奖名单」。</p>
${wbList}
<div class="acts">
<a class="btn" href="https://weibo.com/" target="_blank" rel="noopener">进微博 →</a>
</div>
</div>
<div class="ecard">
<span class="etag">微博羊毛</span>
<h4>正在开奖 · 限时羊毛</h4>
<p>巡检抓取到的进行中抽奖，按开奖时间排序；<b>过了开奖时间自动隐藏</b>。</p>
${woolRows.length ? `<ul class="wb-list">${woolRows.join('')}</ul>` : '<p class="muted">暂无进行中的羊毛</p>'}
<div class="acts">
<a class="btn" href="https://weibo.com/" target="_blank" rel="noopener">去微博 →</a>
</div>
</div>
<div class="ecard">
<span class="etag">每天真实抓取</span>
<h4>信息来源</h4>
<p>额度都回链到官方页面核验，来源每天真实抓取。</p>
<ul class="wb-list">
<li><a href="https://saibodan.com/" target="_blank" rel="noopener">赛博鸡蛋（变动 + 免费榜）</a></li>
<li><a href="https://www.douyin.com/user/MS4wLjABAAAAWC29GG_pBKDt9WEFEzURDyUVwyvZW4wlciIdgtFI41ap6CIuVR9ASF2nEsF9q1h-" target="_blank" rel="noopener">抖音博主 · 星知然</a></li>
<li><a href="https://www.douyin.com/user/MS4wLjABAAAAYU_yZZgDJI0qijQQapTbMo6NhCsVkEg4_w741Bnq5BqpbZIMbDap074KyviYu5QK" target="_blank" rel="noopener">抖音博主 · Soaring</a></li>
<li><a href="https://www.douyin.com/user/MS4wLjABAAAANYkjUF5t05uzVABGjg4C6f3njQ8KIr_oJbx5zXo15est3TSK5YtD5lTa8f1IAITT" target="_blank" rel="noopener">抖音博主 · 阿颜玩 AI</a></li>
<li><a href="https://www.douyin.com/user/MS4wLjABAAAAmKsNgS66p_GyMXBh1zJjnUPBxQivD2nYoQqE2Sf4cREkIe1VuxVP5S_Q-1gv6ksc" target="_blank" rel="noopener">抖音博主 · 数痴</a></li>
<li><a href="https://www.douyin.com/user/MS4wLjABAAAAUnq0E5rrGDPATwSmkqUkAb4uW5FRNOPg-nv4nfqmGes" target="_blank" rel="noopener">抖音博主 · AI省力人</a></li>
</ul>
</div>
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
page.push(`<div class="srcbadge" title="本期实际用到的信源">信源 ${srcBits.join('<span style="color:#ddceb0"> · </span>')}</div>`);

page.push(`<div class="foot">自动生成 · 数据源 <a href="https://saibodan.com/">赛博鸡蛋</a> · 每条均附官方链接 · <a href="./index.html">往期</a> · 仓库 <a href="https://github.com/John138168/egg-bao">egg-bao</a></div>`);
const SCRIPT = `<script>
// ---- A) 隐藏 7 天：仓库清单 SERVER_HIDDEN 优先，本地记录叠加，过期自动失效 ----
(function(){
  const KEY='eggbao:hidden:v1', TTL=3650*24*3600*1000; // 永久(10年)，不再7天过期
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){return{}}};
  const save=m=>{try{localStorage.setItem(KEY,JSON.stringify(m))}catch(e){}};
  // 自救开关：地址带 ?reset=1 就清空本机隐藏记录（点空了页面时用这个恢复）
  const RESET=/[?&]reset=1/.test(location.search);
  if(RESET){ try{ localStorage.removeItem(KEY); }catch(e){} }
  // 仓库清单优先，本地记录叠加；本地可临时恢复（写入过期时间戳覆盖）
  const SERVER = ${JSON.stringify(SERVER_HIDDEN)};
  let H=Object.assign({}, SERVER, load());
  let dirty=false;
  Object.keys(H).forEach(k=>{ if(!(H[k]>Date.now())){ delete H[k]; dirty=true; } });
  if(dirty) save(H);
  if(RESET){ Object.keys(SERVER).forEach(k=>{ H[k]=Date.now()-1; }); save(H); }

  // ---- 归一化匹配：链接 key 变了也能认出来 ----
  // 注意：这里绝不能在前端重写一遍正则 —— 本脚本在模板字符串里，反斜杠会被吃掉
  // （\/ 变 / 直接语法错误，整个 script 挂掉，万花筒和隐藏全废）。
  // 服务端把 normKey / normTitle 函数原样序列化注入，两边永远同一套规则。
  const normTitle = ${normTitle.toString()};
  const nkey = ${normKey.toString()};
  const nt = normTitle;

  // 旧 key 归一化索引：{ nkey: [原始 key, ...] }
  const IDX = {};
  Object.keys(H).forEach(k=>{
    if(!(H[k]>Date.now())) return;
    const nk=nkey(k);
    if(!nk || nk.length<3) return;
    (IDX[nk] ||= []).push(k);
  });
  // 标题模糊索引（老版本「标题 key」兜底），仍保留，但只做包含匹配且要求足够长
  const TLIST = Object.keys(H).filter(k=>H[k]>Date.now()&&!/^[a-z]:/.test(k))
    .map(k=>nt(k)).filter(x=>x.length>=6);

  // 点击反馈：每次隐藏都给一句明确回执，避免「点完像没反应」
  const flash=msg=>{
    const f=document.getElementById('kbflash'); if(!f) return;
    f.textContent=msg; f.classList.add('on');
    clearTimeout(flash.t); flash.t=setTimeout(()=>f.classList.remove('on'),1900);
  };

  const apply=()=>{
    const hit=new Set();
    const passed=new Set();
    document.querySelectorAll('.krow[data-key]').forEach(el=>{
      const k=el.dataset.key;
      const nk=el.dataset.norm || nkey(k);
      const tk=nt(el.dataset.title||'');
      let hid=!!(H[k]&&H[k]>Date.now());

      // ① 归一化 key 命中（含抖音作者名 / host+path）
      if(!hid && IDX[nk]){
        const hits=IDX[nk].filter(old=>old!==k);
        if(hits.length){ hid=true; hits.forEach(old=>passed.add(old)); }
        else if(H[nk]&&H[nk]>Date.now()) hid=true;
      }
      // ② 相同前缀的祖先 key（例如只藏了 host，页面现在给出 host+path）
      //    限制：祖先 key 必须有实际内容（不能是 d: / u: / t: 这种空壳），否则一条脏记录会把整榜点空
      if(!hid){
        const pre=nk.replace(/[^:]*$/,'');
        if(pre && !/:$/.test(pre) && pre.length>=6 && H[pre]&&H[pre]>Date.now()) hid=true;
      }
      // ③ 标题模糊兜底
      if(!hid && tk) hid=TLIST.some(t=>t===tk||(t.length>=8&&(tk.includes(t)||t.includes(tk))));

      if(hid){ el.style.display='none'; passed.forEach(o=>hit.add(o)); hit.add(nk); }
      else el.style.display='';
    });
    const bar=document.getElementById('hiddenbar');
    if(bar){
      const n=hit.size;
      bar.style.display=n?'flex':'none';
      const c=bar.querySelector('.cnt'); if(c)c.textContent=n;
    }
    // 每个榜卡右上角的「N 条」跟着隐藏实时减：按当前可见行数重算
    document.querySelectorAll('.kbcard').forEach(card=>{
      const rows=[...card.querySelectorAll('.krow[data-key]')];
      if(!rows.length) return;
      const hid=rows.filter(el=>el.style.display==='none').length;
      const cnt=card.querySelector('.kbcnt');
      if(cnt) cnt.textContent=(rows.length-hid)+' 条';
    });
    // 安全阀：页面有行却一条都不剩 → 本机隐藏记录异常（曾出现整页 0 条），自动恢复全部
    if(!apply.guard){
      const all=[...document.querySelectorAll('.krow[data-key]')];
      if(all.length && all.every(el=>el.style.display==='none')){
        apply.guard=true;
        Object.keys(H).forEach(k=>{ delete H[k]; });
        try{ localStorage.removeItem(KEY); }catch(e){}
        apply();
        flash('本机隐藏记录异常，已恢复全部条目');
        return;
      }
    }
  };
  apply();
  if(RESET) flash('已清空本机隐藏记录');

  // 「恢复」：把命中的历史 key 全部作废（包含归一化命中的那些）
  window.__eggbaoUnhide=nkeys=>{ (nkeys||[]).forEach(k=>{ H[k]=Date.now()-1; }); save(H); apply(); };

  document.querySelectorAll('.krowhide').forEach(b=>{
    b.addEventListener('click',ev=>{
      ev.preventDefault(); ev.stopPropagation();
      const el=b.closest('.krow[data-key]'); if(!el) return;
      H[el.dataset.key]=Date.now()+TTL; save(H);
      apply();
      flash('已隐藏（本机生效，刷新仍在）');
    });
  });
  const r=document.getElementById('restoreall');
  if(r) r.addEventListener('click',()=>{
    H={}; Object.keys(SERVER).forEach(k=>{ H[k]=Date.now()-1; }); // 本地覆盖仓库清单
    save(H); apply();
  });
})();

// ---- B) 万花筒 coverflow：所有榜卡扇形排开、左右切换、过渡动画 + 自动轮播 ----
(function(){
  const cards=[...document.querySelectorAll('.kbcard')];
  const tabs=[...document.querySelectorAll('.kbtab')];
  if(!cards.length) return;
  const n=cards.length;
  const stage=document.querySelector('.kb-stage');
  const nowEl=document.querySelector('.kbnow'), totEl=document.querySelector('.kbtotal');
  if(totEl) totEl.textContent=String(n);
  let active=0;
  const layout=()=>{
    cards.forEach((c,j)=>{
      let off=j-active;
      if(off>n/2) off-=n; if(off<-n/2) off+=n;
      const a=Math.abs(off);
      if(a>2){ c.style.opacity='0'; c.style.pointerEvents='none'; c.style.zIndex='1'; c.style.transform='translateX(0) scale(.5)'; c.classList.remove('kb-active'); return; }
      const dx = off===0?0:(off>0?330+(a-1)*270:-(330+(a-1)*270));
      const ry = off===0?0:(off>0?-35-(a-1)*12:35+(a-1)*12);
      const dz = off===0?0:-60*a;
      const sc=[1,.82,.66][a], op=[1,.9,.58][a];
      c.style.transform='translateX('+dx+'px) translateZ('+dz+'px) rotateY('+ry+'deg) scale('+sc+')';
      c.style.opacity=op;
      c.style.filter=a===0?'none':'blur(.5px)';
      c.style.zIndex=String(40-a*10);
      c.style.pointerEvents=off===0?'auto':'none';
      c.classList.toggle('kb-active',off===0);
    });
    const pb=getComputedStyle(cards[active]).getPropertyValue('--pagebg').trim();
    const acc=getComputedStyle(cards[active]).getPropertyValue('--acc').trim();
    if(pb) document.body.style.background=pb;
    tabs.forEach((t,k)=>{t.classList.toggle('active',k===active); t.style.borderColor=(k===active&&acc)?acc:''; t.style.color=(k===active&&acc)?acc:'';});
    if(nowEl) nowEl.textContent=String(active+1);
    const list=cards[active].querySelector('.kblist'); if(list) list.scrollTop=0;
  };
  const show=i=>{ active=(i%n+n)%n; layout(); };
  cards.forEach(c=>c.style.opacity='0'); // 初始隐藏，进场淡入展开
  requestAnimationFrame(()=>layout());
  let timer=null, userStopped=false;
  const pause=()=>{ if(timer){clearInterval(timer); timer=null;} };
  const start=()=>{ if(userStopped||timer) return; timer=setInterval(()=>show(active+1), 3600); };
  tabs.forEach((t,i)=>t.addEventListener('click',ev=>{ev.preventDefault(); show(i); userStopped=true; pause();}));
  document.querySelectorAll('.kbarrow').forEach(b=>b.addEventListener('click',ev=>{ev.preventDefault(); show(active+(b.classList.contains('r')?1:-1)); userStopped=true; pause();}));
  document.addEventListener('keydown',ev=>{ if(ev.key!=='ArrowLeft'&&ev.key!=='ArrowRight')return; if(ev.target&&/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName))return; const kb=document.querySelector('.kb'); if(!kb)return; const r=kb.getBoundingClientRect(); if(r.bottom<80||r.top>innerHeight-80)return; ev.preventDefault(); show(active+(ev.key==='ArrowRight'?1:-1)); userStopped=true; pause(); });
  if(stage){ stage.addEventListener('mouseenter',pause); stage.addEventListener('mouseleave',start); }
  if(!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)) start();
})();

// ---- C) 点整行 = 点该行标题里的链接 ----
(function(){
  document.querySelectorAll('.krow').forEach(el=>{
    el.addEventListener('click',ev=>{
      if(ev.target.closest('a,button')) return;
      const a=el.querySelector('.ktitle a[href]'); if(!a) return;
      window.open(a.href,'_blank','noopener');
    });
  });
})();

// ---- D) 微博抽奖：进行中 / 已开奖 两个页签 ----
(function(){
  document.querySelectorAll('.wbtab').forEach(function(b){
    b.addEventListener('click',function(ev){
      ev.preventDefault();
      var t=b.getAttribute('data-wbt');
      var card=b.closest('.ecard')||document;
      card.querySelectorAll('.wbtab').forEach(function(x){ x.classList.toggle('active', x===b); });
      card.querySelectorAll('.wbpanel').forEach(function(p){ p.classList.toggle('active', p.getAttribute('data-wbp')===t); });
    });
  });
})();
</script>`;
page.push(SCRIPT);
page.push('</div></body></html>');

fs.writeFileSync(path.join(OUT, SHOW_ALL ? `${today}-all.html` : `${today}.html`), page.join('\n'));
// 非全量页时，顺带生成一份「看全部」页


// index.html：最新一期 + 往期
const files = fs.readdirSync(OUT).filter(f => /^\d{4}-\d{2}-\d{2}\.html$/.test(f)).sort().reverse();
const idx = [];
idx.push(head('egg•BAO · 今日捡鸡蛋了吗？'));
idx.push(`<div class="top"><div><h1>egg<span class="accent">•BAO</span></h1><p class="sub">今日捡鸡蛋了吗？</p></div><div class="date">最新 ${files[0] ? files[0].replace('.html', '') : today}</div></div>`);
idx.push(`<div class="verdict">每天扫一遍全网免费的 AI 额度：今天有什么新的、什么缩水了、什么悄悄没了。一个模型一条，每条都带官方链接。</div>`);
if (files.length) {
  idx.push(`<h2>最新一期</h2><div class="cand"><div><b style="color:#3a2f1c">${files[0].replace('.html', '')}</b><br><span style="color:#7a6a4a;font-size:12.5px">点右侧进入今日卡片</span></div><a class="btn" href="./${files[0]}">打开 →</a></div>`);
}
idx.push('<h2>往期</h2><div class="list">');
files.forEach(f => {
  idx.push(`<div class="row"><div class="t"><b><a href="./${f}" style="color:#3a2f1c;text-decoration:none">${f.replace('.html', '')}</a></b></div><div class="l"><a class="btn" href="./${f}">查看</a></div></div>`);
});
idx.push('</div>');
idx.push(`<div class="foot">自动生成 · 数据源 <a href="https://saibodan.com/">赛博鸡蛋</a> · 仓库 <a href="https://github.com/John138168/egg-bao">egg-bao</a></div>`);
idx.push('</div></body></html>');
if (!SHOW_ALL) fs.writeFileSync(path.join(OUT, 'index.html'), idx.join('\n'));

console.log(`docs/${today}.html · docs/index.html 已生成（${all.length} 条变动 · 万花筒 ${boardSummary}）`);
