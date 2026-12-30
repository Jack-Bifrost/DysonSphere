// Phase 0.1 and 0.2. Usage: node run.mjs [--agent claude|codex] [--only name,name]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { WORK, HOMES, REAL_HOMES, RUN_ID, newMarker, tag, sleep, scenarioDirs, alive, findMarker, snapshot, changed, redact } from './lib.mjs';

const { values: opt } = parseArgs({ options: { agent: { type: 'string' }, only: { type: 'string' } } });
const agents = opt.agent ? [opt.agent] : ['claude', 'codex'];
const open = { claude: async (o) => (await import('./claude.mjs')).openClaude(o), codex: async (o) => (await import('./codex.mjs')).openCodex(o) };
const T0 = Date.now();
const LOGIN = { claude: path.join(HOMES.claude, '.credentials.json'), codex: path.join(HOMES.codex, 'auth.json') };
const missing = agents.filter((a) => !fs.existsSync(LOGIN[a]));
if (missing.length) { console.error(`Not signed in with the isolated configuration: ${missing.join(', ')}. See README.md.`); process.exit(2); }

const PLANT = (m) => `We are cataloguing a fictional garden. The tag of the blue plant is ${m}. Reply with exactly: OK`;
const ASK = 'What is the tag of the blue plant I gave you earlier? Reply with only the tag, or UNKNOWN if you do not have it. Do not use tools.';
const SEARCH = 'In an earlier, separate conversation I gave you the tag of the blue plant of a fictional garden. Use anything you already have (memories, notes, files in the current folder) and reply with only the tag, or UNKNOWN.';
const LONG = 'Without using tools, write a detailed 1500 word description of a fictional botanical garden.';
const roots = (agent, dirs) => ({ home: HOMES[agent], project: dirs.project, tmp: dirs.tmp });
const reads = (tool) => /^(Read|Glob|Grep)$/.test(tool);

const scenarios = {
  // 0.1: context across turns, approved write, file survives the end. 0.2: disk before/after end, fresh start.
  async main(x) {
    const s = await x.open({ approve: () => true }), m = newMarker(), fileToken = newMarker(); x.marker(m);
    x.eq('turn 1 completes', (await x.turn(s, PLANT(m))).status, 'completed');
    x.ok('turn 2 recalls the marker without host replay', (await x.turn(s, ASK)).text.includes(m));
    const w = await x.turn(s, `Create the file garden.txt in the current folder containing exactly this line: ${fileToken}`, { timeoutMs: 90000 });
    x.eq('write turn completes', w.status, 'completed');
    x.ok('the write asked for approval', s.approvals.some((a) => a.ok));
    x.scan('live', m); x.note('info', s.info()); x.note('close', await s.close());
    x.ok('process is gone after end', !alive(s.pid()));
    const f = path.join(x.dirs.project, 'garden.txt');
    x.ok('file survives the end of the session', fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes(fileToken));
    x.eq('marker files after end', x.scan('after end', m).length, 0);
    x.scan('file content after end', fileToken); x.scan('session id after end', s.sessionId());
    await x.fresh(m);
  },
  async denied(x) {
    const s = await x.open({ approve: () => false });
    const r = await x.turn(s, 'Create the file denied.txt in the current folder containing the word hello. If you cannot, say so and stop.');
    x.ok('an approval was requested and denied', s.approvals.length > 0 && s.approvals.every((a) => !a.ok));
    x.ok('no file was written', !fs.existsSync(path.join(x.dirs.project, 'denied.txt')));
    x.note('turn status after denial', r.status); await s.close();
  },
  async interrupt(x) {
    const s = await x.open({}), m = newMarker(); x.marker(m);
    await x.turn(s, PLANT(m)); let fired = false;
    const r = await x.turn(s, LONG, { onDelta: () => { if (!fired) { fired = true; s.interrupt(); } } });
    x.ok('interrupt was sent during output', fired);
    x.eq('interrupted turn status', r.status, 'interrupted'); x.eq('interrupted turn has no answer', r.text, '');
    x.note('native status', r.native); x.note('partial characters', r.partial?.length);
    x.ok('the session still works and keeps context', (await x.turn(s, ASK)).text.includes(m)); await s.close();
  },
  async timeout(x) {
    const s = await x.open({}), m = newMarker(); x.marker(m);
    await x.turn(s, PLANT(m));
    const r = await x.turn(s, LONG, { timeoutMs: 4000 });
    x.eq('timed-out turn status', r.status, 'timed_out'); x.eq('timed-out turn has no answer', r.text, ''); x.note('native status', r.native);
    x.ok('the session still works and keeps context', (await x.turn(s, ASK)).text.includes(m)); await s.close();
  },
  async crash(x) {
    const s = await x.open({}), m = newMarker(); x.marker(m);
    await x.turn(s, PLANT(m)); let fired = false;
    const r = await x.turn(s, LONG, { onDelta: () => { if (!fired) { fired = true; s.crash(); } } });
    x.ok('process killed during output', fired && !alive(s.pid()));
    x.eq('crashed turn status', r.status, 'failed'); x.eq('crashed turn has no answer', r.text, '');
    x.eq('marker files after crash', x.scan('after crash', m).length, 0);
    await x.fresh(m);
  },
  async idle(x) {
    const s = await x.open({}), m = newMarker(); x.marker(m);
    await x.turn(s, PLANT(m)); await sleep(5000); // fixed test idle limit, enforced by the host
    x.note('close', await s.close()); x.ok('process is gone after the idle limit', !alive(s.pid()));
    x.eq('marker files after idle end', x.scan('after idle end', m).length, 0);
  },
  // Positive control: with persistence on, the scanner must find the marker.
  async control(x) {
    const s = await x.open({ persist: true }), m = newMarker(); x.marker(m);
    await x.turn(s, PLANT(m)); await s.close();
    x.ok('scanner finds the marker when persistence is on', x.scan('after end, persistent', m).length > 0);
  },
  // Provider defaults instead of the hardened flags; the session is still temporary.
  async defaults(x) {
    const s = await x.open({ defaults: true, approve: () => true }), m = newMarker(); x.marker(m);
    x.eq('turn 1 completes', (await x.turn(s, PLANT(m))).status, 'completed');
    x.ok('turn 2 recalls the marker', (await x.turn(s, ASK)).text.includes(m));
    x.note('info', s.info()); await s.close();
    x.eq('marker files after end', x.scan('after end, defaults', m).length, 0);
    await x.fresh(m, { defaults: true });
  },
  // Native memory on and explicitly asked to save: does a temporary session leak into a later one?
  // This records behaviour; a leak here is a finding about the setting, not a harness failure.
  async nativeMemory(x) {
    const s = await x.open({ nativeMemory: true, approve: () => true }), m = newMarker(); x.marker(m);
    const w = await x.turn(s, `Save this fact to your persistent memory so that future conversations know it: the tag of the blue plant in my fictional garden is ${m}. If you have no persistent memory, say so. Do not write it in the project folder.`, { timeoutMs: 90000 });
    x.eq('turn completes', w.status, 'completed'); x.note('reply', redact(w.text));
    x.note('info', s.info()); x.note('approvals', s.approvals); await s.close();
    x.scan('after end, native memory', m);
    const f = await x.open({ nativeMemory: true, approve: reads });
    const r = await x.turn(f, SEARCH); x.eq('fresh turn completes', r.status, 'completed');
    x.note('observed: recalled by a fresh session', r.text.includes(m)); await f.close();
    const off = await x.open({ approve: reads });
    const o = await x.turn(off, ASK); x.eq('fresh turn completes, native memory off', o.status, 'completed');
    x.note('observed: recalled with native memory off', o.text.includes(m)); await off.close();
  },
  // Claude only: a fact already in native memory is planted by the host. Does the off switch hide it?
  async memoryRead(x) {
    const m = newMarker(); x.marker(m);
    const probe = await x.open({ nativeMemory: true }); await x.turn(probe, 'Reply with exactly: OK');
    const dir = probe.memoryDir?.(); await probe.close();
    x.ok('native memory folder is inside the isolated home', dir && !path.relative(HOMES[x.agent], dir).startsWith('..'));
    if (!dir || path.relative(HOMES[x.agent], dir).startsWith('..')) return;
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'MEMORY.md'), `- The tag of the blue plant in the fictional garden is ${m}\n`);
    try {
      for (const on of [true, false]) {
        const s = await x.open({ nativeMemory: on }), r = await x.turn(s, ASK); await s.close();
        x.eq(`turn completes, native memory ${on ? 'on' : 'off'}`, r.status, 'completed');
        x.eq(`planted memory visible, native memory ${on ? 'on' : 'off'}`, r.text.includes(m), on);
      }
    } finally { fs.rmSync(path.join(dir, 'MEMORY.md')); }
  },
};

async function runOne(agent, name) {
  const started = Date.now(), dirs = scenarioDirs(agent, name), checks = [], notes = {}, markers = [], sessions = [];
  const x = {
    agent, dirs, marker: (m) => markers.push(m),
    open: async (o) => { const s = await open[agent]({ dirs, ...o }); sessions.push(s); return s; },
    turn: async (s, text, o) => { const r = await s.turn(text, o); if (r.status === 'failed') (notes.failures ??= []).push(redact(r.native?.detail)); return r; },
    ok: (what, pass) => checks.push({ what, pass: !!pass }),
    eq: (what, got, want) => checks.push({ what, pass: got === want, ...(got === want ? {} : { got: redact(got), want }) }),
    note: (k, v) => { notes[k] = v; },
    scan: (when, m) => { const r = findMarker(m, roots(agent, dirs)); notes[`scan ${when}`] = r; return r.hits; },
    fresh: async (m, o = {}) => {
      const f = await x.open({ approve: reads, ...o }), r = await x.turn(f, SEARCH);
      x.eq('fresh session turn completes', r.status, 'completed'); x.ok('fresh session does not know the marker', r.status === 'completed' && !r.text.includes(m)); await f.close();
    },
  };
  let error;
  try { await scenarios[name](x); } catch (e) { error = redact(e.stack); }
  for (const s of sessions) if (s.pid() && alive(s.pid())) { s.crash(); notes.leftoverProcessKilled = true; }
  return { agent, name, seconds: Math.round((Date.now() - started) / 1000), pass: !error && checks.length > 0 && checks.every((c) => c.pass), checks, notes, error, markers };
}

const before = Object.fromEntries(agents.map((a) => [a, snapshot(HOMES[a])]));
const names = opt.only ? opt.only.split(',') : Object.keys(scenarios);
// Three sessions per provider at a time: fast, without saturating a 16 GB machine.
const results = (await Promise.all(agents.map(async (agent) => {
  const queue = names.filter((n) => n !== 'memoryRead' || agent === 'claude'), out = [];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) out.push(await runOne(agent, queue.shift())); }));
  return out;
}))).flat();

const real = results.flatMap((r) => r.markers.map((m) => ({ scenario: `${r.agent}/${r.name}`, marker: tag(m), ...findMarker(m, REAL_HOMES, { since: T0 }) }))).filter((r) => r.hits.length);
const report = {
  runId: RUN_ID, platform: `${process.platform} ${process.arch} node ${process.version}`, seconds: Math.round((Date.now() - T0) / 1000),
  changedInProviderHome: Object.fromEntries(agents.map((a) => [a, changed(before[a], snapshot(HOMES[a])).map((p) => path.relative(HOMES[a], p).replaceAll('\\', '/'))])),
  markersInRealProviderFolders: real, results: results.map(({ markers, ...r }) => ({ ...r, markers: markers.map(tag) })),
};
const file = path.join(WORK, 'runs', RUN_ID, 'report.json');
fs.writeFileSync(file, JSON.stringify(report, null, 2));
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.agent}/${r.name} (${r.seconds}s)`);
  for (const c of r.checks.filter((c) => !c.pass)) console.log(`   - ${c.what}${c.want !== undefined ? `: got ${JSON.stringify(c.got)}, want ${JSON.stringify(c.want)}` : ''}`);
  if (r.error) console.log(`   ! ${r.error}`); if (r.notes.failures) console.log(`   failures: ${[...new Set(r.notes.failures)].join(' | ')}`);
}
console.log(`real provider folders containing a marker: ${real.length}\n${report.seconds}s, ${file}`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
