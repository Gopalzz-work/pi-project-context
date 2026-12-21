import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

const engine = () => import('../../extension/project.ts');
const read = (file: string) => readFileSync(file, 'utf8');

test('nested Pi saves and resets quietStartup only in the trusted launch directory', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    mkdirSync(join(cwd, '.git'));
    mkdirSync(join(cwd, '.pi'));
    const nested = join(cwd, 'nested');
    mkdirSync(join(nested, '.pi'), { recursive: true });
    const parent = join(cwd, '.pi/settings.json');
    const inherited = join(agent, 'settings.json');
    const settings = join(nested, '.pi/settings.json');
    const original = { future: { keep: 7 }, defaultThinkingLevel: 'off' };
    writeFileSync(parent, '{"quietStartup":true}');
    writeFileSync(inherited, '{"quietStartup":false}');
    writeFileSync(settings, JSON.stringify(original));

    async function edit(value: string) {
      const answers: Answer[] = ['quietStartup', value, 'Preview', true];
      const { text } = await drive(nested, env, answers, false, cli, '/context settings', false, true);
      expect(text.replaceAll('\\', '/').toLowerCase().includes(settings.replaceAll('\\', '/').toLowerCase())).toBe(true);
      expect(/inherit[^\n]*false/i.test(text)).toBe(true);
      expect(/saved/i.test(text)).toBe(true);
      expect(/restart/i.test(text)).toBe(true);
      expect(read(parent)).toBe('{"quietStartup":true}');
      expect(read(inherited)).toBe('{"quietStartup":false}');
      expect(existsSync(join(nested, '.pi/mcp.json'))).toBe(false);
      expect(wire.requests.length).toBe(0);
    }

    await edit('true');
    expect(JSON.parse(read(settings))).toEqual({ ...original, quietStartup: true });
    await edit('Reset');
    expect(JSON.parse(read(settings))).toEqual(original);
  });
}, 180_000);

for (const trusted of [false, true]) {
  test(trusted ? 'Cancel creates no project files' : 'Pi reports missing trust without a dialog', async () => {
    await withHost(async ({ cwd, agent, env, cli, wire }) => {
      installPlain(agent);
      const answers: Answer[] = trusted ? ['Cancel'] : [];
      const result = await drive(cwd, env, answers, false, cli, '/context settings', false, trusted);
      if (!trusted) expect(/trust/i.test(result.text)).toBe(true);
      expect(existsSync(join(cwd, '.pi'))).toBe(false);
      expect(wire.requests.length).toBe(0);
    });
  }, 90_000);
}

test('a no-op leaves the project empty and a preview masks credentials before save', async () => {
  const { openProject } = await engine();
  await withHost(async ({ cwd, agent }) => {
    const folder = join(cwd, '.pi');
    const marker = 'synthetic-private-value';
    writeFileSync(join(agent, 'mcp.json'), JSON.stringify({
      mcpServers: { inherited: { url: 'http://127.0.0.1', headers: { Authorization: marker } } },
    }));
    const project = openProject(cwd, agent, () => true);
    project.save();
    expect(existsSync(folder)).toBe(false);
    expect(JSON.stringify(project.mcp).includes(marker)).toBe(false);
    project.settings['quietStartup'] = true;
    project.mcp['mcpServers'] = { local: { url: 'http://127.0.0.1', headers: { Authorization: marker } } };
    const preview = project.preview();
    expect(preview.includes(marker)).toBe(false);
    expect(preview.includes('quietStartup')).toBe(true);
    expect(preview.includes('mcpServers')).toBe(true);
    expect(existsSync(folder)).toBe(false);
  });
});

test('invalid quietStartup and malformed project documents cannot change either file', async () => {
  const { openProject } = await engine();
  await withHost(async ({ cwd, agent }) => {
    const folder = join(cwd, '.pi');
    mkdirSync(folder);
    const settings = join(folder, 'settings.json');
    const mcp = join(folder, 'mcp.json');
    const invalid = openProject(cwd, agent, () => true);
    invalid.settings['quietStartup'] = 'invalid';
    expect(() => invalid.save()).toThrow();
    expect(existsSync(settings)).toBe(false);
    for (const file of [settings, mcp]) {
      const other = file === settings ? mcp : settings;
      for (const malformed of ['{', '[]']) {
        writeFileSync(file, malformed);
        writeFileSync(other, '{}');
        expect(() => {
          const project = openProject(cwd, agent, () => true);
          project.settings['quietStartup'] = true;
          project.mcp['autoEnableCodemode'] = false;
          project.save();
        }).toThrow();
        expect(read(file)).toBe(malformed);
        expect(read(other)).toBe('{}');
      }
    }
  });
});

test('loss of trust and a concurrent edit invalidate a reviewed draft', async () => {
  const { openProject } = await engine();
  await withHost(async ({ cwd, agent }) => {
    let trusted = true;
    const folder = join(cwd, '.pi');
    const settings = join(folder, 'settings.json');
    const project = openProject(cwd, agent, () => trusted);
    project.settings['quietStartup'] = true;
    project.preview();
    trusted = false;
    expect(() => project.save()).toThrow();
    expect(existsSync(settings)).toBe(false);

    mkdirSync(folder, { recursive: true });
    writeFileSync(settings, '{}');
    const next = openProject(cwd, agent, () => true);
    next.settings['quietStartup'] = true;
    next.preview();
    const external = '{"unrelated":1}';
    writeFileSync(settings, external);
    expect(() => next.save()).toThrow();
    expect(read(settings)).toBe(external);
  });
});

test('a directory redirect after preview cannot send writes outside the launch directory', async () => {
  const { openProject } = await engine();
  await withHost(async ({ cwd, agent, root }) => {
    const outside = join(root, 'outside');
    mkdirSync(outside);
    const project = openProject(cwd, agent, () => true);
    project.settings['quietStartup'] = true;
    project.preview();
    symlinkSync(outside, join(cwd, '.pi'), 'junction');
    expect(() => project.save()).toThrow();
    expect(readdirSync(outside)).toEqual([]);
  });
});

for (const incomplete of [false, true]) {
  test(incomplete ? 'incomplete recovery reports both edits without overwriting them'
    : 'a second-file conflict restores the unchanged first write', async () => {
    const { openProject } = await engine();
    await withHost(async ({ cwd, agent }) => {
      const folder = join(cwd, '.pi');
      mkdirSync(folder);
      const settings = join(folder, 'settings.json');
      const mcp = join(folder, 'mcp.json');
      const before = '{ "keep": 1 }\n';
      const external = '{"external":true}';
      writeFileSync(settings, before);
      writeFileSync(mcp, '{}');
      let injected = false;
      const project = openProject(cwd, agent, () => {
        if (!injected && JSON.parse(read(settings)).quietStartup === true) {
          injected = true;
          writeFileSync(mcp, external);
          if (incomplete) writeFileSync(settings, external);
        }
        return true;
      });
      project.settings['quietStartup'] = true;
      project.mcp['autoEnableCodemode'] = false;
      project.preview();
      let failure: unknown;
      try {
        project.save();
      } catch (error) {
        failure = error;
      }
      expect(injected).toBe(true);
      expect(failure instanceof Error).toBe(true);
      expect(failure instanceof AggregateError).toBe(incomplete);
      expect(read(settings)).toBe(incomplete ? external : before);
      expect(read(mcp)).toBe(external);
      expect(readdirSync(folder).toSorted()).toEqual(['mcp.json', 'settings.json']);
    });
  });
}
