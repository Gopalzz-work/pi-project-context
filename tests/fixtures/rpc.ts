import { spawn } from 'bun';
import { expect } from 'bun:test';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function installPlain(agent: string) {
  const folder = join(agent, 'extensions/extension');
  const source = resolve(import.meta.dir, '../../extension');
  mkdirSync(folder, { recursive: true });
  for (const file of readdirSync(source)) {
    if (file.endsWith('.ts')) copyFileSync(join(source, file), join(folder, file));
  }
}

export type Answer = string | boolean;

export type Step = string | { type: 'prompt'; message: string } | { type: 'compact' | 'new_session' };

export type Dialog = { method: string; text: string; options: readonly string[]; prefill?: string };

export async function drive(cwd: string, env: Record<string, string | undefined>, answers: Answer[], turns: boolean, cli: string, input?: string | Step[], compact: boolean | 'inspect' = false, trusted = false, beforeAnswer?: (dialog: Dialog) => void) {
  const child = spawn(['node', cli, '--mode', 'rpc', '--no-session', '--model', 'offline/probe', trusted ? '--approve' : '--no-approve'], {
    cwd, env, stdin: 'pipe', stdout: 'pipe', stderr: 'ignore',
  });
  const timer = setTimeout(() => child.kill(), 75_000);
  const events: string[] = [];
  const pending = Array.isArray(input) ? [...input] : [input];
  const confirmations: string[] = [];
  const menus: { title: string; options: string[] }[] = [];
  const send = async (payload: object) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
    await child.stdin.flush();
  };
  const decoder = new TextDecoder();
  let buffer = '';
  let command = '';
  let commands: string[] = [];
  let phase = 'start';
  // A chat prompt can return before its provider response. Wait for agent_settled.
  const next = async () => {
    const step = pending.shift() ?? `/${command}`;
    if (typeof step === 'string') {
      phase = 'menu';
      await send({ type: 'prompt', message: step });
    } else {
      phase = step.type === 'prompt' ? 'chat' : 'step';
      await send(step);
    }
  };
  try {
    await send({ type: 'get_commands' });
    for await (const chunk of child.stdout) {
      buffer += decoder.decode(chunk, { stream: true });
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n');
        const event = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (event.type === 'response' && event.command === 'get_commands') {
          commands = event.data.commands.map((c: { name: string }) => c.name);
          command = event.data.commands.find((c: { sourceInfo: { path: string } }) =>
            c.sourceInfo.path.replaceAll('\\', '/').endsWith('/extension/index.ts'))?.name;
          if (!command) throw new Error('No manager command');
          if (turns) {
            phase = 'first';
            await send({ type: 'prompt', message: 'first' });
          } else await next();
        } else if (phase === 'step' && event.type === 'response' && ['compact', 'new_session'].includes(event.command)) {
          if (!event.success || event.data?.cancelled) throw new Error('RPC session action failed');
          await next();
        } else if (event.type === 'agent_settled') {
          if (phase === 'first' || phase === 'chat') await next();
          else if (phase === 'second') child.stdin.end();
        } else if (event.type === 'extension_ui_request') {
          events.push([event.title, event.message, ...(event.options ?? [])].join(' '));
          if (!['select', 'confirm', 'input', 'editor'].includes(event.method)) continue;
          beforeAnswer?.({
            method: event.method, text: [event.title, event.message].join(' '), options: event.options ?? [],
            ...(event.method === 'editor' ? { prefill: event.prefill } : {}),
          });
          const value = answers.shift();
          if (value === undefined) throw new Error('Unexpected dialog');
          const response = { type: 'extension_ui_response', id: event.id };
          if (event.method === 'select') {
            menus.push({ title: event.title, options: event.options });
            if (typeof value !== 'string') throw new Error('Expected a menu selection');
            const option = event.options.find((o: string) => o.startsWith(value));
            if (!option) throw new Error(`Missing test option at menu ${menus.length}`);
            await send({ ...response, value: option });
          } else if (event.method === 'input' || event.method === 'editor') await send({ ...response, value });
          else {
            if (typeof value !== 'boolean') throw new Error('Expected a confirmation');
            confirmations.push(phase);
            await send({ ...response, confirmed: value });
          }
        } else if (event.type === 'response' && event.command === 'prompt' && phase === 'menu') {
          if (!event.success) throw new Error('Manager command failed');
          if (pending.length) {
            await next();
          } else if (compact) {
            phase = 'compact';
            await send({ type: 'compact', customInstructions: 'Preserve the checklist' });
          } else if (turns) {
            phase = 'second';
            await send({ type: 'prompt', message: 'second' });
          } else child.stdin.end();
        } else if (event.type === 'response' && event.command === 'compact') {
          events.push(event.success ? 'Compacted' : `Compaction failed: ${event.error}`);
          if (event.data?.firstKeptEntryId) events.push('Kept boundary');
          if (compact === 'inspect') {
            compact = false;
            phase = 'menu';
            await send({ type: 'prompt', message: `/${command} compaction` });
            continue;
          }
          phase = 'second';
          await send({ type: 'prompt', message: 'second' });
        }
      }
    }
    expect(await child.exited).toBe(0);
    expect(answers.length).toBe(0);
    return { command, commands, menus, confirmations, text: events.join('\n') };
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) {
      // Windows keeps the project directory open until the child exits.
      child.kill();
      await child.exited;
    }
  }
}
