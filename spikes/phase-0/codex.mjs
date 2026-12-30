import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { WORK, HOMES, childEnv, killTree } from './lib.mjs';

const EXE = path.join(WORK, 'codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe');

export async function openCodex({ dirs, persist = false, nativeMemory = false, defaults = false, approve = () => false, exe = EXE, flags, thread = {}, home = HOMES.codex }) {
  const args = flags ? (flags.includes('app-server') ? flags : ['app-server', ...flags]) : defaults ? ['app-server'] : ['app-server', nativeMemory ? '--enable' : '--disable', 'memories', '--disable', 'hooks', '--disable', 'plugins', '--disable', 'shell_snapshot'];
  const child = spawn(exe, args, { cwd: dirs.project, env: childEnv({ CODEX_HOME: home, TEMP: dirs.tmp, TMP: dirs.tmp }), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let lastTotal = null, next = 1, stderr = '', current = null, exited = false; const pending = new Map(), approvals = [], tools = [], notices = [];
  const send = (o) => { if (!exited) child.stdin.write(JSON.stringify(o) + '\n'); };
  const rpc = (method, params) => new Promise((resolve, reject) => { if (exited) return reject(new Error('process exited')); const id = next++; pending.set(id, { resolve, reject }); send({ id, method, params }); });
  const settle = (r) => { const c = current; current = null; c?.resolve(r); };
  child.stdin.on('error', () => {});
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('exit', () => { exited = true; for (const p of pending.values()) p.reject(new Error('process exited')); settle({ status: 'failed', text: '', partial: current?.partial, native: { detail: 'process exited' } }); });
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.method && m.id !== undefined) {
      if (/item\/(commandExecution|fileChange)\/requestApproval/.test(m.method)) {
        const ok = approve(m.method, m.params); approvals.push({ tool: m.method, ok }); send({ id: m.id, result: { decision: ok ? 'accept' : 'decline' } });
      } else { approvals.push({ tool: m.method, ok: false }); send({ id: m.id, error: { code: -32601, message: 'Not supported by the spike' } }); }
      return;
    }
    if (m.id !== undefined) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(m.error.message)) : p?.resolve(m.result); return; }
    if (/warning|deprecation/i.test(m.method)) notices.push(`${m.method}: ${m.params?.message ?? m.params?.summary ?? ''}`);
    if (m.method === 'item/completed' && /^(commandExecution|fileChange)$/.test(m.params.item.type)) { const i = m.params.item; tools.push({ name: i.type, error: i.status !== 'completed', status: i.status, input: i.command, output: i.aggregatedOutput }); }
    if (!current) return;
    if (m.method === 'thread/tokenUsage/updated') { const u = m.params.tokenUsage.total; current.base ??= lastTotal; lastTotal = u; current.usage = { input: u.inputTokens - (current.base?.inputTokens ?? 0), cached: u.cachedInputTokens - (current.base?.cachedInputTokens ?? 0), output: u.outputTokens - (current.base?.outputTokens ?? 0) }; }
    if (m.method === 'turn/started') current.turnId = m.params.turn.id;
    if (m.method === 'item/agentMessage/delta') { current.partial += m.params.delta; current.onDelta?.(current.partial); }
    if (m.method === 'item/completed' && m.params.item.type === 'agentMessage') current.last = m.params.item.text;
    if (m.method === 'turn/completed') {
      const t = m.params.turn, ok = t.status === 'completed';
      settle({ status: current.stop ?? (ok ? 'completed' : t.status === 'interrupted' ? 'interrupted' : 'failed'), text: ok ? current.last ?? '' : '', partial: current.partial, usage: current.usage, native: { subtype: t.status, detail: t.error?.message } });
    }
  });
  const server = await rpc('initialize', { clientInfo: { name: 'dysonsphere_spike', title: 'DysonSphere spike', version: '0.0.0' }, capabilities: { experimentalApi: true, requestAttestation: false } });
  send({ method: 'initialized' });
  const params = { cwd: dirs.project, ephemeral: !persist, approvalPolicy: 'untrusted', sandbox: 'read-only', ...thread };
  if (process.env.SPIKE_CODEX_MODEL) params.model = process.env.SPIKE_CODEX_MODEL;
  const started = await rpc('thread/start', params);
  const threadId = started.thread.id;
  const stop = () => current?.turnId ? rpc('turn/interrupt', { threadId, turnId: current.turnId }).catch(() => {}) : Promise.resolve();
  return {
    agent: 'codex', approvals, tools, codexHome: server.codexHome, sessionId: () => threadId, rpc, threadId, pid: () => child.pid, stderr: () => stderr,
    info: () => ({ version: started.thread.cliVersion, model: started.model, ephemeral: started.thread.ephemeral, path: started.thread.path ? 'set' : null, sandbox: started.sandbox?.type, instructionSources: started.instructionSources?.length, notices }),
    turn(text, { timeoutMs = 60000, onDelta } = {}) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => { if (current === me) { me.stop = 'timed_out'; stop(); setTimeout(() => { if (current === me) settle({ status: 'timed_out', text: '', partial: me.partial, native: { detail: 'no result after interrupt' } }); }, 8000).unref(); } }, timeoutMs);
        const me = current = { partial: '', onDelta, resolve: (r) => { clearTimeout(timer); resolve(r); } };
        rpc('turn/start', { threadId, effort: 'low', input: [{ type: 'text', text, text_elements: [] }] }).then((r) => { if (current === me) me.turnId ??= r.turn.id; }).catch((e) => { if (current === me) settle({ status: 'failed', text: '', partial: '', native: { detail: e.message } }); });
      });
    },
    interrupt() { if (current) current.stop = 'interrupted'; return stop(); },
    crash() { return killTree(child.pid); },
    async close() { await rpc('thread/unsubscribe', { threadId }).catch(() => {}); child.stdin.end(); for (let i = 0; i < 50 && !exited; i++) await new Promise((r) => setTimeout(r, 100)); const graceful = exited; if (!exited) killTree(child.pid); return { graceful }; },
  };
}
