# Changelog

All notable changes to this project are documented in this file.

## [1.0.4] - 2026-12-08

Update prompt release. Updates are no longer installed silently on startup.

### Changed

- Startup performs a check-only update lookup. A modal dialog shows the new version and its notes; the user chooses "稍后再说" or "立即更新".
- Download/install/restart happens only after the user confirms. Dismissing the dialog leaves the installed version untouched.

## [1.0.3] - 2026-12-08

Audit follow-up release. Two P1 data-flow defects and four P2 findings from the independent audit are fixed.

### Fixed

- Cross-character delayed save: `chatStore.ts` kept a single pending-save slot, so switching characters within 500 ms dropped the previous character's unsaved messages. Pending saves are now keyed by character and all are flushed.
- Streaming chunk after character switch: `handleChunk` wrote the reply into the currently selected character. Messages are now routed back to the owning character via `findMessageCharacter(id)`.
- Keyboard focus: a later `:focus-visible` rule restores the neutral focus ring that the mouse-focus `outline: none !important` rule was overriding.
- Character config read failures are logged and surfaced to the user instead of being swallowed and silently falling back to a default API key.

### Changed

- Auto-update endpoint now uses HTTPS: `https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json`; `dangerousInsecureTransportProtocol` removed.
- `TEST_REPORT.md` corrected to the measured 70 Rust / 40 vitest results and version 1.0.3.

## [1.0.2] - 2026-12-08

Ongoing cleanup release: removed two deferred subsystems and fixed focus/interaction polish.

### Removed

- Vision (image understanding): backend `image_url` request branch, `SendParams` image/vision fields, character config vision fields, and the whole frontend chain (image picker, `ImageMessage` component, `image` message type, eye toggle in TitleBar, vision settings in ContactDetail). No image sending anymore.
- Proactive messaging: `ProactiveStub` trait/impl/aggregate field/tick call in Rust, proactive settings UI in ContactDetail, and the stale Electron-era `src/main`/`src/preload` dead code that still referenced both subsystems. Stub system count: 15 -> 14.

### Fixed

- Input focus ring: neutral grey-blue `--focus-ring` / `--focus-border` across all themes; text inputs, textareas and search boxes no longer show a green outline or green border on focus. Send button keeps its primary green as a functional marker.
- Missing left divider: content panes (`.chat-window`, `.contact-detail`, `.app-layout__placeholder`) now own `border-left: 1px solid var(--border-color)`; message bubble left tail got a border-colour outline so it stays visible in every theme.
- Interaction audit: unified button `active` / `focus-visible` states, added `overscroll-behavior: contain` to all remaining scroll containers.

### Added

- `INSTALL_AND_DATA.md`: verified coverage-install / data-inheritance behaviour with real NSIS tests.
- Static audit tests: assert no `vision` / `proactive` references remain in shipped source.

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
- Auto-update requires the `latest.json` asset in the repository root and the installer/.sig assets in the GitHub Release; until those are published, users upgrade by re-running the installer.

[1.0.4]: https://github.com/ya-chang/moli-min/releases/tag/v1.0.4
[1.0.3]: https://github.com/ya-chang/moli-min/releases/tag/v1.0.3
[1.0.2]: https://github.com/ya-chang/moli-min/releases/tag/v1.0.2
[1.0.0]: https://github.com/ya-chang/moli-min/releases/tag/v1.0.0
