# Research: Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat

## Metadata

- Research ID: `RESEARCH-20261129-office-replay-camera-simulation`
- Title: `Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat`
- Type: `research`
- Status: `reviewed`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `[RESEARCH-20261129-office-simulation-view, PRD-20261129-office-simulation-view]`
- Source request: `tôi muốn cải thiện phần Replay Office, tôi muốn nó tự động chạy mô phỏng theo qua các step của task, giống như camera ghi lại cảnh trong văn phong đang làm việc, hiển thị giao tiếp của các thành viên khi meeting, preview qua các bubble chat box`
- Researcher role: `Project Manager + Tech Lead`

## Executive Summary

The existing Office Simulation View (`PRD-20261129-office-simulation-view`) renders a 2D Soft-Neobrutalist floorplan with 4 zones and a replay scrubber, but opening **Replay Office** currently shows a static final snapshot (`isPlaying = false`, `cursorIndex = null`) and, for tasks without a live `.agent-workflows/office-sessions/<featureId>.json` log, `deriveOfficeSession` only emits 7 simultaneous `"Task completed"` events. Additionally, `OfficeAgentOverlay` suppresses all bubbles whenever `zoneCounts[zone] >= 4`, which hides all communication in the Meeting Room.

We recommend enhancing the derived timeline synthesizer, replay playback engine, and floorplan HUD so Replay Office automatically plays through the task's actual workflow steps like an office camera recording, spotlights the active zone/speaker, and displays turn-by-turn meeting dialogue in readable bubble chat boxes.

## Short Version

- **Recommendation**: Synthesize chronological step-by-step `OfficeEvent` sequences (including turn-by-turn Sprint Meeting dialogue parsed from `task-summary/` and `meeting-logs/`) in `deriveOfficeSession`, auto-start replay playback in `OfficeSimulationModal` when in replay/derived timeline mode, add a lightweight camera-recording HUD (REC indicator, current step pill, subtle active-zone spotlight/camera focus), and upgrade `OfficeAgentOverlay` so active speakers in crowded zones (especially `meeting-room`) always show readable bubble chat boxes.
- **Main affected areas**: `dashboard/src/types.ts`, `dashboard/src/features/task-status/utils/officeSessionDerive.ts`, `dashboard/src/features/task-status/utils/officeSession.ts`, `dashboard/src/features/task-status/components/OfficeSimulationModal/*`, and `dashboard/src/features/task-status/utils/test/officeSession.test.ts`.
- **Main caveat**: Workspace-relative artifact paths and all parsed markdown text must continue passing `sanitizeReadText` and `isValidOfficeArtifactPath` so no secrets or unsafe links leak into the UI.

## Research Questions

- How does Replay Office currently derive events for completed or artifact-backed tasks?
- Why are meeting communications invisible in the Meeting Room today?
- How can we represent step-by-step progression and meeting dialogue without breaking live-session telemetry (`bin/office-sessions.mjs`)?

## Context

Developers use the Dashboard's **Replay Office** button on completed or in-progress tasks to understand how the multi-agent team collaborated on a feature. Currently, opening Replay Office feels static rather than observational: nothing moves automatically, completed tasks collapse into a single "Task completed" frame, and Sprint Meetings show 6–7 silent avatars because the crowding rule hides all bubbles.

## Current Workspace Findings

- Root workspace (`dashboard/`):
  - [OfficeSimulationModal.tsx](../dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeSimulationModal.tsx) and [useOfficeSessionPolling.ts](../dashboard/src/features/task-status/components/OfficeSimulationModal/useOfficeSessionPolling.ts): `cursorIndex` initializes to `null` and `isPlaying` initializes to `false`. Playback only starts if the user manually clicks `Replay`.
  - [officeSessionDerive.ts](../dashboard/src/features/task-status/utils/officeSessionDerive.ts): `deriveOfficeSession` inspects only `taskStatus` and `currentStep`. For `completed` tasks, it sets all 7 roles to `desk` / `completed` with `"Task completed"`, producing 7 simultaneous events with no step progression or meeting scene.
  - [officeSession.ts](../dashboard/src/features/task-status/utils/officeSession.ts): `applyReplayCursor` replays events sequentially, updating `zone`, `state`, and `bubbleText`, but does not track which agent is the active speaker (`activeSpeakerRoleId`) or which workflow step (`stepLabel`) the event belongs to.
  - [OfficeAgentOverlay.tsx](../dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeAgentOverlay.tsx) and [OfficeFloorplan.module.css](../dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeFloorplan.module.css): `crowded = (zoneCounts[agent.zone] ?? 0) >= 4` hides bubbles for all non-selected, non-urgent agents in the Meeting Room, and `.bubble` uses `white-space: nowrap; max-width: 185px`, cutting off meaningful meeting messages.
  - `task-summary/*.md` and `meeting-logs/*.md`: Already parsed and available in `task.summary` and `evidenceArtifacts`! `task-summary` has a `## Workflow steps` table with `Step`, `Status`, `Outcome and decisions`, and `Evidence`; `meeting-logs` has `## Design Review` and `## Security Review` tables with each role's actual contribution.

## External Findings

- None required (local dashboard UI and TypeScript/React state).

## Reference URLs

- None.

## Product Implications

- Users and use cases: Developers reviewing completed or active tasks via Replay Office want to watch the task unfold automatically like a recorded office camera, seeing agents move between desks, meeting room, and review bay, and reading meeting discussions in bubble chat boxes.
- Goals this may support:
  1. Auto-play simulation on opening Replay Office (with Pause, Speed `1x`/`2x`/`5x`, and scrubber).
  2. Step-by-step progression through the task's actual workflow stages (Research, PRD, Design, Sprint Meeting, Planning, Implementation, Review, Validation, Completed).
  3. Turn-by-turn Sprint Meeting communication visible via bubble chat boxes in the Meeting Room.
  4. Office camera-recording presentation (REC badge, current step banner, active speaker spotlight/bubble preview, subtle camera focus).
- Non-goals or scope boundaries:
  - No audio/WebM video export, no 3D/WebGL, no changes to `bin/office-sessions.mjs` CLI behavior or security boundaries.
  - Live mode (`mode === "live"`) continues polling and showing live state unless the user clicks Replay/scrubs.
- UX and workflow notes:
  - Preserve Soft-Neobrutalist visual language, keyboard accessibility (`Escape`, `Tab` trap, reduced-motion respect), and mobile scrollability.

## Technical Implications

- Affected repositories: `agent-workflows` (root `dashboard/` only).
- Shared contracts or data models:
  - Extend `OfficeEvent` in `dashboard/src/types.ts` with optional `stepLabel?: string` and `isSpeaking?: boolean` (backwards-compatible with existing `.agent-workflows/office-sessions/*.json` files).
  - Extend `applyReplayCursor` (or add a small helper) to expose the active event's `roleId` (active speaker/actor), `stepLabel`, and `toZone` so the camera HUD and overlay can spotlight the speaker.
- Web/client considerations:
  - `deriveOfficeSession` parses `taskSummary.content` (`## Workflow steps`) and matching `evidenceArtifacts` (`meeting-logs/*`) to generate a rich chronological `OfficeEvent[]` timeline when no live session file overrides it.
  - `useOfficeSessionPolling` auto-starts replay (`cursorIndex = 0`, `isPlaying = true`) once when entering Replay/Derived mode with `events.length > 1` (and does not override manual user pause/scrub).
  - `OfficeAgentOverlay` keeps the active event's speaker bubble visible even in crowded zones (`meeting-room`), with a wrapped preview bubble style (`max-width: 220px`, `white-space: normal`, tail pointer) and subtle speaker ring.
  - `OfficeFloorplanSvg` / stage wrapper adds a non-intrusive camera HUD (`REC` badge + current step label + camera zone focus indicator) and optional camera follow/zoom toggle.
- Security, privacy, or compliance notes:
  - All parsed text from `task-summary` and `meeting-logs` must pass `sanitizeReadText` before entering `OfficeEvent.summary` or `bubbleText`.
- Performance, reliability, or scalability notes:
  - Cap synthesized events well within 200 events and keep `deriveOfficeSession` pure and memoized.

## Options

- Option: `Enhance derived timeline + camera HUD + active-speaker bubble in existing OfficeSimulationModal`
  - Summary: Keep the existing `OfficeSession` / `OfficeEvent` architecture, enrich `deriveOfficeSession` with step-by-step & meeting-log parsing, auto-play on replay open, and upgrade `OfficeAgentOverlay` + camera HUD.
  - Pros: Zero backend/CLI breaking changes, works immediately for every existing task in the dashboard, fast to test with Vitest.
  - Cons: Derived timestamps are synthetic when no live session file exists (mitigated by clearly labeling step progression).
  - When to choose: Always — fits the exact architecture of `dashboard/` and preserves live telemetry compatibility.

## Recommendation

Proceed with enhancing `deriveOfficeSession`, `applyReplayCursor`, `useOfficeSessionPolling`, and `OfficeSimulationModal` (`OfficeAgentOverlay` + Camera HUD + Meeting Bubble Chat preview).

## Risks And Mitigations

- Risk: Auto-playing immediately when `fetchSession` updates could reset user's manual pause or scrub position.
  - Impact: Annoying UX if polling/initial fetch restarts playback.
  - Mitigation: Track `hasAutoStartedRef` per modal mount/featureKey so auto-play triggers at most once when initial replay/derived timeline loads.
- Risk: Crowded Meeting Room bubbles overlapping each other.
  - Impact: Unreadable text in `meeting-room`.
  - Mitigation: Only show the full multi-line bubble for the **current active speaker** (plus any urgent/selected agent) in crowded zones, with `z-index` elevation.

## Highest-Risk Unknowns Or Clarifications Needed

- None.

## Validation Ideas

- Unit tests in `officeSession.test.ts` verifying step-by-step event synthesis from `task-summary` and `meeting-logs`, meeting dialogue turns, and `applyReplayCursor` active-speaker state.
- `bun run dashboard:lint`, `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`.

## Open Questions

- None.

## Follow-Up Inputs For PRD Or Plan

- Suggested PRD scope: Auto-play step-by-step replay, camera recording HUD & spotlight, turn-by-turn meeting dialogue synthesis, and readable bubble chat box preview.
- Suggested affected platforms: `dashboard/` (`agent-workflows` root).
- Suggested acceptance criteria: Auto-play starts on Replay Office open; steps progress chronologically; Sprint Meeting shows turn-by-turn role communication in Meeting Room bubble chat boxes; camera HUD shows REC status and current step; all dashboard checks pass.
- Suggested sequencing: Types & pure derivation/cursor utils -> Polling auto-play hook -> Overlay bubble & Camera HUD UI -> Tests & validation.
- Dependencies or decisions needed first: None.
