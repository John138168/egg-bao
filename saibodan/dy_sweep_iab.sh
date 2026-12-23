#!/usr/bin/env bash
# 抖音巡检（iab 版）——用 Alma 侧边浏览器 alma iab，不依赖 Chrome 扩展
# 用法：bash dy_sweep_iab.sh [evening|morning]
set -u
cd "$(dirname "$0")" || exit 1
MODE="${1:-evening}"
D=$(date +%F)
KEYWORDS=(
  "%E5%85%8D%E8%B4%B9token"
  "%E5%85%8D%E8%B4%B9%E9%A2%9D%E5%BA%A6"
  "%E7%99%BD%E5%AC%96ai"
  "ai%E7%BE%8A%E6%AF%9B"
  "%E5%A4%A7%E6%A8%A1%E5%9E%8B%E5%85%8D%E8%B4%B9"
)
EX='(()=>{const out=[];for(const e of document.querySelectorAll("div")){if(e.children.length>6)continue;const t=(e.innerText||"").replace(/\n+/g," | ").trim();if(t.length>25&&t.length<900)out.push(t)}const u=[...new Set(out)].filter(t=>!/备案|许可证|举报|版权|营业执照|用户服务协议/.test(t));return JSON.stringify(u)})()'

mkdir -p .cache state

echo "[*] iab 抖音扫描 $D ($MODE)"
for kw in "${KEYWORDS[@]}"; do
  alma iab goto "https://www.douyin.com/search/$kw?publish_time=1" >/dev/null 2>&1
  sleep 7
  alma iab eval "$EX" 2>/dev/null | grep '^\[.*\]$' >> .cache/dy_all.jsonl
  echo >> .cache/dy_all.jsonl
  echo "  - $kw 完成"
done

# 解析（并集去重 + ≤20h 过滤）
node dy_parse.js "$D" || exit 4

# 跟踪博主主页作品（带 /video 真直链），用 iab 打开
if [ -f creators.json ]; then
  JS='(()=>{const l=document.querySelector("[data-e2e=\"user-post-list\"]");if(!l)return "[]";const as=[...l.querySelectorAll("a[href*=\"/video/\"]")];const seen={};const out=[];for(const a of as){const h=(a.getAttribute("href")||"").split("?")[0];if(h.indexOf("/video/")<0||seen[h])continue;seen[h]=1;const txt=(a.innerText||"").replace(/\s+/g," ").trim();if(txt.indexOf("置顶")===0)continue;const img=a.querySelector("img");out.push({id:h.slice(h.indexOf("/video/")+7),alt:(img&&img.getAttribute("alt")||""),txt:txt.slice(0,60)})}return JSON.stringify(out.slice(0,8))})()'
  rm -f .cache/cr_*.json 2>/dev/null
  node -e 'const c=require("./creators.json");(c.creators||[]).forEach(x=>{if(x.sec_uid)console.log(x.name+"\t"+x.sec_uid)})' | while IFS=$'\t' read -r name uid; do
    [ -z "${uid:-}" ] && continue
    alma iab goto "https://www.douyin.com/user/$uid" >/dev/null 2>&1
    sleep 12
    alma iab eval "$JS" 2>/dev/null | grep '^\[.*\]$' > ".cache/cr_$name.json"
    echo "[creators] $name -> $(wc -c < ".cache/cr_$name.json") 字节"
  done
  # 合并博主作品进 state/dy-<D>.json
  node -e '
const fs=require("fs"),path=require("path");const D=process.argv[1];
const dir=".cache";const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>/^cr_.*\.json$/.test(f)):[];
let all=[];for(const f of files){let a=[];try{a=JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"))}catch(e){a=[]}const author=f.replace(/^cr_/,"").replace(/\.json$/,"");for(const y of a){if(!y||!y.id)continue;const alt=(y.alt||"").replace(/^[^：:]*[：:]/,"").trim();const title=alt.split("\n")[0].trim();if(!title)continue;const dm=title.match(/(\d{1,2})月(\d{1,2})日/);const dp=D.split("-");if(dm&&!(dm[1]===dp[1]&&dm[2]===dp[2]))continue;const m=(y.txt||"").match(/^(\d+)\s/);all.push({author,title,likes:m?+m[1]:0,postedAgo:"主页",searchUrl:"https://www.douyin.com/video/"+y.id,source:"博主"})}}
const p="state/dy-"+D+".json";let j={items:[]};try{j=JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){}j.items=j.items||[];const ex=new Set(j.items.map(i=>i.searchUrl));let n=0;for(const it of all){if(!ex.has(it.searchUrl)){j.items.unshift(it);ex.add(it.searchUrl);n++}}
fs.writeFileSync(p,JSON.stringify(j,null,2));console.log("[creators] 合并 "+n+" 条主页作品，共 "+j.items.length+" 条");
' "$D"
fi

# 可用性终筛：只留能落地的免费羊毛（剔教程/开会员/吐槽/传闻）
node dy_useful_filter.js "$D" || true

# 拷进蛋报仓库
cp "state/dy-$D.json" ../egg-daily/saibodan/state/ || exit 5

# 重渲（晚报）
if [ "$MODE" = "evening" ]; then
  ( cd ../egg-daily && node render.js "$D" >/dev/null 2>&1 && node render_html.js "$D" >/dev/null 2>&1 && echo "[*] md/html 已重渲" )
fi

# 推送
cd ../egg-daily || exit 6
git add -A
git reset -q -- work 2>/dev/null
git reset -q -- 'render_html.js.bak-*' 2>/dev/null
if [ -n "$(git status --porcelain)" ]; then
  git -c user.name="John138168" -c user.email="49862001+John138168@users.noreply.github.com" commit -q -m "chore: $D 抖音$MODE 重扫(iab)"
  export GIT_TERMINAL_PROMPT=0
  pushed=""
  for attempt in 1 2 3 4 5 6; do
    GX="-c http.sslBackend=openssl -c http.sslVerify=false"
    git $GX pull -q --no-rebase -X ours origin master >/dev/null 2>&1
    if git $GX push -q origin master >/dev/null 2>&1; then echo "[✓] 已推送(直连 第${attempt}轮)"; pushed=1; break; fi
    if git $GX -c http.proxy=http://127.0.0.1:7897 push -q origin master >/dev/null 2>&1; then echo "[✓] 已推送(7897 第${attempt}轮)"; pushed=1; break; fi
    sleep 6
  done
  [ -z "$pushed" ] && echo "[!] 推送失败，等 Actions 兜底"
  unset GIT_TERMINAL_PROMPT
else
  echo "[*] 无变化，跳过提交"
fi
echo "[✓] $D 抖音$MODE 巡检(iab)完成"
