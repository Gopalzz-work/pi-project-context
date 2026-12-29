# pi-project-context module map

[package.json](../package.json) declares [index.ts](../extension/index.ts) and the
[project-trim skill](../.pi/skills/project-trim/SKILL.md) as separate Pi resources in one package.
Pi discovers both at install time. The extension does not copy files into the user's skill directory.
The command resolves naming collisions.
[plain.ts](../extension/plain.ts) dispatches the screens. Pi owns trust, resource loading,
connections and the conversation. See [spec #26](https://github.com/Gopalzz-work/pi-project-context/issues/26).

| Modules in extension/ | Responsibility |
| --- | --- |
| capture.ts, accounting.ts | Read preparation and status events. Sanitize and bound observations. Classify, estimate and compare. |
| overview.ts, picker.ts, explorer.ts | Navigate with keyboard or RPC. Display evidence and gaps without changing provider input. |
| pressure.ts, usage.ts | Separate context occupancy and optional status from observed response counters. |
| aggregate.ts | Opt-in project counts and conservative optimization reports. |
| schema.ts, validation.ts | Pinned native contracts, variant and scope checks. Compare against tests/native-1.10.0.json. |
| editor.ts, advanced.ts | Visual and JSON controls for one project draft. |
| project.ts | Check trust, paths and revisions. Preview, stage, replace and attempt conflict-safe recovery. |
| review.ts, migration.ts | Resolve explicit recommendations or legacy conversions locally. Use native confirmation. |
| compaction.ts | Select session or project model, check consent and use Pi's history preparation. |
| preferences.ts, startup.ts | Legacy format, tests and compatibility helpers. Legacy resource selections no longer drive startup. |

See [configuration](configuration.md), [native evidence](native-coverage.md) and [transport limits](transport.md).
The old runtime filter architecture is historical. ADRs 0008–0011 describe plain Pi, native overrides,
summary routing and conflict-safe reset.
