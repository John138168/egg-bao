#!/usr/bin/env bash
# 断网自愈：检查 Wi-Fi 是否连上，没连就按优先级依次尝试已保存的配置
set -u
LOG="$(dirname "$0")/state_cron.log"
STAMP=$(date '+%F %T')

is_connected() {
  netsh wlan show interfaces 2>/dev/null | iconv -f GBK -t UTF-8 2>/dev/null | grep -qE "状态 *: *已连接|State *: *connected"
}

has_internet() {
  curl -s -o /dev/null --ipv4 --noproxy '*' --connect-timeout 6 --max-time 10 https://api.github.com/rate_limit && return 0
  curl -s -o /dev/null --ipv4 --noproxy '*' --connect-timeout 6 --max-time 10 https://www.baidu.com && return 0
  return 1
}

echo "[net $STAMP] 检查网络" >> "$LOG"
if is_connected && has_internet; then
  echo "[net $STAMP] Wi-Fi 已连且有网，跳过" >> "$LOG"
  exit 0
fi

if is_connected; then
  echo "[net $STAMP] Wi-Fi 已连但无网，先重连一次" >> "$LOG"
  netsh wlan disconnect >/dev/null 2>&1
  sleep 2
fi

SSIDS=("458")
for s in "${SSIDS[@]}"; do
  echo "[net $STAMP] 尝试连接 $s" >> "$LOG"
  netsh wlan connect name="$s" >/dev/null 2>&1
  for i in $(seq 1 10); do
    sleep 3
    if is_connected && has_internet; then
      echo "[net $STAMP] 已连接 $s 且有网" >> "$LOG"
      exit 0
    fi
  done
  echo "[net $STAMP] $s 连不上或没网" >> "$LOG"
done

echo "[net $STAMP] 所有 Wi-Fi 都失败，留待人工/下次重试" >> "$LOG"
exit 1
