/**
 * 主流模型闸门（委托方 2026-12-04 定）
 *
 * 只保留"主流大模型"的 token / 免费额度信息，其它不写进 egg·BAO：
 *   DeepSeek 4.1  / GLM 5.3 / Opus 5.5 / GPT 6 / Hy4（混元 4）
 *
 * 判定两条路，命中任一即保留：
 *  A) 条目文本里直接写了这些模型名（含版本，如 deepseek-v4.1 / glm-5.3 / opus 5.5 / gpt-6 / hy4 / 混元4）
 *  B) 条目是"能提供这些模型的平台"（火山方舟/千帆/智谱/腾讯混元/硅基/超算/移动云/码道/
 *     TRAE/Azure/AWS/GitHub Models/OpenRouter/Coarena/Notion …），见 PLATFORM_MODELS 映射。
 *     这类平台条目虽然标题没写模型名，但确实能领到这些主流模型的免费额度，保留并标注"可跑"。
 */
// ---- A) 文本直接命中的"版本级"模型 ----
const DIRECT = [
  { model: 'DeepSeek V4.1', re: /deepseek[\s\-_\/]*v?4\.1|\bv?4\.1[\s\-_\/]*deepseek/i },
  { model: 'GLM-5.3', re: /glm[\s\-_]*5\.3/i },
  { model: 'Opus 5.5', re: /opus[\s\-_]*5\.5/i },
  { model: 'GPT-6', re: /gpt[\s\-_]*6\b/i },
  { model: 'Hy4', re: /hy[\s\-_]*4|hunyuan[\s\-_]*4|混元[\s\-_]*4/i },
];

// ---- B) 平台 → 可跑的主流模型（保守映射，只收确定提供这些模型的平台） ----
const PLATFORM_MODELS = [
  { re: /火山|方舟|volc|ark\b/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /千帆|qianfan|百度智能云|百度云/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /百炼|bailian|阿里云|阿里百炼/i, models: ['DeepSeek V4.1'] },
  { re: /智谱|zhipu|glm|zcode|bigmodel|autoclaw/i, models: ['GLM-5.3'] },
  { re: /腾讯|tencent|混元|hunyuan|codebuddy/i, models: ['Hy4', 'DeepSeek V4.1'] },
  { re: /硅基|silicon/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /商汤|sensenova|sensetime/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /超算|scnet/i, models: ['DeepSeek V4.1'] },
  { re: /移动云|moma|ecloud|中国移动/i, models: ['DeepSeek V4.1'] },
  { re: /码道|codearts|华为云/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /trae|trae-cn/i, models: ['GLM-5.3'] },
  { re: /七牛|qiniu|conatus/i, models: ['DeepSeek V4.1'] },
  { re: /openrouter/i, models: ['DeepSeek V4.1', 'GLM-5.3'] },
  { re: /coarena/i, models: ['Opus 5.5', 'GPT-6', 'DeepSeek V4.1'] },
  { re: /azure|微软|microsoft/i, models: ['GPT-6'] },
  { re: /aws|bedrock|sagemaker|亚马逊/i, models: ['Opus 5.5'] },
  { re: /github\s*(student|models)|学生开发/i, models: ['GPT-6'] },
  { re: /notion/i, models: ['Opus 5.5'] },
  { re: /openai|chatgpt/i, models: ['GPT-6'] },
  { re: /\banthropic\b|\bclaude\b/i, models: ['Opus 5.5'] },
  { re: /deepseek|深度求索/i, models: ['DeepSeek V4.1'] },
];

function itemText(it) {
  if (!it || typeof it !== 'object') return typeof it === 'string' ? it : '';
  return [
    it.title, it.name, it.value, it.detail, it.quota, it.note,
    it.desc, it.description, it.platform, it.vendor, it.source,
  ].filter(Boolean).join(' ');
}

/** 返回该条目可跑的主流模型数组（去重）；空数组=不在白名单 */
function modelsFor(it) {
  const t = itemText(it);
  if (!t) return [];
  const set = new Set();
  for (const d of DIRECT) if (d.re.test(t)) set.add(d.model);
  for (const p of PLATFORM_MODELS) if (p.re.test(t)) p.models.forEach(m => set.add(m));
  return [...set];
}

function isMainstream(text) {
  if (!text) return false;
  const t = String(text);
  return DIRECT.some(d => d.re.test(t)) || PLATFORM_MODELS.some(p => p.re.test(t));
}

/** 条目是否属于主流模型白名单 */
function keepItem(it) {
  return modelsFor(it).length > 0;
}

/** 过滤数组，只留主流模型条目 */
function filterList(list) {
  return (list || []).filter(keepItem);
}

module.exports = { isMainstream, itemText, modelsFor, keepItem, filterList, DIRECT, PLATFORM_MODELS };
