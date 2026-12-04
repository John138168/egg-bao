#!/usr/bin/env node
/**
 * 建 deal 索引：sitemap 里所有 /deals/ 页面 → { slug, url, title }
 * 输出 state/deals-index.json
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PROXY = process.env.SAIBODAN_PROXY || 'http://127.0.0.1:7897';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
const OUT = path.join(__dirname, 'state', 'deals-index.json');

function curl(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      return execFileSync('curl', ['-sL', '-m', '25', '-A', UA, '-x', PROXY, url], {
        encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
      });
    } catch (e) {
      if (i === tries - 1) return '';
    }
  }
  return '';
}

function titleOf(html) {
  const t = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (!t) return '';
  return t[1].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
    .split('｜')[0].split('|')[0].trim();
}

(async () => {
  const sm = curl('https://saibodan.com/sitemap.xml');
  const urls = [...sm.matchAll(/<loc>([^<]*\/deals\/[^<]*)<\/loc>/g)].map(m => m[1]);
  console.log('sitemap deals:', urls.length);

  const out = [];
  const conc = 5;
  let idx = 0;
  async function worker() {
    while (idx < urls.length) {
      const url = urls[idx++];
      const html = curl(url);
      const title = titleOf(html);
      if (title) out.push({ url, slug: url.split('/deals/')[1], title });
      if (idx % 20 === 0) console.error('…', idx, '/', urls.length);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  out.sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log('indexed', out.length, '→', OUT);
})();
