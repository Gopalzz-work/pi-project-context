# Request distribution (#38)

> Follow-up on integration/26: 3 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Test commit: `5937595`. Integration base: `3689444`. Windows, Bun 1.5.0.
These results describe the checks **before implementation**, not release approval.

- PASS: Oxlint 1.98.0 on `tests/integration/distribution.test.ts`.
- FAIL: `bun test tests/integration/distribution.test.ts` (0 passed, 3 failed).
  The real Pi loopback check stopped at the missing Distribution option.
  Both accounting checks stopped at the missing `extension/accounting.ts` module.
- FAIL: `bun tests/typecheck.ts`. The missing module also prevents inference of the group type.

The synthetic example has nine complete segments. The two 37-byte messages
each contribute 10 estimated tokens. The seven other segments contribute
42. The expected message share is 20 of 62 (32.26%). Partial segments
must not change the denominator. No endpoint token usage enters this calculation.

Repeat the checks after implementation. RPC does not verify interactive terminal layout.
