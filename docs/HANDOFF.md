# pi-project-context — 2026-12-30 — `release/0.3.0`

## Done

- [v0.2.1](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.2.1) at `83707e9` bundles the extension and skill.
- Windows, plain Pi 1.10.0: Oxlint and both local type checks passed. The integration suite passed 177 tests (previously 173).
- `.pi/skills/project-trim/SKILL.md` and `extension/review.ts` now support one project preview for plugins, optional built-ins, inherited MCP servers and skills. Bare server names still work.
- `tests/integration/review.test.ts` checks the mixed save after restart, rejected selections, plugin aliases, cancellation, skill paths and CLI-only tools. `tests/integration/menu.test.ts` checks skill expansion.

## In progress

The mixed preview is part of v0.3.0. Check the [release record](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.3.0) for publication status and checksums. See [configuration](configuration.md#project-trim) and [ADR 0013](adr/0013-trim-selectors.md).

## Next

- Check the [tag CI](https://github.com/Gopalzz-work/pi-project-context/actions) and verify the downloaded ZIP before use.
- Keep the package version and tag in sync. Preserve `.pi/skills/project-trim/SKILL.md` in the archive.

## Gotchas

- Pi loads local packages in place. Do not install a second copy of the skill.
- Only a trusted launch directory can save the draft. Top-level skill exclusions use absolute paths. Another copy can load under the same name.
- Do not convert project package strings into filter objects automatically. That can enable unrelated extensions.
- Use synthetic data and loopback providers only. Do not publish request bodies.

## Unverified

The integration suite uses disposable profiles, not a remote Git install or a human review of terminal rendering.
The local compiler and Bun declarations were 7.1.2 and 1.5.0, not the CI versions in [verification](verification.md).
