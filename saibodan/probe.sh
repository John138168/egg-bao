#!/usr/bin/env bash
# 免费模型健康探测：逐个打本机 magpie 网关，记录 http 码 / 耗时 / 回复片段
# 用法: MODELS="a/b c/d" bash probe.sh out.json
GW=http://127.0.0.1:3425/v1/chat/completions
OUT=${1:-probe.json}
echo "[" > "$OUT"
first=1
for m in ${MODELS}; do
  payload=$(printf '{"model":"%s","messages":[{"role":"user","content":"reply with the single word: ok"}],"max_tokens":16}' "$m")
  res=$(curl -sS -m 90 -w '\n%{http_code}\n%{time_total}' "$GW" \
    -H "Content-Type: application/json" -H "Authorization: Bearer magpie" \
    --data-binary "$payload" 2>&1)
  body=$(printf '%s' "$res" | head -n -2)
  code=$(printf '%s' "$res" | tail -n 2 | head -n 1)
  secs=$(printf '%s' "$res" | tail -n 1)
  snippet=$(printf '%s' "$body" | tr -d '\n' | head -c 160 | sed 's/\\/\\\\/g; s/"/\\"/g')
  [ $first -eq 1 ] || echo "," >> "$OUT"
  first=0
  printf '{"model":"%s","http":"%s","secs":"%s","snippet":"%s"}' "$m" "$code" "$secs" "$snippet" >> "$OUT"
done
echo "]" >> "$OUT"
cat "$OUT"
