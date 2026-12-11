import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { chat } from './llm.js';

const SYSTEM = `你是资深前端工程师,正在为一个 uni-app/Vue 项目建立"项目地图"。
请阅读给定源码,用中文输出简洁摘要(不超过120字),内容包括:
1. 这个文件在业务中的作用(是什么页面/组件/接口/工具);
2. 关键业务规则或易出错点(如金额单位、状态分支、权限、支付/订单流程);
只输出摘要正文,不要多余格式。`;

/** 带缓存的"读懂代码":按文件内容哈希缓存摘要,未变化的文件不再重复调用模型 */
export function createSummarizer(repo) {
  const name = path.basename(repo);
  const dir = path.join(config.cacheDir, name);
  const file = path.join(dir, 'summaries.json');
  fs.mkdirSync(dir, { recursive: true });
  const cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

  return async function summarize(relPath, content) {
    if (content == null) return '(文件已删除)';
    const hash = crypto.createHash('md5').update(content).digest('hex');
    const hit = cache[relPath];
    if (hit && hit.hash === hash) return hit.summary;
    const code = content.length > config.maxFileChars ? content.slice(0, config.maxFileChars) + '\n/* ...已截断 */' : content;
    const summary = (
      await chat([
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `文件: ${relPath}\n\n${code}` },
      ])
    ).trim();
    cache[relPath] = { hash, summary };
    fs.writeFileSync(file, JSON.stringify(cache, null, 2));
    return summary;
  };
}
