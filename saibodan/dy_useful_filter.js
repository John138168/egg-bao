#!/usr/bin/env node
// 抖音榜「终筛」：①只留能落地的免费羊毛 ②只留 24 小时内、没上过榜的新内容
// 规则（委托方 2026-12-06）：超过发布时间 24 小时的内容一律不拉取（都看过）
// 用法：node dy_useful_filter.js [YYYY-MM-DD]
const fs = require('fs');
const D = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const p = 'state/dy-' + D + '.json';
let j = { items: [] };
try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { console.log('无文件 ' + p); process.exit(0); }

// —— 可用性（只留真羊毛）——
// 委托方 2026-12-13：运营商/官方福利类标题往往不写「免费」二字（例：电信10亿Token），
// 只要标题带具体额度（CONCRETE）且属于运营商/福利活动，也算真羊毛。
const KEEP_FREE = /(免费|0\s*元|零成本|白嫖|白送|免绑卡|免\s*Key|领取|限时0|限免|送.{0,6}(亿|万|token)|电信|联通|移动|运营商|福利|活动|白给|开通|赠送)/i;
const CONCRETE = /(\d[\d\.]*\s*(亿|万|千万|百万)?\s*(token|Token|TOKEN|tokens|额度|积分))|(免\s*Key)|(0\s*元)|白嫖|白送|永久免费/i;
const DROP = /(开会员|会员才|会员就|教程分享|怎么办|斗法|低价|变现|复刻|克隆.{0,4}废|重两次|以为|吐槽|先别急|抽到|3D白模|接单|省token小妙招)/i;
// 教程/干货类：没有具体额度的，不是新羊毛，剔
const TUT = /(保姆级|手把手|教程|合集|盘点|攻略|入门|科普|教你|怎么用|小白|零基础|系列课|合集)/i;
const QUOTA = /\d[\d\.]*\s*(亿|万|千万|百万)?\s*(token|tokens|额度|积分)|0\s*元|免\s*Key/i;

// —— 时长解析 ——
// RUN_TS：本次跑批抓取时刻（dy_sweep.sh 传入 unix 秒）。凌晨跑批时「23小时前」其实是昨天上午发的，
// 而页面上还挂在「今天」的日期下 —— 必须用真实绝对时间判断，不能只看「X小时前」这个相对数字。
const RUN_TS = Number(process.env.RUN_TS) || Math.floor(Date.now() / 1000);
function ageHours(s) {
  s = s || '';
  let m = /(\d+)\s*小时前/.exec(s); if (m) return +m[1];
  if (/分钟前|刚刚|秒前/.test(s)) return 0;
  return null; // 未知（天前/主页/空）
}
// 该条目发布时刻相对「今天 0 点」是否已经落到昨天及以前（按抓取时刻折算）
function postedBeforeToday(pa) {
  const h = ageHours(pa);
  if (h === null) return /天前/.test(pa || ''); // 天前=必然更早
  const todayStart = new Date(D + 'T00:00:00+08:00').getTime() / 1000; // 北京时间 0 点
  const pub = RUN_TS - h * 3600;
  return pub < todayStart;
}
// 标题里的日期 12.06 / 12/5 / 12月6日 → 'YYYY-MM-DD'（以 D 的年份为准）
function titleDate(title) {
  const y = D.slice(0, 4);
  let m = /(\d{1,2})[.\/](\d{1,2})/.exec(title || '');
  if (m) { const mm = +m[1], dd = +m[2]; if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; }
  m = /(\d{1,2})月(\d{1,2})/.exec(title || '');
  if (m) { const mm = +m[1], dd = +m[2]; if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; }
  return null;
}

// —— 已上过榜的（历史其他日期 state 里出现过的，就别再拉）——
const seenBefore = new Set();
try {
  for (const f of fs.readdirSync('state')) {
    if (!/^dy-\d{4}-\d{2}-\d{2}\.json$/.test(f) || f === 'dy-' + D + '.json') continue;
    try {
      const d = JSON.parse(fs.readFileSync('state/' + f, 'utf8'));
      for (const it of (d.items || [])) {
        if (it.searchUrl) seenBefore.add(it.searchUrl);
        if (it.author && it.title) seenBefore.add(it.author + '|' + it.title.replace(/#[^\s#]*/g, '').replace(/\s+/g, '').slice(0, 24));
      }
    } catch (e) {}
  }
} catch (e) {}

const before = (j.items || []).length;
const kept = [];
for (const it of (j.items || [])) {
  const title = it.title || '';
  // 1) 可用性
  //    已用真视频页核过发布时间的条目（it.publishedAt），额度门槛放宽：
  //    博主日报类标题常写「四大免费额度渠道」「限免」而不带具体数字，这类恰恰是干货。
  const concrete = it.publishedAt
    ? /(免费|限免|限时|白嫖|0\s*元|额度|积分|token|Token|TOKEN|免\s*Key|送|福利|羊毛)/i.test(title)
    : CONCRETE.test(title);
  if (!(KEEP_FREE.test(title) && concrete && !DROP.test(title))) continue;
  if (TUT.test(title) && !QUOTA.test(title)) continue; // 纯教程无额度 → 剔
  // 2) 24 小时新鲜度（委托方口径：X小时前 ≤24 留，X天前 砍）。
  //    不再按「今天 0 点」硬切：09:00 跑批会把昨晚 20:00 发的真羊毛（13 小时前）误杀。
  const pa = it.postedAgo || '';
  const h = ageHours(pa);
  if (h !== null) { if (h > 24) continue; }               // 明确 X 小时前
  else if (/天前/.test(pa)) continue;                     // X 天前
  else {
    // 博主主页 / 未知：标题带日期只留今天；没日期就按“看过没”判
    const dt = titleDate(title);
    if (dt) { if (dt !== D) continue; }
    else {
      const k = (it.author || '') + '|' + title.replace(/#[^\s#]*/g, '').replace(/\s+/g, '').slice(0, 24);
      if (seenBefore.has(it.searchUrl) || seenBefore.has(k)) continue; // 以前榜上有过 → 看过，砍
    }
  }
  kept.push(it);
}
j.items = kept;
j.count = kept.length;
fs.writeFileSync(p, JSON.stringify(j, null, 2));
console.log('[useful+24h] ' + before + ' → ' + j.items.length + ' 条（' + p + '）');
