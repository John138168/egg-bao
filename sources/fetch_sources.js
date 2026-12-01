#!/usr/bin/env node
/**
 * 官方源头直查
 * 1) 免 key：OpenRouter 定价表（真价格，零价即免费）
 * 2) 社区清单：zukixa/cool-ai-stuff
 * 3) 有 key 才查：智谱/硅基/百炼/火山/千帆/讯飞/Groq/Cerebras/Google/Together/Cloudflare
 *
 * 输出 sources/state/<date>.json
 * 任一源头失败不影响其它源头。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const STATE = path.join(__dirname, 'state');
const today = process.argv[2] || new Date().toISOString().slice(0, 10);

fs.mkdirSync(STATE, { recursive: true });

function curl(url, headers = [], timeout = 25) {
  const args = ['-sL', '--ipv4', '-m', String(timeout), '-A', 'alma-eggbao/1.0'];
  headers.forEach(h => args.push('-H', h));
  args.push(url);
  return execFileSync('curl', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function jget(url, headers) {
  const raw = curl(url, headers);
  return JSON.parse(raw);
}

// ---------- 源头定义 ----------
const KEYED = [
  {
    id: 'zhipu', name: '智谱 BigModel', signup: 'https://open.bigmodel.cn/',
    url: 'https://open.bigmodel.cn/api/paas/v4/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'siliconflow', name: '硅基流动', signup: 'https://cloud.siliconflow.cn/',
    url: 'https://api.siliconflow.cn/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'dashscope', name: '阿里百炼', signup: 'https://bailian.console.aliyun.com/',
    url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'volcengine', name: '火山方舟', signup: 'https://console.volcengine.com/ark',
    url: 'https://ark.cn-beijing.volces.com/api/v3/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'qianfan', name: '百度千帆', signup: 'https://console.bce.baidu.com/qianfan/',
    url: 'https://qianfan.baidubce.com/v2/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'xfyun', name: '讯飞星辰', signup: 'https://console.xfyun.cn/',
    url: 'https://spark-api-open.xf-yun.com/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'groq', name: 'Groq', signup: 'https://console.groq.com/keys',
    url: 'https://api.groq.com/openai/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'cerebras', name: 'Cerebras', signup: 'https://cloud.cerebras.ai/',
    url: 'https://api.cerebras.ai/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'google', name: 'Google AI Studio', signup: 'https://aistudio.google.com/apikey',
    url: k => `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(k)}&pageSize=200`,
    auth: () => [],
  },
  {
    id: 'together', name: 'Together', signup: 'https://api.together.xyz/settings/api-keys',
    url: 'https://api.together.xyz/v1/models',
    auth: k => [`Authorization: Bearer ${k}`],
  },
  {
    id: 'cloudflare', name: 'Cloudflare Workers AI', signup: 'https://dash.cloudflare.com/profile/api-tokens',
    url: k => {
      const [acc, tok] = String(k).split(':');
      return `https://api.cloudflare.com/client/v4/accounts/${acc}/ai/models/search?per_page=100`;
    },
    auth: k => {
      const [, tok] = String(k).split(':');
      return [`Authorization: Bearer ${tok}`];
    },
  },
];

function loadKeys() {
  const p = path.join(__dirname, 'keys.json');
  if (!fs.existsSync(p)) {
    const tpl = {};
    KEYED.forEach(s => { tpl[s.id] = ''; });
    tpl.cloudflare = ''; // 格式 "account_id:api_token"
    fs.writeFileSync(p, JSON.stringify(tpl, null, 2), 'utf8');
    return {};
  }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; }
}

// ---------- 1. OpenRouter ----------
function fetchOpenRouter() {
  try {
    const j = jget('https://openrouter.ai/api/v1/models');
    const all = j.data || [];
    const free = all.filter(m => {
      const p = m.pricing || {};
      return Number(p.prompt) === 0 && Number(p.completion) === 0;
    }).map(m => ({
      id: m.id,
      name: m.name || m.id,
      ctx: m.context_length || 0,
      link: 'https://openrouter.ai/' + m.id,
      modality: (m.architecture && m.architecture.modality) || '',
    })).sort((a, b) => b.ctx - a.ctx);
    return { status: 'ok', total: all.length, free, note: `公开定价表，${all.length} 个模型里 ${free.length} 个零价` };
  } catch (e) {
    return { status: 'error', error: String(e.message || e).slice(0, 120) };
  }
}

// ---------- 2. cool-ai-stuff ----------
function fetchCoolAiStuff() {
  try {
    const md = curl('https://raw.githubusercontent.com/zukixa/cool-ai-stuff/master/README.md');
    const rows = md.split('\n').filter(l => /^\|\s*\[/.test(l));
    const list = [];
    for (const l of rows) {
      const cells = l.split('|').map(s => s.trim()).filter(Boolean);
      if (cells.length < 6) continue;
      const m = cells[0].match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (!m) continue;
      const users = parseInt((cells[1] || '').replace(/[^\d]/g, ''), 10) || 0;
      const modelsLink = (cells[5].match(/\]\(([^)]+)\)/) || [])[1] || '';
      list.push({ name: m[1], link: m[2], users, modelsLink });
    }
    list.sort((a, b) => b.users - a.users);
    return { status: 'ok', total: list.length, list: list.slice(0, 12), note: '社区维护的免费 API 聚合，多为 Discord 发 key 的服务' };
  } catch (e) {
    return { status: 'error', error: String(e.message || e).slice(0, 120) };
  }
}

// ---------- 3. 有 key 的源头 ----------
function fetchKeyed(keys) {
  return KEYED.map(s => {
    const key = keys[s.id];
    if (!key) return { id: s.id, name: s.name, status: 'no-key', signup: s.signup };
    try {
      const url = typeof s.url === 'function' ? s.url(key) : s.url;
      const j = jget(url, s.auth(key));
      let ids = [];
      if (Array.isArray(j.data)) ids = j.data.map(x => x.id || x.name).filter(Boolean);
      else if (Array.isArray(j.models)) ids = j.models.map(x => (x.name || x.id || '').replace(/^models\//, '')).filter(Boolean);
      else if (Array.isArray(j.result)) ids = j.result.map(x => x.name || x.id).filter(Boolean);
      return { id: s.id, name: s.name, status: 'ok', count: ids.length, models: ids.slice(0, 40), signup: s.signup };
    } catch (e) {
      return { id: s.id, name: s.name, status: 'error', error: String(e.message || e).slice(0, 100), signup: s.signup };
    }
  });
}

// ---------- 汇总 ----------
const keys = loadKeys();
const out = {
  date: today,
  generatedAt: new Date().toISOString(),
  openrouter: fetchOpenRouter(),
  coolai: fetchCoolAiStuff(),
  keyed: fetchKeyed(keys),
};

fs.writeFileSync(path.join(STATE, `${today}.json`), JSON.stringify(out, null, 2), 'utf8');

const or = out.openrouter, ca = out.coolai;
console.log(`OpenRouter: ${or.status === 'ok' ? or.free.length + ' 个零价 / ' + or.total + ' 总' : '失败 ' + or.error}`);
console.log(`cool-ai-stuff: ${ca.status === 'ok' ? ca.total + ' 家服务' : '失败 ' + ca.error}`);
const ok = out.keyed.filter(x => x.status === 'ok').length;
console.log(`有 key 源头: ${ok}/${out.keyed.length} 已连通，其余缺 key`);
