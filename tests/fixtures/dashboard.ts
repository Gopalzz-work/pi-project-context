import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// One bar cell represents 100 synthetic tokens. Counts are not host measurements.
const rows = [
  ['M', 'Messages', 6], ['T', 'Tools', 3], ['S', 'System', 2], ['P', 'Project', 2],
  ['C', 'Compaction', 1], ['R', 'Results', 1], ['U', 'Unclassified', 1],
] as const;
const bar = rows.map(([key, , count]) => key.repeat(count)).join('').padEnd(20, '.');

function render(width: number, height: number, focus: number, detail: boolean, accent: (text: string) => string) {
  if (width < 28 || height < 8) return ['SYNTHETIC Esc | resize 28x8'.slice(0, width)];
  const wide = width >= 60;
  const header = accent(`SYNTHETIC ${detail ? 'detail' : 'overview'}`);
  const labels = rows.map(([key, name, count], i) => {
    const title = `${i === focus ? '>' : ' '} ${key} ${name} ${count * 100} ${count * 5}%`;
    const line = wide ? `${title}  ${'#'.repeat(count)}` : title;
    return i === focus ? accent(line) : line;
  });
  const selected = rows[focus];
  if (detail && selected) {
    const [key, name, count] = selected;
    return [header, `${key} ${name}`, `Estimated ${count * 100} tokens`, `${count * 5}% of 2000 capacity`, 'Esc back'];
  }
  const status = wide ? ['Measured 2 replies | Missing cache | Empty log'] : ['Measured 2 replies', 'Missing cache | Empty log'];
  const visible = height - 5 - status.length;
  const start = Math.max(0, focus - visible + 1);
  return [header, 'Estimated 1600/2000 (80%)', `[${bar}] .free`, ...status,
    ...labels.slice(start, start + visible), `${focus + 1}/${rows.length} Up/Down Enter Esc exit`];
}

export default function dashboard(pi: ExtensionAPI) {
  pi.registerCommand('dashboard-demo', {
    description: 'Open a synthetic dashboard',
    async handler(_args, ctx) {
      await ctx.ui.custom<void>((tui, theme, _keys, done) => {
        let focus = 0;
        let detail = false;
        const accent = (text: string) => process.env['NO_COLOR'] ? text : theme.fg('accent', text);
        return {
          invalidate() {},
          handleInput(key) {
            if (key === '\x1b') {
              if (detail) detail = false;
              else return done();
            } else if (key === '\r') detail = true;
            else if (key === '\x1b[B') focus = Math.min(rows.length - 1, focus + 1);
            else if (key === '\x1b[A') focus = Math.max(0, focus - 1);
            tui.requestRender();
          },
          render: width => render(width, tui.terminal.rows, focus, detail, accent),
        };
      }, { overlay: true, overlayOptions: { width: '100%' } });
    },
  });
}
