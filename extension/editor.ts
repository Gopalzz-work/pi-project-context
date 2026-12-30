import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { display, openProject, type Document, type Project } from './project.ts';
import { inert, object } from './capture.ts';
import { settingsSchema, mcpSchema, type Schema } from './schema.ts';
import { accepts, alternatives, dynamic, environmentReference, fields, serverPath, writable } from './validation.ts';
import { pick } from './picker.ts';
import { advanced } from './advanced.ts';

export function draft(ctx: ExtensionContext) {
  if (!ctx.isProjectTrusted()) {
    ctx.ui.notify('Project trust is required. No project files were read.', 'warning');
    return undefined;
  }
  return openProject(ctx.cwd, getAgentDir(), () => ctx.isProjectTrusted());
}

export async function confirmDraft(ctx: ExtensionContext, project: Project) {
  const preview = project.preview();
  if (!preview) {
    ctx.ui.notify('No changes.', 'info');
    return false;
  }
  if (!await ctx.ui.confirm('Save these project changes?', preview)) return false;
  project.save();
  ctx.ui.notify('Saved · pending restart. Verify the loaded values in a new Pi process.', 'info');
  return true;
}

const resources = ['defaultTools', 'packages', 'extensions', 'skills', 'prompts', 'themes'];
const safeKey = (key: string) => !!key && key === inert(key) && !['__proto__', 'constructor', 'prototype'].includes(key);
const map = (value: unknown): Document => object(value) ? value : {};

// Resolve declarations only. Never install packages or read their manifests for a preview.
export function packageId(entry: unknown, base: string) {
  const raw = object(entry) ? entry['source'] : entry;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const source = raw.trim();
  if (source.startsWith('npm:')) {
    const name = /^npm:\s*((?:@[^/]+\/)?[^@/\s]+)(?:@.+)?$/.exec(source)?.[1];
    return name && 'npm:' + name;
  }
  if (/^(?:git:|https?:\/\/|ssh:\/\/)/i.test(source)) {
    const ref = source.replace(/^git:(?!\/\/)/, '').replace(/^(?:git|ssh|https?):\/\//i, '');
    const match = /^(?:git@)?([\w.-]+)[:/]([\w./-]+?)(?:\.git)?(?:[@#].*)?$/.exec(ref);
    return match?.[1] && match[2] ? 'git:' + match[1].toLowerCase() + '/' + match[2] : undefined;
  }
  const path = resolve(base, source.replace(/^~(?=[/\\]|$)/, () => homedir()));
  return 'local:' + (process.platform === 'win32' ? path.toLowerCase() : path);
}

function packagePreview(local: unknown, inherited: unknown, folder: string) {
  const selected = new Map<string, unknown>();
  for (const entry of Array.isArray(local) ? local : []) {
    const id = packageId(entry, folder);
    if (!id) return 'unavailable until restart';
    selected.set(id, entry);
  }
  for (const entry of Array.isArray(inherited) ? inherited : []) {
    const id = packageId(entry, getAgentDir());
    if (!id) return 'unavailable until restart';
    const override = selected.get(id);
    if (override === undefined) selected.set(id, entry);
    else if (object(override) && override['autoload'] === false) {
      selected.set(id, { inherited: entry, projectFilter: override });
    }
  }
  return display([...selected.values()]);
}

function effective(key: string, inherited: unknown, local: unknown) {
  if (!Array.isArray(local)) return local ?? inherited;
  const base = Array.isArray(inherited) ? inherited : [];
  if (key !== 'defaultTools') return ['extensions', 'skills', 'prompts', 'themes'].includes(key) ? [...base, ...local] : local;
  const plain = local.filter(s => !/^[+-]/.test(s));
  const tools = new Set(plain.length || !local.length ? plain : base);
  for (const name of local) {
    if (name.startsWith('+')) tools.add(name.slice(1));
    if (name.startsWith('-')) tools.delete(name.slice(1));
  }
  return [...tools];
}

interface Scope {
  schema: Schema;
  data: Document;
  inherited: Document;
  loaded: Document;
  path: string;
  folder?: string;
}

const show = (v: unknown) => object(v) ? 'configured' : display(v);

function describe(scope: Scope, key: string, path: string) {
  const { schema, data, inherited, loaded } = scope;
  const fallback = key === 'defaultTools' ? ['read', 'bash', 'edit', 'write'] : schema[path]?.default;
  if (!writable(schema, path)) return `${key} · ${schema[path]?.scope} · read only`;
  if (schema === mcpSchema && /headers|env|clientSecret|args/.test(path)) return `${inert(key)} · masked`;
  const base = inherited[key] ?? fallback;
  if (key === 'packages' && scope.folder) {
    return `packages · inherited ${show(base)} · project ${show(data[key])} · effective sources ${packagePreview(data[key], base, scope.folder)} · loaded resources depend on manifests and filters`;
  }
  return `${inert(key)} · inherited ${show(base)} · project ${show(data[key])} · effective ${show(effective(key, base, data[key]))} · loaded ${show(loaded[key])} · default ${show(fallback)}`;
}

async function scalar(ctx: ExtensionContext, scope: Scope, key: string, path: string) {
  const { schema, data } = scope;
  const options = new Map<string, string | boolean | number>();
  let input: string | undefined;
  for (const id of alternatives(schema, path)) {
    const rule = schema[id];
    if (!rule) continue;
    if (rule.const !== undefined) options.set(String(rule.const), rule.const);
    else if (rule.enum) for (const value of rule.enum) options.set(value, value);
    else if (rule.type === 'boolean') { options.set('true', true); options.set('false', false); }
    else input = rule.type;
  }
  const title = describe(scope, key, path);
  const action = await ctx.ui.select(title, [...options.keys(), ...input ? ['Edit'] : [], 'Reset', 'Back']);
  if (action === 'Reset') { delete data[key]; return; }
  if (!action || action === 'Back') return;
  let value = options.get(action);
  if (action === 'Edit') {
    const raw = await ctx.ui.input(/headers|env|clientSecret/.test(path) ? 'Environment reference only, not a secret' : `Enter ${input}`);
    if (raw === undefined) return;
    if (/headers|env|clientSecret/.test(path) && !environmentReference(raw)) {
      ctx.ui.notify('Use an environment reference instead of a literal credential.', 'warning');
      return;
    }
    value = input === 'string' ? raw : raw.trim() ? Number(raw) : undefined;
  }
  if (!accepts(schema, path, value)) ctx.ui.notify('Invalid value. Check the type and range.', 'warning');
  else data[key] = value;
}

async function list(ctx: ExtensionContext, scope: Scope, key: string, path: string) {
  const current = scope.data[key];
  const entries: unknown[] = Array.isArray(current) ? [...current] : [];
  for (;;) {
    const labels = entries.map((v, i) => `Item ${i + 1} · ${key === 'args' ? 'masked' : display(v)}`);
    const action = await ctx.ui.select(`${key} · project order · restart required`, ['Add', 'Empty list', 'Reset', 'Back', ...labels]);
    if (!action || action === 'Back') return;
    if (action === 'Reset') { delete scope.data[key]; return; }
    if (action === 'Empty list') entries.length = 0;
    else if (action === 'Add') {
      const raw = await ctx.ui.input(`Add ${key} entry`);
      if (!raw) continue;
      entries.push(raw);
    } else {
      const index = labels.indexOf(action);
      if (index < 0) return;
      const edit = await ctx.ui.select('Project item', ['Remove', ...key === 'packages' ? ['Package filters'] : [], 'Back']);
      if (edit === 'Remove') entries.splice(index, 1);
      else if (edit === 'Package filters') {
        const value = entries[index];
        const data = object(value) ? value : { source: value };
        await group(ctx, { schema: scope.schema, data, inherited: {}, loaded: {}, path: path + '[]|1' });
        entries[index] = data;
      } else continue;
    }
    scope.data[key] = entries;
  }
}

async function field(ctx: ExtensionContext, scope: Scope, key: string, path: string) {
  if (!safeKey(key) || !writable(scope.schema, path)) return;
  const id = alternatives(scope.schema, path)[0] ?? path;
  const type = scope.schema[id]?.type;
  if (type === 'array') return list(ctx, scope, key, id);
  if (type !== 'object') return scalar(ctx, scope, key, path);
  const child = map(scope.data[key]);
  const initial = JSON.stringify(child);
  const reset = await group(ctx, { schema: scope.schema, path: id, data: child,
    inherited: map(scope.inherited[key]), loaded: map(scope.loaded[key]) });
  if (reset || (!Object.keys(child).length && initial !== '{}')) delete scope.data[key];
  else if (initial !== JSON.stringify(child)) scope.data[key] = child;
}

async function group(ctx: ExtensionContext, scope: Scope): Promise<boolean> {
  const { schema, path, data } = scope;
  const wildcard = dynamic(schema, path);
  for (;;) {
    const keys = wildcard ? [...new Set([...Object.keys(data), ...Object.keys(scope.inherited)])] : fields(schema, path);
    const labels = keys.map(key => describe(scope, key, wildcard ?? `${path}.${key}`));
    const action = await pick(ctx, path, [...labels, ...wildcard ? ['Add key'] : [], 'Reset group', 'Back']);
    if (!action || action === 'Back') return false;
    if (action === 'Reset group') return true;
    const key = action === 'Add key' ? await ctx.ui.input('Exact key') : keys[labels.indexOf(action)];
    if (key) await field(ctx, scope, key, wildcard ?? `${path}.${key}`);
  }
}

export async function settings(pi: ExtensionAPI, ctx: ExtensionContext, resource = false) {
  const project = draft(ctx);
  if (!project) return;
  const scope = { schema: settingsSchema, path: '$', folder: project.folder, data: project.settings,
    inherited: project.defaults, loaded: map(pi.getSettings()) };
  const keys = resource ? resources : fields(settingsSchema, '$').filter(key => !resources.includes(key));
  const note = resource ? 'Tools: names replace, +/- modify. Paths combine relative to each source. Matching packages may replace inherited entries. CLI flags can override. Restart to verify.' :
    'Global-only fields are read only. Restricted commands may execute on restart. Pi reads sessionDir before trust.';
  let focus = 0;
  for (;;) {
    const labels = keys.map(key => describe(scope, key, '$.' + key));
    const choice = await pick(ctx, `${inert(project.folder)}/settings.json\n${note}`, ['Preview', 'Cancel', 'Advanced JSON', ...labels], focus);
    if (choice === 'Advanced JSON') { await advanced(ctx, project, 'settings'); continue; }
    if (!choice || choice === 'Cancel') return;
    if (choice === 'Preview') return confirmDraft(ctx, project);
    const key = keys[labels.indexOf(choice)];
    if (!key) return;
    focus = labels.indexOf(choice) + 3;
    await field(ctx, scope, key, '$.' + key);
  }
}

export async function mcp(pi: ExtensionAPI, ctx: ExtensionContext) {
  const project = draft(ctx);
  if (!project) return;
  const inherited = map(project.servers['mcpServers']);
  let servers = map(project.mcp['mcpServers']);
  const loaded = new Set(pi.getMcpServers().map(s => s.name));
  const title = `${inert(project.folder)}/mcp.json · restart required\nA replacement MCP extension or --no-mcp can bypass this configuration.`;
  for (;;) {
    const names = [...new Set([...Object.keys(inherited), ...Object.keys(servers)])].filter(safeKey);
    const labels = names.map(n => `Server ${n} · ${Object.hasOwn(servers, n) ? 'project' : 'inherited'} · ${loaded.has(n) ? 'listed' : 'not listed'}`);
    const action = await pick(ctx, title, ['Add HTTP', 'Add stdio', 'autoEnableCodemode', 'Preview', 'Cancel', 'Advanced JSON', ...labels]);
    if (action === 'Advanced JSON') {
      await advanced(ctx, project, 'mcp');
      servers = map(project.mcp['mcpServers']);
      continue;
    }
    if (!action || action === 'Cancel') return;
    if (action === 'Preview') return confirmDraft(ctx, project);
    if (action === 'autoEnableCodemode') {
      await scalar(ctx, { schema: mcpSchema, path: '$', data: project.mcp, inherited: project.servers, loaded: {} }, action, '$.' + action);
      continue;
    }
    if (action.startsWith('Add ')) {
      const name = await ctx.ui.input('Server name');
      if (!name || !safeKey(name) || !/^[\w-]+$/.test(name) || Object.hasOwn(servers, name)) { ctx.ui.notify('Invalid or duplicate server.', 'warning'); continue; }
      const key = action === 'Add HTTP' ? 'url' : 'command';
      const value = await ctx.ui.input(`${key} · full replacement of any inherited server`);
      if (!value) continue;
      servers[name] = { [key]: value };
    } else {
      const name = names[labels.indexOf(action)];
      if (!name) return;
      const data = map(servers[name]);
      const variant = 'url' in data ? '|1' : 'command' in data ? '|0' : '|2';
      const label = (variant === '|2' ? 'Narrow override · inherited connection stays private' : 'Full replacement · inherited definition does not merge') +
        '\nDisabling stops startup. Prior descriptions can remain in history. Exposure is not a security boundary.';
      const change = await ctx.ui.select(label, ['Disable', 'Enable', 'Edit', 'Reset', 'Back']);
      if (change === 'Reset') delete servers[name];
      else if (change === 'Disable' || change === 'Enable') servers[name] = { ...data, enabled: change === 'Enable' };
      else if (change === 'Edit') {
        const base = map(inherited[name]);
        const defaults = variant === '|2' ? { exposure: base['exposure'] ?? 'codemode', enabled: base['enabled'] ?? true,
          toolExposure: base['toolExposure'] } : {};
        const reset = await group(ctx, { schema: mcpSchema, path: serverPath + variant, data, inherited: defaults, loaded: {} });
        if (reset || !Object.keys(data).length) delete servers[name];
        else servers[name] = data;
      } else continue;
    }
    project.mcp['mcpServers'] = servers;
  }
}
