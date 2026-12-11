import { execFileSync } from 'node:child_process';

export function git(repo, args) {
  return execFileSync('git', ['-C', repo, '-c', 'core.quotepath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** 迭代分支相对基线(merge-base)的改动文件 */
export function changedFiles(repo, base, head) {
  const out = git(repo, ['diff', '--name-status', '-M', `${base}...${head}`]);
  return out
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const p = l.split('\t');
      const status = p[0][0]; // A/M/D/R
      return { status, file: p[p.length - 1], oldFile: status === 'R' ? p[1] : null };
    });
}

export function fileDiff(repo, base, head, file) {
  return git(repo, ['diff', '-U3', `${base}...${head}`, '--', file]);
}

export function commits(repo, base, head) {
  return git(repo, ['log', '--no-merges', '--pretty=format:%h %an %s', `${base}..${head}`])
    .split('\n')
    .filter(Boolean);
}

export function showFile(repo, ref, file) {
  try {
    return git(repo, ['show', `${ref}:${file}`]);
  } catch {
    return null;
  }
}

export function currentBranch(repo) {
  return git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
}
