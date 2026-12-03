#!/usr/bin/env bash
# 赛博鸡蛋每日流程：抓取 → 开免费线路 → 实测 → 出战报
# 永久过滤名单见 exclude.json（命中的线路不扫描、不接入、不进战报）
set -u
cd "$(dirname "$0")" || exit 1
D=$(date +%F)

echo "[1/4] 抓取 $D"
node scrape.js || exit 1

echo "[1.5/4] 给新条目补官方入口"
node fill_official.js 6 >/dev/null 2>&1

echo "[2/4] 开启免费线路"
for p in zcode; do magpie provider on "$p" >/dev/null 2>&1; done

echo "[3/4] 实测免费模型（已剔除过滤名单）"
EXCL=$(node -e "console.log(require('./exclude.json').providers.join('|'))")
MODELS=$(grep -v '^#' models.txt | grep -v '^$' | grep -vE "^($EXCL)/" | tr '\n' ' ')
MODELS="$MODELS" bash probe.sh "state/probe-$D.json" >/dev/null 2>&1

echo "[4/4] 出战报"
node report.js "$D"
