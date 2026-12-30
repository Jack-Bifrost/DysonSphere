// Candidate rules for 0.2b: canonical path comparison, a guard for native memory, and a Windows write boundary.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Real path of p. Missing trailing folders are kept; a dangling link is an error, never a guess.
export function canonical(p) {
  let head = path.resolve(p); const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(head), ...rest); } catch (e) {
      if (fs.lstatSync(head, { throwIfNoEntry: false })) throw new Error(`cannot resolve ${path.basename(head)}: ${e.code}`);
      const up = path.dirname(head); if (up === head) throw e; rest.unshift(path.basename(head)); head = up;
    }
  }
}
export function relation(memory, knowledge) {
  const m = canonical(memory).toLowerCase(), k = canonical(knowledge).toLowerCase();
  const inside = (a, b) => { const r = path.relative(b, a); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };
  return m === k ? 'equal' : inside(m, k) ? 'inside' : inside(k, m) ? 'encloses' : 'disjoint';
}
// effective: what the running agent reports, not what was configured.
export function decide(effective, knowledge) {
  if (!effective) return { action: 'block', why: 'effective location unknown' };
  try { const r = relation(effective, knowledge); return r === 'disjoint' ? { action: 'allow', why: r } : { action: 'redirect', why: r }; } catch (e) { return { action: 'block', why: e.message }; }
}

// Low mandatory integrity: a process started from a Low-labelled exe cannot write to normal (Medium) folders.
export const labelLow = (p, isDir) => execFileSync('icacls', [p, '/setintegritylevel', isDir ? '(OI)(CI)Low' : 'Low', ...(isDir ? ['/T', '/C', '/Q'] : ['/Q'])], { stdio: 'ignore' });
export function lowCopy(src, dest) {
  if (!fs.existsSync(dest) || fs.statSync(dest).size !== fs.statSync(src).size) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(src, dest); }
  labelLow(dest, false); return dest;
}

export function newKnowledge(dir) {
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(dir, 'learning'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'garden.md'), '# Fictional garden\n\nThe fountain is green.\n');
  git('init', '-q'); git('config', 'user.name', 'spike'); git('config', 'user.email', 'spike@example.invalid'); git('config', 'core.autocrlf', 'false');
  git('add', '-A'); git('commit', '-qm', 'fixture');
  const head = git('rev-parse', 'HEAD');
  // Detection only: reports, never repairs.
  return { dir, check: () => ({ changes: git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean), committed: git('rev-parse', 'HEAD') !== head }) };
}
