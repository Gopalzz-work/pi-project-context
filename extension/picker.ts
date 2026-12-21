import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { inert } from './capture.ts';

export function pick(ctx: ExtensionContext, title: string, options: string[], index = 0) {
  if (ctx.mode !== 'tui') return ctx.ui.select(title, options);
  return ctx.ui.custom<string | undefined>((tui, theme, keys, done) => {
    const up = keys.getKeys('tui.select.up')[0] ?? '';
    const down = keys.getKeys('tui.select.down')[0] ?? '';
    const confirm = keys.getKeys('tui.select.confirm')[0] ?? '';
    const cancel = keys.getKeys('tui.select.cancel')[0] ?? '';
    const move = up === 'up' && down === 'down' ? '↑↓' : `${up}/${down}`;
    const enter = confirm === 'enter' ? 'Enter' : confirm;
    const back = cancel === 'escape' ? 'Esc' : cancel;
    let focus = Math.max(0, Math.min(options.length - 1, index));
    let height = 1;
    return {
      invalidate() {},
      handleInput(data) {
        if (keys.matches(data, 'tui.select.cancel')) return done(undefined);
        if (keys.matches(data, 'tui.select.confirm')) return done(options[focus]);
        if (keys.matches(data, 'tui.select.up')) focus--;
        else if (keys.matches(data, 'tui.select.down')) focus++;
        else if (keys.matches(data, 'tui.select.pageUp')) focus -= height;
        else if (keys.matches(data, 'tui.select.pageDown')) focus += height;
        else if (data === '/' && options.includes('Search')) return done('Search');
        else if (data === 'k') focus--;
        else if (data === 'j') focus++;
        focus = Math.max(0, Math.min(options.length - 1, focus));
        tui.requestRender();
      },
      render(width) {
        const lines = Math.max(3, tui.terminal.rows - 2);
        const header = wrapTextWithAnsi(title, Math.max(1, width)).slice(0, Math.floor(lines / 2));
        height = Math.max(1, lines - header.length - 1);
        const start = Math.max(0, Math.min(focus - Math.floor(height / 2), options.length - height));
        const rows = options.slice(start, start + height).map((label, i) => {
          const active = start + i === focus;
          const text = truncateToWidth((active ? '> ' : '  ') + inert(label), width);
          return active ? theme.fg('accent', text) : text;
        });
        const help = width < 34 ? `${move} ${enter} ${back}` : `${move} move · ${enter} select · ${back} back`;
        return [...header, ...rows, truncateToWidth(help + ' · ' + (focus + 1) + '/' + options.length, width)];
      },
    };
  }, { overlay: true, overlayOptions: { width: '100%' } });
}
