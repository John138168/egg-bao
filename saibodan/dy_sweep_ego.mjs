/**
 * 抖音巡检 —— ego lite 版（替代 Alma 的 Chase + Alma 扩展链路）
 *
 * 走 ego-browser：TaskSpace "eggbao douyin <YYYY-MM-DD>"，
 *  1) 关键词搜（publish_time=1，硬预算）
 *  2) 博主主页（creators.json，逐条打开视频页取「发布时间：YYYY-MM-DD HH:MM」）
 *  3) 24h 硬过滤 + 去重 + 可用性终筛（沿用原 dy_parse / dy_merge_creators / dy_stamp / dy_useful_filter 的判定）
 *  4) 写已有仓库的 state/dy-<date>.json（只替换 state 文件，后续 render 由原来的 render.js 做）
 *
 * 运行（计划任务里）：
 *   ego-browser nodejs -e "await import('file:///C:/Users/Q/Documents/deepseek-harness/default-workspace/eggbao-ego/dy_sweep_ego.mjs')"
 * 参数从环境变量取：EGG_EGO_HOME（默认 C:/Users/Q/AppData/Roaming/alma/workspaces/default）、
 *   EGG_DEGO_MODE=evening|morning（只影响日志），E同时可通过 EGG_DAY 指定日期。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 默认 HOME 取脚本所在的仓库（脚本在 <home>/saibodan/dy_sweep_ego.mjs）：
// ego-browser 的 nodejs 运行时拿不到 bash 传进去的 EGG_EGO_HOME（实测 undefined），
// 所以改成按脚本自身位置定位，避免又写到 default\saibodan 里去。
const SCRIPT_SAIBODAN = path.dirname(fileURLToPath(import.meta.url));
const HOME = (process.env.EGG_EGO_HOME || path.dirname(SCRIPT_SAIBODAN)).replace(/\\/g, '/');
const SAIBODAN = path.join(HOME, 'saibodan');
const D = process.env.EGG_DAY || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const MODE = process.env.EGG_EGO_MODE || 'evening';

const CACHE = path.join(SAIBODAN, '.cache');
fs.mkdirSync(CACHE, { recursive: true });

function log(...a) { console.log('[dy-ego]', ...a); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KEYWORDS = [
  '薅羊毛', '薅token', 'token羊毛', '赛博鸡蛋', '赛博token', '赛博',
  '鸡蛋', '免费token', '免费额度', '白嫖ai', 'ai羊毛', '大模型免费',
];

const LISTJS = `(()=>{const P=String.fromCharCode(124);const out=[];const seen={};for(const a of document.querySelectorAll("a")){const h=a.getAttribute("href")||"";if(h.indexOf("/video/")<0)continue;const id=h.split("/video/")[1].split("?")[0];if(seen[id])continue;const img=a.querySelector("img");const alt=((img&&img.getAttribute("alt"))||"").replace(/\\s+/g," ").trim();const txt=(a.innerText||"").replace(/\\s+/g," "+P+" ").trim();if(txt.indexOf("置顶")===0)continue;seen[id]=1;out.push({id:id,alt:alt.slice(0,120),likes:parseInt(txt,10)||0})}return JSON.stringify(out)})()`;
const DTJS = `(()=>{const b=document.body.innerText;const t=(b?b:"").replace(/\\s+/g," ");const m=t.match(/发布时间[：:] *([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2})/);if(m)return m[1];return ""})()`;

function tsParse(s) {
  // "YYYY-MM-DD HH:MM" → +08:00 毫秒
  const m = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
  if (!m) return NaN;
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`).getTime();
}

// ---------- 1) 关键词搜索 ----------
async function keywordSweep(page3) {
  const done = [];
  const t0 = Date.now();
  const BUDGET = 8 * 60 * 1000;
  for (const kw of KEYWORDS) {
    if (Date.now() - t0 > BUDGET) { log('关键词预算到，跳过剩余', KEYWORDS.length - done.length); break; }
    const url = 'https://www.douyin.com/search/' + encodeURIComponent(kw) + '?publish_time=1';
    await page3.goto(url);
    await sleep(9000);
    const raw = await page3.evaluate(`(()=>{const P=String.fromCharCode(124);const out=[];for(const e of document.querySelectorAll("[id^=waterfall_item_]")){const id=e.id.replace("waterfall_item_","");const t=(e.innerText||"").replace(/\\n+/g," "+P+" ").trim();if(t.length<25)continue;if(t.length>900)continue;out.push({id:id,t:t})}return JSON.stringify(out)})()`);
    let arr = [];
    try { arr = JSON.parse(raw || '[]'); } catch (e) {}
    done.push({ kw, n: arr.length, arr });
    log(`关键词 ${kw}: ${arr.length} 张卡片`);
    await sleep(4000 + Math.floor(Math.random() * 3000));
  }
  return done;
}

// ---------- 2) 博主主页 + 真视频页发布时间 ----------
function loadCreators() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(SAIBODAN, 'creators.json'), 'utf8'));
    return (j.creators || []).filter((x) => x.sec_uid);
  } catch (e) { return []; }
}

async function creatorSweep(page3) {
  const out = [];
  const creators = loadCreators();
  for (const c of creators) {
    log(`博主 ${c.name} 主页…`);
    await page3.goto('https://www.douyin.com/user/' + c.sec_uid);
    await sleep(9000);
    // 滚一下加载更多
    for (let i = 0; i < 2; i++) { try { await page3.mouse.wheel(0, 1200); } catch (e) {} await sleep(2000); }
    let list = [];
    try { list = JSON.parse(await page3.evaluate(LISTJS)); } catch (e) { list = []; }
    log(`  作品 ${list.length} 条，查前 6 条发布时间`);
    for (const v of list.slice(0, 6)) {
      await page3.goto('https://www.douyin.com/video/' + v.id);
      await sleep(6500);
      let dt = '';
      try { dt = (await page3.evaluate(DTJS) || '').trim(); } catch (e) {}
      if (dt) {
        out.push({ author: c.name, id: v.id, publishedAt: dt, likes: v.likes || 0, title: (v.alt || '').replace(/^[^：:]*[：:]/,'').trim() });
        log(`    ${v.id} → ${dt}`);
      } else {
        log(`    ${v.id} → （无发布时间）`);
      }
    }
  }
  return out;
}

// ---------- 3) 组装 dy-<date>.json（沿用原判定口径） ----------
const CARD = /^(\d{2}:\d{2})\s*\|\s*(\d+)\s*\|\s*([\s\S]+?)\s*\|\s*@([^|]+?)\s*\|\s*·?\s*([^|]*?)\s*$/;
const NOISE = /备案|许可证|举报|版权|营业执照|用户服务协议|下载抖音|充值|壁纸|通知|消息|投稿/;
const OFFTOPIC = /抖音钱包|摇一摇|红包|打车|外卖|信用卡|贷款|彩票|股票|减肥|情感|育儿|带货|直播间|小游戏|短剧/;
const WANT = /(免费|白嫖|羊毛|额度|积分|token|Token|TOKEN|tokens|领取|福利|0元|零成本|限免|送.*(亿|万|刀|美)|daily|每日)/;
const AIISH = /(AI|ai|DeepSeek|deepseek|GLM|glm|Opus|GPT|gpt|Kimi|kimi|Qwen|千问|混元|Hy4|hy4|Claude|模型|大模型|Agent|agent)/;
const KEEP_FREE = /(免费|0\s*元|零成本|白嫖|白送|免绑卡|免\s*Key|领取|限时0|限免|送.{0,6}(亿|万|token)|电信|联通|移动|运营商|福利|活动|白给|开通|赠送)/i;
const DROP = /(开会员|会员才|会员就|教程分享|怎么办|斗法|低价|变现|复刻|克隆.{0,4}废|重两次|以为|吐槽|先别急|抽到|3D白模|接单|省token小妙招)/i;
const TUT = /(保姆级|手把手|教程|合集|盘点|攻略|入门|科普|教你|怎么用|小白|零基础|系列课)/i;

export async function runSweep() {
  const now = Date.now();
  const spaceName = `eggbao douyin ${D}`;
  let task;
  try { task = await createTaskSpace(spaceName); } catch (e) { task = await useTaskSpace(spaceName); }
  const pg = task.page('p1');

  // 关键词
  let kw = [];
  try { kw = await keywordSweep(pg); } catch (e) { log('关键词通道异常', String(e).slice(0, 200)); }

  // 博主
  let creators = [];
  try { creators = await creatorSweep(pg); } catch (e) { log('博主通道异常', String(e).slice(0, 200)); }

  // 解析关键词卡片
  const items = [];
  const seen = new Set();
  for (const { arr } of kw) {
    for (const c of arr) {
      const m = String(c.t || '').match(CARD);
      if (!m) continue;
      const [, dur, plays, body, author, when] = m;
      const title = body.replace(/\s+/g, ' ').trim();
      const a = author.replace(/\s+/g, ' ').trim();
      if (NOISE.test(title) || OFFTOPIC.test(title)) continue;
      if (!WANT.test(title) || !AIISH.test(title)) continue;
      const key = a + '|' + title.slice(0, 40);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        author: a, duration: dur, likes: Number(plays) || 0, postedAgo: (when || '').trim(),
        title, awemeId: c.id, searchUrl: 'https://www.douyin.com/video/' + c.id,
      });
    }
  }
  log('关键词解析出', items.length, '条');

  // 合博主条目（24h 硬过滤）
  const fresh = [];
  const seenId = new Set(items.map((x) => x.awemeId));
  for (const c of creators) {
    const ts = tsParse(c.publishedAt);
    if (isNaN(ts)) continue;
    const h = (now - ts) / 3600e3;
    if (h > 24 || h < -2) continue;
    if (seenId.has(c.id)) continue;
    seenId.add(c.id);
    fresh.push({
      author: c.author, id: c.id, awemeId: c.id, title: c.title, likes: c.likes || 0,
      publishedAt: c.publishedAt, ageHours: Math.round(h * 10) / 10,
      postedAgo: h < 1 ? Math.max(1, Math.round(h * 60)) + '分钟前' : Math.round(h) + '小时前',
      searchUrl: 'https://www.douyin.com/video/' + c.id,
    });
  }
  items.push(...fresh);

  // 去重 + 排序（带真实时间的优先，按时间新→旧，再按赞）
  const uniq = [...new Map(items.map((x) => [x.awemeId || x.searchUrl, x])).values()];
  uniq.sort((a, b) => {
    const ta = tsParse(a.publishedAt || ''), tb = tsParse(b.publishedAt || '');
    if (!isNaN(tb) && !isNaN(ta) && tb !== ta) return tb - ta;
    return (b.likes || 0) - (a.likes || 0);
  });

  // 可用性终筛（与原 dy_useful_filter 同口径）
  const filtered = uniq.filter((it) => {
    const t = it.title || '';
    if (DROP.test(t)) return false;
    if (!KEEP_FREE.test(t)) return false;
    if (TUT.test(t) && !/\d[\d.]*\s*(亿|万|千万|百万)?\s*(token|tokens|额度|积分)|0\s*元|免\s*Key/i.test(t)) return false;
    return true;
  });

  // 写 state（沿用文件名与字段）
  const stateDir = path.join(SAIBODAN, 'state');
  fs.mkdirSync(stateDir, { recursive: true });
  const outFile = path.join(stateDir, `dy-${D}.json`);

  // 与今日已有的 state 合并（幂等追加：同一 awemeId 保留，旧条目不清空 —— 免得重跑时通道抖动把已收条目覆盖掉）
  let mergedPrev = [];
  try {
    if (fs.existsSync(outFile)) {
      const prev = JSON.parse(fs.readFileSync(outFile, 'utf8'));
      mergedPrev = Array.isArray(prev.items) ? prev.items : [];
    }
  } catch (e) {}
  if (mergedPrev.length || filtered.length === 0) {
    const mm = new Map();
    for (const it of [...mergedPrev, ...filtered]) {
      const k = String(it.awemeId || it.id || it.searchUrl || '');
      mm.set(k, it);
    }
    filtered.length = 0;
    // 重新排序：真实时间优先，再按赞
    const arr = [...mm.values()];
    arr.sort((a, b) => {
      const ta = tsParse(a.publishedAt || ''), tb = tsParse(b.publishedAt || '');
      if (!isNaN(tb) && !isNaN(ta) && tb !== ta) return tb - ta;
      return (b.likes || 0) - (a.likes || 0);
    });
    filtered.push(...arr);
    log(`合并今日已有 ${mergedPrev.length} 条 → 共 ${filtered.length} 条`);
  }
  const out = {
    date: D,
    fetchedAt: new Date().toISOString(),
    source: 'ego lite 关键词搜索 + 博主主页 + 真视频页发布时间核验（24h 硬过滤）',
    count: filtered.length,
    droppedVsYesterday: 0,
    prevDate: null,
    items: filtered,
    mergedAt: new Date().toISOString(),
    verifiedAt: new Date().toISOString(),
    droppedByAge: 0,
  };
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
  log(`写 ${outFile}：${filtered.length} 条`);
  filtered.forEach((it) => log(`  · ${it.author}｜${it.postedAgo}｜${(it.title || '').slice(0, 50)}`));

  try { await task.finish({ keep: [] }); } catch (e) {}
  return outFile;
}

// ego-browser nodejs -e "await import('...')" 下 process.argv[1] 不可靠：只要被 import 且没别的入口就直接跑。
const invokedDirect = !!(process.argv[1] && /dy_sweep_ego\.mjs$/.test(process.argv[1].replace(/\\/g, '/')));
const isMain = invokedDirect || process.argv.length <= 2 || !process.argv[1];
if (isMain) {
  runSweep().then((f) => console.log('[dy-ego] done', f)).catch((e) => { console.error('[dy-ego] ERROR', e); process.exit(1); });
}
