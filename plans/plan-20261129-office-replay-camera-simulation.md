# Implementation Plan: Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat

## Metadata

- Plan ID: `PLAN-20261129-office-replay-camera-simulation`
- Title: `Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat`
- Type: `plan`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- PRD: [PRD-20261129-office-replay-camera-simulation](../prds/prd-20261129-office-replay-camera-simulation.md)
- Design: [DESIGN-20261129-office-replay-camera-simulation](../designs/design-20261129-office-replay-camera-simulation.md)
- Approved by: `auto-mode (developer-enabled)`
- Approval command: `$auto-mode on`

## System Design Overview

This is a root-only (`dashboard/`) enhancement to the existing Office Simulation View (`PRD-20261129-office-simulation-view`). No submodule repositories or `bin/office-sessions.mjs` CLI formats are modified.

1. **Types & Sanitization (`dashboard/src/types.ts`, `officeSessionSanitize.ts`)**:
   - Add optional `stepLabel?: string` to `OfficeEvent`.
   - Parameterize `truncateBubbleText(text, maxChars = MAX_RENDERED_BUBBLE_CHARS)` and export `MAX_ACTIVE_BUBBLE_CHARS = 110` and `MAX_PREVIEW_SUMMARY_CHARS = 240`.
   - Add `stripMarkdownLinksToPlainText(text)` helper for clean plain-text dialogue extraction.
2. **Timeline Synthesis & Replay Cursor (`officeSessionDerive.ts`, `officeSession.ts`)**:
   - Boundary-safe `meeting-logs/` matching (`meeting-logs/${featureId}` followed by `-` or `.md`).
   - Parse `## Workflow steps` from `taskSummary` (and fallback to `artifacts`/`evidenceArtifacts`) to emit chronological `OfficeEvent`s with `stepLabel` and deterministic timestamps (derived from `summaryArtifact?.modified` or artifact `modified` + step offset).
   - For `Sprint meeting` steps (when `taskSummary` includes it or a boundary-matched `meeting-logs/` artifact exists), move participating roles to `meeting-room` (`state: "meeting"`) and emit sequential speaking turns using sanitized excerpts from `## Design Review` / `## Security Review` / `## Agent Roster` (or role defaults).
   - Sanitize all derived text with `sanitizeReadText` and validate paths with `isValidOfficeArtifactPath`.
   - In `resolveOfficeSession`, sanitize `event.stepLabel`.
   - In `applyReplayCursor`, sync `currentStep: event.stepLabel ?? prev.currentStep` and clear stale `bubbleText` when an agent changes zone/step, while returning/deriving `activeEvent = session.events[clamped]`.
3. **Auto-Play & Scrubber (`useOfficeSessionPolling.ts`, `OfficeScrubberFooter.tsx`)**:
   - Track `hasResolvedInitialFetch` and `hasAutoStartedRef` per `featureKey`. Once initial `fetchSession` settles, if `session.mode !== "live"` and `session.events.length > 1` and not already auto-started, set `cursorIndex = 0` and `isPlaying = true`.
   - Keep `live` mode `cursorIndex === null` so live polling is never paused.
   - Move end-of-timeline stop out of `setCursorIndex` updater into a `useEffect`.
   - In `OfficeScrubberFooter`, clicking `Replay` when `cursorIndex === null || cursorIndex >= eventCount - 1` restarts from `0`. Show `stepLabel` beside `Event X / Y`.
4. **Camera HUD, Dialogue Preview Bar, & Meeting Bubbles (`OfficeSimulationModal.tsx`, `OfficeAgentOverlay.tsx`, CSS modules)**:
   - Add `cameraFocus` state (default `session.mode !== "live"`, toggleable via `<Button>` in command bar, reset on `featureKey`/open).
   - Wrap `.stage` in `.cameraViewport` with `overflow: hidden` when `cameraFocus` is active; keep Top-Left Camera Badge (`REC`/`PAUSED`/`LIVE`, `CAM-01`, `stepLabel`) outside `.stage` so `scale(1.06)` + clamped pan (`±3%`) never clips HUD.
   - Dock **Dialogue Preview Bar** cleanly above `OfficeScrubberFooter` with `<Card variant="white">` styling, `aria-live="polite"` (at `1x`/scrub, `"off"` at `2x`/`5x`), and `line-clamp: 3`.
   - In `OfficeAgentOverlay`, pass `activeSpeakerRoleId`; when `showBubbles` is `true`, always show the active speaker's bubble even in crowded zones (`>= 4` agents), styled with `.bubbleSpeaking` (wrapped multi-line, `z-index: 20`, pointer tail, flipped below when `point.y < 140`).

## File Plan

- `dashboard/src/types.ts`
- `dashboard/src/features/task-status/utils/officeSessionSanitize.ts`
- `dashboard/src/features/task-status/utils/officeSessionDerive.ts`
- `dashboard/src/features/task-status/utils/officeSession.ts`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/useOfficeSessionPolling.ts`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeScrubberFooter.tsx`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeAgentOverlay.tsx`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeFloorplan.module.css`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeSimulationModal.module.css`
- `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeSimulationModal.tsx`
- `dashboard/src/features/task-status/utils/test/officeSession.test.ts`

## Validation Commands

- `bun run dashboard:lint`
- `bun run dashboard:typecheck`
- `bun run dashboard:test`
- `bun run dashboard:build`
- `bun run lint`
