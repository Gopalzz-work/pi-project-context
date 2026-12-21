# Legacy migration checks (#35)

> Follow-up on integration/26: 9 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Windows, Pi 1.10.0, Bun 1.5.0. Each test starts Pi in a disposable nested project with synthetic loopback services.

- Before the implementation at `2ef1444`, seven tests failed. Startup used the legacy model. The migration command did not show the expected dialogs or trust notice.
- With `integration/26` at `3689444`, `bun test tests/integration/migration.test.ts` passed nine tests (128 assertions). Oxlint and `bun tests/typecheck.ts` also passed.
- The tests check startup, trust, subset selection, cancellation, restart, existing and previously managed overrides, unavailable models and concurrent edits to both source and destination. No migration sent a provider request.

Limits: The test checks that startup does not apply the old model. It does not trace file reads. The UI uses one combined message for unsupported or ambiguous resource keys. The tests do not verify separate reasons for those keys. They check that the model file contains no consent field, not how another provider obtains consent. Linux and interactive terminal checks remain separate.
