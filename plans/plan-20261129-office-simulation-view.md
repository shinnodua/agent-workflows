# Implementation Plan: Live Office Simulation View

## Metadata

- Plan ID: `PLAN-20261129-office-simulation-view`
- PRD ID: `PRD-20261129-office-simulation-view`
- Type: `plan`
- PRD link: [`../prds/prd-20261129-office-simulation-view.md`](../prds/prd-20261129-office-simulation-view.md)
- Research sources:
  - `RESEARCH-20261129-office-simulation-view`: [Live Office Simulation View for Running Tasks](../research/research-20261129-office-simulation-view.md)
- Design sources:
  - `DESIGN-20261129-office-simulation-view`: [Live Office Simulation View](../designs/design-20261129-office-simulation-view.md)
- Status: `complete`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `[PRD-20261129-office-simulation-view, DESIGN-20261129-office-simulation-view, RESEARCH-20261129-office-simulation-view]`

## Goal

Implement the **Live Office Simulation View** in `dashboard/` and the **agent-driven CLI emitter** (`workflows office set` / `workflows office clear`) in `bin/`, allowing developers to open an interactive Soft-Neobrutalist 2D SVG office from any `TaskCard` (Live or Replay mode), inspect agent roles, zones, overhead bubbles, and blockers, scrub replay timelines, and safely clear replay logs.

## Scope

In scope:
- Root `bin/office-sessions.mjs` + `bin/workflows.js` (`workflows office set` & `workflows office clear`) with atomic lockfile + temp-file rename, `200`-event cap, credential redaction, control/bidi stripping, and unit tests in `bin/workflows.test.mjs`.
- `.gitignore` entry for `.agent-workflows/office-sessions/`.
- `dashboard/src/types.ts` shared contracts (`OfficeZone`, `AgentWorkState`, `OfficeAgentState`, `OfficeEvent`, `OfficeSession`, `OfficeSessionSummary`).
- `dashboard/src/features/task-status/utils/officeSession.ts` (artifact-derived fallback resolver from `task-summary` + `meeting-logs`, replay timeline builder, safe session sanitizer, and tests in `dashboard/src/features/task-status/utils/test/officeSession.test.ts`).
- `dashboard/vite.config.ts` endpoints: `GET`/`DELETE /__office-session.json` (with `ETag`/`304`, `Origin`/`Sec-Fetch-Site` checks on `DELETE`, `405`, symlink/realpath boundary checks, `O_NOFOLLOW`) + `officeSessionSummaries` in `/__workspace-artifacts.json`.
- `dashboard/src/features/task-status/components/OfficeSimulationModal/` (Soft-Neobrutalist 2D SVG floorplan with 4 zones, 7 role avatars with deterministic per-zone slots & percentage-aligned `<button>` overlays, overhead bubbles, Wall Kanban TV, clickable Developer Doorbell, Agent Detail Drawer, Live Activity Ticker, Replay Scrubber + `Jump to Live`, Clear Replay with scope confirmation, `prefers-reduced-motion`, focus trap, and coordinated `Escape` with `MarkdownDialog`).
- `TaskOverview.tsx` entry point (`Live Office` / `Replay Office` button on every `TaskCard`) and `TaskStatusDashboard.tsx` integration.

Out of scope:
- Submodule product code (all changes live in root `bin/` and `dashboard/`).
- 3D/WebGL or multi-task company floor view.

## Architecture & Sequencing

### Stage 1: CLI State Emitter & Shared Storage (`bin/`)
1. Create `bin/office-sessions.mjs`:
   - Normalize `featureId` to lowercase and validate against `/^(?:prd|pending-research|research)-\d{8}-[a-z0-9-]+$/` (`<= 128` chars).
   - Validate roles (`coordinator`, `project-manager`, `tech-lead`, `ui-ux-designer`, `backend-developer`, `frontend-developer`, `security`), states (`working`, `thinking`, `meeting`, `reviewing`, `waiting-developer`, `rate-limited`, `token-exhausted`, `completed`, `idle`), and zones (`desk`, `meeting-room`, `lounge`, `review-bay`, inferred from state if omitted).
   - Strip ANSI/control/bidi chars, redact credential patterns (`sk-`, `ghp_`, `xoxb-`, `Bearer `, `user:pass@`, etc.) to `[REDACTED]` and set `redacted: true` when triggered, allowlist `activeArtifactPath` (workspace-relative `.md` without `..`), enforce field bounds (`bubbleText <= 80`, `detailText <= 500`, `summary <= 200`), and cap `events` at `200`.
   - Use advisory lockfile (`openSync(..., 'wx')` with short retry + stale TTL) and atomic temp-file + `renameSync` inside `.agent-workflows/office-sessions/`.
   - Support `workflows office set` and `workflows office clear`.
2. Wire `office` subcommand in `bin/workflows.js` and add `.agent-workflows/office-sessions/` to `.gitignore`.
3. Add unit tests in `bin/workflows.test.mjs` covering `set`, `clear`, concurrency/atomicity, redaction, bidi stripping, event cap, and invalid `featureId` rejection.

### Stage 2: Dashboard Types, State Resolver & Vite Middleware (`dashboard/`)
1. Add `OfficeZone`, `AgentWorkState`, `OfficeAgentState`, `OfficeEvent`, `OfficeSession`, `OfficeSessionSummary` to `dashboard/src/types.ts`.
2. Create `dashboard/src/features/task-status/utils/officeSession.ts`:
   - `deriveOfficeSession(taskGroup, taskSummary, evidenceArtifacts, agentModels)`: deterministically maps `TaskGroup` + `task-summary` status/steps/reviews/tokens + `meeting-logs` into `OfficeSession` (`mode: "derived"`).
   - `resolveOfficeSession(...)`: merges live session file + `task-summary` overlay (`live` when fresh `<= 10m` or `waiting-developer` on active task; `replay` when stale/completed with events; `derived` fallback).
   - `buildOfficeSessionSummary(...)` and `truncateBubbleText(text, 36)`.
   - `applyReplayCursor(session, eventIndex)`: reconstructs agent positions/states up to `eventIndex` for Replay/Scrubber playback.
3. Update `dashboard/vite.config.ts`:
   - Add `GET` & `DELETE /__office-session.json` with `new URL` parsing, `405` on other methods, `Origin`/`Sec-Fetch-Site` same-origin validation on `DELETE`, directory `lstatSync`/`realpathSync` boundary checks, `O_NOFOLLOW`, `ETag`/`304`, and idempotent `DELETE`.
   - Expose `officeSessionSummaries` in `/__workspace-artifacts.json` without adding `.agent-workflows/office-sessions/` to Vite HMR `full-reload` watchers.
4. Add unit tests in `dashboard/src/features/task-status/utils/test/officeSession.test.ts`.

### Stage 3: Dashboard UI Components & Integration (`dashboard/`)
1. Update `MarkdownDialog.tsx` to handle `Escape` only when it is the topmost dialog (`stopImmediatePropagation` or `isTopmost` prop/check) so closing `MarkdownDialog` from inside `OfficeSimulationModal` does not close both dialogs.
2. Create `dashboard/src/features/task-status/components/OfficeSimulationModal/`:
   - `officeLayout.ts`: 7-slot coordinate tables for `desk`, `meeting-room`, `review-bay`, `lounge` in `960x560` SVG space, role metadata (short label, accent color), and percentage conversion helpers.
   - `OfficeSimulationModal.tsx` + `OfficeSimulationModal.module.css`:
     - Top Command Bar (mode pill, zone/state filter pills dimming non-matching agents, bubble toggle, `Clear Replay` with inline scope confirmation).
     - `aspect-ratio: 960 / 560` responsive SVG floorplan + percentage-aligned `<button>` avatar overlays, overhead speech bubbles (`<= 36 chars`, crowded-zone prioritization), Wall Kanban TV, clickable Developer Doorbell, micro-animations (`prefers-reduced-motion` compliant).
     - Right Sidebar: Agent Detail Drawer (with `redacted` badge + artifact links opening `MarkdownDialog`) + Live Activity Ticker.
     - Bottom Replay Scrubber (`1x / 2x / 5x`, Play/Pause, `"Paused at Event #N — Jump to Live"`).
     - Live polling (1.5s) gated on `isOpen && mode !== "replay" && isTabVisible` with `AbortController` and `ETag`.
3. Add `Live Office` / `Replay Office` entry point to `TaskOverview.tsx` (`TaskCardHeader`) and wire state in `TaskStatusDashboard.tsx`.

## Validation Plan

- `node --test bin/workflows.test.mjs`
- `bun run dashboard:typecheck`
- `bun run dashboard:test`
- `bun run dashboard:lint`
- `bun run dashboard:build`
- `bun run lint`
- Tech Lead & Security repository code review gate before completion handoff.

## Approval

- Approved by: `auto-mode (developer-enabled)`
- Approved on: `2026-11-29`
- Approval command: `$auto-mode on`
