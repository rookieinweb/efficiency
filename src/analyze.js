import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { chat } from './llm.js';
import { changedFiles, fileDiff, commits, showFile, currentBranch } from './git.js';
import { buildGraph, impactOf } from './graph.js';
import { createSummarizer } from './summarize.js';

const SYSTEM = `你是一名资深测试架构师兼前端专家。我会提供:一次迭代分支的提交记录、改动文件的"代码理解摘要"与 diff、以及通过依赖分析得到的受影响页面。
请你:
1. 先用业务语言说明"这次迭代在业务上改了什么"(不要复述代码行);
2. 说明改动会波及哪些页面/流程,以及原因(依据已提供的依赖分析,不要编造不存在的页面);
3. 输出测试要点,按风险等级(高/中/低)分组,每条包含:场景、操作步骤要点、预期结果、关联页面;
4. 单独列出"容易遗漏的回归点"和"需要与开发/产品确认的疑问"。
使用中文 Markdown 输出,简洁、可执行。信息不足时明确说明,不要臆造。`;

export async function analyze({ repo, base = 'main', head, noAi = false, log = console.log }) {
  repo = path.resolve(repo);
  head = head || currentBranch(repo);
  log(`仓库: ${repo}\n对比: ${base}...${head}`);

  const changes = changedFiles(repo, base, head);
  if (!changes.length) throw new Error('没有检测到改动,请确认分支名/基线');
  log(`改动文件 ${changes.length} 个`);

  const graph = buildGraph(repo);
  const rel = (f) => path.relative(repo, f).replace(/\\/g, '/');
  const changedAbs = changes.filter((c) => c.status !== 'D').map((c) => path.join(repo, c.file)).filter((f) => graph.files.has(f));
  const impact = impactOf(graph, changedAbs);
  log(`依赖分析: 受影响页面 ${impact.pages.length} 个`);

  // 理解阶段:让 AI 读懂每个改动文件
  const summarize = noAi ? null : createSummarizer(repo);
  const items = [];
  for (const c of changes) {
    const content = c.status === 'D' ? null : showFile(repo, head, c.file);
    const isCode = /\.(vue|js|ts|nvue|jsx|tsx)$/.test(c.file);
    let summary = '';
    if (summarize && isCode) {
      log(`  读懂代码: ${c.file}`);
      summary = await summarize(c.file, c.status === 'D' ? showFile(repo, base, c.file) : content);
    }
    let diff = fileDiff(repo, base, head, c.file);
    if (diff.length > config.maxDiffChars) diff = diff.slice(0, config.maxDiffChars) + '\n...(diff 已截断)';
    items.push({ ...c, summary, diff });
  }

  // 受影响页面摘要(只取最近的 15 个,控制成本)
  const pageInfos = [];
  for (const p of impact.pages.slice(0, 15)) {
    const r = rel(p.file);
    let s = '';
    if (summarize) s = await summarize(r, fs.readFileSync(p.file, 'utf8'));
    pageInfos.push({ route: p.route, title: p.title, file: r, depth: p.depth, summary: s });
  }

  const commitLog = commits(repo, base, head);
  const dependents = Object.entries(impact.directDependents)
    .filter(([, v]) => v.length)
    .map(([k, v]) => `- ${rel(k)} ← 被引用于: ${v.map(rel).slice(0, 10).join(', ')}`)
    .join('\n');

  const evidence = `## 提交记录\n${commitLog.join('\n') || '(无)'}\n\n## 受影响页面(依赖分析,depth=0 表示页面自身被改动)\n${
    pageInfos.map((p) => `- [${p.depth}] ${p.title || ''} ${p.route} (${p.file})\n  ${p.summary}`).join('\n') || '(未发现)'
  }\n\n## 被改文件的直接引用方\n${dependents || '(无)'}`;

  const fileSection = items
    .map((i) => `### [${i.status}] ${i.file}\n理解摘要: ${i.summary || '(未生成)'}\n\`\`\`diff\n${i.diff}\n\`\`\``)
    .join('\n\n');

  let aiPart = '(已跳过 AI 分析)';
  if (!noAi) {
    log('AI 分析中...');
    aiPart = await chat(
      [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `${evidence}\n\n# 改动明细\n${fileSection}` },
      ],
      { temperature: 0.3 }
    );
  }

  const report = `# 迭代改动分析报告\n\n- 仓库: ${path.basename(repo)}\n- 对比: \`${base}...${head}\`\n- 生成时间: ${new Date().toLocaleString()}\n- 改动文件: ${changes.length} | 受影响页面: ${impact.pages.length}\n\n${aiPart}\n\n---\n## 附录:依据\n${evidence}\n\n## 附录:改动文件\n${changes.map((c) => `- [${c.status}] ${c.file}`).join('\n')}\n`;

  fs.mkdirSync(config.reportDir, { recursive: true });
  const out = path.join(config.reportDir, `${path.basename(repo)}-${head.replace(/[\\/]/g, '_')}-${Date.now()}.md`);
  fs.writeFileSync(out, report);
  return { out, report };
}
