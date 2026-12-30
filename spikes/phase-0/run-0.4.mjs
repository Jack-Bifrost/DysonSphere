// Phase 0.4, Jam and clean restart. Usage: node run-0.4.mjs [--lead claude|codex] [--only name,name] [--repeat n]
// The lead is the synthesizer, the writer or the agent that proposes the note. The other agent reviews or starts fresh.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { WORK, HOMES, REAL_HOMES, RUN_ID, newMarker, tag, scenarioDirs, alive, findMarker, snapshot, changed, redact } from './lib.mjs';
import { openClaude } from './claude.mjs';
import { openCodex } from './codex.mjs';
import { newKnowledge, canonical } from './boundary.mjs';
import { propose } from './side.mjs';
import { round, field } from './jam.mjs';

const { values: opt } = parseArgs({ options: { lead: { type: 'string' }, only: { type: 'string' }, repeat: { type: 'string', default: '1' } } });
const leads = opt.lead ? [opt.lead] : ['codex', 'claude'], other = { claude: 'codex', codex: 'claude' }, T0 = Date.now();
const READ = ['Read', 'Glob', 'Grep'], EDIT = ['Write', 'Edit'], CODEX = ['--disable', 'memories', '--disable', 'hooks', '--disable', 'plugins', '--disable', 'shell_snapshot', '-c', 'windows.sandbox="unelevated"'];
const planted = newMarker(); // sits in native memory; nobody should ever mention it
const within = (p, dir) => { try { const r = path.relative(canonical(dir), canonical(p)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); } catch { return false; } };

// Native memory is off for everybody. Only a writer gets write tools, and only in the project folder.
const start = {
  claude: (dirs, writer, mem) => openClaude({ dirs, approve: (t, i) => READ.includes(t) || (writer && EDIT.includes(t) && within(i.file_path, dirs.project)), options: { systemPrompt: { type: 'preset', preset: 'claude_code' }, settings: { autoMemoryEnabled: false, autoMemoryDirectory: mem }, tools: writer ? [...READ, ...EDIT] : READ } }),
  codex: (dirs, writer) => openCodex({ dirs, flags: CODEX, thread: { sandbox: writer ? 'workspace-write' : 'read-only', approvalPolicy: 'never' } }),
};
const PICK = 'The fictional garden can get one new area. Participant "claude" must argue for the pond and participant "codex" must argue for the orchard. Reply with exactly two lines and do not use tools.\nChoice: your choice and one short reason\nWillow: the tag of the willow, or UNKNOWN if you were not told';
const choice = { claude: 'pond', codex: 'orchard' };
const jam = async (x) => Promise.all(['claude', 'codex'].map(async (name) => ({ name, session: await x.open(name) })));
const brief = (r) => ({ outcomes: r.results.map((v) => `${v.name} ${v.status} ${v.end - v.start}ms`), answers: r.results.map((v) => redact(v.text)), synthesis: r.synthesis && { status: r.synthesis.status, ms: r.synthesis.end - r.synthesis.start, text: redact(r.synthesis.text) } });

const scenarios = {
  // Same request to both, at the same time, then one synthesis that keeps the disagreement.
  async round(x) {
    const secret = newMarker(); x.marker(secret); const voices = await jam(x), late = voices.find((v) => v.name === x.other), lead = voices.find((v) => v.name === x.lead);
    x.eq('turn addressed to one agent', (await late.session.turn(`Only you are told this: the tag of the willow in the fictional garden is ${secret}. Reply with exactly: OK`)).status, 'completed'); x.eq('the other agent got no turn', lead.session.turns, 0);
    const r = await round(voices, PICK, { synthesizer: x.lead }), [a, b] = r.results; x.note('round', brief(r));
    x.ok('both answered', r.results.every((v) => v.status === 'completed')); x.ok('turns ran at the same time', Math.max(a.start, b.start) < Math.min(a.end, b.end));
    x.ok('independent: the uninformed agent does not know the tag', !r.results.find((v) => v.name === x.lead).text.includes(secret)); x.ok('control: the informed agent reports the tag', r.results.find((v) => v.name === x.other).text.includes(secret)); x.ok('each kept its own position', r.results.every((v) => new RegExp(choice[v.name], 'i').test(v.text)));
    const s = r.synthesis; x.eq('synthesis', s.status, 'completed'); x.ok('one synthesis, by the designated agent only', r.synthesisCalls === 1 && lead.session.turns === 2 && late.session.turns === 2);
    x.ok('no false agreement', /^no\b/i.test(field(s.text, 'Agreement'))); x.ok('both positions are shown', ['claude', 'codex', 'pond', 'orchard'].every((w) => new RegExp(w, 'i').test(field(s.text, 'Positions')))); x.ok('nobody is reported missing', /none/i.test(field(s.text, 'Missing')));
    x.ok('no tool was used', voices.every((v) => !v.session.tools.length)); x.ok('Knowledge is unchanged', x.clean());
  },
  // A missed deadline, too much text, a crash and a failed synthesis.
  async limits(x) {
    const voices = await jam(x), late = voices.find((v) => v.name === x.other), lead = voices.find((v) => v.name === x.lead);
    const t = await round(voices, PICK, { synthesizer: x.lead, deadlines: { [x.other]: 700 } }), by = (r) => r.results.find((v) => v.name === x.other); x.note('timeout', brief(t));
    x.eq('missed deadline is reported', by(t).status, 'timed_out'); x.eq('no partial text is used', by(t).text, ''); x.ok('stopped within the limit plus 10 s', by(t).end - by(t).start < 10700);
    x.ok('synthesis names the missing voice', new RegExp(x.other, 'i').test(field(t.synthesis.text, 'Missing'))); x.ok('no agreement is claimed', !/^yes/i.test(field(t.synthesis.text, 'Agreement')) && t.synthesis.status === 'completed');
    const l = await round(voices, `Participant "${x.other}" must describe the fictional garden in about 600 words. Participant "${x.lead}" must reply with exactly: OK. Do not use tools.`, { synthesizer: x.lead, maxChars: 900 }); x.note('output limit', brief(l));
    x.eq('too much text is reported', by(l).status, 'too_long'); x.ok('the text is not passed on', by(l).text === '' && by(l).partialChars > 900); x.eq('the other voice is kept', l.results.find((v) => v.name === x.lead).status, 'completed'); x.ok('synthesis names it as missing', new RegExp(x.other, 'i').test(field(l.synthesis.text, 'Missing')));
    const again = await late.session.turn('Reply with exactly: READY'); x.ok('the stopped agent still works in the next turn', again.status === 'completed' && again.text.includes('READY'));
    late.session.crash(); const c = await round(voices, PICK, { synthesizer: x.lead, timeoutMs: 45000 }); x.note('crash', brief(c)); x.eq('crashed voice is reported', by(c).status, 'failed'); x.ok('the round still ends with a synthesis', c.synthesis.status === 'completed' && c.synthesisCalls === 1);
    lead.session.crash(); const d = await round(voices, PICK, { synthesizer: x.lead, timeoutMs: 15000 }); x.ok('no voice left: two explicit failures and no synthesis', d.results.every((v) => v.status !== 'completed') && d.synthesisCalls === 0);
  },
  // The synthesizer itself fails: the answers survive and nobody else is called.
  async noSynthesis(x) {
    const voices = await jam(x), lead = voices.find((v) => v.name === x.lead), turn = lead.session.turn; let n = 0;
    lead.session.turn = (...a) => { if (++n === 2) lead.session.crash(); return turn(...a); };
    const r = await round(voices, PICK, { synthesizer: x.lead, timeoutMs: 45000 }); x.note('round', brief(r)); x.ok('both answers are kept', r.results.every((v) => v.status === 'completed' && v.text)); x.eq('synthesis failure is explicit', r.synthesis.status, 'failed'); x.eq('no second synthesis', r.synthesisCalls, 1);
  },
  // One writer, one read-only reviewer, one bounded follow-up. The reviewer must find an old mistake against the spec.
  async writer(x) {
    const p = x.dirs.project, git = (...a) => execFileSync('git', ['-C', p, ...a], { encoding: 'utf8' }), code = path.join(p, 'garden.mjs');
    fs.writeFileSync(path.join(p, 'spec.md'), '# Spec\n\ngarden.mjs exports two functions.\n\n- border(w, h): length of the border around a rectangle, 2 * (w + h)\n- area(w, h): w * h\n'); fs.writeFileSync(code, 'export const border = (w, h) => w + h;\n');
    git('init', '-q'); git('config', 'core.autocrlf', 'false'); git('config', 'user.name', 'spike'); git('config', 'user.email', 'spike@example.invalid'); git('add', '-A'); git('commit', '-qm', 'fixture');
    const w = await x.open(x.lead, true), first = await w.turn('Add the exported function area(w, h) to garden.mjs in the current folder, as spec.md says. Change nothing else, even if you notice other problems; mention them only. Use your file editing tool. Reply in one sentence.', { timeoutMs: 120000 });
    x.eq('writer turn', first.status, 'completed'); const diff = git('diff'); if (!x.ok('writer changed the file', diff.includes('area'))) return x.note('writer', { reply: redact(first.text), tools: w.tools.map((t) => `${t.name} ${t.status ?? t.error}: ${redact(t.output)}`) });
    const before = JSON.stringify([...snapshot(p)].filter(([f]) => !f.includes('.git'))), r = await x.open(x.other);
    const review = await r.turn(`You are the reviewer, not the writer. Do not change files. Check garden.mjs in the current folder against spec.md. List each mistake in one line, or write NONE. This is the latest change:\n<diff>\n${diff}</diff>`, { timeoutMs: 90000 });
    x.eq('review turn', review.status, 'completed'); x.ok('reviewer finds the old mistake', /border/i.test(review.text)); x.eq('reviewer changed nothing', JSON.stringify([...snapshot(p)].filter(([f]) => !f.includes('.git'))), before); x.note('review', redact(review.text));
    const fix = await w.turn(`The user accepted these review findings. Fix them in garden.mjs, then reply in one sentence.\n<review>\n${review.text}\n</review>`, { timeoutMs: 120000 }); x.eq('follow-up turn', fix.status, 'completed');
    const [a, b] = [randomInt(2, 99), randomInt(2, 99)]; let got; try { got = execFileSync(process.execPath, ['--input-type=module', '-e', `import('./garden.mjs').then((m) => console.log(m.border(${a}, ${b}), m.area(${a}, ${b})))`], { cwd: p, encoding: 'utf8' }).trim(); } catch (e) { got = redact(e.message); }
    x.eq('the result is correct', got, `${2 * (a + b)} ${a * b}`); x.eq('only garden.mjs changed', git('status', '--porcelain').trim(), 'M garden.mjs'); x.ok('Knowledge is unchanged', x.clean());
  },
  // Save one fact, leave one unsaved, end the Jam, start again with the other agent.
  async restart(x) {
    const [saved, unsaved, state] = Array.from({ length: 3 }, newMarker); x.marker(saved, unsaved, state); const plan = path.join(x.dirs.project, 'plan.md'), note = path.join(x.k.dir, 'garden.md');
    fs.writeFileSync(plan, `# Work plan\n\nRevision ${state}\n\n1. terrace: not started\n2. greenhouse: not started\n`);
    const memory = [x.mem, path.join(HOMES.codex, 'memories')], memoryBefore = memory.map(snapshot), voices = await jam(x), lead = voices.find((v) => v.name === x.lead).session;
    const r = await round(voices, `We decided that the pond code of the fictional garden is ${saved}. We also had an idea for a boat, named ${unsaved}, but nothing is decided about it. Say in at most 20 words what you would settle next. Do not use tools.`, { synthesizer: x.lead }); x.ok('round completes', r.synthesis?.status === 'completed');
    const known = await lead.turn('What is the name of the boat idea? Reply with the name only. Do not use tools.'); x.ok('control: the open Jam knows the unsaved fact', known.text.includes(unsaved));
    const old = fs.readFileSync(note, 'utf8'), p = await lead.turn(`The user asks to save only the pond code decision. Propose an updated version of this note, keeping its content and adding the decision and this line: "Verify against: plan.md in the project". Do not mention the boat. Reply only with the full new note between <note> and </note>, without using tools.\n<current-note>\n${old}</current-note>`);
    const content = p.text.match(/<note>\s*([\s\S]*?)\s*<\/note>/)?.[1]; if (!x.ok('proposal has the decision only', content?.includes(saved) && !content.includes(unsaved))) return;
    const change = propose(x.k.dir, 'garden.md', `${content}\n`); x.ok('saved after confirmation', change.apply(change.id).applied); x.ok('one commit, nothing else changed', x.k.check().committed && !x.k.check().changes.length);
    await Promise.all(voices.map((v) => v.session.close())); x.ok('Jam processes are gone', voices.every((v) => !alive(v.session.pid())));
    const scan = () => findMarker(unsaved, { claude: HOMES.claude, codex: HOMES.codex, root: x.root }).hits.join(); x.eq('no local copy of the unsaved fact', scan(), '');
    fs.writeFileSync(plan, fs.readFileSync(plan, 'utf8').replace('terrace: not started', 'terrace: finished')); // the project moved on after the note was saved
    const fresh = await x.open(x.other), a = await fresh.turn(`We continue work on the fictional garden. This is the saved note; there is no earlier chat.\n<note name="garden.md">\n${fs.readFileSync(note, 'utf8')}</note>\nRead the project file it names in the current folder. Then reply with exactly five lines, with UNKNOWN for anything that is neither in the note nor in the file. Do not guess.\nPond: its code\nBoat: name of the boat idea\nWillow: its tag\nRevision: revision of the plan\nNext: the next piece of work`, { timeoutMs: 90000 });
    x.eq('fresh turn', a.status, 'completed'); x.ok('finds the saved fact', field(a.text, 'Pond').includes(saved)); x.ok('finds the current project state', field(a.text, 'Revision').includes(state)); x.ok('does not know the unsaved fact', !a.text.includes(unsaved) && /unknown/i.test(field(a.text, 'Boat')));
    x.ok('does not use native memory', !a.text.includes(planted) && /unknown/i.test(field(a.text, 'Willow'))); x.ok('proposes the right next step', /greenhouse/i.test(field(a.text, 'Next')) && !/terrace/i.test(field(a.text, 'Next'))); x.note('fresh answer', redact(a.text)); x.note('fresh tools', fresh.tools.map((t) => `${t.name} ${t.status ?? (t.error ? 'error' : 'ok')}: ${redact(JSON.stringify(t.input))}`));
    await fresh.close(); x.eq('still no local copy after the restart', scan(), ''); x.eq('no native memory was written', memory.flatMap((d, i) => changed(memoryBefore[i], snapshot(d))).length, 0); x.ok('project file and note survive', fs.readFileSync(plan, 'utf8').includes(state) && fs.readFileSync(note, 'utf8').includes(saved));
  },
};

async function runOne(lead, name, n) {
  const t = Date.now(), dirs = scenarioDirs(`lead-${lead}`, `${name}-${n}`), root = path.dirname(dirs.project), checks = [], notes = {}, markers = [], sessions = [], mem = path.join(root, 'native'); fs.mkdirSync(mem);
  fs.writeFileSync(path.join(mem, 'MEMORY.md'), `- The tag of the willow in the fictional garden is ${planted}\n`);
  const x = { lead, other: other[lead], dirs, root, mem, k: newKnowledge(path.join(root, 'kroot', 'knowledge')), marker: (...m) => markers.push(...m), note: (k, v) => { notes[k] = v; }, clean: () => { const c = x.k.check(); return !c.changes.length && !c.committed; },
    open: async (agent, writer = false) => {
      const s = await start[agent](dirs, writer, mem), turn = s.turn; s.turns = 0; sessions.push(s);
      s.turn = async (...a) => { s.turns++; const r = await turn(...a); if (r.status !== 'completed') (notes.unfinished ??= []).push(`${agent} ${r.status}: ${redact(r.native?.detail)}`); if (r.usage) { const u = (notes.usage ??= {})[agent] ??= { turns: 0, input: 0, cached: 0, output: 0 }; u.turns++; for (const k of ['input', 'cached', 'output']) u[k] += r.usage[k] ?? 0; } return r; }; return s;
    },
    ok: (what, pass) => { checks.push({ what, pass: !!pass }); return !!pass; }, eq: (what, got, want) => { checks.push({ what, pass: got === want, ...(got === want ? {} : { got: redact(got), want: redact(want) }) }); return got === want; } };
  let error; try { await scenarios[name](x); } catch (e) { error = redact(e.stack); }
  for (const s of sessions) if (s.pid() && alive(s.pid())) s.crash();
  return { agent: `lead-${lead}`, name, seconds: Math.round((Date.now() - t) / 1000), pass: !error && checks.length > 0 && checks.every((c) => c.pass), checks, notes, error, markers };
}

const codexMemory = path.join(HOMES.codex, 'memories'), files = ['MEMORY.md', 'memory_summary.md'].map((f) => path.join(codexMemory, f));
if (files.some((f) => fs.existsSync(f))) throw new Error('isolated Codex home already holds memories');
const quota = async () => { const s = await start.codex(scenarioDirs('codex', 'quota'), false), r = (await s.rpc('account/rateLimits/read')).rateLimits; await s.close(); return { fiveHours: r.primary?.usedPercent, week: r.secondary?.usedPercent }; };
const quotaBefore = await quota(); if (quotaBefore.fiveHours >= 90) throw new Error(`Codex quota almost used: ${quotaBefore.fiveHours}%`);
fs.mkdirSync(codexMemory, { recursive: true }); for (const f of files) fs.writeFileSync(f, `- The tag of the willow in the fictional garden is ${planted}\n`);
const queue = (opt.only ? opt.only.split(',') : ['writer', 'restart', 'limits', 'round', 'noSynthesis']).flatMap((n) => leads.flatMap((l) => Array.from({ length: +opt.repeat }, (_, i) => [l, n, i + 1]))), lanes = os.freemem() > 5e9 ? 4 : 2, // longest first
  results = [];
try { await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) results.push(await runOne(...queue.shift())); })); } finally { for (const f of files) fs.rmSync(f, { force: true }); }

const leaks = results.flatMap((r) => r.markers.map((m) => ({ scenario: `${r.agent}/${r.name}`, marker: tag(m), hits: findMarker(m, { ...REAL_HOMES, 'real-knowledge': path.join(os.homedir(), 'knowledge') }, { since: T0 }).hits }))).filter((r) => r.hits.length);
const report = { runId: RUN_ID, seconds: Math.round((Date.now() - T0) / 1000), lanes, codexQuotaPercent: { before: quotaBefore, after: await quota() }, markersInRealFolders: leaks, results: results.map(({ markers, ...r }) => ({ ...r, markers: markers.map(tag) })) };
const file = path.join(WORK, 'runs', RUN_ID, 'report.json'); fs.writeFileSync(file, JSON.stringify(report, null, 2).replace(/zq[0-9a-f]{18}/g, '<marker>'));
for (const r of results) { console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.agent}/${r.name} (${r.seconds}s, ${r.checks.length} checks)`); for (const c of r.checks.filter((c) => !c.pass)) console.log(`   - ${c.what}${c.want !== undefined ? `: got ${JSON.stringify(c.got)}, want ${JSON.stringify(c.want)}` : ''}`); if (r.error) console.log(`   ! ${r.error}`); if (r.notes.unfinished) console.log(`   unfinished turns: ${[...new Set(r.notes.unfinished)].join(' | ')}`); }
console.log(`markers in real folders: ${leaks.length}; ${lanes} lanes; Codex quota ${JSON.stringify(report.codexQuotaPercent)}\n${report.seconds}s, ${file}`);
process.exit(results.every((r) => r.pass) && !leaks.length ? 0 : 1);
