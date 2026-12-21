import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { matchesKey, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { inert } from './capture.ts';

export function pick(ctx: ExtensionContext, title: string, options: string[], index = 0) {
  if (ctx.mode !== 'tui') return ctx.ui.select(title, options);
  return ctx.ui.custom<string | undefined>((tui, theme, _keys, done) => {
    let focus = Math.max(0, Math.min(options.length - 1, index));
    let height = 1;
    return {
      invalidate() {},
      handleInput(data) {
        if (matchesKey(data, 'escape')) return done(undefined);
        if (matchesKey(data, 'enter') || data === '\n') return done(options[focus]);
        if (matchesKey(data, 'up') || data === 'k') focus--;
        if (matchesKey(data, 'down') || data === 'j') focus++;
        if (matchesKey(data, 'pageUp')) focus -= height;
        if (matchesKey(data, 'pageDown')) focus += height;
        if (data === '/' && options.includes('Search')) return done('Search');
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
        const help = width < 34 ? '↑↓ Enter Esc' : '↑↓ move · Enter select · Esc back';
        return [...header, ...rows, truncateToWidth(help + ' · ' + (focus + 1) + '/' + options.length, width)];
      },
    };
  }, { overlay: true, overlayOptions: { width: '100%' } });
}
