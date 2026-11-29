# Product Requirements Document: Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat

## Metadata

- PRD ID: `PRD-20261129-office-replay-camera-simulation`
- Title: `Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat`
- Type: `prd`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `project-manager`
- Approved by: `auto-mode (developer-enabled)`
- Approval command: `$auto-mode on`
- Related artifact IDs: `[RESEARCH-20261129-office-replay-camera-simulation, PRD-20261129-office-simulation-view]`
- Source request: `tôi muốn cải thiện phần Replay Office, tôi muốn nó tự động chạy mô phỏng theo qua các step của task, giống như camera ghi lại cảnh trong văn phong đang làm việc, hiển thị giao tiếp của các thành viên khi meeting, preview qua các bubble chat box`
- Research sources:
  - `RESEARCH-20261129-office-replay-camera-simulation`: [Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat](../research/research-20261129-office-replay-camera-simulation.md) - Identifies gaps in static replay opening, flat derived timelines, suppressed crowded-room bubbles, and missing camera/step presentation.

## Problem

When a developer opens **Replay Office** on a task in `dashboard/`, the simulation currently opens as a static final snapshot (`isPlaying = false`) and, when no live session file exists, `deriveOfficeSession` collapses the entire task lifecycle into a single `"Task completed"` frame. Furthermore, during Sprint Meetings in the Meeting Room, `OfficeAgentOverlay` hides all bubble chat boxes whenever 4 or more agents occupy the zone, leaving team communication invisible.

## Research Context

- Research brief: `RESEARCH-20261129-office-replay-camera-simulation`
- Key findings used:
  - `task-summary/*.md` (`## Workflow steps`) and `meeting-logs/*.md` (`## Design Review`, `## Security Review`) are already loaded in `dashboard/` via `task.summary` and `evidenceArtifacts`, providing rich step-by-step history and role-by-role meeting contributions.
  - `OfficeAgentOverlay` currently hides bubbles in crowded zones (`>= 4` agents) and truncates bubbles to a single line (`185px`).
  - `useOfficeSessionPolling` does not auto-start replay playback when opening a task in `replay` or `derived` mode.
- Source gaps:
  - None.

## Goals

- Automatically play the office simulation step by step when opening **Replay Office** (for `replay` or `derived` sessions with timeline events), giving the feel of an office camera recording the team at work.
- Synthesize a chronological multi-step timeline from `task-summary/*.md` and `meeting-logs/*.md` (and fallback artifact stages) whenever a task has no recorded live event stream.
- Make Sprint Meeting and team communication clearly visible in the **Meeting Room** via readable **bubble chat boxes** for the active speaker and a live speaker/step camera HUD.
- Preserve full user control (Pause/Play, `1x` / `2x` / `5x` speed, timeline scrubber, manual agent inspection, and existing `live` mode behavior).

## Non-Goals

- Video/WebM/MP4 file export or audio synthesis.
- Changing `bin/office-sessions.mjs` CLI commands or breaking `.agent-workflows/office-sessions/<featureId>.json` schema compatibility.
- Multi-task simultaneous office view.

## Users And Use Cases

- **User**: Developer or Tech Lead opening **Replay Office** on a completed or in-progress task in `dashboard/`.
  - **Use case 1 (Auto-Playing Office Camera)**: Opens **Replay Office** and immediately watches the simulation auto-play from the first workflow step (`Research`) through `PRD`, `Design`, `Sprint Meeting`, `Planning`, `Implementation`, `Review`, `Validation`, and `Completed`, with a camera-recording HUD (`REC`, current step badge, active speaker spotlight).
  - **Use case 2 (Meeting Communication via Bubble Chat)**: During the `Sprint Meeting` step, all participating roles gather in the **Meeting Room** and speak sequentially turn-by-turn, each displaying their contribution in a readable bubble chat box over their avatar without being hidden by crowd suppression.
  - **Use case 3 (Interactive Scrubber & Inspection)**: User pauses, adjusts speed (`1x`/`2x`/`5x`), or drags the scrubber to any event; auto-play does not override manual pause/scrub, and clicking any agent opens their inspector drawer.

## Requirements

Functional requirements:

- **FR-1 (Auto-Play on Replay Open)**:
  - When `OfficeSimulationModal` opens in `replay` or `derived` mode (after initial session fetch settles) and the session has `events.length > 1`, playback automatically starts once from event `0` (`isPlaying = true`, `cursorIndex = 0`).
  - Auto-start triggers at most once per modal open / `featureKey` and never overrides manual user pause, scrub, or `live` mode polling (`live` mode keeps `cursorIndex === null`).
  - When playback reaches the final event, playback stops cleanly on the final frame; clicking **Replay** when at the end (`cursorIndex >= eventCount - 1`) restarts from event `0`.
  - If `events.length <= 1`, auto-play does not start and the scrubber displays the static snapshot state.
- **FR-2 (Step-by-Step Workflow Timeline Synthesis)**:
  - When `deriveOfficeSession` builds a session from task artifacts/summary, it parses `## Workflow steps` from `taskSummary` (or falls back to present `artifacts` / `evidenceArtifacts` stages) to emit a chronological sequence of `OfficeEvent`s across each stage (`Research`, `Create PRD`, `Create design`, `Sprint meeting`, `Approve PRD & Create plan`, `Implementation & Review`, `Validation`, `Completed`) using deterministic timestamps from artifact metadata so ETags remain stable.
  - Each `OfficeEvent` may carry an optional `stepLabel` (e.g., `"Sprint meeting"`, `"Implementation & Review"`) so the UI displays which task step is currently playing.
- **FR-3 (Turn-by-Turn Meeting Communication)**:
  - When `taskSummary` includes a `Sprint meeting` step or a boundary-matched `meeting-logs/` artifact exists in `evidenceArtifacts`, `deriveOfficeSession` moves participating roles (`coordinator`, `project-manager`, `tech-lead`, `ui-ux-designer`, `backend-developer`, `frontend-developer`, `security`) to `meeting-room` (`state: "meeting"`) and emits sequential speaking events.
  - When a matching `meeting-logs/` artifact exists, `deriveOfficeSession` extracts concise per-role contributions from `## Design Review` / `## Security Review` / `## Agent Roster` (sanitized via `sanitizeReadText`, markdown links stripped to plain text, bounded to `<= 240` chars); otherwise it uses clear role-specific meeting dialogue defaults.
- **FR-4 (Office Camera Recording HUD & Active-Zone Focus)**:
  - The floorplan viewport displays a subtle camera-recording overlay: a `REC` / `PAUSED` / `LIVE` indicator, `CAM-01`, and the current workflow `stepLabel` (falling back to `session.currentStep` or `"Live"` / `"Snapshot"` when omitted).
  - A **Dialogue Preview Bar** docked cleanly above the scrubber footer shows the active speaker's role badge, name, zone, and message (up to `240` chars / `3` lines).
  - A **Camera Follow** toggle (`cameraFocus`) defaults to `true` in `replay`/`derived` mode and `false` in `live` mode (reset per modal open). When enabled, it subtly spotlights/focuses the active zone (`scale(1.06)` with clamped pan) while keeping the HUD unclipped and respecting `prefers-reduced-motion`.
- **FR-5 (Readable Bubble Chat Boxes in Crowded Zones)**:
  - When `showBubbles` is `true`, the **active speaker** of the current replay event (`activeSpeakerRoleId`) always renders its bubble chat box even when `zoneCounts[zone] >= 4` (such as in the `meeting-room`). When `showBubbles` is `false`, all overhead bubbles (including active speaker) are hidden while the Dialogue Preview Bar remains visible.
  - Active speaker bubbles support multi-line wrapped preview text (truncated cleanly at `110` chars) with elevated `z-index` and automatic flip below the avatar when near the top edge.

Non-functional requirements:

- **NFR-1 (Security & Sanitization)**: All text parsed from `task-summary/*.md` and `meeting-logs/*.md` (including `title`, `currentStep`, `stepLabel`, `summary`, `bubbleText`, `detailText`) must pass `sanitizeReadText`, artifact paths must pass `isValidOfficeArtifactPath`, `resolveOfficeSession` must sanitize `event.stepLabel`, and all UI rendering must use plain React text nodes (no `dangerouslySetInnerHTML`).
- **NFR-2 (Backwards Compatibility)**: `stepLabel` on `OfficeEvent` is optional; existing `.agent-workflows/office-sessions/*.json` files and `live` mode polling remain 100% compatible.
- **NFR-3 (Accessibility & Reduced Motion)**: Camera HUD, replay controls, and bubble overlays preserve keyboard navigation (`Escape`, `Tab` trap), `aria-live="polite"` announcement (throttled at `2x`/`5x`), explicit `aria-label` / `:focus-visible`, and `prefers-reduced-motion` support.

## Acceptance Criteria

1. Opening **Replay Office** on a completed or derived task with multiple workflow steps automatically starts playback from event `0` (`isPlaying = true`), stepping through each task stage sequentially.
2. During the `Sprint meeting` step, agents gather in `meeting-room` and speak turn-by-turn with visible, readable bubble chat boxes (not hidden by the `>= 4` crowd rule when `showBubbles` is on) and a speaker preview in the Dialogue Preview Bar.
3. The floorplan displays a camera-recording HUD (`REC` / `PAUSED` / `LIVE` badge + current step label) and docked Dialogue Preview Bar that update in sync with the scrubber and playback.
4. Manual Pause, `1x`/`2x`/`5x` speed, timeline scrubbing, `Replay` restart from the end, `Bubbles` toggle, `Camera Follow` toggle, and agent inspector selection all work without auto-play overriding user actions.
5. `live` mode polling, `cursorIndex === null`, and `events.length <= 1` static snapshots are unaffected (non-regression).
6. `bun run dashboard:lint`, `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, and `bun run lint` all pass.

## Open Questions

- None.
