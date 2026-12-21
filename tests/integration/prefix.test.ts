import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { comparePrefix, instructions, type RequestSections } from '../fixtures/replay.ts';

const declaration = { type: 'function', name: 'read', description: 'Écho', parameters: { type: 'object' } };
const call = { type: 'function_call', namespace: 'sample', status: 'completed', call_id: 'c1' };
const reference = {
  instructions: 'test',
  tools: [declaration, { ...declaration, name: 'write' }],
  input: [{ type: 'tool_search_output', tools: [declaration] }, call],
  prompt_cache_key: 'fixed',
};

test('prefix boundary comes from the earlier request, not from a truncated candidate', () => {
  const check = (change: Partial<RequestSections>) => comparePrefix(reference, { ...reference, ...change });
  expect(check({ input: [...reference.input, { role: 'user' }] })).toBeNull();
  expect(check({ instructions: 'test!' })).toEqual({ section: 'instructions', offset: 5 });
  expect(check({ tools: reference.tools.toReversed() })?.section).toBe('tools');
  const edited = { ...declaration, description: 'Écho!' };
  expect(check({ tools: [edited, reference.tools[1]] })).toEqual({
    section: 'tools', offset: Buffer.byteLength('[{"type":"function","name":"read","description":"Écho'),
  });
  expect(check({ tools: [{ ...declaration, parameters: {} }, reference.tools[1]] })?.section).toBe('tools');
  expect(check({ input: [call] })?.section).toBe('input');
  expect(check({ input: [reference.input[0], { ...call, namespace: 'other' }] })?.section).toBe('input');
  expect(check({ input: [reference.input[0], { ...call, status: undefined }] })?.section).toBe('input');
  expect(check({ prompt_cache_key: 'different' })?.section).toBe('prompt_cache_key');
});

const compare = (baseline: RequestSections[], candidate: RequestSections[]) => {
  baseline.forEach((request, i) => {
    const actual = candidate[i];
    if (!actual) throw Error(`Missing replay request at index ${i}`);
    expect(comparePrefix(request, actual)).toBeNull();
    // Reverse the comparison to reject appended input with a section and byte offset.
    expect(comparePrefix(actual, request)).toBeNull();
  });
};

test('native Pi and the extension replay the same history after inspection, reconnect, resume and branch', async () => {
  await withHost(async host => {
    const run = async (name: string, extension: boolean) => {
      const requests = await host.replay(name, extension);
      // Two requests for the tool turn, then one each for live, resumed and branch turns.
      expect(requests.length).toBe(5);
      const [first, result, live, resumed, branch] = requests;
      if (!first || !result || !live || !resumed || !branch) throw Error('Missing replay request');
      expect(Boolean(instructions(first))).toBe(true);
      expect(first.tools?.length).toBeGreaterThan(1);
      expect(Boolean(first.prompt_cache_key)).toBe(true);
      expect(JSON.stringify(result.input).includes('synthetic reply')).toBe(true);
      expect(comparePrefix(first, result)).toBeNull();
      expect(comparePrefix(result, live)).toBeNull();
      expect(JSON.stringify(live.input).includes('live turn')).toBe(true);
      expect(comparePrefix(live, resumed)).toBeNull();
      expect(JSON.stringify(resumed.input).includes('second turn')).toBe(true);
      expect(comparePrefix(result, branch)).toBeNull();
      expect(JSON.stringify(branch.input).includes('branch turn')).toBe(true);
      expect(JSON.stringify(branch.input).includes('live turn')).toBe(false);
      expect(JSON.stringify(branch.input).includes('second turn')).toBe(false);
      return requests;
    };
    const native = await run('native', false);
    const control = native[0];
    if (!control?.tools) throw Error('Missing control declarations');
    const added = { ...declaration, name: 'unexpected_probe' };
    expect(comparePrefix(control, { ...control, tools: [...control.tools, added] })).toEqual({
      section: 'tools', offset: Buffer.byteLength(JSON.stringify(control.tools)) - 1,
    });
    compare(native, await run('repeat', false));
    compare(native, await run('extension', true));

    // Pi alone defines the exact advertisement. Never strip a skill block from the extension run.
    const skill = 'project-trim';
    const source = join(import.meta.dir, '../../.pi/skills');
    const files = readdirSync(source, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('SKILL.md'));
    expect(files.length === 1 && files[0] === join(skill, 'SKILL.md')).toBe(true);
    const dir = join(host.agent, 'skills', skill);
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(source, skill, 'SKILL.md'), join(dir, 'SKILL.md'));
    const advertised = await run('native-skill', false);
    const expected = advertised.map((request, i) => {
      const original = native[i];
      if (!original) throw Error('Missing native request');
      expect(comparePrefix(original, request)?.section).toBe('instructions');
      expect(JSON.stringify(original.input).includes(skill)).toBe(false);
      const prompt = JSON.stringify(instructions(request));
      expect(prompt.includes(skill)).toBe(true);
      expect(prompt.includes('trim-context')).toBe(false);
      expect(prompt.includes('# Project trim')).toBe(false);
      expect(prompt.includes('/context trim')).toBe(false);
      // The pinned Responses adapter puts the system message at input[0].
      expect(instructions(request) === request.input[0]).toBe(true);
      return { ...original, input: [request.input[0], ...original.input.slice(1)] };
    });
    compare(expected, advertised);
    compare(advertised, await run('extension-skill', true));
  });
}, 180_000);
