import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

const command = '/context compaction';

function configure(cwd: string, agent: string, url: string, compaction?: object) {
  installPlain(agent);
  const offline = {
    baseUrl: url, api: 'openai-responses', apiKey: 'synthetic-only',
    models: [{ id: 'probe', contextWindow: 100_000 }, { id: 'summary', contextWindow: 64_000 }],
  };
  writeFileSync(join(agent, 'models.json'), JSON.stringify({ providers: { offline } }));
  if (compaction) {
    mkdirSync(join(cwd, '.pi'));
    writeFileSync(join(cwd, '.pi/settings.json'), JSON.stringify({ compaction }));
  }
}

test('compaction shows native defaults and distance after one 12-token reply without sending a summary', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    configure(cwd, agent, wire.url);
    const { menus } = await drive(cwd, env, ['Cancel'], true, cli, command);
    wire.check();
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'probe']);
    const title = menus[0]?.title;
    expect(title?.includes('Chat: offline/probe')).toBe(true);
    expect(title?.includes('Effective: Follow chat model · default')).toBe(true);
    expect(title?.includes('Reserve 16384')).toBe(true);
    expect(title?.includes('Keep 20000')).toBe(true);
    expect(title?.includes('Threshold 83616')).toBe(true);
    expect(title?.includes('Distance 83604')).toBe(true);
    expect(title?.includes('Compactions 0')).toBe(true);
  });
}, 60_000);

test('the chat reserve override inherits project retention, not the summary model thresholds', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    configure(cwd, agent, wire.url, {
      reserveTokens: 5000, keepRecentTokens: 3210,
      modelOverrides: {
        'offline/probe': { reserveTokens: 9000 },
        'offline/summary': { reserveTokens: 7000, keepRecentTokens: 2222 },
      },
    });
    writeFileSync(join(cwd, '.pi/project-context.json'), JSON.stringify({ compactionModel: 'offline/summary' }));
    const { menus } = await drive(cwd, env, ['Cancel'], true, cli, command, false, true);
    wire.check();
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'probe']);
    const title = menus[0]?.title;
    expect(title?.includes('Effective: offline/summary · project')).toBe(true);
    expect(title?.includes('Reserve 9000')).toBe(true);
    expect(title?.includes('Keep 3210')).toBe(true);
    expect(title?.includes('Threshold 91000')).toBe(true);
    expect(title?.includes('Distance 90988')).toBe(true);
  });
}, 60_000);

test('disabled automatic compaction still shows the chat retention override and inherited reserve', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    configure(cwd, agent, wire.url, {
      enabled: false, reserveTokens: 4000, keepRecentTokens: 5000,
      modelOverrides: { 'offline/probe': { keepRecentTokens: 1200 } },
    });
    const { menus } = await drive(cwd, env, ['Session', 'offline/summary', 'Cancel'], false, cli,
      [command, command], false, true);
    wire.check();
    expect(wire.requests.length).toBe(0);
    const title = menus.at(-1)?.title;
    expect(title?.includes('Chat: offline/probe')).toBe(true);
    expect(title?.includes('Effective: offline/summary · session')).toBe(true);
    expect(title?.includes('Automatic disabled')).toBe(true);
    expect(title?.includes('Reserve 4000')).toBe(true);
    expect(title?.includes('Keep 1200')).toBe(true);
  });
}, 60_000);

test('manual compaction adds one boundary and invalidates the previous distance until the next reply', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    configure(cwd, agent, wire.url, { keepRecentTokens: 0 });
    const result = await drive(cwd, env, ['Session', 'offline/summary', 'Cancel'], true, cli, command, 'inspect', true);
    wire.check();
    expect(result.text.includes('Kept boundary')).toBe(true);
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'summary', 'probe']);
    const menu = result.menus.at(-1);
    expect(menu?.options).toEqual(['Session', 'Project', 'Clear session override', 'Cancel']);
    const title = menu?.title;
    expect(/retained boundary \S+/i.test(title ?? '')).toBe(true);
    expect(title?.includes('Effective: offline/summary · session')).toBe(true);
    expect(title?.includes('Compactions 1')).toBe(true);
    expect(/Distance (?:unknown|unavailable|\?)/i.test(title ?? '')).toBe(true);
  });
}, 60_000);

test('automatic compaction is visible before the next chat turn', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    configure(cwd, agent, wire.url, { reserveTokens: 99_995, keepRecentTokens: 0 });
    writeFileSync(join(cwd, '.pi/project-context.json'), JSON.stringify({ compactionModel: 'offline/summary' }));
    const { menus } = await drive(cwd, env, ['Cancel'], true, cli, command, false, true);
    wire.check();
    expect(wire.requests.filter(r => r.tools).map(r => r.model)).toEqual(['probe', 'probe']);
    expect(wire.requests[1]?.model).toBe('summary');
    expect(menus[0]?.title.includes('Compactions 1')).toBe(true);
  });
}, 60_000);
