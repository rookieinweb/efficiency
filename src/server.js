import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { analyze } from './analyze.js';
import { git } from './git.js';
import { listChangeRequests } from './codeup.js';
import { config, ROOT } from './config.js';

const PORT = Number(process.env.PORT || 3100);
const reposFile = path.join(config.cacheDir, 'repos.json');
const jobs = new Map();

const readRepos = () => (fs.existsSync(reposFile) ? JSON.parse(fs.readFileSync(reposFile, 'utf8')) : []);
const saveRepos = (list) => {
  fs.mkdirSync(config.cacheDir, { recursive: true });
  fs.writeFileSync(reposFile, JSON.stringify(list, null, 2));
};

const send = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const body = (req) =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => resolve(s ? JSON.parse(s) : {}));
  });

function listBranches(repo) {
  const out = git(repo, ['branch', '-a', '--format=%(refname:short)']);
  return out.split('\n').map((s) => s.trim()).filter((s) => s && !s.includes('HEAD'));
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const distDir = path.join(ROOT, 'web', 'dist');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/api/status') {
      return send(res, 200, { llmConfigured: !!(config.apiKey && config.baseUrl), model: config.model });
    }
    if (p === '/api/repos' && req.method === 'GET') return send(res, 200, readRepos());
    if (p === '/api/repos' && req.method === 'POST') {
      const { path: rp } = await body(req);
      if (!rp || !fs.existsSync(path.join(rp, '.git'))) return send(res, 400, { error: '不是有效的 git 仓库' });
      const list = readRepos();
      if (!list.includes(rp)) list.push(rp);
      saveRepos(list);
      return send(res, 200, list);
    }
    if (p === '/api/codeup/mrs') {
      return send(res, 200, await listChangeRequests({ search: url.searchParams.get('search') || undefined }));
    }
    if (p === '/api/branches') {
      const repo = url.searchParams.get('repo');
      return send(res, 200, listBranches(repo));
    }
    if (p === '/api/analyze' && req.method === 'POST') {
      const { repo, base, head, noAi } = await body(req);
      const id = crypto.randomUUID();
      const job = { id, status: 'running', logs: [], report: '', file: '', error: '' };
      jobs.set(id, job);
      analyze({ repo, base: base || 'main', head, noAi, log: (m) => job.logs.push(m) })
        .then(({ out, report }) => Object.assign(job, { status: 'done', report, file: path.basename(out) }))
        .catch((e) => Object.assign(job, { status: 'error', error: e.message }));
      return send(res, 200, { id });
    }
    if (p.startsWith('/api/jobs/')) {
      const job = jobs.get(p.split('/').pop());
      return job ? send(res, 200, job) : send(res, 404, { error: 'not found' });
    }
    if (p === '/api/reports') {
      if (!fs.existsSync(config.reportDir)) return send(res, 200, []);
      const list = fs
        .readdirSync(config.reportDir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => ({ name: f, time: fs.statSync(path.join(config.reportDir, f)).mtimeMs }))
        .sort((a, b) => b.time - a.time);
      return send(res, 200, list);
    }
    if (p.startsWith('/api/reports/')) {
      const f = path.join(config.reportDir, path.basename(decodeURIComponent(p)));
      return fs.existsSync(f) ? send(res, 200, { content: fs.readFileSync(f, 'utf8') }) : send(res, 404, {});
    }
    // 生产模式:托管打包后的前端
    let f = path.join(distDir, p === '/' ? 'index.html' : p);
    if (!f.startsWith(distDir) || !fs.existsSync(f)) f = path.join(distDir, 'index.html');
    if (fs.existsSync(f)) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      return fs.createReadStream(f).pipe(res);
    }
    send(res, 404, { error: '前端未构建,请先在 web 目录执行 npm run build,或使用 npm run dev' });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`后端已启动: http://localhost:${PORT}`));
