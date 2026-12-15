#!/usr/bin/env bash
# 从「跟踪博主」主页抓最新作品，并逐条打开真视频页取「发布时间：YYYY-MM-DD HH:MM」。
# 2026-12-15 新增：抖音搜索页会限流（返回验证空页），主页通道稳定，作为主通道兜底。
# 输出：.cache/creator_stamped.json   [{author,id,title,likes,publishedAt}]
set -u
cd "$(dirname "$0")" || exit 1
_ALMA="/c/Users/Q/AppData/Local/Alma/bin/alma.cmd"
alma() { cmd.exe //c "$(cygpath -w "$_ALMA")" "$@" 2>&1 | tr -d '\r'; }
LIMIT=${1:-5}          # 每个博主看几条最新作品
mkdir -p .cache state
OUT=.cache/creator_stamped.json
: > .cache/_craw.txt

LISTJS='(()=>{const P=String.fromCharCode(124);const out=[];const seen={};for(const a of document.querySelectorAll("a")){const h=a.getAttribute("href")||"";if(h.indexOf("/video/")<0)continue;const id=h.split("/video/")[1].split("?")[0];if(seen[id])continue;const img=a.querySelector("img");const alt=((img&&img.getAttribute("alt"))||"").replace(/\s+/g," ").trim();const txt=(a.innerText||"").replace(/\s+/g," "+P+" ").trim();if(txt.indexOf("置顶")===0)continue;seen[id]=1;out.push({id:id,alt:alt.slice(0,120),likes:parseInt(txt,10)||0})}return JSON.stringify(out)})()'
DTJS='(()=>{const b=document.body.innerText;const t=(b?b:"").replace(/\s+/g," ");const m=t.match(/发布时间[：:] *([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2})/);if(m)return m[1];return ""})()'

node -e 'const c=require("./creators.json");(c.creators||[]).forEach(x=>{if(x.sec_uid)console.log(x.name+"\t"+x.sec_uid)})' |
while IFS=$'\t' read -r name uid; do
  [ -z "${uid:-}" ] && continue
  echo "[creator] $name 主页…"
  tab=$(alma browser open "https://www.douyin.com/user/$uid" 2>/dev/null | sed -n 's/.*\[\([0-9]*\)\].*/\1/p')
  [ -z "$tab" ] && { echo "  ! 打不开"; continue; }
  sleep 12
  alma browser eval "$tab" "$LISTJS" 2>/dev/null | tr -d '\r' > ".cache/cl_$name.json"
  n=$(node -e "try{const a=JSON.parse(require('fs').readFileSync('.cache/cl_$name.json','utf8'));console.log(a.length)}catch(e){console.log(0)}")
  echo "  作品 $n 条，取前 $LIMIT 条查发布时间"
  i=0
  node -e "try{const a=JSON.parse(require('fs').readFileSync('.cache/cl_$name.json','utf8'));a.slice(0,$LIMIT).forEach(x=>console.log(x.id+'\t'+x.likes+'\t'+x.alt.replace(/\t/g,' ')))}catch(e){}" |
  while IFS=$'\t' read -r vid likes alt; do
    [ -z "${vid:-}" ] && continue
    alma browser goto "$tab" "https://www.douyin.com/video/$vid" >/dev/null 2>&1
    sleep 6
    dt=$(alma browser eval "$tab" "$DTJS" 2>/dev/null | tr -d '\r' | tail -1)
    echo "    $vid → ${dt:-（无）} | ${alt:0:40}"
    if [ -n "${dt:-}" ]; then
      printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$vid" "$dt" "$likes" "$alt" >> .cache/_craw.txt
    fi
    i=$((i+1))
  done
done

node - <<'NODE'
const fs=require('fs');
const lines=fs.existsSync('.cache/_craw.txt')?fs.readFileSync('.cache/_craw.txt','utf8').split('\n'):[];
const out=[];
for(const l of lines){ if(!l.trim())continue; const p=l.split('\t'); if(p.length<5)continue;
  out.push({author:p[0],id:p[1],publishedAt:p[2],likes:Number(p[3])||0,title:p[4].replace(/^[^：:]*[：:]/,'').trim()}); }
fs.writeFileSync('.cache/creator_stamped.json',JSON.stringify(out,null,2));
console.log(`[creator] 抓到 ${out.length} 条带真实发布时间`);
NODE
