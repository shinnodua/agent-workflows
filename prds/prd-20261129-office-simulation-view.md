# Product Requirements Document: Live Office Simulation View

## Metadata

- PRD ID: `PRD-20261129-office-simulation-view`
- Title: `Live Office Simulation View for Dashboard Tasks`
- Type: `prd`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `project-manager`
- Related artifact IDs: `[RESEARCH-20261129-office-simulation-view, RESEARCH-20261127-task-summary]`
- Source request: `/create-prd RESEARCH-20261129-office-simulation-view`
- Research sources:
  - `RESEARCH-20261129-office-simulation-view`: [Live Office Simulation View for Running Tasks](../research/research-20261129-office-simulation-view.md) - Defines spatial zones, agent-driven telemetry + fallback, soft-neobrutalist SVG direction, replay + clear-replay requirements, and lively micro-behaviors.

## Problem

Developers running multi-agent workflows (`research`, `create-prd`, `create-design`, `sprint-meeting`, `create-plan`, `implementation`, `code-review`, `security-review`) currently have to read static Markdown files (`task-summary/*.md`, `meeting-logs/*.md`) or terminal logs to understand what agents are doing. When a task pauses—waiting for developer input, hitting an API rate limit, or running out of tokens—that bottleneck is not immediately visible or engagingly surfaced in the dashboard.

## Research Context

- Research brief: `RESEARCH-20261129-office-simulation-view`
- Key findings used:
  - `dashboard/` already aggregates artifacts, `task-summary/*.md`, and `meeting-logs/*.md`, and uses a soft-neobrutalist design system (`dashboard/.agents/skills/design-system-guideline/SKILL.md`).
  - `dashboard/` currently fetches `/__workspace-artifacts.json` only once on mount and has no live session stream or agent-level telemetry.
  - Developer confirmed: (1) agent-driven CLI state emitter (`workflows office ...`) with artifact fallback, (2) entry point on **every** task (`Live` for active/blocked, `Replay` for completed) with ability to **delete/clear replay data**, and (3) **Soft-Neobrutalist 2D SVG** visual style.
- Source gaps:
  - None for product scope; exact runtime rate-limit `retryAfterSec` availability varies by CLI/runtime and should degrade gracefully to a generic cooldown state when unknown.

## Goals

- Provide a one-click entry point on every `TaskCard` in `TaskOverview` to open an interactive **2D Soft-Neobrutalist Office Simulation** scoped to that task.
- Visually represent all 6 workspace roles (`project-manager`, `tech-lead`, `ui-ux-designer`, `backend-developer`, `frontend-developer`, `security`) plus `coordinator` moving between 4 office zones (**Workstations**, **Meeting Room**, **Break Lounge / Pantry**, **Review Bay**).
- Make work sessions lively and informative through overhead progress bubbles, click-to-inspect agent detail drawers, micro-animations (typing, handoff walks, developer-wait doorbell, rate-limit/token cooldown cues, wall Kanban TV, completion celebration), and a live activity ticker.
- Support **Replay Mode** (`1x / 2x / 5x` timeline scrubber) for tasks with recorded events or `task-summary` history, plus a **Clear / Delete Replay** action that removes simulation replay data without affecting PRDs, Plans, or Task Summaries.

## Non-Goals

- Full 3D/WebGL game engine or pixel-art sprite-sheet engine.
- Multi-task "entire company building" view in v1 (scoped to one selected task per office view).
- Editing code, approving PRs, or chatting directly with agents inside the office canvas (inspection and links to existing artifacts only).
- Displaying unredacted secrets, credentials, or raw runtime transcripts in speech bubbles or session files.

## Users And Use Cases

- **User**: Developer / Tech Lead monitoring an active workflow in `dashboard/`.
  - **Use case 1 (Live Monitoring)**: Opens `"Live Office"` from a running `TaskCard` to see which roles are coding at their desks, meeting in the conference room, or reviewing at the review bay.
  - **Use case 2 (Bottleneck Diagnosis)**: Sees agents move to the Break Lounge with a pulsing `"Waiting for you"` doorbell or `"Rate limit: 42s"` / `"Token limit"` coffee-break indicator, and clicks an agent to see the exact blocker and next action.
  - **Use case 3 (Session Replay & Cleanup)**: Opens `"Replay Office"` on a completed task to scrub through how the team collaborated (`1x / 2x / 5x`), and clicks `"Clear Replay"` when they want to remove stored replay logs for that task.

## Requirements

Functional requirements:

- **FR-1 (TaskCard Entry Point)**: Every `TaskCard` in `TaskOverview` displays an Office Simulation button:
  - Active/blocked tasks (`in-progress`, `blocked`, or tasks with a fresh live session) show a live indicator (pulsing dot) and `"Live Office"`.
  - Other/completed tasks show `"Replay Office"` (or `"Open Office"`).
- **FR-2 (Office Floorplan & Zones)**: Render a Soft-Neobrutalist 2D SVG office with 4 distinct labeled zones:
  1. **Workstations (Desks)**: Individual assigned desks for `Coordinator`, `PM`, `Tech Lead`, `UI/UX Designer`, `Backend Dev`, `Frontend Dev`, and `Security`.
  2. **Meeting Room**: Shared conference table + dynamic whiteboard showing meeting topic (e.g., `Sprint Meeting`, `PRD Grilling`) and open-question count.
  3. **Break Lounge / Pantry ("Nghỉ trưa / Thư giãn")**: Coffee counter, snack/lunch table, beanbag/walk area where agents go when paused.
  4. **Review Bay**: Dedicated area/posture for code review and security audit checks.
- **FR-3 (Zone Transitions & Pause Semantics)**:
  - Normal step work -> Agent sits at assigned **Desk** (or **Review Bay** / pair-review posture during `code-review` / `security-review`).
  - Meetings (`sprint-meeting`, `griling-prd`, `griling-plan`) -> Participating agents move into **Meeting Room**.
  - Pauses (`waiting-developer`, `rate-limited`, `token-exhausted`) -> Affected/waiting agents move to **Break Lounge** (eating, grabbing coffee, walking, chatting). When the task resumes, agents walk back to their **Desks** and continue.
  - Completion (`Completed`) -> Brief celebration state (confetti/cheers badge) before settling to idle.
- **FR-4 (Overhead Progress Bubbles & Lively Cues)**:
  - Active agents display a compact overhead speech/progress pill (truncated cleanly at `<= 36 chars` rendered, `<= 80 chars` stored) summarizing what they are doing (e.g., `"Drafting PRD..."`, `"Rate limit: 42s"`, `"Waiting for you"`).
  - Include a toggle to show/hide speech bubbles.
  - Include a **Wall Kanban TV** in the office showing feature ID, current step, task status, and cumulative token count (when available from `task-summary`).
  - Include a pulsing clickable **Developer Doorbell** indicator when any agent is in `waiting-developer` state (clicking focuses that agent in the Detail Drawer).
  - Include a **Live Activity Ticker** listing recent transitions/events; clicking an item highlights/focuses the corresponding agent.
- **FR-5 (Click-to-Inspect Agent Drawer)**:
  - Clicking (or activating via keyboard) any agent opens an accessible detail drawer displaying: role name, model, current zone & status, current workflow step, full un-truncated status/blocker summary (`<= 500 chars`), elapsed/cooldown timer if applicable, token usage for that role/step (if available), `"Sensitive pattern redacted"` indicator when redaction occurred, and clickable links to active artifacts (`PRD`, `Plan`, `Design`, `Task Summary`, `Meeting Log`).
- **FR-6 (Agent-Driven CLI Emitter + Artifact Fallback)**:
  - Provide a `workflows office` CLI command in `bin/` using atomic temp-file + `rename` writes with an advisory lockfile and a `200`-event ring buffer so concurrent sub-agents can emit live state updates (`working`, `thinking`, `meeting`, `reviewing`, `waiting-developer`, `rate-limited`, `token-exhausted`, `idle`, `completed`) safely.
  - Dashboard server (`dashboard/vite.config.ts`) resolves mode deterministically: `live` (session file exists, `updatedAt <= 10m` or `waiting-developer`, and task active), `replay` (session file exists and stale/completed with events), or `derived` (no session file or corrupted JSON, falling back to `task-summary/<feature-id>.md` + `meeting-logs/`).
- **FR-7 (Replay Mode & Clear Replay)**:
  - When viewing a task with recorded events (or synthesized `task-summary` timeline), users can play/pause, scrub the timeline at `1x`, `2x`, or `5x` speed, and use `"Jump to Live"` if scrubbing during a `LIVE` session.
  - Provide a **"Clear Replay"** action (enabled only when `hasSessionFile === true` and `mode !== "live"`, with explicit scope confirmation `"Delete replay log only? (PRD, Plan & Task Summary kept)"`) and CLI `workflows office clear <feature-id>` that deletes `.agent-workflows/office-sessions/<feature-id>.json` without modifying `prds/`, `plans/`, `designs/`, `research/`, or `task-summary/`.

Non-functional requirements:

- **NFR-1 (Design System Compliance)**: All UI buttons, cards, and inputs MUST use `dashboard/src/shared/design-system.tsx` (`Button`, `Card`, `Input`) and `design-system.css` tokens (`StatusBadge` pattern for pills); SVG floorplan uses the same color/border/shadow palette.
- **NFR-2 (Accessibility & Reduced Motion)**: Every agent avatar is keyboard-focusable (`button` overlay aligned via percentage coordinates with `aria-label`), modal implements Tab focus trap, stacked `Escape` handling only closes the topmost dialog (`MarkdownDialog` vs `OfficeSimulationModal`), `aria-live="polite"` announces blocker transitions, and `prefers-reduced-motion` disables walking/bobbing/confetti animations.
- **NFR-3 (Security & Privacy)**: Automatically redact credential/token patterns (`[REDACTED]`) and strip ANSI/control/bidi characters in `workflows office set` and `GET /__office-session.json`; `.gitignore` `.agent-workflows/office-sessions/`; allowlist `activeArtifactPath` to workspace-relative `.md` paths; enforce `GET`/`DELETE` (`405` otherwise), `Origin`/`Sec-Fetch-Site` validation on `DELETE`, lowercase `featureId` normalization against `/^(?:prd|pending-research|research)-\d{8}-[a-z0-9-]+$/`, parent-dir `lstatSync`/`realpathSync` boundary checks, and `O_NOFOLLOW`.
- **NFR-4 (Performance)**: Live updates poll at 1–2s with `ETag` (`304 Not Modified`) and `AbortController`, pausing automatically when `mode === "replay"` or `document.visibilityState === "hidden"`; animations use CSS transitions rather than JS frame loops.

## User Flows

1. **Open Live Office**: Developer opens `dashboard/` -> locates an `in-progress` or `blocked` `TaskCard` -> clicks `"Live Office"` -> Office Simulation opens showing agents at their current zones with overhead bubbles and Wall Kanban TV.
2. **Inspect Blocked / Rate-Limited Agent**: Task hits a rate limit or awaits developer input -> agents walk to Break Lounge -> Developer clicks the pulsing agent or `"Waiting for you"` doorbell -> Agent Detail Drawer opens with the exact question/cooldown and links to the relevant artifact.
3. **Replay & Clear Replay**: Developer opens `"Replay Office"` on a completed task -> scrubs timeline at `2x` speed to watch the workflow unfold -> clicks `"Clear Replay"` -> confirms deletion -> replay event file is removed and view falls back to static `task-summary` snapshot (or empty replay state).

## Affected Platforms

- `dashboard/` (Workspace-local task-status dashboard UI, state resolver, and Vite dev/preview middleware endpoints)
- `bin/` (Workspace CLI `workflows office` subcommands for emitting live state, recording replay events, and clearing replay data)

## Data, API, And Package Contracts

- **Shared types (`dashboard/src/types.ts`)**:
  - `OfficeZone`: `"desk" | "meeting-room" | "lounge" | "review-bay"`
  - `AgentWorkState`: `"working" | "thinking" | "meeting" | "reviewing" | "waiting-developer" | "rate-limited" | "token-exhausted" | "completed" | "idle"`
  - `OfficeAgentState`: `{ roleId, label, model?, zone, state, bubbleText?, detailText?, redacted?, currentStep?, activeArtifactPath?, tokenUsage?, retryAfterSec?, updatedAt }`
  - `OfficeEvent`: `{ id, timestamp, roleId, fromZone?, toZone, state, summary }`
  - `OfficeSession`: `{ featureId, title, taskStatus, currentStep?, mode: "live" | "replay" | "derived", hasSessionFile: boolean, totalTokens?, meetingTopic?, openQuestionsCount?, agents: OfficeAgentState[], events: OfficeEvent[], updatedAt }`
  - `OfficeSessionSummary`: `{ mode: "live" | "replay" | "derived", waitingDeveloper: boolean, rateLimited: boolean, updatedAt: string }` (exposed in `/__workspace-artifacts.json` as `officeSessionSummaries`)
- **API / Endpoints (`dashboard/vite.config.ts`)**:
  - `GET /__office-session.json?featureId=<id>`: Returns `200` with resolved `OfficeSession` (supports `ETag`/`304`), `400` on invalid/missing `featureId`, `405` on unsupported methods.
  - `DELETE /__office-session.json?featureId=<id>`: Validates `Origin`/`Sec-Fetch-Site` same-origin, deletes `.agent-workflows/office-sessions/<featureId>.json` idempotently (`200 { cleared: true, existed: boolean }`), `403` on cross-origin, `400` on invalid `featureId`.
- **CLI (`bin/workflows.js`)**:
  - `workflows office set <feature-id> --role <role> --state <state> [--zone <zone>] [--bubble "..."] [--detail "..."] [--step "..."] [--model "..."] [--artifact <path>] [--tokens <n>] [--retry-after <sec>]`
  - `workflows office clear <feature-id>`
- **Compatibility requirements**: Existing `/__workspace-artifacts.json` and `task-summary/*.md` formats remain 100% backwards compatible.

## UX Notes

- **Empty / No-Live-Data State**: If no live session file exists, display a subtle `"Derived from Task Summary"` badge so the user knows the office state is reconstructed from Markdown artifacts.
- **Error / Malformed State**: Corrupted session JSON must never crash the dashboard; log a warning and fall back to artifact-derived state.
- **Responsive Layout**: On desktop, show the SVG floorplan alongside a collapsible Activity Ticker / Agent Drawer; on narrow viewports, stack the floorplan above the ticker/drawer with horizontal scroll or clean scaling (`viewBox`).

## Acceptance Criteria

- [ ] Every `TaskCard` in `TaskOverview` has an Office Simulation entry point (`"Live Office"` for active/blocked tasks, `"Replay Office"` for other tasks).
- [ ] The Office Simulation renders all 4 zones (Workstations, Meeting Room, Break Lounge, Review Bay) and 7 role avatars in Soft-Neobrutalist SVG style using `dashboard/src/shared/design-system.tsx` primitives.
- [ ] Agents move to Desks when working, Meeting Room during meetings, Review Bay during reviews, and Break Lounge during `waiting-developer`, `rate-limited`, or `token-exhausted` pauses, returning to Desks when resumed.
- [ ] Active agents show truncated overhead progress bubbles (toggleable), and clicking any agent opens an accessible detail drawer with role, model, status, step, blocker/cooldown info, and artifact links.
- [ ] Wall Kanban TV, Developer Doorbell (on `waiting-developer`), and Live Activity Ticker render accurately from session state.
- [ ] Replay Mode supports play/pause, `1x / 2x / 5x` speed, and timeline scrubbing; `"Clear Replay"` deletes the stored session/replay file for that task after confirmation without touching PRDs, Plans, or Task Summaries.
- [ ] `workflows office set` and `workflows office clear` in `bin/` work with strict feature-ID validation and sanitization.
- [ ] `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`, and CLI tests (`node --test bin/workflows.test.mjs`) pass.

## Risks And Tradeoffs

- **Agent adoption of CLI emitter**: If an agent/skill does not call `workflows office set`, live micro-states won't update in real time. *Mitigation*: Pair the CLI emitter with automatic fallback derivation from `task-summary/*.md` and `meeting-logs/*.md`.
- **Visual clutter**: Too many moving bubbles or animations can distract from reading status. *Mitigation*: Keep bubbles short (<= 40 chars), provide a bubble toggle, and strictly honor `prefers-reduced-motion`.
- **Local file security**: Allowing `DELETE /__office-session.json` requires strict path validation. *Mitigation*: Allowlist `featureId` against `/^(?:prd|pending-research)-\d{8}-[a-z0-9-]+$/`, resolve inside `.agent-workflows/office-sessions/` with `O_NOFOLLOW`/`realpathSync`, and never accept arbitrary paths.

## Open Questions

- None (resolved in research review; container presentation—full-screen overlay vs. dedicated view—to be finalized in `create-design`).

## Design Artifacts

- `DESIGN-20261129-office-simulation-view`: [Live Office Simulation View](../designs/design-20261129-office-simulation-view.md) - `approved`; source: `designs/`; Soft-Neobrutalist 2D SVG floorplan, 4 zones, agent avatars, overhead bubbles, detail drawer, and replay/clear-replay UX.

## Approval

- Approved by: `auto-mode (developer-enabled)`
- Approved on: `2026-11-29`
- Approval command: `$auto-mode on`
