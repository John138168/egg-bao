#!/usr/bin/env node
// AIHOT → egg-bao 桥接：从 AIHOT 数据库读文章，筛出跟免费 token 相关的，导出 JSON
// 用法：node aihot-bridge.js > aihot-items.json

const { Client } = require('pg');

const client = new Client({
  host: 'localhost',
  port: 5432,
  // Docker 映射的端口在 docker-compose.yml 里
  database: 'aihot',
  user: 'aihot',
  password: '', // .env 里的 POSTGRES_PASSWORD
});

async function main() {
  await client.connect();

  // 读最近 7 天的文章，按来源分组
  const res = await client.query(`
    SELECT a.id, a.title, a.url, a.source_id, a.published_at, a.excerpt,
           s.name as source_name, s.tags as source_tags
    FROM articles a
    JOIN sources s ON s.id = a.source_id
    WHERE a.published_at > now() - interval '7 days'
      AND a.body_status = 'ok'
    ORDER BY a.published_at DESC
  `);

  const items = res.rows.map(r => ({
    id: r.id,
    title: r.title,
    url: r.url,
    source: r.source_name,
    sourceId: r.source_id,
    publishedAt: r.published_at,
    excerpt: r.excerpt || '',
    tags: r.source_tags || [],
  }));

  // 筛出可能跟免费 token 相关的（标题或摘要含关键词）
  const keywords = [
    'free', '免费', 'credit', 'token', 'trial', 'bonus', 'signup',
    'no cost', 'gratis', 'open source', 'open-source', ':free',
    'free tier', 'free plan', 'free api', 'free model',
  ];
  const relevant = items.filter(item => {
    const text = (item.title + ' ' + item.excerpt + ' ' + item.url).toLowerCase();
    return keywords.some(kw => text.includes(kw.toLowerCase()));
  });

  console.log(JSON.stringify({
    date: new Date().toISOString().slice(0, 10),
    total: items.length,
    relevant: relevant.length,
    items: relevant,
  }, null, 2));

  await client.end();
}

main().catch(e => { console.error(e.message); process.exit(1); });
