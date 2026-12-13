#!/usr/bin/env bash
# 抓「跟踪博主」(creators.json) 主页最新作品，带 /video/<id> 真直链，并入 state/dy-<date>.json
# 用法：bash scrape_creators.sh [YYYY-MM-DD]
set -u
cd "$(dirname "$0")" || exit 1
D=${1:-$(date +%F)}
[ -f creators.json ] || { echo "[creators] 无 creators.json，跳过"; exit 0; }
mkdir -p .cache state

JS='(()=>{const l=document.querySelector("[data-e2e=\"user-post-list\"]");if(!l)return "[]";const as=[...l.querySelectorAll("a[href*=\"/video/\"]")];const seen={};const out=[];for(const a of as){const h=(a.getAttribute("href")||"").split("?")[0];if(h.indexOf("/video/")<0||seen[h])continue;seen[h]=1;const txt=(a.innerText||"").replace(/\s+/g," ").trim();if(txt.indexOf("置顶")===0)continue;const img=a.querySelector("img");out.push({id:h.slice(h.indexOf("/video/")+7),alt:(img&&img.getAttribute("alt")||""),txt:txt.slice(0,60)})}return JSON.stringify(out.slice(0,8))})()'

rm -f .cache/cr_*.json 2>/dev/null
node -e 'const c=require("./creators.json");(c.creators||[]).forEach(x=>{if(x.sec_uid)console.log(x.name+"\t"+x.sec_uid)})' | while IFS=$'\t' read -r name uid; do
  [ -z "${uid:-}" ] && continue
  tab=$(alma browser open "https://www.douyin.com/user/$uid" 2>/dev/null | sed -n 's/.*\[\([0-9]*\)\].*/\1/p')
  [ -z "$tab" ] && { echo "[creators] $name 打不开主页，跳过"; continue; }
  sleep 12
  alma browser eval "$tab" "$JS" 2>/dev/null | tr -d '\r' > ".cache/cr_$name.json"
  echo "[creators] $name -> $(wc -c < ".cache/cr_$name.json") 字节"
done

node -e '
const fs=require("fs"),path=require("path");const D=process.argv[1];
const dir=".cache";const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>/^cr_.*\.json$/.test(f)):[];
let all=[];for(const f of files){let a=[];try{a=JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"))}catch(e){a=[]}const author=f.replace(/^cr_/,"").replace(/\.json$/,"");for(const y of a){if(!y||!y.id)continue;const alt=(y.alt||"").replace(/^[^：:]*[：:]/,"").trim();const title=alt.split("\n")[0].trim();if(!title)continue;const dm=title.match(/(\d{1,2})月(\d{1,2})日/);const dp=D.split("-");if(dm&&!(dm[1]===dp[1]&&dm[2]===dp[2]))continue;const m=(y.txt||"").match(/^(\d+)\s/);all.push({author,title,likes:m?+m[1]:0,postedAgo:"主页",searchUrl:"https://www.douyin.com/video/"+y.id,source:"博主"})}}
const p="state/dy-"+D+".json";let j={items:[]};try{j=JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){}j.items=j.items||[];const ex=new Set(j.items.map(i=>i.searchUrl));let n=0;for(const it of all){if(!ex.has(it.searchUrl)){j.items.unshift(it);ex.add(it.searchUrl);n++}}
fs.writeFileSync(p,JSON.stringify(j,null,2));console.log("[creators] 合并 "+n+" 条主页作品，共 "+j.items.length+" 条");
' "$D"
