import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { exposureServer, markers } from '../fixtures/exposure.ts';
import type { RequestSections } from '../fixtures/replay.ts';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];

async function edit({ cwd, env, cli, wire }: Host, ...answers: Answer[]) {
  const before = wire.requests.length;
  const view = await drive(cwd, env, ['Server sample', ...answers, 'Preview', true],
    false, cli, '/context mcp', false, true);
  expect(wire.requests.length).toBe(before);
  expect(view.confirmations.length).toBe(1);
  expect(/restart/i.test(view.text)).toBe(true);
  return view;
}

test('Server and tool exposure reset independently without replacing the inherited connection', async () => {
  const server = mcpServer(['pulse', 'other']);
  try {
    await withHost(async host => {
      installPlain(host.agent);
      const inherited = join(host.agent, 'mcp.json');
      const original = JSON.stringify({ mcpServers: { sample: { url: server.url, exposure: 'deferred' } } });
      writeFileSync(inherited, original);
      mkdirSync(join(host.cwd, '.pi'));
      const file = join(host.cwd, '.pi/mcp.json');
      const spare = { command: 'node', enabled: false, exposure: 'codemode' };
      const config = (sample: object) => ({ mcpServers: { sample, spare } });
      const check = (sample: object) => {
        expect(isDeepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), config(sample))).toBe(true);
        expect(readFileSync(inherited, 'utf8') === original).toBe(true);
      };
      const keep = { other: 'hidden' };
      writeFileSync(file, JSON.stringify(config({ toolExposure: keep })));
      const serverView = await edit(host, 'Edit', 'exposure', 'direct', 'Back');
      check({ exposure: 'direct', toolExposure: keep });
      const toolView = await edit(host, 'Edit', 'toolExposure', 'Add key', 'pulse', 'codemode', 'Back', 'Back');
      check({ exposure: 'direct', toolExposure: { ...keep, pulse: 'codemode' } });
      await edit(host, 'Edit', 'toolExposure', 'pulse', 'Reset', 'Back', 'Back');
      check({ exposure: 'direct', toolExposure: keep });
      await edit(host, 'Edit', 'exposure', 'Reset', 'Back');
      check({ toolExposure: keep });
      for (const view of [serverView, toolView]) {
        const choices = view.menus.find(menu => menu.options.includes('direct'))?.options ?? [];
        for (const mode of ['direct', 'codemode', 'deferred', 'hidden']) expect(choices.includes(mode)).toBe(true);
        expect(choices.includes('codemode-deferred')).toBe(false);
      }
      expect(serverView.menus.some(menu => /exposure .*inherited .*deferred/i.test(menu.title))).toBe(true);
    });
  } finally {
    server.close();
  }
}, 320_000);

const instruction = 'SERVER49_NOTE';
const needles = [instruction, ...Object.values(markers).flatMap(tool => Object.values(tool))];

// Compare paths only. Do not pass a request or an inspector row to an assertion.
function paths(request: RequestSections, marker: string) {
  const matches = (items: unknown[], field: string) => items.flatMap((item, i) =>
    JSON.stringify(item).includes(marker) ? [`${field}[${i}]`] : []);
  return [...matches(request.tools ?? [], 'tools'), ...matches(request.input, 'input'),
    ...request.instructions?.includes(marker) ? ['instructions'] : []].toSorted();
}

async function inspect({ cwd, env, cli, wire }: Host, calls = false) {
  const start = wire.requests.length;
  const view = await drive(cwd, env, ['Cancel'], true, cli, '/context inspect', false, true);
  wire.check();
  const latest = start + Number(calls);
  expect(wire.requests.length).toBe(latest + 2);
  const request = wire.requestAt(latest);
  const menu = view.menus[0];
  if (!menu || !menu.title.includes('Prepared')) throw Error('Missing prepared request');
  for (const marker of needles) {
    const found = menu.options.flatMap(row => {
      const path = /^(tools\[\d+\]|input\[\d+\]|instructions)/.exec(row)?.[1];
      return path && row.includes(marker) ? [path] : [];
    });
    expect(found.toSorted()).toEqual(paths(request, marker));
  }
  return { request, rows: menu.options, next: wire.requestAt(latest + 1) };
}

async function withExposure(run: (host: Host, counts: ReturnType<typeof exposureServer>['counts']) => Promise<void>) {
  const server = exposureServer();
  try {
    await withHost(async host => {
      installPlain(host.agent);
      mkdirSync(join(host.cwd, '.pi'));
      writeFileSync(join(host.cwd, '.pi/mcp.json'), JSON.stringify({ mcpServers: { sample: {
        url: server.url, description: instruction, exposure: 'direct',
        toolExposure: { [markers.codemode.name]: 'codemode', [markers.deferred.name]: 'deferred' },
      } } }));
      await run(host, server.counts);
    });
  } finally {
    server.close();
  }
}

test('Inspect separates startup instructions from direct tools and a disabled server after restart', async () => {
  await withExposure(async (host, counts) => {
    const { request, rows } = await inspect(host);
    expect(counts.lists).toBeGreaterThan(0);
    expect(rows.some(row => row.includes(instruction) && /Instructions/.test(row))).toBe(true);
    expect(rows.some(row => row.includes(markers.direct.description) && /MCP declarations/i.test(row))).toBe(true);
    for (const marker of Object.values(markers.direct)) expect(paths(request, marker)).toEqual([expect.stringMatching(/^tools\[/)]);
    for (const tool of [markers.codemode, markers.deferred]) {
      for (const marker of Object.values(tool)) expect(paths(request, marker)).toEqual([]);
    }
    await edit(host, 'Disable');
    const before = counts.requests;
    const clean = await inspect(host);
    expect(counts.requests).toBe(before);
    for (const marker of needles) expect(paths(clean.request, marker)).toEqual([]);
  });
}, 240_000);

test('Inspect identifies codemode API and deferred search results and the new deferred declaration', async () => {
  await withExposure(async (host, counts) => {
    const { codemode, deferred } = markers;
    host.wire.replies.push([
      { name: 'codemode', args: { code: `return await api("mcp__sample__${codemode.name}")` } },
      { name: 'tool_search', args: { query: deferred.name } },
    ]);
    const { request, rows, next } = await inspect(host, true);
    expect(counts.calls).toBe(0);
    for (const tool of [codemode, deferred]) {
      expect(paths(host.wire.requestAt(0), tool.description)).toEqual([]);
      const results = paths(request, tool.description).filter(path => path.startsWith('input['));
      expect(results.length).toBe(1);
      expect(paths(next, tool.description).filter(path => path.startsWith('input['))).toEqual(results);
    }
    expect(paths(request, codemode.parameter)).toEqual([expect.stringMatching(/^input\[/)]);
    expect(paths(request, codemode.description)).toEqual(paths(request, codemode.parameter));
    expect(paths(request, deferred.parameter)).toEqual([expect.stringMatching(/^tools\[/)]);
    expect(paths(request, deferred.description).filter(path => path.startsWith('tools[')))
      .toEqual(paths(request, deferred.parameter));
    const labeled = [codemode, deferred].map(tool => rows.some(row =>
      row.startsWith('input[') && row.includes(tool.description) && /discovery/i.test(row)));
    expect(labeled).toEqual([true, true]);
  });
}, 90_000);

test('A previous description in a file result is not a new declaration or a discovery result', async () => {
  await withExposure(async (host, counts) => {
    const saved = await edit(host, 'Disable');
    const before = counts.requests;
    const marker = markers.deferred.description;
    writeFileSync(join(host.cwd, 'sample.txt'), marker);
    host.wire.replies.push([{ name: 'read', args: { path: 'sample.txt' } }]);
    const { request, rows } = await inspect(host, true);
    expect(counts.requests).toBe(before);
    expect(paths(request, marker)).toEqual([expect.stringMatching(/^input\[/)]);
    expect(rows.some(row => row.includes(marker) && /tool results?/i.test(row) && !/discovery/i.test(row))).toBe(true);
    expect(/history|previous messages/i.test(saved.text)).toBe(true);
  });
}, 160_000);
