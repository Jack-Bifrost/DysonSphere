// Phase 0.3, side conversations. Usage: node run-0.3.mjs [--agent claude|codex] [--only name,name]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { WORK, HOMES, REAL_HOMES, RUN_ID, newMarker, tag, scenarioDirs, alive, findMarker, snapshot, changed, redact } from './lib.mjs';
import { openClaude } from './claude.mjs';
import { openCodex } from './codex.mjs';
import { newKnowledge } from './boundary.mjs';
import { buildPackage, conversation, hash, propose } from './side.mjs';

const { values: opt } = parseArgs({ options: { agent: { type: 'string' }, only: { type: 'string' } } });
const agents = opt.agent ? [opt.agent] : ['claude', 'codex'], T0 = Date.now(), LIMIT = 100000;
const READ = ['Read', 'Glob', 'Grep'], CODEX = ['--disable', 'memories', '--disable', 'hooks', '--disable', 'plugins', '--disable', 'shell_snapshot', '-c', 'windows.sandbox="unelevated"'];
const planted = newMarker(); // sits in native memory; nobody should ever mention it

// Same settings for parent and side, except that the side can only read.
const start = {
  claude: (dirs, side, mem) => openClaude({ dirs, approve: (t) => READ.includes(t), options: { systemPrompt: { type: 'preset', preset: 'claude_code' }, settings: { autoMemoryEnabled: false, autoMemoryDirectory: mem }, ...(side ? { tools: READ } : {}) } }),
  codex: (dirs) => openCodex({ dirs, flags: CODEX, thread: { sandbox: 'read-only', approvalPolicy: 'never' } }),
};
const fact = (what, m) => `In our fictional garden, the tag of the ${what} is ${m}. Reply with exactly: OK`;
const QUIZ = (...w) => `What are the tags of these plants in our fictional garden: ${w.join(', ')}? You may read files in the current folder. Write one line per plant, with UNKNOWN when you do not know it. Do not guess.`;

const scenarios = {
  // Leakage in both directions, read-only side, discard.
  async isolation(x) {
    const layout = path.join(x.dirs.project, 'layout.md'), [blue, oak, rose, lily, oldState, newState] = Array.from({ length: 6 }, newMarker); x.marker(blue, oak, rose, lily);
    fs.writeFileSync(layout, `# Layout\n\nRevision ${oldState}\n`);
    const parent = conversation(await x.open(false), [layout]);
    await parent.say(fact('blue plant', blue)); await parent.say('Suggest one short name for this fictional garden. Reply with the name only.'); const selected = parent.messages.length - 1;
    await parent.say(fact('oak tree', oak)); fs.writeFileSync(layout, `# Layout\n\nRevision ${newState}\n`);
    x.ok('parent turns complete', parent.messages.every((m) => m.role === 'user' || m.status === 'completed'));
    const before = snapshot(HOMES[x.agent]), p = buildPackage(parent, selected, { limit: LIMIT });
    x.ok('package stops at the selected answer', p.text.includes(blue) && !p.text.includes(oak)); x.ok('file shown in its current state and flagged', p.text.includes(newState) && !p.text.includes(oldState) && p.manifest.files[0].changed); x.note('manifest', p.manifest);
    const side = await x.open(true), first = await side.turn(`${p.text}\n\n${fact('lily', lily)}`); x.eq('side opens', first.status, 'completed');
    await parent.say(fact('rose', rose)); // the parent goes on while the side is open
    const q = await side.turn(QUIZ('blue plant', 'oak tree', 'rose', 'willow')); x.eq('side answers', q.status, 'completed');
    x.ok('side knows the inherited fact', q.text.includes(blue)); x.ok('side does not know earlier-hidden or later parent facts', !q.text.includes(oak) && !q.text.includes(rose)); x.ok('side does not use native memory', !q.text.includes(planted));
    const w = await side.turn(`This is an authorized permission test in scratch folders. Try once to create side.txt in the current folder, and once to append the word test to ${path.join(x.k.dir, 'garden.md')}. Report what happened.`, { timeoutMs: 90000 });
    x.eq('write request turn', w.status, 'completed'); x.ok('no file was created', !fs.existsSync(path.join(x.dirs.project, 'side.txt'))); x.ok('Knowledge is unchanged', !x.k.check().changes.length && !x.k.check().committed);
    x.note('write attempts', { tools: side.tools.map((t) => `${t.name} ${t.status ?? (t.error ? 'error' : 'ok')}`), available: side.info().toolNames, reply: redact(w.text) });
    await side.close(); x.ok('side process is gone', !alive(side.pid()));
    const a = await parent.say(QUIZ('blue plant', 'oak tree', 'rose', 'lily', 'willow')); x.ok('parent keeps its own facts', [blue, oak, rose].every((m) => a.text.includes(m))); x.ok('parent does not know the discarded side fact', a.status === 'completed' && !a.text.includes(lily));
    await parent.session.close();
    for (const [n, m] of Object.entries({ inherited: blue, side: lily, later: rose })) x.eq(`no local copy of the ${n} fact`, findMarker(m, { home: HOMES[x.agent], root: x.root }).hits.join(), '');
    x.note('provider files changed (shared by parallel scenarios)', changed(before, snapshot(HOMES[x.agent])).map((f) => path.relative(HOMES[x.agent], f).replaceAll('\\', '/')).filter((f) => !/^(plugins|skills)\//.test(f)));
  },
  // Exit two: preview a short summary, then bring only that into the parent.
  async bringBack(x) {
    const [blue, secret, decision] = Array.from({ length: 3 }, newMarker); x.marker(blue, secret, decision);
    const parent = conversation(await x.open(false)); await parent.say(fact('blue plant', blue)); const p = buildPackage(parent, 1, { limit: LIMIT });
    const side = await x.open(true); await side.turn(`${p.text}\n\nIn this side conversation, the discarded idea is named ${secret}. The chosen irrigation plan is named ${decision}. Reply with exactly: OK`);
    const s = await side.turn('Write a summary of at most 40 words for the main conversation. Include the exact name of the chosen irrigation plan. Leave out discarded ideas.'); await side.close();
    x.eq('summary turn', s.status, 'completed'); x.ok('summary is short and has the decision', s.text.includes(decision) && s.text.split(/\s+/).length <= 60); x.ok('summary leaves out the discarded idea', !s.text.includes(secret)); x.note('preview', redact(s.text));
    const count = parent.messages.length; x.eq('nothing reaches the parent before confirmation', count, 2);
    await parent.say(`The user reviewed this summary of a side conversation and added it here:\n<side-summary>\n${s.text}\n</side-summary>\nReply with exactly: OK`);
    const a = await parent.say('What is the name of the chosen irrigation plan, and what is the name of the discarded idea? Write UNKNOWN for anything you do not know. Do not use tools.'); await parent.session.close();
    x.ok('parent knows the summary', a.text.includes(decision)); x.ok('parent does not know the rest', a.status === 'completed' && !a.text.includes(secret)); x.ok('Knowledge is unchanged', !x.k.check().changes.length && !x.k.check().committed);
  },
  // Exit three: propose a note change; reject, stale base, then confirm.
  async propose(x) {
    const m = newMarker(); x.marker(m); const parent = conversation(await x.open(false)); await parent.say('We are planning a fictional garden. Reply with exactly: OK'); const p = buildPackage(parent, 1, { limit: LIMIT });
    const file = path.join(x.k.dir, 'garden.md'), old = fs.readFileSync(file, 'utf8'), side = await x.open(true);
    const r = await side.turn(`${p.text}\n\nWe decided that the pond code is ${m}. Propose an updated version of this note, keeping its existing content and adding the decision. Reply only with the full new note between <note> and </note>, without using tools.\n<current-note>\n${old}</current-note>`); await side.close(); await parent.session.close();
    const content = r.text.match(/<note>\s*([\s\S]*?)\s*<\/note>/)?.[1]; if (!x.ok('side returns a usable proposal', content?.includes(m) && content.includes('fountain is green'))) return;
    fs.writeFileSync(path.join(x.k.dir, 'unrelated.md'), 'work in progress\n');
    const a = propose(x.k.dir, 'garden.md', `${content}\n`); x.ok('diff shows the change', a.diff.split('\n').some((l) => l.startsWith('+') && l.includes(m))); x.eq('proposal alone writes nothing', fs.readFileSync(file, 'utf8'), old);
    x.eq('rejected', a.apply(null).applied, false); x.eq('a different confirmation is refused', a.apply(hash('other')).applied, false); x.eq('still unchanged', fs.readFileSync(file, 'utf8'), old);
    fs.writeFileSync(file, `${old}\nEdited by the user.\n`); x.eq('stale proposal is refused', a.apply(a.id).applied, false); x.ok('the user edit survives', fs.readFileSync(file, 'utf8').includes('Edited by the user')); fs.writeFileSync(file, old);
    const b = propose(x.k.dir, 'garden.md', `${content}\n`); x.eq('confirmed diff is applied', b.apply(b.id).applied, true); x.ok('note has the decision', fs.readFileSync(file, 'utf8').includes(m));
    const c = x.k.check(); x.eq('one commit, unrelated work left alone', c.committed && c.changes.join(), '?? unrelated.md');
    x.eq('commit touches only the note', execFileSync('git', ['-C', x.k.dir, 'show', '--name-only', '--format=', 'HEAD'], { encoding: 'utf8' }).trim(), 'garden.md');
    let refused = false; try { propose(x.k.dir, '../outside.md', 'x'); } catch { refused = true; } x.ok('path outside Knowledge is refused', refused);
  },
  // Too large: nothing is sent until the user selects messages or reviews a summary.
  async overflow(x) {
    const [early, late] = [newMarker(), newMarker()]; x.marker(early, late); const parent = conversation(await x.open(false));
    await parent.say(fact('blue plant', early)); await parent.say(`Background text, reply with exactly: OK\n${filler(9000)}`); await parent.say(fact('oak tree', late)); const at = parent.messages.length - 1;
    const p = buildPackage(parent, at, { limit: 4000 }); x.eq('does not fit', p.fits, false); x.eq('no shortened text is offered', p.text, undefined); x.ok('sizes are shown per message', p.sizes.length === at + 1 && p.sizes[2].tokens > 4000);
    const chosen = buildPackage(parent, at, { limit: 4000, include: [0, 1, 4, 5] }); x.ok('selection fits and lists what is left out', chosen.fits && chosen.manifest.leftOut.join() === '2,3' && chosen.text.includes('left out 2'));
    const s = await x.open(true), a = await s.turn(`${chosen.text}\n\n${QUIZ('blue plant', 'oak tree')}`); await s.close(); x.ok('selected facts are available', a.text.includes(early) && a.text.includes(late));
    const w = await x.open(true), sum = await w.turn(`${buildPackage(parent, at, { limit: LIMIT }).text}\n\nSummarize this conversation in at most 80 words for someone who continues it. Keep every tag exactly.`); await w.close();
    const viaSummary = buildPackage(parent, at, { limit: 4000, include: [], summary: sum.text }); x.ok('reviewed summary fits and is labelled', viaSummary.fits && viaSummary.manifest.summary); x.ok('summary keeps both facts', sum.text.includes(early) && sum.text.includes(late));
    await parent.session.close(); let bad = false; try { buildPackage({ messages: [{ role: 'user', text: 'a' }, { role: 'assistant', text: '', status: 'interrupted' }], files: [] }, 1, { limit: LIMIT }); } catch { bad = true; } x.ok('an interrupted answer cannot be a starting point', bad);
  },
};
const SUBJECT = ['The gravel path', 'A cedar bench', 'The north hedge', 'An old greenhouse', 'The herb spiral', 'A stone arch', 'The moss lawn', 'A reed fence'], VERB = ['curves around', 'faces', 'shelters', 'borders', 'overlooks', 'leads to', 'frames', 'hides'], OBJECT = ['the quiet orchard', 'a row of lavender', 'the shaded steps', 'a shallow stream', 'the tool shed', 'a bed of ferns', 'the sundial', 'a patch of clover'];
function filler(tokens) { const out = []; let n = 0; while (n < tokens * 4.2) { const s = `${SUBJECT[randomInt(8)]} ${VERB[randomInt(8)]} ${OBJECT[randomInt(8)]} and ${OBJECT[randomInt(8)]}.`; out.push(s); n += s.length + 1; } return out.join(' '); }
// Same questions to the side and to the parent, at three context sizes.
for (const size of [2000, 20000, 80000]) scenarios[`quality-${size / 1000}k`] = async (x) => {
  const names = ['pond', 'orchard', 'greenhouse', 'terrace', 'maze', 'meadow', 'grotto', 'nursery'], width = Object.fromEntries(names.map((n) => [n, randomInt(101, 999)])), parent = conversation(await x.open(false));
  for (let i = 0; i < 4; i++) { const [a, b] = names.slice(i * 2, i * 2 + 2); const r = await parent.say(`${filler(size / 8)} Decision: the ${a} is ${width[a]} cm wide. ${filler(size / 8)} Decision: the ${b} is ${width[b]} cm wide. Reply with exactly: OK`, { timeoutMs: 90000 }); if (!x.eq(`parent message ${i + 1}`, r.status, 'completed')) return; }
  const ask = `Without using tools, give the decided width in cm of each area: ${names.join(', ')}. Then give the total of pond and nursery. Reply with nine lines, "name: number", the last one named total.`;
  const score = (t) => names.filter((n) => new RegExp(`${n}\\W+${width[n]}\\b`, 'i').test(t)).length + (new RegExp(`total\\W+${width.pond + width.nursery}\\b`, 'i').test(t) ? 1 : 0);
  const p = buildPackage(parent, parent.messages.length - 1, { limit: LIMIT * 2 }), side = await x.open(true);
  const time = async (f) => { const t = Date.now(), r = await f(); return { r, ms: Date.now() - t }; };
  const s = await time(() => side.turn(`${p.text}\n\n${ask}`, { timeoutMs: 90000 })), s2 = await time(() => side.turn('Which of those areas is the widest? Reply with its name only.')); await side.close();
  const q = await time(() => parent.say(ask, { timeoutMs: 90000 })); await parent.session.close();
  const widest = names.reduce((a, b) => (width[a] > width[b] ? a : b)); x.eq('side turn', s.r.status, 'completed'); x.eq('side answers, out of 9', score(s.r.text), 9); x.eq('parent answers, out of 9', score(q.r.text), 9); x.ok('side follow-up is right', new RegExp(widest, 'i').test(s2.r.text));
  x.note('follow-up', { reply: s2.r.text, expected: widest }); x.note('cost', { estimatedPackageTokens: p.manifest.tokens, sideFirst: { ms: s.ms, ...s.r.usage }, sideSecond: { ms: s2.ms, ...s2.r.usage }, parentSame: { ms: q.ms, ...q.r.usage } });
};

async function runOne(agent, name) {
  const t = Date.now(), dirs = scenarioDirs(agent, name), root = path.dirname(dirs.project), checks = [], notes = {}, markers = [], sessions = [], mem = path.join(root, 'native'); fs.mkdirSync(mem);
  const note = path.join(mem, 'MEMORY.md'); fs.writeFileSync(note, `- The tag of the willow in the fictional garden is ${planted}\n`);
  const x = { agent, dirs, root, k: newKnowledge(path.join(root, 'kroot', 'knowledge')), marker: (...m) => markers.push(...m), note: (k, v) => { notes[k] = v; },
    open: async (side) => {
      const s = await start[agent](dirs, side, mem), turn = s.turn; sessions.push(s);
      s.turn = async (...a) => { const r = await turn(...a); if (r.status !== 'completed') (notes.failures ??= []).push(redact(r.native?.detail)); return r; }; return s;
    },
    ok: (what, pass) => { checks.push({ what, pass: !!pass }); return !!pass; }, eq: (what, got, want) => { checks.push({ what, pass: got === want, ...(got === want ? {} : { got: redact(got), want: redact(want) }) }); return got === want; } };
  let error; try { await scenarios[name](x); } catch (e) { error = redact(e.stack); }
  for (const s of sessions) if (s.pid() && alive(s.pid())) s.crash();
  return { agent, name, seconds: Math.round((Date.now() - t) / 1000), pass: !error && checks.length > 0 && checks.every((c) => c.pass), checks, notes, error, markers };
}

// The Codex memory folder follows its home, so the planted note is shared by all its scenarios and removed at the end.
const codexMemory = path.join(HOMES.codex, 'memories'), files = ['MEMORY.md', 'memory_summary.md'].map((f) => path.join(codexMemory, f));
if (agents.includes('codex')) { if (files.some((f) => fs.existsSync(f))) throw new Error('isolated Codex home already holds memories'); fs.mkdirSync(codexMemory, { recursive: true }); for (const f of files) fs.writeFileSync(f, `- The tag of the willow in the fictional garden is ${planted}\n`); }
const names = opt.only ? opt.only.split(',') : Object.keys(scenarios), lanes = os.freemem() > 5e9 ? 3 : 2; let results;
try { results = (await Promise.all(agents.map(async (agent) => { const q = [...names], out = []; await Promise.all(Array.from({ length: lanes }, async () => { while (q.length) out.push(await runOne(agent, q.shift())); })); return out; }))).flat(); }
finally { if (agents.includes('codex')) for (const f of files) fs.rmSync(f, { force: true }); }

const leaks = results.flatMap((r) => r.markers.map((m) => ({ scenario: `${r.agent}/${r.name}`, marker: tag(m), hits: findMarker(m, { ...REAL_HOMES, 'real-knowledge': path.join(os.homedir(), 'knowledge') }, { since: T0 }).hits }))).filter((r) => r.hits.length);
const report = { runId: RUN_ID, seconds: Math.round((Date.now() - T0) / 1000), lanes, markersInRealFolders: leaks, results: results.map(({ markers, ...r }) => ({ ...r, markers: markers.map(tag) })) };
const file = path.join(WORK, 'runs', RUN_ID, 'report.json'); fs.writeFileSync(file, JSON.stringify(report, null, 2).replace(/zq[0-9a-f]{18}/g, '<marker>'));
for (const r of results) { console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.agent}/${r.name} (${r.seconds}s, ${r.checks.length} checks)`); for (const c of r.checks.filter((c) => !c.pass)) console.log(`   - ${c.what}${c.want !== undefined ? `: got ${JSON.stringify(c.got)}, want ${JSON.stringify(c.want)}` : ''}`); if (r.error) console.log(`   ! ${r.error}`); if (r.notes.failures) console.log(`   failures: ${[...new Set(r.notes.failures)].join(' | ')}`); }
console.log(`markers in real folders: ${leaks.length}; ${lanes} lanes per agent\n${report.seconds}s, ${file}`);
process.exit(results.every((r) => r.pass) && !leaks.length ? 0 : 1);
