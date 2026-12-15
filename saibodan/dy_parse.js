#!/usr/bin/env node
/**
 * 抖音博主巡检：把浏览器抓回的卡片原文解析成结构化条目。
 * 输入：.cache/dy.json（单个 JSON 数组）+ .cache/dy_all.jsonl（每行一个 JSON 数组）
 * 输出：state/dy-<date>.json
 *
 * 卡片原文形态（浏览器 innerText 拍平）：
 *   08:18 | 195 | 标题文案 #标签 | @作者 | · 13小时前
 */
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const CACHE = path.join(DIR, '.cache');
const STATE = path.join(DIR, 'state');
fs.mkdirSync(STATE, { recursive: true });

const today = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

// 只读「本次 run 的抓取缓存」。旧的 .cache/dy.json（12-04 遗留）会反复吐出 11 天前的旧新闻，
// 2026-12-15 起彻底废弃；dy_all.jsonl 若不是今天写的也拒绝使用。
function readAll() {
  const chunks = [];
  const many = path.join(CACHE, 'dy_all.jsonl');
  if (!fs.existsSync(many)) return [];
  const st = fs.statSync(many);
  const todayStart = new Date(today + 'T00:00:00+08:00').getTime();
  if (st.mtimeMs < todayStart - 12 * 3600e3) {
    console.warn(`[!] 抓取缓存过旧（${new Date(st.mtimeMs).toISOString()}），本次不解析旧数据`);
    return [];
  }
  for (const line of fs.readFileSync(many, 'utf8').split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try { chunks.push(JSON.parse(s)); } catch (e) {}
  }
  return chunks.flat();
}

// 08:18 | 195 | 文案... | @作者 | · 13小时前
const CARD = /^(\d{2}:\d{2})\s*\|\s*(\d+)\s*\|\s*([\s\S]+?)\s*\|\s*@([^|]+?)\s*\|\s*·?\s*([^|]*?)\s*$/;

const NOISE = /备案|许可证|举报|版权|营业执照|用户服务协议|下载抖音|充值|壁纸|通知|消息|投稿/;
// 与「免费额度/AI 工具」无关的噪音
const OFFTOPIC = /抖音钱包|摇一摇|红包|打车|外卖|信用卡|贷款|彩票|股票|减肥|情感|育儿|带货|直播间|小游戏|短剧/;
const WANT = /(免费|白嫖|羊毛|额度|积分|token|Token|TOKEN|tokens|领取|福利|0元|零成本|限免|送.*(亿|万|刀|美)|daily|每日)/;
const AIISH = /(AI|ai|DeepSeek|deepseek|GLM|glm|Opus|GPT|gpt|Kimi|kimi|Qwen|千问|混元|Hy4|hy4|Claude|Claude|模型|大模型|Magpie|magpie|Codex|codex|Agent|agent)/;

function norm(s) {
  return s.replace(/\s+/g, ' ').trim();
}

const seen = new Set();
const items = [];

for (const raw of readAll()) {
  const cardText = typeof raw === 'string' ? raw : (raw && raw.t);
  const awemeId = (raw && typeof raw === 'object' && raw.id) ? String(raw.id) : null;
  if (!cardText) continue;
  const m = cardText.match(CARD);
  if (!m) continue;
  const [, dur, plays, body, author, when] = m;
  const title = norm(body);
  const a = norm(author);
  if (NOISE.test(title) || OFFTOPIC.test(title)) continue;
  if (!WANT.test(title)) continue;
  if (!AIISH.test(title)) continue;
  const key = a + '|' + title.slice(0, 40);
  if (seen.has(key)) continue;
  seen.add(key);
  // 搜索页卡片无 href：用「作者 + 完整标题（去标签）」精确搜，目标视频基本在第一条
  const q = (a + ' ' + title.replace(/#[^\s#]*/g, '').replace(/[^\u4e00-\u9fa5A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 60).trim();
  items.push({
    author: a,
    duration: dur,
    likes: Number(plays) || 0,
    postedAgo: norm(when),
    title,
    awemeId,
    searchUrl: awemeId ? ('https://www.douyin.com/video/' + awemeId) : 'https://www.douyin.com/search/' + encodeURIComponent(q || title.slice(0, 12)),
  });
}

// ---------- 跟昨天重复的不展示 ----------
function dedupeKey(it) {
  return (it.author || '').trim() + '|' +
    (it.title || '').replace(/#[^\s#]*/g, '').replace(/\s+/g, '').slice(0, 24);
}
const d = new Date(today + 'T00:00:00Z');
d.setUTCDate(d.getUTCDate() - 1);
const prevDate = d.toISOString().slice(0, 10);
const prevFile = path.join(STATE, `dy-${prevDate}.json`);
let dropped = 0;
if (fs.existsSync(prevFile)) {
  try {
    const prev = JSON.parse(fs.readFileSync(prevFile, 'utf8'));
    const prevKeys = new Set((prev.items || []).map(dedupeKey));
    const before = items.length;
    const kept = items.filter(it => !prevKeys.has(dedupeKey(it)));
    dropped = before - kept.length;
    items.length = 0;
    items.push(...kept);
  } catch (e) { console.warn('读昨天数据失败，跳过去重：', e.message); }
}

// ---------- 只留「今日新鲜」：超过 20 小时的搜索帖不要（博主主页作品单独把关） ----------
function hoursAgo(s) {
  const m = /(\d+)\s*小时前/.exec(s || '');
  if (m) return +m[1];
  if (/分钟前|刚刚|秒前/.test(s || '')) return 0;
  return Infinity; // 天前/未知
}
const before = items.length;
// 委托方 2026-12-06：超过发布时间 24 小时的内容一律不拉（都看过）。20→24。
const fresh = items.filter(it => it.postedAgo === '主页' || hoursAgo(it.postedAgo) <= 24);
dropped += before - fresh.length;
items.length = 0;
items.push(...fresh);

// 排序：博主主页作品优先，其余按发布时间从新到旧
items.sort((x, y) => {
  const cx = x.postedAgo === '主页' ? -1 : hoursAgo(x.postedAgo);
  const cy = y.postedAgo === '主页' ? -1 : hoursAgo(y.postedAgo);
  return cx - cy;
});

const out = {
  date: today,
  fetchedAt: new Date().toISOString(),
  source: 'douyin search (publish_time=1) · keywords: 薅羊毛/薅token/token羊毛/赛博鸡蛋/赛博token/赛博/鸡蛋/免费token/免费额度/白嫖AI/AI羊毛/大模型免费',
  count: items.length,
  droppedVsYesterday: dropped,
  prevDate,
  items,
};
fs.writeFileSync(path.join(STATE, `dy-${today}.json`), JSON.stringify(out, null, 2));

console.log(`解析 ${items.length} 条（去重后）→ state/dy-${today}.json`);
for (const it of items.slice(0, 12)) console.log(`· ${it.author}｜${it.postedAgo}｜赞${it.likes}｜${it.title.slice(0, 70)}`);
