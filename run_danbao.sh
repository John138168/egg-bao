#!/usr/bin/env bash
# egg•BAO 每日流水线：抓取 → 渲染 → 提交推送
# 由 Windows 计划任务 DanbaoDaily 每天 09:00 调起
set -u
cd "$(dirname "$0")" || exit 1
LOG="state_cron.log"
D=$(date +%F)

echo "===== $(date '+%F %T') 开始 $D =====" >> "$LOG"

# 0) 断网自愈：Wi-Fi 没连/没网就先连上
bash ensure_net.sh >/dev/null 2>&1 || true

# 1) 只抓取 + 补官方入口（egg 出页面不需要 magpie 探活/战报，跳过易卡死的 [2/4][3/4]）
[ -f "saibodan/state/$D.json" ] && cp "saibodan/state/$D.json" "/tmp/eggbao_state_$D.json"
( cd saibodan && node scrape.js && node fill_official.js 6 >/dev/null 2>&1 ) >> "$LOG" 2>&1

# 1.1) 抓取失败闸门（2026-12-20 教训：19:14 断网 -> scrape 落 error state -> 覆盖好数据、渲染空页、推送失败）
#      state 带 error 或 freeApis 为空 -> 还原上一份 state，跳过渲染与推送
if ! node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(j.error||!(j.freeApis||[]).length){console.error("[guard] "+(j.error||"freeApis 为空"));process.exit(1)}' "saibodan/state/$D.json" >> "$LOG" 2>&1; then
  echo "[guard] 赛博鸡蛋抓取失败，还原上一份 state，跳过渲染/推送" >> "$LOG"
  [ -f "/tmp/eggbao_state_$D.json" ] && cp "/tmp/eggbao_state_$D.json" "saibodan/state/$D.json"
  echo "===== $(date '+%F %T') 结束(抓取失败跳过) =====" >> "$LOG"
  exit 3
fi

# 1.5) 官方源头直查（OpenRouter 定价表 / cool-ai-stuff / 有 key 的国内厂商）
node sources/fetch_sources.js "$D" >> "$LOG" 2>&1

# 1.6) （已删）AIHOT / Docker —— 2026-12-19 按委托方要求不再启用；三个榜只用赛博鸡蛋 + 抖音

# 2.5) 抖音终筛复核：dy_sweep.sh 与渲染之间存在时间差（任务串行、跑得慢时尤其），
#      用渲染前的真实时刻再判一次「是不是今天发的」，避免昨天的条目挂在今天的页上。
#      按北京时间 0 点硬切，不依赖 bash 的 TZ。
DJ="$(dirname "$0")/saibodan/state/dy-$D.json"
if [ -f "$DJ" ]; then
  RUN_TS=$(date +%s) node - "$DJ" <<'NODE' >> "$LOG" 2>&1
const fs = require('fs');
const p = process.argv[2];
const runTs = Number(process.env.RUN_TS);
const nowMs = runTs * 1000;
const cutoff = nowMs - 24 * 3600 * 1000;   // 24h 硬窗口（滚动，不按 0 点切）
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
const before = (j.items || []).length;
const toMs = it => {
  if (!it.publishedAt) return NaN;
  const t = Date.parse(String(it.publishedAt).trim().replace(' ', 'T') + (String(it.publishedAt).includes('T') ? '' : '+08:00'));
  return isNaN(t) ? NaN : t;
};
const parseAgo = s => {
  const m = /(\d+)\s*小时前/.exec(s || '');
  if (m) return +m[1];
  if (/(\d+)\s*分钟前/.test(s || '')) return 0;
  if (/刚刚/.test(s || '')) return 0;
  return NaN;
};
j.items = (j.items || []).filter(it => {
  const t = toMs(it);
  if (!isNaN(t)) return t >= cutoff && t <= nowMs + 600000;
  const h = parseAgo(it.postedAgo);
  if (!isNaN(h)) return h <= 24;
  return !/天前/.test(it.postedAgo || '');
}).map(it => {
  // 页面上的「N小时前」按渲染时刻重算，避免早上抓的条目晚上还写「11小时前」
  const t = toMs(it);
  if (!isNaN(t)) {
    const hrs = Math.max(0, Math.floor((nowMs - t) / 3600000));
    it.postedAgo = hrs < 1 ? '刚刚' : hrs + '小时前';
  }
  return it;
});
fs.writeFileSync(p, JSON.stringify(j, null, 2));
console.log('[render-guard] 抖音 ' + before + ' → ' + j.items.length + ' 条（只留 24h 内发布的）');
NODE
fi

# 2) 渲染卡片日报
node render.js "$D" >> "$LOG" 2>&1
node render_html.js "$D" >> "$LOG" 2>&1

# 3) 有变化就提交推送（排除脚手架 work/ 与 .bak；先 pull -X ours 兼容 09:00 Actions 的远端提交）
git add -A
git reset -q -- work 2>/dev/null
git reset -q -- 'render_html.js.bak-*' 2>/dev/null
if [ -n "$(git status --porcelain)" ]; then
  git -c user.name="John138168" -c user.email="49862001+John138168@users.noreply.github.com" commit -q -m "chore: egg•BAO $D"
  export GIT_TERMINAL_PROMPT=0
  # 2026-12-28 加固：先探活本地代理端口，只走真通的；每次 git 操作套硬超时（今天曾一次跑 3.5 小时）；
  # 3 轮 x (直连 + 各可用代理) 后立刻走 API 兜底，不再空转 10 轮。
  PORTS=""
  for cand in 7890 7897 10809 1080 20171; do
    if (exec 3<>/dev/tcp/127.0.0.1/$cand) 2>/dev/null; then PORTS="$PORTS $cand"; fi
  done
  [ -z "$PORTS" ] && PORTS=" 7897"
  echo "可用代理端口:${PORTS}（直连优先）" >> "$LOG"
  BASE="-c http.sslBackend=openssl -c http.sslVerify=false -c http.version=HTTP/1.1 -c http.lowSpeedLimit=1 -c http.lowSpeedTime=8"
  pushed=""
  for attempt in 1 2 3; do
    for P in DIRECT $PORTS; do
      if [ "$P" = "DIRECT" ]; then
        GX="$BASE -c http.proxy="
      else
        GX="$BASE -c http.proxy=http://127.0.0.1:$P"
      fi
      timeout 20 git $GX pull -q --no-rebase -X ours origin master >> "$LOG" 2>&1
      if timeout 35 git $GX push -q origin master >> "$LOG" 2>&1; then echo "推送成功(${P},第${attempt}轮)" >> "$LOG"; pushed=1; break 2; fi
    done
    sleep 5
  done
  if [ -z "$pushed" ]; then
    # git 协议走不通时，改走 GitHub REST API（api.github.com 常仍可达）
    echo "git 推送失败，改走 GitHub API 兜底…" >> "$LOG"
    if node gh_api_push.js >> "$LOG" 2>&1; then
      echo "API 推送成功" >> "$LOG"; pushed=1
    fi
  fi
  if [ -z "$pushed" ]; then
    echo "推送失败(含 API 兜底)—写入 push_pending 标记，等看门狗补推" >> "$LOG"
    date +%s > "saibodan/state/push_pending"
  else
    rm -f "saibodan/state/push_pending" 2>/dev/null
  fi
  # 运行回执：供会话/人一眼确认「今天跑没跑、各榜多少条、推没推上去」
  RCPT=$([ -n "$pushed" ] && echo 1 || echo 0)
  node -e '
const fs=require("fs");
const d=process.argv[1];
let html="";
try{html=fs.readFileSync("docs/"+d+".html","utf8")}catch(e){}
const nums=[...((html||"").matchAll(/kbcnt">(\d+)\s*条</g))].map(m=>+m[1]);
const pick=(label,i)=>{const m=new RegExp(label+"[^<]*</h2>\\s*<span class=\"kbcnt\">(\\d+)").exec(html||"");return m?+m[1]:(nums[i]||0);};
const r={date:d,finishedAt:new Date().toISOString(),top:pick("今日 TOP 榜",0),dy:pick("抖音羊毛榜",1),bigsmall:pick("大小厂福利榜",2),pushed:process.argv[2]==="1"};
fs.writeFileSync("saibodan/state/last_run.json",JSON.stringify(r,null,2));
console.log("[receipt] "+JSON.stringify(r));
' "$D" "$RCPT" >> "$LOG" 2>&1
unset GIT_TERMINAL_PROMPT
else
  echo "无变化，跳过提交" >> "$LOG"
fi

echo "===== $(date '+%F %T') 结束 =====" >> "$LOG"
