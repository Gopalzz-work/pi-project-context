import { pick } from './picker.ts';
import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { evidence, object, type captureHistory, type Segment } from './capture.ts';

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
  if (type === 'tool_search_output') return 'Discovery results';
  if (role === 'tool' || type === 'function_call_output') return 'Tool results';
  if (type === 'compaction' || role === 'compactionSummary') return 'Summaries';
  if (role === 'user' || role === 'assistant' || type === 'function_call') return 'Messages';
  return 'Unclassified';
}

export async function inspect(ctx: ExtensionContext, history: ReturnType<typeof captureHistory>) {
  let query = '';
  let selected: Segment | undefined;
  for (;;) {
    const item = history.latest();
    const rows = item?.segments.filter(s => [s.path, category(s), s.text].join(' ').toLowerCase().includes(query)) ?? [];
    const labels = rows.map(s => `${s.path} · ${s.bytes} B · ${s.text} · ${category(s)}${s.partial ? ' · partial' : ''}`);
    const title = item ? evidence(item) + '\nRead only · masked JSON bytes · order as prepared' : 'No captured request · unavailable';
    const choice = await pick(ctx, title, ['Cancel', 'Back', 'Clear captures', 'Search', ...labels],
      selected ? rows.indexOf(selected) + 4 : 0);
    if (!choice || choice === 'Cancel' || choice === 'Back') return choice;
    if (choice === 'Clear captures') { history.clear(); selected = undefined; query = ''; continue; }
    if (choice === 'Search') {
      query = (await ctx.ui.input('Search masked request') ?? query).toLowerCase();
      continue;
    }
    selected = rows[labels.indexOf(choice)];
    if (!selected) return;
    const lines = JSON.stringify(JSON.parse(selected.text), null, 2).split('\n');
    const chunks = ctx.mode === 'tui' ? lines.flatMap(line => line.match(/.{1,48}/gu) ?? []) : lines;
    const detail = await ctx.ui.select(`${selected.path} · ${category(selected)} · ${selected.bytes} B · read only`,
      ['Back', 'Cancel', ...chunks.map((part, i) => `${i + 1} ${part}`)]);
    if (detail === 'Cancel') return;
  }
}
