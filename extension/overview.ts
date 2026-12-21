import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { distribution } from './accounting.ts';
import { evidence, inert, type Capture } from './capture.ts';
import { pick } from './picker.ts';
import type { pressure } from './pressure.ts';

export async function overview(ctx: ExtensionContext, command: string, item: Capture | undefined, usage: ReturnType<typeof pressure>) {
  const { tokens, capacity } = usage;
  const available = capacity && tokens !== undefined ? Math.max(0, capacity - tokens) : undefined;
  const cells = capacity && tokens !== undefined ? Math.min(16, Math.max(0, Math.round(tokens * 16 / capacity))) : undefined;
  const bar = cells === undefined ? '?'.repeat(16) : '#'.repeat(cells) + '.'.repeat(16 - cells);
  const model = ctx.model ? inert(ctx.model.provider + '/' + ctx.model.id) : 'unavailable';
  const title = [`Overview · /${command} · ${model}`, `[${bar}] # used · . free`,
    `Window estimated ${tokens ?? '?'}/${capacity ?? '?'} tokens · remaining ${available ?? '?'}`,
    item ? evidence(item) : 'No captured request · unavailable',
    'Loaded ≠ configured · prepared ≠ reported usage'].join('\n');
  const groups = item ? distribution(item).groups : [];
  let search = '';
  let alphabetical = false;
  for (;;) {
    const ranked = alphabetical ? groups.toSorted((a, b) => a.name.localeCompare(b.name)) : groups;
    const labels = ranked.map(g => `${g.name} · ~${g.tokens} tokens · ${g.percent.toFixed(1)}% of request estimate`);
    const options = ['Inspect', 'Diff', 'Resources', 'MCP', 'Settings', 'Compaction model', 'Usage', 'Indicator', 'Migrate', 'Review'];
    const rows = [...labels, ...options].filter(s => s.toLowerCase().includes(search));
    const choice = await pick(ctx, title, [...rows, 'Search', 'Sort', 'Cancel']);
    if (choice === 'Search') search = (await ctx.ui.input('Search views and categories') ?? '').toLowerCase();
    else if (choice === 'Sort') alphabetical = !alphabetical;
    else {
      const selected = choice && ranked[labels.indexOf(choice)];
      return selected ? { page: 'inspect', filter: selected.name } : { page: choice?.toLowerCase() ?? 'cancel', filter: '' };
    }
  }
}
