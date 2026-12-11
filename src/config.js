import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 极简 .env 解析(无第三方依赖)
function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

export const config = {
  apiKey: process.env.LLM_API_KEY || '',
  // 公司提供的 OpenAI 兼容网关地址,需填写到 .env
  baseUrl: (process.env.LLM_BASE_URL || '').replace(/\/+$/, ''),
  model: process.env.LLM_MODEL || 'deepseek-flash',
  codeup: {
    token: process.env.CODEUP_TOKEN || '',
    orgId: process.env.CODEUP_ORG_ID || '',
    // 中心版默认域名,Region 版/专有云请改成对应域名
    domain: process.env.CODEUP_DOMAIN || 'openapi-rdc.aliyuncs.com',
  },
  maxDiffChars: Number(process.env.MAX_DIFF_CHARS || 6000), // 单文件 diff 截断
  maxFileChars: Number(process.env.MAX_FILE_CHARS || 12000), // 单文件源码截断
  cacheDir: path.join(ROOT, 'data'),
  reportDir: path.join(ROOT, 'reports'),
};
