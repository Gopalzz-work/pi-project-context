import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function register(pi: ExtensionAPI) {
  pi.registerCommand('parcel-status', {
    description: 'Show the sample package status',
    async handler(_args, ctx) {
      ctx.ui.notify('Sample package loaded', 'info');
    },
  });
}
