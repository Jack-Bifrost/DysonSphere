// Shared helpers for the disposable Phase 0 spike. No product code lives here.
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export const WORK = process.env.SPIKE_WORK ?? path.join(process.env.LOCALAPPDATA, 'dysonsphere-spike');
export const HOMES = { claude: path.join(WORK, 'homes', 'claude'), codex: path.join(WORK, 'homes', 'codex') };
export const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-');

// Random, meaningless tokens. They are never printed: logs use only a short hash.
export const newMarker = () => 'zq' + randomBytes(9).toString('hex');
export const tag = (m) => createHash('sha256').update(m).digest('hex').slice(0, 8);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Children must not inherit the state of the agent session that launches the spike.
export function childEnv(extra) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!/^(CLAUDE|CODEX|ORCA|ANTHROPIC|OPENAI)/i.test(k)) env[k] = v;
  }
  return { ...env, ...extra };
}

export function scenarioDirs(agent, name) {
  const root = path.join(WORK, 'runs', RUN_ID, agent, name);
  const dirs = { project: path.join(root, 'project'), tmp: path.join(root, 'tmp') };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  return dirs;
}

export function killTree(pid) {
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); return true; } catch { return false; }
}
export function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

function* walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) yield* walk(p); else if (e.isFile()) yield p;
  }
}

export function snapshot(dir) {
  const out = new Map();
  for (const p of walk(dir)) { try { const s = fs.statSync(p); out.set(p, `${s.size}:${s.mtimeMs}`); } catch { /* vanished */ } }
  return out;
}
export function changed(before, after) {
  return [...after].filter(([p, v]) => before.get(p) !== v).map(([p]) => p);
}

function bodies(p, buf) {
  const out = [buf];
  try {
    if (buf.readUInt32LE?.(0) === 0xfd2fb528) out.push(zlib.zstdDecompressSync(buf));
    else if (buf[0] === 0x1f && buf[1] === 0x8b) out.push(zlib.gunzipSync(buf));
  } catch { /* not a complete compressed stream */ }
  return out;
}

// Local search for a marker. Returns relative paths only, never file contents.
export function findMarker(marker, roots, { since = 0, maxBytes = 200e6 } = {}) {
  const needles = [Buffer.from(marker), Buffer.from(marker, 'utf16le')];
  const hits = [], unreadable = [];
  let files = 0;
  for (const [label, root] of Object.entries(roots)) for (const p of walk(root)) {
    try {
      const st = fs.statSync(p);
      if (st.mtimeMs < since || st.size > maxBytes || st.size === 0) continue;
      files++;
      if (bodies(p, fs.readFileSync(p)).some((b) => needles.some((n) => b.includes(n)))) hits.push(`${label}/${path.relative(root, p).replaceAll('\\', '/')}`);
    } catch (e) { unreadable.push(`${label}/${path.relative(root, p).replaceAll('\\', '/')} (${e.code})`); }
  }
  return { hits, unreadable, files };
}

// The real provider folders of the user: checked only for files touched during the run.
export const REAL_HOMES = { 'real-claude': path.join(os.homedir(), '.claude'), 'real-codex': path.join(os.homedir(), '.codex') };

export const redact = (s) => String(s ?? '').replace(/zq[0-9a-f]{18}/g, '<marker>').replace(/[^\s"<>]+@[^\s"<>]+/g, '<email>').replaceAll(os.homedir(), '~').slice(0, 400);
