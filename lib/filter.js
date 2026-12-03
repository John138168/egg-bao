/**
 * 主流模型白名单闸门（委托方 2026-12-04 定）
 *
 * 只保留这些"主流大模型"的 token / 免费额度信息，其它一律不写进 egg·BAO：
 *   DeepSeek 4.1  (deepseek-v4.1 / deepseek 4.1)
 *   GLM 5.3       (glm-5.3)
 *   Opus 5.5      (claude opus 5.5)
 *   GPT 6         (gpt-6 / gpt 6 / gpt6)
 *   Hy4 / 混元 4  (hy4 / hunyuan 4 / 混元 4)
 *
 * 规则：把条目的所有文本字段拼起来，命中任一主流模型名才保留；
 * 不含这些模型的条目（哪怕是免费）一律过滤，不显示。
 */
const PATTERNS = [
  // DeepSeek 4.1 / V4.1
  /deepseek[\s\-_\/]*v?4\.1/i,
  /\bv?4\.1[\s\-_\/]*deepseek/i,
  // GLM 5.3
  /glm[\s\-_]*5\.3/i,
  // Claude Opus 5.5
  /opus[\s\-_]*5\.5/i,
  // GPT 6（gpt-6 / gpt 6 / gpt6，含 gpt-6.x；不匹配 gpt-60）
  /gpt[\s\-_]*6\b/i,
  // Hy4 / 混元 4 / Hunyuan 4
  /hy[\s\-_]*4/i,
  /hunyuan[\s\-_]*4/i,
  /混元[\s\-_]*4/,
];

function itemText(it) {
  if (!it || typeof it !== 'object') return typeof it === 'string' ? it : '';
  return [
    it.title, it.name, it.value, it.detail, it.quota, it.note,
    it.desc, it.description, it.desc_html,
  ].filter(Boolean).join(' ');
}

function isMainstream(text) {
  if (!text) return false;
  const t = String(text);
  return PATTERNS.some(re => re.test(t));
}

/** 条目是否属于主流模型白名单 */
function keepItem(it) {
  return isMainstream(itemText(it));
}

/** 过滤数组，只留主流模型条目 */
function filterList(list) {
  return (list || []).filter(keepItem);
}

module.exports = { isMainstream, itemText, keepItem, filterList, PATTERNS };
