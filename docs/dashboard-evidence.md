# #31: Synthetic dashboard trial

This is a test fixture, not the production `/context` command. All numbers are examples.
`Measured` describes a simulated reply counter. `Estimated` describes occupancy.
`Missing` means there is no measurement. `Empty` means the example log has no entries.

## Try it

Use the [test prerequisites](verification.md). From the repo root in Bash, start a disposable Pi host:

```sh
bun -e 'import { withHost } from "./tests/fixtures/pi-host.ts";
import { resolve } from "node:path";
await withHost(async ({ cli, cwd, env, wire }) => {
  const child = Bun.spawn(["node", cli, "--no-session", "--no-approve", "--model", "offline/probe", "-e", resolve("tests/fixtures/dashboard.ts")],
    { cwd, env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  await child.exited;
  if (wire.requests.length) throw Error("Unexpected loopback request");
});'
```

1. At 110 columns by 24 rows, enter `/dashboard-demo`. Do not send a chat message.
2. Read the bar from left to right. Each letter represents 100 tokens. Each dot represents 100 free tokens.
   The letters match the ranked rows. Each percentage uses the full 2,000-token capacity.
3. Resize to 32 by 10. Press Down six times. Press Enter to expand the last row.
4. Resize to 110 by 24. Press Esc to return. Press Esc again to close the overlay.
5. Type a few letters without pressing Enter. Check that the Pi editor has focus. Clear the editor and exit Pi.

## Findings

Windows ConPTY, Node 26.15.1, Pi 1.10.0, node-pty 1.1.0 and @xterm/headless 6.0.0.
An external driver sent keys to the interactive CLI. It checked visible terminal cells, not RPC responses.
It used the disposable host above with dark, light and dark plus `NO_COLOR=1` settings.

- All three runs showed the first row, the data labels and the exit key at full width.
  At 32 by 10 the row list scrolled. The last row, `7/7` and the exit key stayed visible.
  The letters still identify the segments when the secondary bars do not fit.
- The detail view kept the last row during resize. Esc restored the same selection.
  A second Esc removed the overlay. The editor displayed the unsent test letters and the model footer.
- The heading and focus marker used `#a798d7` in dark mode and `#7459b4` in light mode.
  Calculated contrast is 8.12:1 on black and 5.48:1 on white, respectively.
  The terminal supplies the background. A custom palette can change these ratios.
  Pi still emitted accent colors in the first `NO_COLOR` trial. The fixture now omits them explicitly.
  The repeat trial showed default colors. The `>` marker and text labels still identified the selection and states.
- Each final run sent zero loopback requests. No project settings file appeared.
  The disposable agent settings stayed byte-identical. The fixture seeded the current changelog version
  for these runs because Pi can update that value at startup.

`bun test tests/integration/dashboard.test.ts` repeats the component checks through Pi, including
28 by 8, arrow keys, control labels, resize, return, dismissal, settings and request count.
It does not run ConPTY. Below 28 by 8, enlarge the terminal to see the full controls.
Linux terminal behavior and physical display readability remain unverified.
