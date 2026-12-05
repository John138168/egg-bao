// 蛋报配色：深色 → 暖米/奶油金（对齐赛博鸡蛋 saibodan 风格）
// 纯色值映射，不改布局。跑完可删。
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'render_html.js');
let s = fs.readFileSync(file, 'utf8');

const map = [
  // ---- 背景 / 面板 ----
  ['#0a0d13', '#f3ecdd'], // body 背景
  ['#0d1219', '#efe4cf'],
  ['#0f1520', '#efe4cf'],
  ['#10151d', '#fdf9ef'],
  ['#11161f', '#fffdf6'],
  ['#141a24', '#fffdf6'],
  ['#131b25', '#faf4e6'],
  ['#0f1f1b', '#f8f0dc'],
  ['#132029', '#f6ecd6'],
  ['#16202e', '#f0e6d2'],
  ['#171f2b', '#fdf9ef'],
  ['#1a140e', '#f8efdd'],
  ['#1a1214', '#f7e6dc'],
  ['#1b2a33', '#f4e8d2'],
  ['#241417', '#f0d8cc'],
  // ---- 边框 ----
  ['#161d28', '#e6d9bd'],
  ['#1d2534', '#e8dcc0'],
  ['#1d2634', '#e8dcc0'],
  ['#1e2735', '#e6d9bd'],
  ['#22303f', '#ddceb0'],
  ['#243040', '#d8c6a4'],
  ['#26303f', '#ddceb0'],
  ['#2a3444', '#ddceb0'],
  ['#2a3b4d', '#cdb890'],
  ['#2a4a52', '#c9a24b'],
  ['#2b3444', '#ddceb0'],
  ['#24404a', '#d2b878'],
  ['#1f4a45', '#d9c08a'],
  ['#1f4a3f', '#d9c08a'],
  ['#33465c', '#c9b48c'],
  ['#2f4460', '#c9a24b'],
  ['#3a4453', '#cbb98f'],
  ['#4a3d1c', '#d4b06a'],
  ['#3a2b1c', '#d4b06a'],
  ['#4a2028', '#d9a08a'],
  ['#4a2a2a', '#d9a08a'],
  ['#5c3030', '#c46a4a'],
  // ---- 强调 / 金 ----
  ['#5eead4', '#b8860b'],
  ['#8ee9d8', '#a8801f'],
  ['#a3e635', '#d0a020'],
  ['#fbbf24', '#c9971f'],
  ['#d3a26a', '#a8801f'],
  // ---- 文字 ----
  ['#e6ebf5', '#3a2f1c'],
  ['#dfe7f3', '#3a2f1c'],
  ['#c7d2e4', '#5a4a2e'],
  ['#9aa6ba', '#6b5b3e'],
  ['#93a1b5', '#8a7654'],
  ['#8b96ab', '#7a6a4a'],
  ['#7d8798', '#7a6a4a'],
  ['#8b95a6', '#7a6a4a'],
  ['#6b7787', '#8a7654'],
  ['#5b6675', '#9c8a66'],
  ['#93a0b2', '#7a6a4a'],
  ['#b9c6d8', '#5a4a2e'],
  // ---- 红 / 绿 ----
  ['#fb7185', '#c0603a'],
  ['#e08a8a', '#b85a3a'],
  ['#ff9494', '#c0603a'],
  ['#2fbf71', '#6a9a3a'],
  // ---- rgba 阴影 ----
  ['rgba(0,0,0,.5)', 'rgba(120,90,40,.16)'],
  ['rgba(15,21,32,.94)', 'rgba(250,244,230,.96)'],
];

let n = 0;
for (const [a, b] of map) {
  const c = s.split(a).length - 1;
  if (c) { s = s.split(a).join(b); n += c; }
}
fs.writeFileSync(file, s);
console.log('replaced', n, 'color tokens across', map.length, 'rules');