# Issue 33: Trusted project settings

> Follow-up on integration/26: 9 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Run `bun test tests/integration/project.test.ts` from the repository root.
Use the Pi 1.10.0 environment in [verification](../verification.md).

## What the tests check

- Real Pi starts in a nested directory. One confirmation saves `quietStartup`.
  A second process removes the override. Both operations must preserve unrelated
  fields, parent settings and the synthetic agent settings.
- Cancel must create nothing. Without trust, Pi must notify the user without a dialog.
  These commands must send no provider requests.
- The draft must hide credentials and reject invalid values, malformed files,
  lost trust, a changed destination and a concurrent edit.
- After the first replacement, the trust callback changes the second file.
  Recovery must restore the first file byte for byte. If another writer also changes
  the first file, recovery must preserve both edits and report `AggregateError`.

## Initial result on Windows

At `6517104`, Oxlint passed. All nine focused tests failed. The command did not
provide the requested settings workflow. Six engine cases could not load
`extension/project.ts`. TypeScript reported TS2307 for the same import.

These results establish the initial failures only. Repeat the checks after integration.
The RPC checks cover saved files and restart guidance. They do not establish that
a terminal suppressed the startup banner. Check that behavior in a new interactive
Pi process before reporting it as active.
