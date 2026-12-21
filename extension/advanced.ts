import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { inert, mask, object } from './capture.ts';
import type { Project } from './project.ts';
import { mcpSchema, settingsSchema } from './schema.ts';

export async function advanced(ctx: ExtensionContext, project: Project, target: 'settings' | 'mcp') {
  const data = project[target];
  const schema = target === 'mcp' ? mcpSchema : settingsSchema;
  const before = { ...data };
  const hidden = new Map<string, string>();
  const text = JSON.stringify(data, (key, value) => {
    if (/password|secret|headers|env$|auth|apiKey|^args$/i.test(key) ||
        typeof value === 'string' && (mask(value) !== value || value !== inert(value))) {
      const placeholder = `[masked ${hidden.size}]`;
      hidden.set(placeholder, key);
      return placeholder;
    }
    return value;
  }, 2);
  const raw = await ctx.ui.editor(`Project ${target}.json · preserve masked placeholders · Pi 1.10.0 only`, text);
  if (raw === undefined) return;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!object(parsed)) throw Error('Invalid document');
    function restore(next: unknown, previous: unknown) {
      if (!object(next) && !Array.isArray(next)) return;
      for (const [key, value] of Object.entries(next)) {
        const old = object(previous) ? previous[key] : Array.isArray(previous) ? previous[Number(key)] : undefined;
        if (typeof value === 'string' && /^\[masked \d+\]$/.test(value)) {
          if (hidden.get(value) !== key || old === undefined) throw Error('Moved mask');
          if (Array.isArray(next)) next[Number(key)] = old;
          else next[key] = old;
        } else restore(value, old);
      }
    }
    restore(parsed, before);
    for (const key of Object.keys(data)) {
      if (schema['$.' + key]) delete data[key];
      else ctx.ui.notify('Unknown project field retained. Pi may ignore it.', 'warning');
    }
    for (const [key, value] of Object.entries(parsed)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Invalid key');
      if (!schema['$.' + key]) ctx.ui.notify('Unknown project field. Pi may ignore it.', 'warning');
      data[key] = value;
    }
    project.preview();
  } catch {
    for (const key of Object.keys(data)) delete data[key];
    for (const [key, value] of Object.entries(before)) Object.defineProperty(data, key, { value, enumerable: true, writable: true, configurable: true });
    ctx.ui.notify('Invalid JSON, read-only field or incompatible native options. Draft unchanged.', 'warning');
  }
}
