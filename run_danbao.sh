#!/usr/bin/env bash
# egg•BAO 每日流水线：抓取 → 渲染 → 提交推送
# 由 Windows 计划任务 DanbaoDaily 每天 09:00 调起
set -u
cd "$(dirname "$0")" || exit 1
LOG="state_cron.log"
D=$(date +%F)

echo "===== $(date '+%F %T') 开始 $D =====" >> "$LOG"

# 1) 只抓取 + 补官方入口（egg 出页面不需要 magpie 探活/战报，跳过易卡死的 [2/4][3/4]）
( cd saibodan && node scrape.js && node fill_official.js 6 >/dev/null 2>&1 ) >> "$LOG" 2>&1

# 1.5) 官方源头直查（OpenRouter 定价表 / cool-ai-stuff / 有 key 的国内厂商）
node sources/fetch_sources.js "$D" >> "$LOG" 2>&1

# 1.6) AIHOT 补充信源（GetAI Perks / AI Hive 等，抓赛博鸡蛋覆盖不到的平台）
bash aihot-bridge.sh > "aihot/${D}.json" 2>>"$LOG"

# 2) 渲染卡片日报
node render.js "$D" >> "$LOG" 2>&1
node render_html.js "$D" >> "$LOG" 2>&1

# 3) 有变化就提交推送（排除脚手架 work/ 与 .bak；先 pull -X ours 兼容 09:00 Actions 的远端提交）
git add -A
git reset -q -- work 2>/dev/null
git reset -q -- 'render_html.js.bak-*' 2>/dev/null
if [ -n "$(git status --porcelain)" ]; then
  git -c user.name="Alma" -c user.email="alma@local" commit -q -m "chore: egg•BAO $D"
  export GIT_TERMINAL_PROMPT=0
  # schannel 经代理常握手失败 -> 固定 openssl 后端；代理 7897 时好时坏 -> 多轮重试；先 pull -X ours 兼容 09:00 Actions 远端提交
  pushed=""
  for attempt in 1 2 3 4 5 6; do
    # 通道顺序：直连(实测稳定) -> 7897 -> 7890，通了就停
    for P in DIRECT 7897 7890; do
      if [ "$P" = "DIRECT" ]; then
        GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy="
      else
        GX="-c http.sslBackend=openssl -c http.sslVerify=false -c http.proxy=http://127.0.0.1:$P"
      fi
      git $GX pull -q --no-rebase -X ours origin master >> "$LOG" 2>&1
      if git $GX push -q origin master >> "$LOG" 2>&1; then echo "推送成功(${P},第${attempt}轮)" >> "$LOG"; pushed=1; break 2; fi
    done
    sleep 6
  done
  [ -z "$pushed" ] && echo "推送失败(重试用尽,待明日09:00 Actions兜底)" >> "$LOG"
  unset GIT_TERMINAL_PROMPT
else
  echo "无变化，跳过提交" >> "$LOG"
fi

echo "===== $(date '+%F %T') 结束 =====" >> "$LOG"
