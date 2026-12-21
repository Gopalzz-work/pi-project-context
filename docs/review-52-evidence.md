# Native review: initial evidence for #52

> Follow-up on integration/26: 11 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

To reproduce the initial results, use a disposable copy of `integration/26` at `6083497`.
Copy `tests/integration/review.test.ts` from `8333016` to the same path in that copy.
Run `bun test tests/integration/review.test.ts` on Windows with Pi 1.10.0.

The test uses the production extension and the repository's `project-trim` skill. Each case uses a disposable Pi home and project. Both the model and the HTTP MCP server use loopback. The test counts model requests. It does not compare or print request bodies.

## Before implementation

Six cases passed and three failed. Pi completed the model turns but sent no native confirmation for Yes, Cancel or a concurrent edit. The six negative cases found no confirmation and no change to the project files. These results alone do not prove that Pi validated the proposals.

## Production extension at `50b7f6f`

Oxlint and `bun tests/typecheck.ts` passed. The focused suite passed nine cases and failed two. The independent Cancel and stale-file checks passed. Both replay cases opened a second native confirmation. The probe repeated the exact skill command and model reply in the same session after Pi settled, as in `handoff.test.ts`. It did not answer the second confirmation. This shows a repeated preview, not an unauthorized save.

## Checks

- Check that the preview identifies `sample`, the MCP file, the disable action and the restart. It must not show the inherited header value.
- Answer Yes once. Check the exact project override and verify that a new Pi process sends no requests to the MCP server.
- Cancel or create the project MCP file while the dialog is open. Repeat the proposal in the same session. Check that Pi does not ask again or overwrite the project file.
- Reject model consent, extra skill arguments, patches, a different selection, an existing override and a missing server.

This probe does not cover manual fallback, expiry, a project switch, partial recovery or interactive terminal rendering. It checks the resulting file, not the number of physical disk writes.
