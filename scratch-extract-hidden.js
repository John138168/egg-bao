const fs = require('fs');
const path = require('path');
const dir = 'C:/Users/Q/AppData/Local/Google/Chrome/User Data/Default/Local Storage/leveldb';
const files = fs.readdirSync(dir).filter(f => /\.(ldb|log)$/.test(f));
const pat = Buffer.from('eggbao', 'utf16le');
let best = null;
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f));
  let i = buf.indexOf(pat);
  while (i >= 0) {
    const seg = buf.slice(i, i + 300000).toString('utf16le');
    const s = seg.indexOf('{"');
    if (s >= 0) {
      const t = seg.slice(s);
      let d = 0, end = -1;
      for (let k = 0; k < t.length; k++) {
        if (t[k] === '{') d++;
        else if (t[k] === '}') { d--; if (d === 0) { end = k + 1; break; } }
      }
      if (end > 0) {
        try {
          const j = JSON.parse(t.slice(0, end));
          const n = Object.keys(j).length;
          if (n > 0 && (!best || n > Object.keys(best).length)) best = j;
        } catch (e) {}
      }
    }
    i = buf.indexOf(pat, i + 1);
  }
}
if (!best) { console.log('NOT FOUND'); process.exit(1); }
console.log('解析到隐藏条目: ' + Object.keys(best).length);
fs.writeFileSync(path.join(__dirname, '.cache', 'hidden-from-browser.json'), JSON.stringify(best, null, 1));
console.log('已写 .cache/hidden-from-browser.json');
