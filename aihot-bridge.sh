#!/bin/bash
# AIHOT → egg-bao 桥接：从 AIHOT 数据库读免费 token 相关文章
# 排除赛博鸡蛋（蛋报直接抓），只取补充信源
# 输出 JSON 数组到 stdout
# 用法：bash aihot-bridge.sh > aihot/2026-12-03.json

PASS=$(grep POSTGRES_PASSWORD /c/Alma/Project/aihot/.env | cut -d= -f2)

# 取最近 3 天发现的文章（published_at 可能为 NULL，用 discovered_at）
docker exec -e PGPASSWORD="$PASS" aihot-db-1 psql -U aihot -d aihot -t -A -F '|' -c "
SELECT a.id || '|' || a.title || '|' || a.url || '|' || s.name || '|' || COALESCE(a.excerpt,'') || '|' || COALESCE(a.published_at::text, a.discovered_at::text)
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE a.discovered_at > now() - interval '3 days'
  AND a.body_status = 'ok'
  AND s.name NOT IN ('赛博鸡蛋', 'Simon Willison', 'HuggingFace Blog')
ORDER BY a.discovered_at DESC
" 2>/dev/null | while IFS='|' read -r id title url source excerpt published; do
  text=$(echo "$title $excerpt $url" | tr '[:upper:]' '[:lower:]')
  if echo "$text" | grep -qiE 'free|免费|credit|token|trial|bonus|signup|no cost|gratis|free tier|free plan|free api|free model|积分|额度|白嫖|羊毛'; then
    printf '%s\n' "{\"id\":\"$(echo "$id" | sed 's/"/\\"/g')\",\"title\":\"$(echo "$title" | sed 's/"/\\"/g')\",\"url\":\"$(echo "$url" | sed 's/"/\\"/g')\",\"source\":\"$(echo "$source" | sed 's/"/\\"/g')\",\"excerpt\":\"$(echo "$excerpt" | sed 's/"/\\"/g')\",\"publishedAt\":\"$published\"}"
  fi
done | node -e "
const lines = require('fs').readFileSync(0,'utf8').trim().split('\n').filter(Boolean);
const items = lines.map(l => JSON.parse(l));
process.stdout.write(JSON.stringify(items, null, 2));
"
