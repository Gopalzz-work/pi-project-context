import { object, type Capture, type Segment } from './capture.ts';

export function category(segment: Segment) {
  const value: unknown = JSON.parse(segment.text);
  const field = segment.path.split('[')[0];
  if (field === 'instructions' || field === 'system') return 'Instructions';
  if (!object(value)) return 'Unclassified';
  const role = value['role'];
  const type = value['type'];
  if (field === 'tools') {
    const declaration = object(value['function']) ? value['function'] : value;
    const name = declaration['name'];
    if (typeof name === 'string' && name.startsWith('mcp__')) return 'MCP declarations';
    return 'Tool declarations';
  }
  if (role === 'system' || role === 'developer') return 'Instructions';
  if (segment.discovery || type === 'tool_search_output') return 'Discovery results';
  if (role === 'tool' || type === 'function_call_output') return 'Tool results';
  if (type === 'compaction' || role === 'compactionSummary') return 'Summaries';
  if (role === 'user' || role === 'assistant' || type === 'function_call') return 'Messages';
  return 'Unclassified';
}

export const estimate = (s: Segment) => s.partial ? undefined : Math.ceil(s.bytes / 4);

export function distribution(item: Capture) {
  const sections = new Map<string, { name: string; count: number; tokens: number; percent: number }>();
  let total = 0;
  for (const segment of item.segments) {
    const name = category(segment);
    const group = sections.get(name) ?? { name, tokens: 0, count: 0, percent: 0 };
    const weight = estimate(segment) ?? 0;
    group.tokens += weight;
    group.count++;
    total += weight;
    sections.set(name, group);
  }
  const groups = [...sections.values()].toSorted((a, b) => b.tokens - a.tokens);
  for (const group of groups) group.percent = total ? group.tokens * 100 / total : 0;
  return { total, groups };
}

function identity(segment: Segment) {
  const section = segment.path.replace(/\[\d+\]$/, '');
  const value: unknown = JSON.parse(segment.text);
  if (!object(value)) return section;
  const tool = object(value['function']) ? value['function'] : value;
  const name = section === 'tools' ? tool['name'] : value['role'] ?? value['type'];
  return JSON.stringify([section, name]);
}

export function compare(left: Capture, right: Capture) {
  if (left.omitted || right.omitted) return ['Partial capture · comparison unavailable for omitted content'];
  const rows: string[] = [];
  const pending = new Set(left.segments);
  const additions: Segment[] = [];
  const lastIndex = new Map<string, number>();
  const compatible = left.adapter === right.adapter && left.model === right.model;
  if (!compatible) rows.push('Different model or adapter · estimates not comparable');
  // Match identical occurrences before pairing edits. Do not reuse duplicate messages.
  const byText = new Map<string, Segment[]>();
  for (const s of left.segments) {
    const key = identity(s) + ':' + s.text;
    const list = byText.get(key) ?? [];
    list.push(s);
    byText.set(key, list);
  }
  for (const s of right.segments) {
    const prior = byText.get(identity(s) + ':' + s.text)?.shift();
    if (!prior) { additions.push(s); continue; }
    pending.delete(prior);
    // Only inversions in the sequence of matching entries indicate a reorder.
    // A splice can change every path in the suffix without changing its order.
    const match = /^(.*)\[(\d+)\]$/.exec(prior.path);
    if (match?.[1]) {
      const section = match[1];
      const index = Number(match[2]);
      const highest = lastIndex.get(section) ?? -1;
      if (index < highest && prior.path !== s.path) rows.push(`Reordered ${prior.path} → ${s.path}`);
      lastIndex.set(section, Math.max(index, highest));
    }
  }
  const byId = new Map<string, Segment[]>();
  for (const s of pending) {
    const key = identity(s);
    const list = byId.get(key) ?? [];
    list.push(s);
    byId.set(key, list);
  }
  function delta(before?: Segment, after?: Segment) {
    const bytes = (after?.bytes ?? 0) - (before?.bytes ?? 0);
    const tokens = (after ? estimate(after) ?? 0 : 0) - (before ? estimate(before) ?? 0 : 0);
    return `${bytes} bytes` + (compatible ? ` · ~${tokens} tokens` : '');
  }
  for (const next of additions) {
    const before = byId.get(identity(next))?.shift();
    if (before) pending.delete(before);
    rows.push(`${before ? 'Changed' : 'Added'} ${next.path} · ${delta(before, next)}`);
  }
  for (const before of pending) rows.push(`Removed ${before.path} · ${delta(before)}`);
  return rows.length ? rows : ['No changes'];
}
