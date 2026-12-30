// Child helper: reads the memory folder a personal configuration asks for, without starting the agent.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WORK } from './lib.mjs';
const { resolveSettings } = await import(pathToFileURL(path.join(WORK, 'claude/node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs')));
const r = await resolveSettings({ cwd: process.argv[2], settingSources: ['user'] });
console.log(JSON.stringify({ dir: r.effective.autoMemoryDirectory ?? null }));
