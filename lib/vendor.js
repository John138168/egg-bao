/**
 * 厂商归属：区分"大厂官方" vs "中小厂福利"（委托方 2026-12-04 建议）
 * 大厂 = 一线云厂商 / 头部大模型公司 / 知名国际厂商；其余算中小厂。
 */
const { itemText } = require('./filter');

// 大厂关键词（命中任一即算大厂）
const MAJOR = [
  /阿里|alibaba|aliyun|百炼|bailian|通义|qwen|meoo|秒悟/i,
  /腾讯|tencent|混元|hunyuan|codebuddy|微信|wechat/i,
  /百度|baidu|千帆|qianfan/i,
  /字节|bytedance|火山|方舟|volc|豆包|doubao|trae/i,
  /华为|huawei|码道|codearts/i,
  /智谱|zhipu|glm|zcode|bigmodel|autoclaw/i,
  /deepseek|深度求索/i,
  /openai|chatgpt/i,
  /\banthropic\b|\bclaude\b/i,
  /microsoft|azure|微软/i,
  /\baws\b|amazon|亚马逊|bedrock/i,
  /google|谷歌|gemini/i,
  /商汤|sensenova|sensetime/i,
  /讯飞|xfyun|星火/i,
  /中国移动|移动云|moma/i,
  /超算|scnet/i,
  /github/i,
];

function isMajor(it) {
  const t = itemText(it);
  return MAJOR.some(re => re.test(t));
}

/** 返回 { group: 'major'|'minor', ... } */
function groupOf(it) {
  return isMajor(it) ? 'major' : 'minor';
}

module.exports = { isMajor, groupOf, MAJOR };
