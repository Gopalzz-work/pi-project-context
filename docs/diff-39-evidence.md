# Request comparison: #39 verification

> Follow-up on integration/26: 8 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Base: `integration/26` at `3d20d72`. Host: Pi 1.10.0 on Windows. The fixture uses a disposable project and a synthetic loopback provider.

## Initial results

- `bun test tests/integration/diff.test.ts tests/integration/capture.test.ts`: 5 passed and 8 failed. The existing capture tests passed. They check masking, manual clearing, oldest-first eviction, the 20-record limit and the byte limits.
- Seven comparison tests could not load `extension/accounting.ts`. The cases cover identical captures, UTF-8 byte differences, same-size edits, historical discovery, added and removed messages, order changes and missing content.
- The RPC test sent two tool calls before `/context diff`. The endpoint received four requests, including the next user turn. The command opened no menu. Pi left both test selections unused. This count does not prove that a working comparison sends no extra requests.
- Oxlint passed. `bun tests/typecheck.ts` failed with TS2307 for the missing module.

## Remaining checks

Repeat the focused tests after implementation. Check selection of an older pair, eviction during selection, session changes and comparable size estimates separately. RPC does not verify terminal layout.
