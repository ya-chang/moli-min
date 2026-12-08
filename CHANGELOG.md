# Changelog

All notable changes to this project are documented in this file.

## [1.0.7] - 2026-12-08

Delivery cleanup: all six visual-specimen effects removed, three pre-delivery P1 findings fixed.

### Removed

- All six visual specimens (p14/p16/p24/p25/p29/p30) and the `src/renderer/anim/` infrastructure were removed; the affected components and styles were restored to their 1.0.4 baseline. Net removal: 3,428 lines. Bundle size dropped from 365 KB to 324 KB (JS) and 69 KB to 59 KB (CSS).
- Specimen-only tests (`specimens-motion.test.ts`, `audit-125-regression.test.tsx`) removed.
- Non-specimen fixes are kept: version auto-derivation from `package.json`, NSIS reinstall without uninstall prompt, and the settings-panel drag-region isolation.

### Fixed (pre-delivery audit)

- **P1 — rapid-send race:** `useChat.sendMessage` checked the `isLoading` value captured in the render closure. Two clicks in the same frame both passed and issued two `chat:send` calls, leaving `assistantIdRef` pointing at the second message. Now reads `useChatStore.getState().isLoading` at call time.
- **P1 — avatar path traversal:** `avatar_save`/`find_avatar` joined a raw id into the avatars path. Both now go through `paths::safe_id()`, consistent with character/history/memory paths.
- **P1 — character config mix-up:** provider/model were read using `actualCharId` (session id) while persona was read using `charId` (store id). Both now use `actualCharId`.

### Verification

- cargo test (serial): 72 passed; vitest 57/57; typecheck exit 0; build exit 0.
- Backup `tmp/remove-specimens-backup/`, diff `remove-specimens.diff`, rollback in `ROLLBACK.md` §11.

## [1.0.6] - 2026-12-08

Independent audit of the 1.0.5 specimen landing (separate session, no prior conclusions trusted). Six issues found, all fixed with a POC regression suite (7 tests: 7 failed before the fix, 7 passed after).

### Fixed

- **P0 — cross-character delete corruption.** `handleRequestDelete` removed the message from the visible `messages` array only; five seconds later `deleteMessages()` wrote the deletion under `currentCharacterId`. Switching characters during the undo window deleted from the wrong character and left the original message intact on disk. Added `chatStore.removeMessagesForCharacter(characterId, ids)` and routed soft-delete, commit and undo through the message's owning character id. Deletes now persist to the correct character immediately.
- **P1 — empty catch** in `chatStore.loadCharacterMessages` swallowed load failures; now logs a warning and keeps the cached messages.
- **P1 — edge-swipe stuck:** `useEdgeBack(120)` had no `onBack`, so a completed swipe left the message area permanently offset by 120px. Without an `onBack` callback the gesture now snaps back to 0.
- **P1 — "blurry left edge of chat background":** `.chat-window__edge-back` carried a permanent blue gradient over the left 24px of the message area. The hot zone is kept but its background is now transparent.
- **P1 — p14 WebGL glass was never wired:** `MORPH_FS`/`MORPH_VS`/`packShapes` existed only in tests. Added `anim/useMorphGlass.ts` to compile and draw the shader under the ⋮ dropdown with smin k=40; rAF unsubscribes when the menu closes.
- **P1 — p29 stardust was never wired:** `spawnStardust` was imported but unused. The long-press menu now has an "元素消散" option that calls it.

### Verification

- POC regression: 7 failed before fix → 7 passed after.
- `npm run test`: 79/79 (10 files); `npm run typecheck`: exit 0; `npm run build:renderer`: exit 0 (104 modules); `cargo test -- --test-threads=1`: exit 0.
- Backup `tmp/audit-125-backup/`, diff `audit-125.diff`, rollback instructions in `ROLLBACK.md` §10.

## [1.0.5] - 2026-12-08

Six visual specimens landed into the renderer components; the settings-panel scroll no longer drags the whole window.

### Added

- Six specimens from `tmp/specimens-source/repo/packs/` (p14/p16/p24/p25/p29/p30), implemented against the real HTML/GLSL/JS sources — `AI提示词.md` was used only as background. Every parameter (geometry, springs, shaders, timings) is taken from source and asserted in `specimens-motion.test.ts`.
  - p14 liquid-glass morph menu → `TitleBar.tsx` ⋮ dropdown (`openGeo`/`closeGeo` segmented frames, smin k=40, spring(t/30,190,15), fly stretch 0.28, blur cleared only in the last 30%).
  - p16 liquid-glass search → `SearchBar.tsx` (WebGL2 glass shader cropped into `anim/searchGlass.ts` + `useSearchGlass.ts`, DPR capped at 2, Ctrl+F and search IPC unchanged; CSS fallback when WebGL2 is unavailable).
  - p24 page motions → `ChatList`/`ChatItem` (pull-to-refresh `d=150(1−e^(−raw/190))`, 1.3s skeleton shimmer, long-press reorder k320/c26), `ChatWindow` (large-title shrink `p=scrollTop/150`, edge-swipe parallax), `MessageBubble` (swipe delete + 5s undo).
  - p25 edge glow → `UpdateDialog` and `TitleBar` streaming status (`edge-glow.frag` ported verbatim: `perim()`/`pal()`/four-layer gaussian/wavefront, `premultipliedAlpha:true`, DPR≤2).
  - p29 four delete methods → `MessageBubble`/`ChatItem` (long-press 480ms with 8px cancel, dust `rng(7)`/5px grid/8% skip/five-color palette/600–900ms, 720 stardust with zero reflow, swipe 160px threshold 70px red `#FF3B30`, collapse k280/c22, undo k260/c16, 5s undo-line drain).
  - p30 seven popovers → `SettingsPanel` (bottom sheet, rect-pinned CSS vars, unsaved-confirm bar), `UpdateDialog` (centered alert, concrete action buttons), `CharacterSelector` (action sheet with a separate cancel card), `InputArea` (5s snackbar + undo above the send button). Overlays cover only their own panel; Esc closes the topmost layer and restores focus.
- `src/renderer/anim/` module: one `Spring` class, one global rAF loop (stops when idle), one reduced-motion hook, DPR≤2 canvas helper, generation-tagged timers.
- Tests: `settings-panel-drag.test.tsx` (5) and `specimens-motion.test.ts` (22). Vitest 45 → 72.

### Fixed

- Settings panel: scrolling inside the panel no longer drags the whole Tauri window. Root cause — the overlay/content did not stop `mousedown`/`pointerdown`, so the gesture bubbled to the lower `data-tauri-drag-region`. The overlay, panel and content now stop propagation (excluding explicit drag regions) and set `touch-action: pan-y` / `overscroll-behavior: contain`. The 80vh panel height and `min-height:0` are preserved.

### Notes

- No new npm dependency, no external font/CDN/image. Reduced-motion, mouse + touch, idle rAF shutdown and generation-tagged timers are enforced across all new motion code.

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
