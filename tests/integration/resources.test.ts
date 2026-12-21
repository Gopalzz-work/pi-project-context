import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const resources = '/context resources';

test('tool modifiers take effect after restart and reset restores inherited declarations', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    const inherited = join(agent, 'settings.json');
    const defaults = JSON.stringify({ defaultTools: ['read', 'grep'], quietStartup: true });
    writeFileSync(inherited, defaults);
    mkdirSync(join(cwd, '.pi'));
    const file = join(cwd, '.pi/settings.json');
    const original = { future: { keep: 1 } };
    writeFileSync(file, JSON.stringify(original));

    async function change(actions: Answer[], names: string[]) {
      const start = wire.requests.length;
      const answers = ['Edit resources', ...actions, 'Preview', true];
      const { text } = await drive(cwd, env, answers, true, cli, resources, false, true);
      expect(/read.only/i.test(text)).toBe(true);
      expect(/inherit/i.test(text)).toBe(true);
      expect(/effective/i.test(text)).toBe(true);
      expect(/restart/i.test(text)).toBe(true);
      expect(/saved/i.test(text)).toBe(true);
      expect(read(inherited)).toBe(defaults);
      expect(wire.requests.length).toBe(start + 2);
      // A save must not change the declarations in the current session.
      for (const index of [start, start + 1]) {
        const tools = wire.requestAt(index).tools ?? [];
        for (const name of ['read', 'grep', 'ls', 'bash', 'find']) {
          const declared = tools.some(tool => typeof tool === 'object' && tool !== null &&
            'name' in tool && tool.name === name);
          expect(declared, name).toBe(names.includes(name));
        }
      }
    }

    await change(['defaultTools', 'Add', '-grep', 'Back', 'defaultTools', 'Add', '+ls', 'Back'], ['read', 'grep']);
    expect(JSON.parse(read(file))).toEqual({ ...original, defaultTools: ['-grep', '+ls'] });
    await change(['defaultTools', 'Reset'], ['read', 'ls']);
    expect(JSON.parse(read(file))).toEqual(original);
    await change(['defaultTools', 'Add', 'find', 'Back'], ['read', 'grep']);
    expect(JSON.parse(read(file))).toEqual({ ...original, defaultTools: ['find'] });
    await change(['defaultTools', 'Reset'], ['find']);
    expect(JSON.parse(read(file))).toEqual(original);
  });
}, 330_000);

test('package settings do not show a matching source twice as effective', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    const source = join(cwd, 'bundle');
    mkdirSync(source);
    writeFileSync(join(source, 'package.json'), JSON.stringify({ name: 'bundle', pi: { skills: [] } }));
    mkdirSync(join(cwd, '.pi'));
    writeFileSync(join(agent, 'settings.json'), JSON.stringify({ packages: [source] }));
    writeFileSync(join(cwd, '.pi/settings.json'), JSON.stringify({ packages: [{ source: '../bundle', skills: [] }] }));
    const { menus } = await drive(cwd, env, ['Edit resources', 'Cancel'], false, cli, resources, false, true);
    const row = menus.flatMap(menu => menu.options).find(option => option.startsWith('packages ·'));
    expect(row).toContain('inherited');
    expect(row).toContain('project');
    const effective = row?.split(' · ').find(part => part.startsWith('effective'));
    expect(effective?.match(/bundle/g)?.length).toBe(1);
    expect(effective).toContain('../bundle');
    expect(effective).toContain('"skills":[]');
    expect(wire.requests.length).toBe(0);
  });
}, 90_000);

test('Pi loads project-relative resources on restart and removes them after reset', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire, run }) => {
    installPlain(agent);
    const folder = join(cwd, 'extras');
    const pkg = join(folder, 'bundle');
    mkdirSync(join(pkg, 'skills/parcel'), { recursive: true });
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({
      name: 'bundle', pi: { skills: ['./skills'], extensions: ['./command.ts'] },
    }));
    copyFileSync(join(import.meta.dir, '../fixtures/resource-command.ts'), join(pkg, 'command.ts'));
    writeFileSync(join(pkg, 'skills/parcel/SKILL.md'), '---\nname: parcel\ndescription: inspect parcel\n---\nSample');
    mkdirSync(join(folder, 'skills/sample'), { recursive: true });
    writeFileSync(join(folder, 'skills/sample/SKILL.md'), '---\nname: sample\ndescription: inspect sample\n---\nSample');
    writeFileSync(join(folder, 'demo.md'), 'Sample template');
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), join(folder, 'probe.ts'));
    const theme = join(import.meta.dir, '../fixtures/resource-theme.mjs');
    await run([theme, 'create']);

    const file = join(cwd, '.pi/settings.json');
    mkdirSync(join(cwd, '.pi'));
    const original = { quietStartup: true };
    writeFileSync(file, JSON.stringify(original));
    const paths = {
      packages: ['../extras/bundle'],
      skills: ['../extras/skills'],
      prompts: ['../extras/demo.md'],
      extensions: ['../extras/probe.ts'],
      themes: ['../extras/night.json'],
    };

    async function check(active: boolean, answers: Answer[]) {
      const { commands, text } = await drive(cwd, env, answers, false, cli, resources, false, true);
      for (const name of ['parcel-status', 'skill:parcel', 'skill:sample', 'demo']) {
        expect(commands.includes(name), name).toBe(active);
      }
      expect(text.includes('allowed · tool')).toBe(active);
      expect(wire.requests.length).toBe(0);
    }

    const add = Object.entries(paths).flatMap(([key, values]) => [key, 'Add', ...values, 'Back']);
    const reset = Object.keys(paths).flatMap(key => [key, 'Reset']);
    await check(false, ['Edit resources', ...add, 'Preview', true]);
    expect(JSON.parse(read(file))).toEqual({ ...original, ...paths });
    // RPC cannot list themes. Check Pi's resource loader in a fresh process.
    await run([theme, 'loaded']);
    await check(true, ['Edit resources', ...reset, 'Preview', true]);
    expect(JSON.parse(read(file))).toEqual(original);
    await check(false, ['Cancel']);
    await run([theme, 'absent']);
  });
}, 480_000);
