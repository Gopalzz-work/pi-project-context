# pi-project-context — 2026-12-29 — `release/0.2.1`

## Done

- [v0.2.0](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.2.0) shipped at `de891e3`. See the [previous handoff](https://github.com/Gopalzz-work/pi-project-context/blob/de891e3/docs/HANDOFF.md) and [acceptance map](acceptance-54.md).
- `package.json` now declares the extension and `project-trim` as one Pi package. See [installation](../README.md#install).
- `tests/integration/menu.test.ts` checks both commands from a different project after one local install.
- Windows, plain Pi 1.10.0: Oxlint, both type checks and 173 integration tests passed. The extracted ZIP passed installation, skill expansion and removal in a disposable profile.

## In progress

The v0.2.1 package includes the extension and skill. See the [release record](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.2.1) for publication status and checksums.

## Next

For future releases, keep the Git tag and package version in sync. Preserve `.pi/skills/project-trim/SKILL.md` in the archive.

## Gotchas

- Pi loads local packages in place. A separate manual copy can cause duplicate discovery.
- The project is the trusted launch directory. See [migration and recovery](compatibility.md).
- Use synthetic data and loopback providers only. Do not publish request bodies.

## Unverified

Check the tag CI for Windows and Linux results. The local integration suite uses a local package, not a remote Git source.
