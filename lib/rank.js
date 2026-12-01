/**
 * 排序口径：量大 > 不收费 > 大模型多
 *   额度量级 0–75 分（10^4 → 0，10^8 → 60，10^9 → 75，封顶 75）  ← 主因
 *   不收费   0–12 分（永久免费 12，免费试用 6，要钱 0）
 *   大模型多 0–10 分（≥10 个 10，≥5 个 7，≥3 个 5，≥2 个 3）
 *   美元额度 0–8 分（次要）
 *   新鲜度   0–5 分（只做同分排序，结束的直接沉底）
 */

const MODEL_RE = /(GLM[-\s]?[\d.]+\w*|Qwen[\d.]*[-\w.]*|DeepSeek[-\s]?[\w.]+|Kimi[-\s]?[\w.]+|Llama[-\s]?[\d.]*\w*|Gemma[-\s]?[\d.]*\w*|Nemotron[-\s]?[\d.]*\w*|GPT[-\s]?[\d.]*\w*|Claude[-\s]?[\d.]*\w*|ERNIE[-\s]?[\d.]*\w*|Doubao[-\s]?[\w.]+|MiniMax[-\s]?[\w.]+|Grok[-\s]?[\w.]+|Mistral[-\s]?[\w.]+|Hunyuan[-\s]?[\w.]+|Step[-\s]?[\d.]*\w*|Spark[-\s]?[\w.]+)/gi;

function parseQuota(text) {
  let t = String(text || '');
  let tokens = 0, usd = 0, models = 0;

  // 千万 / 百万 先归一
  t = t.replace(/(\d+(?:\.\d+)?)\s*千万/g, (_, n) => `${parseFloat(n) * 1e7} `);
  t = t.replace(/(\d+(?:\.\d+)?)\s*百万/g, (_, n) => `${parseFloat(n) * 1e6} `);

  // 取最大的一笔，不做累加（标题和描述常重复同一数字）
  const cands = [];
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*亿/g)) cands.push(parseFloat(m[1]) * 1e8);
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*万/g)) cands.push(parseFloat(m[1]) * 1e4);
  if (!cands.length) {
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*([KM])\s*(?:tokens?|词)?/gi)) {
      cands.push(/m/i.test(m[2]) ? parseFloat(m[1]) * 1e6 : parseFloat(m[1]) * 1e3);
    }
  }
  tokens = cands.length ? Math.max(...cands) : 0;

  const u1 = t.match(/\$\s*(\d+(?:\.\d+)?)/);
  const u2 = t.match(/(\d+(?:\.\d+)?)\s*(?:美元|USD)/i);
  if (u1) usd = parseFloat(u1[1]);
  else if (u2) usd = parseFloat(u2[1]);

  // 模型数量：优先看「N 个模型」，否则数具体型号
  const mc = t.match(/(\d+)\s*个\s*模型/);
  const names = new Set();
  for (const m of t.matchAll(MODEL_RE)) names.add(m[1].toLowerCase().replace(/[\s_]+/g, '-'));
  models = Math.max(mc ? parseInt(mc[1], 10) : 0, names.size);

  return { tokens, usd, models };
}

function rankScore(item, kind) {
  const text = `${item.title || item.name || ''} ${item.detail || item.value || ''}`;
  const { tokens, usd, models } = parseQuota(text);

  // 1) 量大（主因，权重最高）
  const vol = tokens > 0 ? Math.max(0, (Math.log10(tokens) - 4) * 18) : 0;

  // 2) 不收费
  const isFree = /免费|免单|白嫖|0\s*元|¥\s*0|零价/.test(text);
  const isTrial = /限时|试用|体验|到期|截止|活动期|公测/.test(text);
  const isPermanent = /永久|长期|每月|每日|每天/.test(text);
  const free = isFree ? (isTrial && !isPermanent ? 4 : 8) : 0;

  // 3) 大模型多
  const mdl = models >= 10 ? 8 : models >= 5 ? 6 : models >= 3 ? 4 : models >= 2 ? 2 : 0;

  // 4) 美元额度（次要）
  const money = usd > 0 ? Math.min(5, 1 + Math.log10(usd + 1) * 2) : 0;

  // 5) 新鲜度（只做同分排序）
  const fresh = kind === 'new' ? 3 : kind === 'changed' ? 1 : 0;

  let score = vol + free + mdl + money + fresh;
  if (kind === 'ended') score = -1000 + score;

  const why = [];
  if (tokens >= 1e8) why.push(`${(tokens / 1e8).toFixed(tokens % 1e8 === 0 ? 0 : 1)} 亿 tokens`);
  else if (tokens >= 1e4) why.push(`${Math.round(tokens / 1e4)} 万 tokens`);
  else if (tokens > 0) why.push(`${tokens} tokens`);
  if (usd > 0) why.push(`$${usd}`);
  if (isFree) why.push(isTrial && !isPermanent ? '免费试用' : '免费');
  if (models >= 2) why.push(`${models} 个模型`);

  return { score: Math.round(score * 10) / 10, tokens, usd, models, why };
}

module.exports = { parseQuota, rankScore };
