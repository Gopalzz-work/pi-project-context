# Changelog

Changes are grouped by release following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.0] - 2026-12-30

### Added

- Review selected plugins, optional built-in tools, MCP servers and skills together with `project-trim`. One native confirmation saves the project filters.

## [0.2.1] - 2026-12-29

### Added

- Install the context extension and the `project-trim` skill together with one `pi install` command.

## [0.2.0] - 2026-12-22

### Added

- Inspect masked prepared requests, compare retained observations and review provider usage in plain Pi.
- Edit project settings and MCP servers in one native preview workflow. See the Pi 1.10.0 coverage report.
- Use the optional project-trim skill for advice or one native confirmation. Opt in to local count history.

### Changed

- Use the trusted Pi launch directory, not the Git root. Migrate legacy choices explicitly.
- Separate project and session summary choices. Ask before sending history to a different destination.

### Fixed

- Reject credentialed OAuth metadata URLs and invalid MCP options. Hide credential fields in captures, previews and the JSON editor.
- Honor Pi selection keys, check migration scope and distinguish normalized usage from reported counters.

### Removed

- Pi now owns all runtime resources. The extension no longer filters tools, commands, themes or provider input.
  The old `/context trim` command no longer applies session changes.

## [0.1.0] - 2026-12-21

### Changed

- Rename the project to `pi-project-context`. Keep existing private preferences in `pi-context/`.
- Check extension and test types separately. Fail CI on lint warnings or skipped integration tests.

### Added

- Choose a separate model for manual and automatic compaction. Apply it for one session or save it for the project.
- Ask `/skill:trim-context` for recommendations. Review a tool and skill draft with `/context trim`.
- Group resources in `/context`. Apply temporary filters or save package and MCP server overrides in trusted projects.
- Check resource filtering, replay and compaction with Pi 1.10.0 and loopback providers.

### Fixed

- Keep the selected resource highlighted when a toggle adds or removes Apply and Save.
- Keep request data out of menu assertion failures and fail CI if fewer than 19 integration tests pass.

### Removed

- Removed the managed launcher, C build, SDK bridge and shared configuration. Plain Pi filters do not enforce startup restrictions.

## [0.1.0-alpha.1] - 2026-12-16

### Added

- Select multiple tools for the current session in plain Pi.
- Discover resources, review declaration estimates and save batches of project choices in the former launcher.
- Check project boundaries, resource isolation and prompt replay with offline Pi tests.

### Fixed

- Reject conflicting initial themes before replacing saved choices.

[Unreleased]: https://github.com/Gopalzz-work/pi-project-context/compare/v0.3.0...main
[0.3.0]: https://github.com/Gopalzz-work/pi-project-context/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/Gopalzz-work/pi-project-context/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Gopalzz-work/pi-project-context/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Gopalzz-work/pi-project-context/compare/v0.1.0-alpha.1...v0.1.0
[0.1.0-alpha.1]: https://github.com/Gopalzz-work/pi-project-context/tree/v0.1.0-alpha.1
