import { credentialFlag, mask, object } from './capture.ts';
import { mcpSchema, settingsSchema, type Schema } from './schema.ts';

export const serverPath = '$.mcpServers.patternProperties.^[A-Za-z0-9_-]+$';
export function writable(schema: Schema, path: string) {
  return ['project', 'restricted'].includes(schema[path]?.scope ?? '');
}

export function alternatives(schema: Schema, path: string): string[] {
  const ref = schema[path]?.$ref;
  if (ref) return alternatives(schema, ref.replace('#/', '$.').replace('/', '.'));
  const choices = [];
  for (let i = 0; schema[path + '|' + i]; i++) {
    const variant = path + '|' + i;
    if (writable(schema, variant)) choices.push(variant);
  }
  return choices.length ? choices : [path];
}

export function fields(schema: Schema, path: string) {
  const start = path + '.';
  return Object.keys(schema).filter(k => k.startsWith(start) && /^[a-zA-Z][\w]*$/.test(k.slice(start.length)))
    .map(k => k.slice(start.length));
}

export function dynamic(schema: Schema, path: string) {
  return Object.keys(schema).find(k => k === path + '.*' || k.startsWith(path + '.patternProperties.') && k.endsWith('$'));
}

export function accepts(schema: Schema, path: string, value: unknown): boolean {
  return alternatives(schema, path).some(id => {
    const rule = schema[id];
    if (!rule) return false;
    if (rule.const !== undefined) return value === rule.const;
    if (rule.enum) return typeof value === 'string' && rule.enum.includes(value);
    switch (rule.type) {
      case 'string': return typeof value === 'string' && value.length >= (rule.minLength ?? 0) && (!rule.pattern || new RegExp(rule.pattern).test(value));
      case 'boolean': return typeof value === 'boolean';
      case 'integer': case 'number':
        return typeof value === 'number' && Number.isFinite(value) && (rule.type !== 'integer' || Number.isSafeInteger(value)) &&
          value >= (rule.minimum ?? 0) && value > (rule.exclusiveMinimum ?? -1) && value <= (rule.maximum ?? Number.MAX_SAFE_INTEGER);
      case 'array': return Array.isArray(value) && value.length >= (rule.minItems ?? 0) && value.every(v => accepts(schema, id + '[]', v));
      case 'object': {
        if (!object(value) || rule.required?.some(k => !Object.hasOwn(value, k))) return false;
        const wildcard = dynamic(schema, id);
        return Object.entries(value).every(([key, entry]) => {
          const child = id + '.' + key;
          if (schema[child] && !/[.|[\]]/.test(key)) return accepts(schema, child, entry);
          if (wildcard) return accepts(schema, wildcard, entry);
          return true;
        });
      }
      default: return false;
    }
  });
}

function validateServer(value: unknown, inherited: boolean) {
  if (!object(value) || 'auth' in value) throw Error('Invalid project authentication');
  const http = 'url' in value;
  const local = 'command' in value;
  const path = serverPath + (http ? '|1' : local ? '|0' : '|2');
  if (!accepts(mcpSchema, path, value) || (http && local)) throw Error('Invalid server');
  if (!local && !http && (!inherited || Object.keys(value).some(k => !fields(mcpSchema, path).includes(k)))) throw Error('Invalid narrow override');
  const incompatible = http ? ['args', 'cwd', 'env'] : ['headers', 'oauth'];
  if (incompatible.some(key => Object.hasOwn(value, key))) throw Error('Conflicting transport');
  if (local && (typeof value['command'] !== 'string' || !value['command'].trim())) throw Error('Missing command');
  if (http) {
    const url = new URL(String(value['url']));
    if (url.username || url.password) throw Error('Do not embed credentials');
  }
  const oauth = value['oauth'];
  if (object(oauth)) {
    const callback = typeof oauth['callbackUrl'] === 'string' ? new URL(oauth['callbackUrl']) : undefined;
    if (callback?.port && oauth['callbackPort'] !== undefined && Number(callback.port) !== oauth['callbackPort']) throw Error('Conflicting callback port');
    if (oauth['clientRegistration'] === 'cimd' && ('clientId' in oauth || 'clientName' in oauth ||
        callback && (callback.pathname !== '/callback' || callback.hostname === '[::1]'))) throw Error('Invalid CIMD options');
  }
}

type Config = Record<string, unknown>;
export function validateSettings(data: Config, original: Config) {
  for (const key of new Set([...Object.keys(data), ...Object.keys(original)])) {
    if (JSON.stringify(original[key]) === JSON.stringify(data[key])) continue;
    const path = '$.' + key;
    if (settingsSchema[path] && !writable(settingsSchema, path)) throw Error('Read-only setting');
    if (!Object.hasOwn(data, key)) continue;
    if (settingsSchema[path] && !accepts(settingsSchema, path, data[key])) throw Error('Invalid setting');
    if (key === 'editorPaddingX' && ![0, 1, 2, 3].includes(Number(data[key]))) throw Error('Invalid padding');
    if (key === 'fullscreenWheelScrollLines' && data[key] !== 'auto' && (Number(data[key]) < 1 || Number(data[key]) > 100)) throw Error('Invalid lines');
  }
}

export function checkCredentials(data: Config, original: Config) {
  const servers = data['mcpServers'];
  const previous = original['mcpServers'];
  if (!object(servers)) return;
  for (const [name, server] of Object.entries(servers)) {
    if (!object(server)) continue;
    const old = object(previous) ? previous[name] : undefined;
    const args = server['args'];
    if (Array.isArray(args) && (!object(old) || JSON.stringify(old['args']) !== JSON.stringify(args)) &&
        args.some(arg => typeof arg === 'string' && (credentialFlag.test(arg) || mask(arg) !== arg))) {
      throw new Error('Move credentials out of command arguments');
    }
    const address = server['url'];
    if (typeof address === 'string' && (!object(old) || address !== old['url'])) {
      const url = new URL(address);
      for (const key of url.searchParams.keys()) {
        if (/token|passw|pwd|secret|key|sig|auth|credential|cookie/i.test(key)) throw new Error('Remove URL credentials');
      }
      if (mask(address) !== address) throw new Error('Remove URL credentials');
    }
    for (const field of ['env', 'headers', 'oauth']) {
      const values = server[field];
      const prior = object(old) ? old[field] : undefined;
      if (!object(values)) continue;
      for (const [key, value] of Object.entries(values)) {
        if (field === 'oauth' && key !== 'clientSecret') continue;
        if (object(prior) && prior[key] === value) continue;
        if (typeof value !== 'string' || !/^\$[a-zA-Z_][\w]*$/.test(value)) throw Error('Use an environment reference');
      }
    }
  }
}

export function validateMcp(data: Config, original: Config, global: Config) {
  const servers = data['mcpServers'];
  if ('autoEnableCodemode' in data && typeof data['autoEnableCodemode'] !== 'boolean') throw Error('Invalid codemode');
  if (servers === undefined) return;
  if (!object(servers)) throw Error('Invalid servers');
  const inherited = global['mcpServers'];
  const prior = original['mcpServers'];
  for (const [name, server] of Object.entries(servers)) {
    if (object(prior) && JSON.stringify(prior[name]) === JSON.stringify(server)) continue;
    if (!/^[\w-]+$/.test(name) || ['__proto__', 'constructor', 'prototype'].includes(name)) throw Error('Invalid name');
    validateServer(server, object(inherited) && Object.hasOwn(inherited, name));
  }
}
