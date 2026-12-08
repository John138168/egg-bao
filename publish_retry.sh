#!/usr/bin/env bash
# 补推看门狗：白天/晚上定时跑，若今天的页面还没上远端，就反复补推
# 依赖 run_danbao.sh 把 push_pending 标记留在 saibodan/state/ 下
set -u
cd "$(dirname "$0")" || exit 1
LOG="state_cron.log"
D=$(date +%F)
STAMP=$(date '+%F %T')
echo "[retry $STAMP] 检查 $D" >> "$LOG"

# 0) 断网自愈：Wi-Fi 没连/没网就先连上
bash ensure_net.sh >/dev/null 2>&1 || true

# 1) 如果今天的页面还没生成本地文件，先完整跑一遍流水线
if [ ! -f "docs/$D.html" ]; then
  echo "[retry $STAMP] 本地无 docs/$D.html，先跑 run_danbao.sh" >> "$LOG"
  bash run_danbao.sh >> "$LOG" 2>&1
fi

# 2) 判断是否需要补推
need=""
if [ -f "saibodan/state/push_pending" ]; then need="push_pending"; fi
if [ -n "$(git status --porcelain)" ]; then need="${need} dirty"; fi
local_head=$(git rev-parse HEAD 2>/dev/null)
GX0="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy="
remote_head=$(git $GX0 ls-remote origin -h refs/heads/master 2>/dev/null | awk '{print $1}')
[ "$local_head" != "$remote_head" ] && need="${need} diverged"

if [ -z "$need" ]; then
  echo "[retry $STAMP] 无需补推（本地=远端 $local_head）" >> "$LOG"
  exit 0
fi

echo "[retry $STAMP] 需要补推:$need" >> "$LOG"
export GIT_TERMINAL_PROMPT=0
pushed=""
for attempt in 1 2 3; do
  for P in DIRECT 7897; do
    if [ "$P" = "DIRECT" ]; then
      GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy= -c http.version=HTTP/1.1 -c http.lowSpeedLimit=1 -c http.lowSpeedTime=60"
    else
      GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy=http://127.0.0.1:$P -c http.version=HTTP/1.1 -c http.lowSpeedLimit=1 -c http.lowSpeedTime=60"
    fi
    git $GX pull -q --no-rebase -X ours origin master >> "$LOG" 2>&1
    if git $GX push -q origin master >> "$LOG" 2>&1; then
      echo "[retry $STAMP] 补推成功($P 第${attempt}轮)" >> "$LOG"
      rm -f "saibodan/state/push_pending" 2>/dev/null
      pushed=1; break 2
    fi
  done
  sleep 10
done
if [ -z "$pushed" ]; then
  echo "[retry $STAMP] git 补推失败，试 API 兜底" >> "$LOG"
  if node gh_api_push.js >> "$LOG" 2>&1; then
    echo "[retry $STAMP] API 补推成功" >> "$LOG"
    rm -f "saibodan/state/push_pending" 2>/dev/null
    pushed=1
  fi
fi
[ -z "$pushed" ] && echo "[retry $STAMP] 补推仍失败，留待下一轮" >> "$LOG"
echo "[retry $STAMP] 结束 local=$(git rev-parse --short HEAD) remote=$(git rev-parse --short origin/master 2>/dev/null)" >> "$LOG"
