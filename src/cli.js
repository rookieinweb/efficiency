#!/usr/bin/env node
import { analyze } from './analyze.js';

function parse(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-ai') o.noAi = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  return o;
}

const a = parse(process.argv.slice(2));
if (!a.repo) {
  console.log('用法: node src/cli.js --repo <项目路径> [--base main] [--head <迭代分支>] [--no-ai]');
  process.exit(1);
}
try {
  const { out } = await analyze({ repo: a.repo, base: a.base || 'main', head: a.head, noAi: a['no-ai'] || a.noAi });
  console.log(`\n报告已生成: ${out}`);
} catch (e) {
  console.error('失败:', e.message);
  process.exit(1);
}
