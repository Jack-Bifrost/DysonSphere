import { spawn } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WORK, HOMES, childEnv, killTree } from './lib.mjs';

const { query } = await import(pathToFileURL(path.join(WORK, 'claude/node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs')));

export async function openClaude({ dirs, persist = false, nativeMemory = false, defaults = false, approve = () => false, options = {}, exe }) {
  const inbox = []; let wake, closed = false, child, exited = false, current = null, init = null, stderr = '';
  const approvals = [], tools = [];
  async function* input() {
    while (!closed) { while (inbox.length) yield inbox.shift(); await new Promise((r) => { wake = r; }); }
  }
  const q = query({ prompt: input(), options: {
    cwd: dirs.project, model: process.env.SPIKE_CLAUDE_MODEL ?? 'haiku', persistSession: persist,
    ...(defaults ? {} : { settingSources: [], strictMcpConfig: true, settings: { autoMemoryEnabled: nativeMemory }, settingsDelivery: 'initialize' }), permissionMode: 'default', includePartialMessages: true,
    env: childEnv({ CLAUDE_CONFIG_DIR: HOMES.claude, TEMP: dirs.tmp, TMP: dirs.tmp }),
    stderr: (d) => { stderr += d; }, ...options,
    canUseTool: async (tool, toolInput) => {
      const ok = approve(tool, toolInput); approvals.push({ tool, ok });
      return ok ? { behavior: 'allow', updatedInput: toolInput } : { behavior: 'deny', message: 'Denied by the owner.' };
    },
    spawnClaudeCodeProcess: ({ command, args, cwd, env, signal }) => {
      child = spawn(exe ?? command, args, { cwd, env, signal, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      child.stderr.on('data', (d) => { stderr += d; }); child.on('exit', () => { exited = true; });
      return child;
    },
  } });
  const settle = (r) => { const c = current; current = null; c?.resolve(r); };
  (async () => {
    try {
      for await (const m of q) {
        if (m.type === 'system' && m.subtype === 'init') init = m;
        for (const b of Array.isArray(m.message?.content) ? m.message.content : []) {
          if (b.type === 'tool_use') tools.push({ id: b.id, name: b.name, input: b.input });
          if (b.type === 'tool_result') { const t = tools.find((v) => v.id === b.tool_use_id); if (t) { t.error = !!b.is_error; t.output = JSON.stringify(b.content); } }
        }
        if (!current) continue;
        if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') { current.partial += m.event.delta.text; current.onDelta?.(current.partial); }
        if (m.type === 'result') {
          const ok = m.subtype === 'success' && !m.is_error;
          settle({ status: current.stop ?? (ok ? 'completed' : 'failed'), text: ok ? m.result : '', partial: current.partial, usage: m.usage && { input: (m.usage.input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0), cached: m.usage.cache_read_input_tokens ?? 0, output: m.usage.output_tokens, sessionCostUsd: m.total_cost_usd }, native: { subtype: m.subtype, terminal: m.terminal_reason, detail: ok ? undefined : (m.result ?? m.errors?.join('; ')) } });
        }
      }
      settle({ status: 'failed', text: '', partial: current?.partial, native: { detail: 'stream ended before a result' } });
    } catch (e) { settle({ status: 'failed', text: '', partial: current?.partial, native: { detail: e.message } }); }
  })();
  return {
    agent: 'claude', approvals, tools, sessionId: () => init?.session_id, memoryDir: () => init?.memory_paths?.auto, pid: () => child?.pid, stderr: () => stderr,
    info: () => ({ version: init?.claude_code_version, model: init?.model, tools: init?.tools?.length, toolNames: init?.tools, mcp: init?.mcp_servers?.length, plugins: init?.plugins?.length, memoryPaths: init?.memory_paths ? Object.keys(init.memory_paths) : [], mcpNames: init?.mcp_servers?.map((v) => v.name), apiKeySource: init?.apiKeySource }),
    turn(text, { timeoutMs = 60000, onDelta } = {}) {
      if (exited) return Promise.resolve({ status: 'failed', text: '', partial: '', native: { detail: 'process exited' } });
      return new Promise((resolve) => {
        const timer = setTimeout(() => { if (current) { current.stop = 'timed_out'; q.interrupt().catch(() => {}); setTimeout(() => { if (current === me) settle({ status: 'timed_out', text: '', partial: me.partial, native: { detail: 'no result after interrupt' } }); }, 8000).unref(); } }, timeoutMs);
        const me = current = { partial: '', onDelta, resolve: (r) => { clearTimeout(timer); resolve(r); } };
        inbox.push({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null }); wake?.();
      });
    },
    interrupt() { if (current) current.stop = 'interrupted'; return q.interrupt(); },
    crash() { return killTree(child.pid); },
    async close() { closed = true; wake?.(); for (let i = 0; i < 50 && !exited; i++) await new Promise((r) => setTimeout(r, 100)); const graceful = exited; q.close(); return { graceful }; },
  };
}
