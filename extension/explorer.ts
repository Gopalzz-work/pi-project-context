import type { aggregates } from './aggregate.ts';
import { pick } from './picker.ts';
import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { evidence, type captureHistory, type Segment } from './capture.ts';
import { category, compare, distribution, estimate } from './accounting.ts';

export async function differences(ctx: ExtensionContext, history: ReturnType<typeof captureHistory>, local: ReturnType<typeof aggregates>) {
  let from = history.all().at(-2)?.id;
  let to = history.all().at(-1)?.id;
  for (;;) {
    const records = history.all();
    const labels = records.map(r => `#${r.id} · Prepared · ${new Date(r.time).toISOString()} · ${r.model}`);
    const left = records.findIndex(c => c.id === from);
    const right = records.findIndex(c => c.id === to);
    const a = records[left];
    const b = records[right];
    const title = a && b ? 'Changes · masked JSON · ~1 token per 4 UTF-8 bytes' :
      'Need two retained requests · unavailable or evicted';
    const action = await pick(ctx, title, [`From ${labels[left] ?? '?'}`, `To ${labels[right] ?? '?'}`,
      'Clear captures', 'Local history', 'Optimization report', 'Cancel', ...a && b ? compare(a, b) : []]);
    if (!action || action === 'Cancel') return;
    if (action === 'Local history') return local.manage(ctx);
    if (action === 'Optimization report') return local.report(ctx);
    if (action === 'Clear captures') { history.clear(); continue; }
    if (!action.startsWith('From ') && !action.startsWith('To ')) continue;
    const chosen = await ctx.ui.select('Retained requests · oldest evicted first', labels);
    const id = chosen && records[labels.indexOf(chosen)]?.id;
    if (id && action.startsWith('From ')) from = id;
    else if (id) to = id;
  }
}

export async function inspect(ctx: ExtensionContext, history: ReturnType<typeof captureHistory>, filter = '') {
  let query = '';
  let selected: Segment | undefined;
  for (;;) {
    const item = history.latest();
    const rows = item?.segments.filter(s => (!filter || category(s) === filter) && [s.path, category(s), s.text].join(' ').toLowerCase().includes(query)) ?? [];
    const labels = rows.map(s => `${s.path} · ${s.bytes} B · ${s.text} · ${category(s)} · ${s.partial ? 'partial' : '~' + estimate(s) + ' tokens'}`);
    const title = item ? evidence(item) + '\nRead only · masked JSON bytes · order as prepared' : 'No captured request · unavailable';
    const choice = await pick(ctx, title, ['Cancel', 'Back', 'Clear captures', 'Search', 'Distribution', ...labels],
      selected ? rows.indexOf(selected) + 5 : 0);
    if (!choice || choice === 'Cancel' || choice === 'Back') return choice;
    if (choice === 'Clear captures') { history.clear(); selected = undefined; query = ''; continue; }
    if (choice === 'Distribution' && item) {
      const { total, groups } = distribution(item);
      const options = groups.map(g => `${g.name} · ${g.count} items · ~${g.tokens} tokens · ${g.percent.toFixed(1)}%`);
      const group = await pick(ctx, `Estimated tokens: ${total} · sum of ceil(masked JSON bytes / 4) per item. Partial items excluded.`, [...options, 'All', 'Back']);
      if (group && group !== 'Back') { filter = groups[options.indexOf(group)]?.name ?? ''; query = ''; }
      continue;
    }
    if (choice === 'Search') {
      filter = '';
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
