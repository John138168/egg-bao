#!/usr/bin/env bash
# 抖音巡检一条龙（纯脚本，不依赖大模型）
# 用法：bash dy_sweep.sh [morning|evening]
# morning：只抓+落盘+推送，供 09:00 GitHub Actions 渲染
# evening：抓完再本地渲染 md/html 一起推
set -u
cd "$(dirname "$0")" || exit 1
MODE="${1:-morning}"
# alma CLI 不在 Git bash 的 login PATH 里（只在 PowerShell PATH 中），这里兜底找到它
if ! command -v alma >/dev/null 2>&1; then
  _ALMA="$(cygpath -u "$LOCALAPPDATA" 2>/dev/null || echo /c/Users/Q/AppData/Local)/Alma/bin/alma.cmd"
  if [ -f "$_ALMA" ]; then
    alma() { cmd.exe //c "$(cygpath -w "$_ALMA")" "$@" 2>&1 | tr -d '\r'; }
  fi
fi
D=$(date +%F)
KEYWORDS=(
  "%E8%96%85%E7%BE%8A%E6%AF%9B"              # 薅羊毛
  "%E8%96%85token"                          # 薅token
  "token%E7%BE%8A%E6%AF%9B"                 # token羊毛
  "%E8%B5%9B%E5%8D%9A%E9%B8%A1%E8%9B%8B"    # 赛博鸡蛋
  "%E8%B5%9B%E5%8D%9Atoken"                 # 赛博token
  "%E8%B5%9B%E5%8D%9A"                      # 赛博
  "%E9%B8%A1%E8%9B%8B"                      # 鸡蛋
  "%E5%85%8D%E8%B4%B9token"                 # 免费token
  "%E5%85%8D%E8%B4%B9%E9%A2%9D%E5%BA%A6"    # 免费额度
  "%E7%99%BD%E5%AC%96ai"                    # 白嫖ai
  "ai%E7%BE%8A%E6%AF%9B"                    # ai羊毛
  "%E5%A4%A7%E6%A8%A1%E5%9E%8B%E5%85%8D%E8%B4%B9"  # 大模型免费
)
EX='(()=>{const P=String.fromCharCode(124);const out=[];const seen={};const bad=["备案","许可证","举报","版权","营业执照","用户服务协议"];for(const e of document.querySelectorAll("[id^=waterfall_item_]")){const id=e.id.replace("waterfall_item_","");if(seen[id])continue;let t=(e.innerText||"").replace(/\n+/g," "+P+" ").trim();if(t.length<25)continue;if(t.length>900)continue;let hit=false;for(const w of bad){if(t.indexOf(w)>=0){hit=true;break}}if(hit)continue;seen[id]=1;out.push({id:id,t:t})}return JSON.stringify(out)})()'
# 真视频页取「发布时间：YYYY-MM-DD HH:MM」（搜索卡片只有「13小时前」这种相对文案，不可信）
DTJS='(()=>{const b=document.body.innerText;const t=(b?b:"").replace(/\s+/g," ");const m=t.match(/发布时间[：:] *([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2})/);if(m)return m[1];return ""})()'

mkdir -p .cache state
# 每次跑批清缓存：跨天复用会把「13小时前」的旧卡片当成今天新闻反复吐出来（12-15 事故根因）
TS=$(date +%s)
[ -f .cache/dy_all.jsonl ] && mv .cache/dy_all.jsonl ".cache/dy_all.jsonl.bak-$TS"
rm -f .cache/dy.json

# 1) 浏览器必须连着；没连就自动把 Chrome 拉起来，等扩展连上
connected() { alma browser status 2>/dev/null | grep -q '"connected": true'; }
if ! connected; then
  echo "[*] 扩展没连，自动启动 Chrome…"
  CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
  [ -f "$CHROME" ] || CHROME="/c/Program Files (x86)/Google/Chrome/Application/chrome.exe"
  if [ -f "$CHROME" ]; then
    "$CHROME" --new-window "https://www.douyin.com/" >/dev/null 2>&1 &
    for i in $(seq 1 20); do
      sleep 2
      if connected; then echo "[*] 扩展已连上（第 ${i} 次检查）"; break; fi
    done
  else
    echo "[x] 找不到 chrome.exe"
  fi
fi
if ! connected; then
  echo "[x] Alma 浏览器扩展没连上（Chrome 没开或扩展掉了），抖音抓不了"
  exit 2
fi

# 2) 取一个可用标签页（优先复用 douyin 标签，没有就新开）
TAB=$(alma browser tabs 2>/dev/null | grep -o '^  \[[0-9]*\]' | head -1 | tr -dc '0-9')
if [ -z "$TAB" ]; then
  TAB=$(alma browser open "https://www.douyin.com/" 2>/dev/null | sed -n 's/^Tab created: \[\([0-9]*\)\].*/\1/p')
fi
if [ -z "$TAB" ]; then
  echo "[x] 拿不到浏览器标签页句柄"
  exit 3
fi
echo "[*] 用标签页 $TAB 抓 $D"

# 3) 逐个关键词扫（结果追加到缓存，dy_parse.js 负责去重）
#    12-15 起加节流：连扫会被抖音拦成验证/空页，空页重试一次并降速
for kw in "${KEYWORDS[@]}"; do
  for try in 1 2; do
    alma browser goto "$TAB" "https://www.douyin.com/search/$kw?publish_time=1" >/dev/null 2>&1
    sleep 9
    LEN=$(alma browser eval "$TAB" "document.body.innerText.length" 2>/dev/null | tail -1 | tr -dc '0-9')
    if [ -z "${LEN:-}" ]; then LEN=0; fi
    if [ "$LEN" -ge 200 ]; then break; fi
    echo "  ! $kw 返回空页($LEN 字节)，被限流，等 45s 重试"
    sleep 45
  done
  alma browser eval "$TAB" "$EX" >> .cache/dy_all.jsonl 2>&1
  echo >> .cache/dy_all.jsonl
  echo "  - $kw 完成"
  sleep 8
done

# 4) 解析（自带跟昨天去重）
node dy_parse.js || exit 4

# 4.5) 抓跟踪博主主页作品(带 /video 直链)并入 dy 数据（best-effort，失败不影响主流程）
bash scrape_creators.sh "$D" >/dev/null 2>&1 || true

# 4.6) 可用性终筛：只留能落地的免费羊毛（剔教程/开会员/吐槽/传闻）
RUN_TS=$(date +%s) node dy_useful_filter.js "$D" || true

# 4.7) 真实发布时间核验：逐条打开真视频页抓「发布时间」，>24h 或取不到日期一律剔除
: > .cache/_stamps.tsv
node dy_stamp.js list "$D" > .cache/_todo.tsv 2>/dev/null || true
if [ -s .cache/_todo.tsv ]; then
  STAB=$(alma browser open "https://www.douyin.com/" 2>/dev/null | sed -n 's/.*\[\([0-9]*\)\].*/\1/p')
  if [ -z "${STAB:-}" ]; then STAB="$TAB"; fi
  while IFS=$'\t' read -r idx aid; do
    [ -z "${aid:-}" ] && continue
    alma browser goto "$STAB" "https://www.douyin.com/video/$aid" >/dev/null 2>&1
    sleep 6
    DT=$(alma browser eval "$STAB" "$DTJS" 2>/dev/null | tr -d '\r' | tail -1)
    printf '%s\t%s\n' "$idx" "$DT" >> .cache/_stamps.tsv
    echo "  · 时间核验 $aid → ${DT:-（空）}"
  done < .cache/_todo.tsv
fi
node dy_stamp.js apply "$D" || true

# 5) 拷进蛋报仓库
cp "state/dy-$D.json" ../egg-daily/saibodan/state/ || exit 5

# 6) AIHOT（Docker 没起就自动起，取完数据把自己起的关掉）
STARTED=0
if ! docker info >/dev/null 2>&1; then
  echo "[*] Docker 没起，自动启动..."
  powershell -Command "Start-Process 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe'" >/dev/null 2>&1
  for i in $(seq 1 30); do
    docker info >/dev/null 2>&1 && break
    sleep 5
  done
  STARTED=1
fi
if docker info >/dev/null 2>&1; then
  bash ../egg-daily/aihot-bridge.sh > "../egg-daily/aihot/$D.json" 2>/dev/null && echo "[*] AIHOT 已更新"
else
  echo "[!] Docker 起不来，跳过 AIHOT"
fi
# 用完就关（委托方 12-06 明令：不管谁起的，用完一律关掉）
taskkill //F //T //IM "Docker Desktop.exe" >/dev/null 2>&1
echo "[*] Docker 已关闭"

# 7) 晚报模式顺手渲染
if [ "$MODE" = "evening" ]; then
  ( cd ../egg-daily && node render.js "$D" >/dev/null 2>&1 && node render_html.js "$D" >/dev/null 2>&1 && echo "[*] md/html 已重渲" )
fi

# 8) 推送
cd ../egg-daily || exit 6
git add -A
git reset -q -- work 2>/dev/null
git reset -q -- 'render_html.js.bak-*' 2>/dev/null
if [ -n "$(git status --porcelain)" ]; then
  git -c user.name="John138168" -c user.email="49862001+John138168@users.noreply.github.com" commit -q -m "chore: $D 抖音$MODE 巡检"
  export GIT_TERMINAL_PROMPT=0
  # 通道：直连 -> 7897；openssl 后端 + HTTP/1.1 + 低速容忍；6 轮 x 两通道，每轮隔 15s
  pushed=""
  for attempt in 1 2 3 4 5 6; do
    for P in DIRECT 7897; do
      if [ "$P" = "DIRECT" ]; then
        GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy= -c http.version=HTTP/1.1 -c http.lowSpeedLimit=1 -c http.lowSpeedTime=60"
      else
        GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy=http://127.0.0.1:$P -c http.version=HTTP/1.1 -c http.lowSpeedLimit=1 -c http.lowSpeedTime=60"
      fi
      git $GX pull -q --no-rebase -X ours origin master >/dev/null 2>&1
      if git $GX push -q origin master >/dev/null 2>&1; then echo "[✓] 已推送(${P},第${attempt}轮)"; pushed=1; break 2; fi
    done
    sleep 15
  done
  # git 协议走不通时，改走 GitHub REST API
  if [ -z "$pushed" ]; then
    echo "git 推送失败，改走 GitHub API 兜底…"
    if node gh_api_push.js; then echo "[✓] API 推送成功"; pushed=1; fi
  fi
  [ -z "$pushed" ] && echo "[!] 推送失败(含 API 兜底，等 Actions 兜底)"
  unset GIT_TERMINAL_PROMPT
else
  echo "[*] 无变化，跳过提交"
fi
echo "[✓] $D 抖音$MODE 巡检完成"
