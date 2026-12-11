import fs from 'node:fs';
import path from 'node:path';

const EXTS = ['.vue', '.js', '.ts', '.nvue', '.jsx', '.tsx'];
const SKIP_DIRS = new Set(['node_modules', 'uview-ui', 'static', 'dist', '.git', 'unpackage', 'wxcomponents']);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXTS.includes(path.extname(e.name))) out.push(p);
  }
  return out;
}

const IMPORT_RE = [
  /import\s+(?:[\w*\s{},$]+\s+from\s+)?['"]([^'"]+)['"]/g,
  /import\(\s*['"]([^'"]+)['"]\s*\)/g,
  /require\(\s*['"]([^'"]+)['"]\s*\)/g,
  /@import\s+['"]([^'"]+)['"]/g,
];

function resolveImport(spec, fromFile, srcRoot, files) {
  let base;
  if (spec.startsWith('@/')) base = path.join(srcRoot, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith('/')) base = path.join(srcRoot, spec);
  else return null; // 第三方包
  const cands = [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => path.join(base, 'index' + e))];
  return cands.find((c) => files.has(c)) || null;
}

/** 解析 pages.json(含注释),返回 { 页面文件(绝对路径) -> 路由 } */
function loadPages(srcRoot) {
  const f = path.join(srcRoot, 'pages.json');
  const map = new Map();
  if (!fs.existsSync(f)) return map;
  const text = fs
    .readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return map;
  }
  const add = (root, pages) =>
    (pages || []).forEach((p) => {
      const route = path.posix.join(root || '', p.path);
      for (const e of ['.vue', '.nvue']) {
        const file = path.join(srcRoot, route + e);
        if (fs.existsSync(file)) map.set(file, { route, title: p.style?.navigationBarTitleText || '' });
      }
    });
  add('', json.pages);
  (json.subPackages || json.subpackages || []).forEach((s) => add(s.root, s.pages));
  return map;
}

export function buildGraph(repo) {
  const srcRoot = fs.existsSync(path.join(repo, 'src')) ? path.join(repo, 'src') : repo;
  const list = walk(srcRoot);
  const files = new Set(list);
  const reverse = new Map(); // 被依赖文件 -> 依赖它的文件集合
  const forward = new Map();
  for (const f of list) {
    const code = fs.readFileSync(f, 'utf8');
    const deps = new Set();
    for (const re of IMPORT_RE) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(code))) {
        const r = resolveImport(m[1], f, srcRoot, files);
        if (r) deps.add(r);
      }
    }
    forward.set(f, deps);
    for (const d of deps) {
      if (!reverse.has(d)) reverse.set(d, new Set());
      reverse.get(d).add(f);
    }
  }
  return { repo, srcRoot, files, forward, reverse, pages: loadPages(srcRoot) };
}

/** 从改动文件沿反向依赖追溯,找出受影响的页面 */
export function impactOf(graph, changedAbs) {
  const seen = new Map(); // file -> 距离
  const queue = changedAbs.map((f) => [f, 0]);
  changedAbs.forEach((f) => seen.set(f, 0));
  while (queue.length) {
    const [cur, d] = queue.shift();
    for (const up of graph.reverse.get(cur) || []) {
      if (!seen.has(up)) {
        seen.set(up, d + 1);
        queue.push([up, d + 1]);
      }
    }
  }
  const pages = [];
  for (const [f, d] of seen) if (graph.pages.has(f)) pages.push({ file: f, depth: d, ...graph.pages.get(f) });
  pages.sort((a, b) => a.depth - b.depth);
  return {
    pages,
    directDependents: Object.fromEntries(
      changedAbs.map((f) => [f, [...(graph.reverse.get(f) || [])]])
    ),
  };
}
