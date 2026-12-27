#!/usr/bin/env node
/**
 * 赛博鸡蛋（saibodan.com）每日抓取
 * 输出: state/<date>.json  —— 今日新增/调整/结束 + 免费API榜 + 首页快讯
 */
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
const OUT_DIR = path.join(__dirname, 'state');
fs.mkdirSync(OUT_DIR, { recursive: true });

const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // UTC+8

// 通道自动探测：直连 / 7897 轮流试，哪个通就用哪个并记住
// （本机代理时开时关，写死一个端口迟早会挂）
const NET_FILE = path.join(OUT_DIR, 'net.json');
const CHANNELS = [
  { name: 'direct', proxy: null },
  { name: '7897', proxy: 'http://127.0.0.1:7897' },
];
let preferred = null;
try { preferred = JSON.parse(fs.readFileSync(NET_FILE, 'utf8')).name || null; } catch (e) {}

function curlOnce(url, proxy) {
  const { execFileSync } = require('child_process');
  const args = ['-sS', '-L', '--ipv4', '--max-time', '20', '-A', UA];
  if (proxy) args.push('-x', proxy);
  args.push(url);
  return execFileSync('curl', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

function get(url) {
  const order = preferred
    ? [...CHANNELS].sort((a, b) => (a.name === preferred ? -1 : b.name === preferred ? 1 : 0))
    : CHANNELS;
  let lastErr = '';
  // Cloudflare 偶尔会把连接卡死，每条通道给两次机会
  for (const ch of order) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const body = curlOnce(url, ch.proxy);
        if (body && body.length > 500) {
          if (preferred !== ch.name) {
            preferred = ch.name;
            try { fs.writeFileSync(NET_FILE, JSON.stringify({ name: ch.name, at: new Date().toISOString() })); } catch (e) {}
          }
          return body;
        }
        lastErr = '响应过短';
      } catch (e) {
        lastErr = (e.stderr || e.message || '').toString().trim().slice(0, 100);
      }
    }
  }
  throw new Error(`${url} 两条通道都不通（直连/7897）：${lastErr}`);
}

function text(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map(s => s.trim()).filter(Boolean);
}

// 免费 API 榜：解析 rank 页里的全部 rank-row（六个榜按顺序排列，免费榜在最前）
function parseRank(html) {
  const rows = [];
  const re = /<a class="rank-row[^"]*" href="([^"]+)"[\s\S]*?<span class="rr-name">([\s\S]*?)<\/span><span class="rr-val">([\s\S]*?)<\/span>[\s\S]*?<span class="chg ([a-z]+)">([^<]*)<\/span><span class="rr-tag">([\s\S]*?)<\/span>/g;
  let m;
  while ((m = re.exec(html))) {
    rows.push({
      href: m[1],
      name: text(m[2]).join(' '),
      value: text(m[3]).join(' '),
      change: m[4],
      changeMark: m[5].trim(),
      tag: text(m[6]).join(' '),
    });
  }
  return rows;
}

// 免费额度页签（jidan.si/c/credit）：今日 TOP 榜的数据源
// 结构：<ol class="list"><li class="row ..." data-id="646"><article>…
//   <a href="/free/…" class="stretch">标题</a> · <p class="row-sum">摘要</p>
//   <a class="provider">厂商</a> · <span class="row-access">API/客户端</span> · <time datetime="截止日">
function parseCredit(html) {
  const out = [];
  const blocks = html.match(/<li class="row[^"]*"[\s\S]*?<\/li>/g) || [];
  for (const b of blocks) {
    const href = (b.match(/<a href="([^"]+)" class="stretch">/) || [])[1];
    if (!href) continue; // 广告位 / 非条目
    const grab = (re) => {
      const m = b.match(re);
      return m ? text(m[1]).join(' ').trim() : '';
    };
    const title = grab(/class="stretch">([\s\S]*?)<\/a>/);
    if (!title) continue;
    out.push({
      id: (b.match(/data-id="(\d+)"/) || [])[1] || '',
      title,
      sum: grab(/<p class="row-sum">([\s\S]*?)<\/p>/),
      href: href.startsWith('http') ? href : 'https://jidan.si' + href,
      provider: grab(/<a class="provider"[^>]*>([\s\S]*?)<\/a>/),
      access: grab(/<span class="row-access">([\s\S]*?)<\/span>/),
      deadline: (b.match(/<time class="offer-deadline[^"]*"[^>]*datetime="([^"]+)"/) || [])[1] || '',
    });
  }
  return out;
}

// 期号页的 新增 / 调整 / 结束
function parseChanges(lines) {
  const sec = { new: [], changed: [], ended: [] };
  let mode = null;
  for (const l of lines) {
    if (l === '新增') { mode = 'new'; continue; }
    if (l === '调整') { mode = 'changed'; continue; }
    if (l === '结束') { mode = 'ended'; continue; }
    if (/^国内（|^国外（|^二、|^三、|^一、|^本期|^上屏文案/.test(l)) { mode = null; continue; }
    if (!mode) continue;
    if (l.startsWith('：') || l.startsWith(':')) {
      if (sec[mode].length) sec[mode][sec[mode].length - 1].detail += l.replace(/^[：:]\s*/, '');
    } else if (l.length >= 4) {
      sec[mode].push({ title: l, detail: '' });
    }
  }
  return sec;
}

// 首页「今日重点」卡片：标题 → 站内详情 + 官方页面
function parsePicks(html) {
  const out = [];
  const blocks = html.split('<div class="pick">').slice(1);
  for (const b of blocks) {
    const t = b.match(/<dt>条目<\/dt><dd>([\s\S]*?)<\/dd>/);
    const deal = b.match(/class="pick-go" href="([^"]+)"/);
    const off = b.match(/class="pick-btn ghost" href="([^"]+)"/);
    if (!t) continue;
    out.push({
      title: text(t[1]).join(' '),
      deal: deal ? (deal[1].startsWith('http') ? deal[1] : 'https://saibodan.com' + deal[1]) : '',
      official: off ? off[1] : '',
    });
  }
  return out;
}

const norm = s => (s || '').replace(/[\s　（）()、，,：:·—\-－"“”'']/g, '').toLowerCase();
function bigrams(s) {
  const n = norm(s), g = new Set();
  for (let i = 0; i < n.length - 1; i++) g.add(n.slice(i, i + 2));
  return g;
}
function overlap(a, b) {
  const A = bigrams(a), B = bigrams(b);
  let c = 0;
  for (const x of A) if (B.has(x)) c++;
  return c;
}

// 给每条变动配上链接：先精确、再前缀、最后二字组重合度
function attachLinks(items, index) {
  for (const it of items) {
    const t = it.title;
    let best = null, bestScore = 0;
    for (const cand of index) {
      if (norm(cand.title) === norm(t)) { best = cand; bestScore = 999; break; }
      const pre = Math.min(norm(t).length, norm(cand.title).length, 8);
      if (pre >= 4 && norm(cand.title).slice(0, pre) === norm(t).slice(0, pre)) {
        if (bestScore < 50) { best = cand; bestScore = 50; }
        continue;
      }
      const sc = overlap(t, cand.title);
      if (sc > bestScore) { bestScore = sc; best = cand; }
    }
    if (best && bestScore >= 3) {
      it.deal = best.deal || '';
      it.official = best.official || '';
    } else {
      it.deal = '';
      it.official = '';
    }
  }
  return items;
}

const CREDIT_URL = 'https://jidan.si/c/credit';

async function fetchCredit() {
  const html = await get(CREDIT_URL);
  return parseCredit(html);
}

async function main() {
  // --credit-only：只补「免费额度」页签到今天的 state（不重抓赛博鸡蛋，避免覆盖当天已算好的比对结果）
  if (process.argv.includes('--credit-only')) {
    const file = path.join(OUT_DIR, `${today}.json`);
    const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { date: today };
    const credit = await fetchCredit();
    cur.credit = credit;
    cur.creditAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(cur, null, 2));
    console.log(JSON.stringify({ date: today, credit: credit.length, file }, null, 2));
    return;
  }

  const home = await get('https://saibodan.com/');
  const rank = await get('https://saibodan.com/rank/');
  const epUrl = `https://saibodan.com/episodes/deals-${today}`;
  let ep = '';
  try { ep = await get(epUrl); } catch (e) { ep = ''; }

  const allRows = parseRank(rank);
  const freeApis = allRows.slice(0, 97);

  const lines = ep ? text(ep) : [];
  const changes = parseChanges(lines);

  // 链接索引：首页今日重点卡片优先，再并上全部榜单行
  const picks = parsePicks(home);
  const index = [
    ...picks,
    ...allRows.map(r => ({ title: r.name, deal: r.href, official: '' })),
  ];
  for (const k of ['new', 'changed', 'ended']) attachLinks(changes[k], index);
  // 榜单行也带上链接（本来就是 /deals/ 地址）
  for (const r of freeApis) if (!r.deal) r.deal = r.href;

  const homeLines = text(home);
  const iToday = homeLines.findIndex(l => /^今日更新$/.test(l));
  const quick = iToday >= 0 ? homeLines.slice(iToday, iToday + 10) : [];

  // 免费额度页签 → 「今日 TOP 榜」（抓不到就给空数组，渲染端会落空态提示）
  let credit = [];
  try { credit = await fetchCredit(); } catch (e) { console.error('免费额度页签抓取失败（今日 TOP 榜会空）：', e.message); }

  // 链接索引落盘（与全站爬到的索引合并，字段同时给 deal / url，report.js 都能用）
  const idxPath = path.join(OUT_DIR, 'deals-index.json');
  let old = [];
  try { old = JSON.parse(fs.readFileSync(idxPath, 'utf8')); } catch (e) { old = []; }
  const merged = new Map();
  for (const x of old) {
    const u = x.deal || x.url;
    if (x.title && u) merged.set(norm(x.title), { title: x.title, deal: u, url: u, official: x.official || '' });
  }
  for (const x of index) {
    if (!x.deal) continue;
    const k = norm(x.title);
    const prev = merged.get(k);
    merged.set(k, { title: prev ? prev.title : x.title, deal: x.deal, url: x.deal, official: x.official || (prev && prev.official) || '' });
  }
  fs.writeFileSync(idxPath, JSON.stringify([...merged.values()], null, 2));

  const data = { date: today, episode: epUrl, counts: { freeApis: freeApis.length, rankRows: allRows.length, credit: credit.length }, changes, freeApis, credit, homeQuick: quick };
  fs.writeFileSync(path.join(OUT_DIR, `${today}.json`), JSON.stringify(data, null, 2));
  console.log(JSON.stringify({
    date: today,
    freeApis: freeApis.length,
    new: changes.new.length, changed: changes.changed.length, ended: changes.ended.length,
    newTitles: changes.new.map(x => x.title), endedTitles: changes.ended.map(x => x.title),
  }, null, 2));
}

main().catch(err => {
  // 抓不到也不崩：落一份带 error 的 state，战报照出，注明抓取失败
  const data = {
    date: today,
    error: String(err && err.message ? err.message : err),
    episode: `https://saibodan.com/episodes/deals-${today}`,
    counts: { freeApis: 0, rankRows: 0 },
    changes: { new: [], changed: [], ended: [] },
    freeApis: [],
    credit: [],
    homeQuick: [],
  };
  fs.writeFileSync(path.join(OUT_DIR, `${today}.json`), JSON.stringify(data, null, 2));
  console.error('抓取失败:', data.error);
  process.exit(0);
});
