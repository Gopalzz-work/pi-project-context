# pi-project-context — 2026-12-21 — `main`

- Done: [PR #55](https://github.com/Gopalzz-work/pi-project-context/pull/55) merged to main at `83c8f8e`. #26 and all 28 child tickets closed.
- Verification: [CI at ed87a05](https://github.com/Gopalzz-work/pi-project-context/actions/runs/50867407527) passed 172 tests on each OS, TypeScript, Oxlint and actionlint.
- Next: no release without a separate decision. See the [acceptance map](acceptance-54.md).
- Gotchas: the project is the trusted launch directory. Use [migration and recovery](compatibility.md).
- Unverified: Cubic skipped its rerun due to quota. Independent review checked the final fixes.

## Previous snapshot — v0.1.0

### Done

Renamed the GitHub repository to `Gopalzz-work/pi-project-context` and updated `README.md`.
Published [v0.1.0](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.1.0) at `bf16c70` with a ZIP and SHA256SUMS. Both uploaded digests matched.

### In progress

None. The earlier `v0.1.0-alpha.2` draft remains unpublished.

### Next

Use `CHANGELOG.md` → Unreleased for the next changes. Do not publish the obsolete alpha draft.

### Gotchas

The local checkout and private preference directory retain the old name `pi-context`.
Use plain Pi only. [ADR 0008](adr/0008-plain-pi.md) supersedes the launcher plans.
For project saves see [ADR 0009](adr/0009-native-project-overrides.md).
Use synthetic data and loopback providers only. Do not publish request bodies.

### Verification

Node.js 26.15.1, Pi 1.10.0. Oxlint passed 17 files, both TypeScript checks passed and 19 integration tests passed.
[Tag CI](https://github.com/Gopalzz-work/pi-project-context/actions/runs/50819697522) and main CI passed on Windows and Ubuntu.
[Interactive checks](verification.md#interactive-check-before-release) passed in Windows and Ubuntu WSL terminals. No keyboard or display issues observed.

### Unverified

No live provider traffic. Linux smoke checks used WSL with optional fd and ripgrep unavailable.
