# Live Office Simulation View for Running Tasks

## Metadata

- Research ID: `RESEARCH-20261129-office-simulation-view`
- Title: `Live Office Simulation View for Running Tasks`
- Type: `research`
- Status: `reviewed`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `[RESEARCH-20261127-task-summary]`
- Source request: `/research tôi muốn trên trang dashboard, ở task đang rung, có một entry point mở vào giao diện mô phỏng phiên làm việc trong một văn phòng công ty...`
- Researcher role: `Project Manager + Tech Lead`

## Executive Summary

Adding an **Office Simulation View** accessible from any running/active task card in `dashboard/` turns opaque multi-agent workflow execution into an intuitive, observable, and engaging spatial experience. Each workspace role (`project-manager`, `tech-lead`, `ui-ux-designer`, `backend-developer`, `frontend-developer`, `security`, plus `coordinator`) maps to an employee avatar moving between functional zones—**Desks**, **Meeting Room**, **Break / Pantry / Lounge**, and **Review / Security Gate**—based on live task state.

Current workspace inspection shows that `dashboard/` already aggregates PRDs, plans, designs, research, `task-summary/<feature-id>.md`, and `meeting-logs/`, and runs a local Vite dev/preview middleware (`/__workspace-artifacts.json`). However, it currently fetches artifacts only once on mount and has **no real-time agent-state stream** or **runtime pause/rate-limit telemetry** (such as waiting for developer input, token exhaustion, or rate-limit backoff).

To deliver both immediate value and real-time fidelity, we recommend:
1. **UI/Rendering**: Build a **Soft-Neobrutalist 2D Interactive Office Floorplan (SVG + React + CSS)** aligned with `dashboard/.agents/skills/design-system-guideline/SKILL.md`, avoiding heavy game-engine dependencies while supporting crisp animations, speech bubbles, and keyboard/screen-reader accessibility.
2. **State Architecture**: Use a **dual-source state model**:
   - **Live telemetry source** (new lightweight local JSON state per active feature, e.g. `.agent-workflows/live-sessions/<feature-id>.json` streamed via SSE or short-interval polling from Vite middleware) for real-time agent states, rate-limit/token pauses, and speech-bubble progress.
   - **Artifact-derived fallback / replay** from `task-summary/<feature-id>.md` and `meeting-logs/` so tasks without live runtime hooks (or historical tasks) still render meaningful office activity and timeline playback.

## Short Version

- **Recommendation**: Add an `"Open Office"` entry point on active/running `TaskCard`s in `TaskOverview` that opens a full-bleed or modal/sub-view **2D Soft-Neobrutalist Office Simulation** (`SVG + React`), driven by a live session state file + SSE/polling endpoint with graceful fallback to `task-summary/` data.
- **Main affected areas**: `dashboard/` (new Office Simulation view, agent detail drawer, Vite live-state endpoint), plus optional CLI/hook integration in `bin/` (`workflows` runtime state emitter) for real-time status, rate-limit, and waiting-for-developer events.
- **Key caveat**: The current workspace does not yet emit live per-agent heartbeat, rate-limit, or waiting-for-developer events to disk; without a lightweight state emitter (or runtime adapter), the office view can only infer coarse workflow stages from `task-summary/` and `meeting-logs/`.

## Research Questions

1. Where should the entry point live in the current `dashboard/` UI, and how do we identify a "running" task?
2. How do workspace roles, workflow steps, meetings, and pause/rate-limit states map to office zones and agent behaviors?
3. What data sources exist today in `agent-workflows`, and what new live state contract is needed?
4. Which rendering approach best fits `dashboard/`'s design system, bundle size, and accessibility rules?
5. What creative mechanics make the office simulation feel genuinely alive without distracting from operational clarity?

## Context

Multi-agent workflows (`research` -> `create-prd` -> `create-design` -> `sprint-meeting` -> `create-plan` -> `implementation` -> `code-review` + `security-review`) often run for minutes or longer across multiple roles and repositories. Today, developers inspect progress by reading static Markdown files (`task-summary/*.md`, `meeting-logs/*.md`) in `dashboard/`. When a workflow pauses—because it is waiting for a developer answer (`/griling-prd`, `/approve-plan`), hitting a rate limit, or running out of tokens—that state is buried in terminal logs rather than surfaced visually.

An office simulation translates these abstract states into immediate visual storytelling:
- Who is working right now?
- Are agents collaborating in a meeting, reviewing each other's work, or blocked?
- Why did work stop (developer input needed vs. rate limit cooldown vs. token exhaustion)?

## Current Workspace Findings

- **Root workspace & Dashboard (`dashboard/`)**:
  - `dashboard/src/features/task-status/components/TaskOverview/TaskOverview.tsx`: Renders `TaskGroup` cards (`TaskCard`) with `task.status`, artifact counts, `Task Summary` button, and columns for `research`, `prd`, `design`, `plan`. Currently has no "running" badge/pulse or "Open Office" entry point.
  - `dashboard/src/features/task-status/components/TaskStatusDashboard/TaskStatusDashboard.tsx`: Manages `DashboardView` (`"task" | "workflow" | "hardness" | "action-required" | "lifecycle" | ArtifactType`). Fetches `/__workspace-artifacts.json` **once on mount** (`useEffect` with `[]`).
  - `dashboard/vite.config.ts`: Serves `/__workspace-artifacts.json` in dev and preview servers, reading `artifacts`, `hardnessReport`, `projectProfile`, `taskSummaries` (`task-summary/*.md`), and `taskSummaryEvidence` (`meeting-logs/*.md`, `templates/*.md`). HMR currently watches only `artifactTargets`, not `task-summary/` or runtime session files.
  - `dashboard/package.json`: Uses React 19, TypeScript, Tailwind CSS v4, Lucide icons, Vite 7, and Biome. Zero canvas/game-engine dependencies.
  - `dashboard/.agents/skills/design-system-guideline/SKILL.md`: Enforces a **soft-neobrutalist** operational aesthetic (strong borders, hard shadows, bold labels, compact radii, accent colors `yellow`, `lime`, `pink`, `blue`, `white`), Lucide icons, `prefers-reduced-motion` compliance, and shared primitives in `dashboard/src/shared/design-system.tsx`.
- **Roles & Workflow Semantics (`roles/`, `workflows.md`, `templates/`)**:
  - Six core roles exist in `roles/`: `project-manager`, `tech-lead`, `ui-ux-designer`, `backend-developer`, `frontend-developer`, `security`, plus the main-thread `coordinator`.
  - `templates/task-summary-template.md` tracks `Task status` (`In progress`, `Blocked`, `Failed`, `Completed`), `Current step`, `Next action or blocker, with owner`, `Workflow steps`, `Retry history`, `Repository results` (`Implementation`, `Tech Lead review`, `Security review`, `Validation`), and `Token usage`.
  - `bin/task-summary-checkpoints.mjs` records step boundaries and usage snapshots, but does **not** yet record real-time subagent heartbeats, rate-limit countdowns, or waiting-for-developer states.

## External Findings

- No external sources were required for this workspace-internal research brief.

## Reference URLs

- None (workspace-internal architecture and UX research).

## Product Implications

- **Users and use cases**:
  - Developers running multi-step or `/auto-mode` workflows who want an at-a-glance, ambient, and enjoyable way to monitor what each agent role is doing.
  - Leads/reviewers inspecting why a task is paused (waiting on human decision vs. API rate limit) and drilling into a specific agent's current output or blocker.
- **Goals this may support**:
  - **Entry point on running tasks**: On `TaskCard` (when `task.status` is `in-progress`, `blocked`, or has an active live session), show a live indicator (e.g., pulsing status dot + `"Live Office"` / `"Open Office"` button). Also allow opening in **Replay / Snapshot mode** for completed tasks if desired.
  - **Spatial zone mapping**:
    - **Workstations (Desks)**: Assigned seating per role (`PM`, `Tech Lead`, `UI/UX`, `Backend`, `Frontend`, `Security`, `Coordinator`) with role-themed props (wireframes on UI/UX desk, terminal/architecture diagram on Tech Lead desk, shield/audit checklist on Security desk).
    - **Meeting Room**: Agents walk here during `sprint-meeting`, `griling-prd`, `griling-plan`, or cross-repo syncs, sitting around a shared table with a whiteboard showing the active PRD/Plan title.
    - **Break / Pantry / Lounge Area ("Nghỉ trưa / Thư giãn")**: Agents walk here when the task pauses:
      - *Waiting for developer*: Agent sits at coffee counter / lounge holding a `"Waiting for you"` / `"?"` bubble, occasionally glancing at a wall clock.
      - *Rate limit / Token exhausted*: Agent stretches, gets coffee/lunch, chats with idle teammates, or naps on a beanbag; a visible **cooldown/quota timer** or `"Recharging tokens..."` indicator appears.
      - *Task resumed*: Agents stand up and walk back to their desks (or meeting room) and resume typing/working.
  - **Overhead Speech / Progress Bubbles**: Compact, truncated status pill above active agents (e.g., `"Drafting PRD..."`, `"Reviewing auth diff"`, `"Waiting: Approve Plan"`, `"Rate limit: 42s"`).
  - **Click-to-Inspect Agent Drawer**: Clicking any agent opens a side panel/drawer showing:
    - Role, assigned model (from `workspace.config.json` / runtime), current zone & state.
    - Current step, elapsed time, and live progress summary.
    - Token usage for this role/step (when available from `task-summary` usage records).
    - Direct links to the artifact(s) they are reading/editing (`PRD`, `Plan`, `Design`, `Meeting Log`).
    - If blocked/waiting: the exact question or action needed from the developer.

### Creative Ideas to Make the Office Simulation Lively ("Sống động")

1. **Dynamic Activity Micro-States (không chỉ đứng yên)**:
   - *Coding / Writing*: Typing animation at keyboard, monitor screen glow/flicker, occasional coffee sip.
   - *Thinking / Deep Reasoning*: Thought bubble (`...` or lightbulb), pacing near whiteboard, or leaning back in chair.
   - *Code Review / Security Audit*: Tech Lead or Security walks over to Backend/Frontend Dev's desk (pair-review posture) or takes a document to the **Review Table**, stamping a green check or raising a red flag.
   - *Handoff Walk*: When a step finishes (e.g., PM finishes PRD -> Tech Lead starts Plan), the PM avatar physically walks a small "folder/artifact" icon over to the Tech Lead's desk or drops it in the **Inbox Tray**.
2. **Ambient Office Life & Environmental Storytelling**:
   - **Wall Status Board / Kanban TV**: A live screen on the office wall displaying the current feature ID, workflow progress bar, and cumulative token meter.
   - **Day/Shift & Energy Cues**: Subtle ambient lighting or wall clock; during **Rate Limit / Token Wait**, a `"Coffee Break / Cooldown"` sign lights up in the pantry, and agents gather around the watercooler/snack table with casual flavor bubbles (`"Waiting on API quota..."`, `"Grabbing espresso ☕"`, `"Reviewing notes"`).
   - **Developer "Doorbell / Desk Bell"**: When an agent needs developer input (`Blocked` / `Action Required`), a pulsing yellow/red notification bell rings above the **Reception / Developer Desk** (or the waiting agent's head), making human-in-the-loop bottlenecks impossible to miss.
   - **Whiteboard & Sticky Notes**: The meeting room whiteboard dynamically shows the current stage (`Sprint Meeting`, `Architecture Sync`, `Security Gate`) and count of open questions.
3. **Interactive Controls & Modes**:
   - **Live Feed Ticker (Bottom/Side)**: A compact, collapsible activity log (`"10:14 Tech Lead moved to Meeting Room"`, `"10:16 Security flagged 1 finding"`) where clicking an entry pans/highlights that agent.
   - **Follow Agent / Filter by Zone**: Quick pills to focus on `Working`, `In Meeting`, `On Break`, or `Blocked`.
   - **Timeline Replay Mode**: For completed tasks, a scrubber lets the developer replay the task's `task-summary` + `meeting-logs` history at `1x / 2x / 5x` speed—watching the team assemble, meet, code, review, and celebrate completion!
   - **Celebration State**: When `Task status` reaches `Completed`, agents gather briefly for a confetti/high-five moment before returning to idle/lounge.
   - **Optional Subtle Sound Effects (Muted by Default)**: Soft keyboard clicks, gentle chime when developer input is needed, coffee pour on break—strictly opt-in via a mute toggle.

- **Non-goals or scope boundaries**:
  - Not a full 3D/WebGL game or multiplayer metaverse; keep it lightweight, fast to load, and operational.
  - Should not let users edit code directly inside the office view (keep it an observability and inspection surface, linking out to artifacts/summaries).
  - Must never display raw secrets, credentials, or unredacted full prompt transcripts in speech bubbles or state files.

## Technical Implications

- **Affected repositories**:
  - `dashboard/` (primary UI, state polling/SSE client, Vite server middleware).
  - Root `bin/` (`workflows` CLI / `task-summary-checkpoints.mjs`) if we add an explicit `workflows office ...` or runtime state emitter for live agent transitions, rate limits, and developer-wait states.
- **Shared contracts or data models**:
  - Define a clean TypeScript contract in `dashboard/src/types.ts` (and JSON schema if emitted by CLI):
    - `OfficeZone`: `"desk" | "meeting-room" | "lounge" | "review-bay"`
    - `AgentWorkState`: `"working" | "thinking" | "meeting" | "reviewing" | "waiting-developer" | "rate-limited" | "token-exhausted" | "idle"`
    - `OfficeAgent`: `{ roleId, displayName, model, zone, deskId, state, bubbleText, currentStep, activeArtifactPath, updatedAt, retryAfterSec?, blockerSummary? }`
    - `OfficeSession`: `{ featureId, title, taskStatus, currentStep, mode, agents, recentEvents, updatedAt }`
- **API/backend considerations**:
  - Extend `dashboard/vite.config.ts` with a live endpoint (e.g., `/__office-sessions.json` or Server-Sent Events `/__office-events`) that watches `.agent-workflows/live-sessions/` and `task-summary/`.
  - Implement a **State Resolver** on the server or client: if live session JSON exists and is fresh, use it; otherwise derive a deterministic `OfficeSession` from `task-summary/<feature-id>.md` + `meeting-logs/` + `workspace.config.json` (`agentModels`).
- **Web/client considerations**:
  - Add a `"office"` view (or modal/fullscreen route state `activeOfficeFeatureId`) in `TaskStatusDashboard.tsx`, triggered from a `"Live Office"` button on active `TaskCard`s.
  - Use `SVG` for the crisp architectural floorplan, desks, meeting table, lounge, and walking paths (easy to style with CSS variables from `design-system.css`, crisp at any DPI, and natively accessible with `<button>`/`role="button"` overlays for clicking agents).
  - Respect `prefers-reduced-motion`: disable walking/bobbing/pulse animations and snap agents cleanly to zones when reduced motion is enabled.
- **Security, privacy, or compliance notes**:
  - Enforce the same path-traversal and symlink-safe reading rules used in `dashboard/src/features/task-status/utils/taskSummaryFiles.ts` (`O_NOFOLLOW`, `realpathSync`, strict filename regex) when reading live session JSON files.
  - Truncate and sanitize `bubbleText` and `blockerSummary` so no environment variables, tokens, or raw tool outputs leak into the local dashboard payload.
- **Performance, reliability, or scalability notes**:
  - Polling at 1–2s (only when the Office view is open, or SSE push on file change) keeps CPU/IO negligible.
  - Keep animation loops in CSS transitions/keyframes (`transform: translate(x, y)`) rather than heavy JS `requestAnimationFrame` physics.

## Options

- **Option: 2D Interactive SVG + React Floorplan (Soft-Neobrutalist)**
  - Summary: Render the office layout (desks, meeting room, lounge, review bay) as a responsive SVG/HTML hybrid using existing `dashboard/` design-system tokens, CSS `transform` transitions for agent movement, and React state for speech bubbles and click-to-inspect drawers.
  - Pros: Zero new npm dependencies; matches `dashboard`'s soft-neobrutalist aesthetic; crisp at all resolutions; easy keyboard navigation and screen-reader support; fast to build and test.
  - Cons: Less "retro pixel-art video game" nostalgia than a sprite-sheet canvas unless custom SVG character illustrations are crafted.
  - When to choose: Best default for `agent-workflows` dashboard—operational, fast, maintainable, and design-system compliant.

- **Option: HTML5 Canvas / Pixel-Art Tilemap (e.g., PixiJS or custom Canvas 2D)**
  - Summary: Build a pixel-art sprite-sheet office rendered on `<canvas>` with A* pathfinding, animated walking frames, and overlay DOM tooltips.
  - Pros: High visual charm and classic "Gather.town / Stardew Valley" office feel.
  - Cons: Requires sprite-sheet assets, canvas hit-testing for clicks, separate accessibility DOM layer, and clashes somewhat with `dashboard`'s sharp neobrutalist UI unless carefully styled; adds maintenance overhead.
  - When to choose: Only if the team specifically prioritizes pixel-art game aesthetics and is willing to maintain sprite assets.

## Recommendation

Adopt **Option 1: 2D Interactive SVG + React Floorplan** in a **Soft-Neobrutalist Architectural Style**, paired with a **Dual-Source State Resolver** (live `.agent-workflows/live-sessions/<feature-id>.json` + fallback derivation from `task-summary/` and `meeting-logs/`).

Start with an MVP that:
1. Adds an `"Open Office"` entry point on **every `TaskCard`** (Live mode for active/blocked tasks; Replay mode for completed/historical tasks), plus a **"Clear Replay"** action to delete recorded office session/event logs for a task without affecting its PRD, Plan, or Task Summary.
2. Renders the 4 core zones (**Workstations**, **Meeting Room**, **Break Lounge**, **Review Bay**) in **Soft-Neobrutalist 2D SVG** style with the 6 workspace roles + Coordinator, including lively micro-states (typing, handoff walks, developer doorbell, cooldown/coffee break cues, wall Kanban TV, and celebration on completion).
3. Supports smooth CSS transitions between zones, overhead progress bubbles, click-to-inspect agent detail drawer, live activity ticker, and live polling/SSE.
4. Includes a lightweight **agent-driven CLI state emitter** (`workflows office ...` in `bin/`) called by coordinators/skills at step transitions, meetings, rate limits, token waits, and developer-input pauses—backed by automatic fallback inference from `task-summary/` and `meeting-logs/`.

## Risks And Mitigations

- **Risk**: Runtime harnesses (Codex, Claude Code, Antigravity, Gemini CLI) do not automatically emit rate-limit or subagent pause events to the dashboard.
  - **Impact**: Agents might appear stuck at desks when actually rate-limited, or vice versa.
  - **Mitigation**: Combine automatic inference from `task-summary/*.md` (e.g., `Blocked` -> `waiting-developer` in Lounge) with a simple CLI command/hook (`workflows summary` / `workflows office`) that coordinators or wrappers can call when pausing for user input or retrying after rate limits.
- **Risk**: Overly noisy animations or crowded speech bubbles obscure readability.
  - **Impact**: Dashboard feels gimmicky rather than useful.
  - **Mitigation**: Cap visible speech bubbles to short 1-line summaries (max ~40 chars), allow toggling bubbles/ambient chatter, and honor `prefers-reduced-motion`.
- **Risk**: Malformed or stale live-session JSON files crash or freeze the dashboard.
  - **Impact**: Breaks task visibility.
  - **Mitigation**: Validate session files strictly with safe defaults (like `taskSummaryFiles.ts`), mark stale heartbeats (`> 5m` without update) as `"idle / stale"`, and fall back to `task-summary` state.

## Highest-Risk Unknowns Or Clarifications Needed

- **Settled decisions (from developer review)**:
  - *Live telemetry source*: **Agent-driven CLI emitter** (`workflows office ...`) combined with `task-summary/` & `meeting-logs/` fallback.
  - *Entry point scope*: Available on **every task** (Live mode for running/blocked tasks, Replay mode for completed tasks), with an option to **delete/clear replay history** per task.
  - *Visual style*: **Soft-Neobrutalist 2D SVG** matching the existing dashboard design system.
- **Remaining technical unknown**: How cleanly different runtimes (Codex, Claude Code, Antigravity, Gemini CLI) can surface exact `retryAfterSec` on rate limits vs. relying on coordinator/wrapper catch blocks.

## Validation Ideas

- Unit tests in `dashboard/src/features/task-status/utils/test/` for mapping `task-summary` statuses, `meeting-logs`, and live session JSON into `OfficeSession` states (including malformed/missing file edge cases).
- Component/integration tests verifying zone transitions (`desk` -> `meeting-room` -> `lounge` -> `desk`), speech bubble truncation, click-to-inspect drawer focus management, and `prefers-reduced-motion` behavior.
- Manual visual walkthrough in `bun run dashboard:dev` simulating a full lifecycle: Research -> Sprint Meeting -> Implementation -> Rate-Limit Break -> Waiting for Developer -> Security Review -> Completed.

## Open Questions

- Should the Office Simulation open as a full-screen overlay/modal on top of the dashboard, or as a dedicated route/tab (`Office` view) scoped to the selected task?
- Do we want a single-task office view only, or also a "Company Floor" view showing multiple running tasks in different rooms simultaneously?

## Follow-Up Inputs For PRD Or Plan

- **Suggested PRD scope**:
  - Entry point on every `TaskCard` (`Live Office` for active/blocked tasks, `Replay Office` for completed tasks) with a **Clear / Delete Replay** action.
  - Soft-Neobrutalist 2D SVG Office Simulation with 4 zones (Desks, Meeting Room, Break Lounge, Review Bay), 7 role avatars, micro-animations, wall Kanban TV, developer doorbell, and cooldown/coffee-break cues.
  - Overhead speech/progress bubbles, click-to-inspect agent detail drawer, live activity ticker, and timeline replay scrubber (`1x / 2x / 5x`).
  - Live state refresh (SSE or polling) + agent-driven CLI emitter (`workflows office ...` in `bin/`) with `task-summary/` & `meeting-logs/` fallback.
- **Suggested affected platforms**: `dashboard/` (UI + Vite middleware) and `bin/` (CLI state emitter + replay cleanup).
- **Suggested acceptance criteria**:
  - Every `TaskCard` exposes an Office Simulation entry point (Live or Replay), and users can delete replay event data for a task without deleting its PRD/Plan/Task Summary.
  - Agents visibly occupy Desks while working, Meeting Room during sprint/review meetings, and Break Lounge during developer-wait or rate-limit/token pauses, returning to Desks on resume.
  - Clicking any agent opens an accessible detail drawer with current step, role, status, and linked artifacts.
  - Dashboard build, typecheck, lint, and tests (`bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`) pass.
- **Suggested sequencing**:
  1. Define `OfficeSession` / `OfficeAgent` schema, replay storage, and `workflows office` CLI emitter/cleaner in `bin/` + shared types in `dashboard/`.
  2. Build the Soft-Neobrutalist 2D Office SVG floorplan, agent avatars, micro-states, speech bubbles, and detail drawer in `dashboard/`.
  3. Add live session file reader, delete-replay endpoint, and SSE/polling in `dashboard/vite.config.ts`, plus fallback derivation from `task-summary/` & `meeting-logs/`.
- **Dependencies or decisions needed first**: Confirm container layout (full-screen modal/overlay vs. dedicated dashboard tab) and single-task vs. multi-task floor scope during PRD creation.
