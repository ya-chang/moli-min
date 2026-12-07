# Changelog

All notable changes to this project are documented in this file.

## [1.0.0] - 2026-12-07

First release candidate of the lightweight port. Tauri 2 + Rust shell with the
React UI and conversation pipeline from the upstream project.

### Added

- Tauri 2 desktop shell replacing Electron, signed NSIS installer with Simplified Chinese UI.
- Jasmine flower application icon, generated for all Windows icon sizes.
- Conversation engine in Rust: SSE streaming, vision (`image_url` base64), sampling, quality check, Humanizer cadence, intent analysis, router, splitter.
- Memory subsystem ported in Rust: three-layer decay (CoreAnchor / ActiveContext / EphemeralState), LTP reinforcement, REM consolidation, dream tidy, two-tier JSON storage, inverted index, 256-dim bigram hash vector, semantic dedup, token budget.
- Emotion subsystem ported in Rust: upstream 11-dimension state machine plus a local recognition layer (LISTEN → LABEL → SUPPORT), cross-character isolation, disk persistence.
- Independent character management view: list, switch, create, delete with confirmation.
- 18 lucide-style SVG icons, window controls (minimize / maximize / close) wired through Tauri capabilities.
- Test suite: 41 lib unit tests, 28 Rust contract tests, 27 Vitest frontend tests, V8 coverage report, CI workflow, `.gitignore`, `TEST_REPORT.md`, `ACCEPTANCE.md`.
- `LICENSE` (inherited MIT from upstream) and this changelog.

### Fixed

- Streaming END event could be emitted before residual buffer, leaving UI stuck in `sending` state.
- Window control buttons were silently blocked by missing Tauri capabilities and empty `catch` handlers.
- Flex scroll containers lacked `min-height: 0` and would not scroll when content overflowed.
- License/activation-adjacent startup crash under `ELECTRON_RUN_AS_NODE=1` (`app.isPackaged` access).
- Missing IPC handlers for character switch/delete, avatar, user profile, chat export.
- Memory turn counter used buffer length and regressed after `RAW_MAX` rotation, freezing decay / consolidation / dream clocks.
- Emotion empathy hint was generated but never consumed by the system prompt.
- Doubao three-state machine and response hint were not persisted across engine restarts.
- Emotion state was written non-atomically; now uses temp file + rename.

### Known limitations

- Only 2 of the 15 backend subsystems are implemented (memory, emotion). `knowledge` and its data structures remain deferred by design; the other 12 remain interface stubs with call sites preserved in the conversation engine.
- Frontend UI for music, plugins, emoji, TTS, notification center and the upstream standalone character selector page is not ported.
- Windows x86_64 only; WebView2 Runtime required.
- Auto-update endpoint still points to localhost for verification. This release is distributed via repository release assets; users upgrade by downloading and re-running the installer.

[1.0.0]: https://github.com/ya-chang/moli/releases/tag/v1.0.0
