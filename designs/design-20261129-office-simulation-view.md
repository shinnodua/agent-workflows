# UI/UX Design Spec: Live Office Simulation View

## Metadata

- Design ID: `DESIGN-20261129-office-simulation-view`
- Title: `Live Office Simulation View`
- PRD: [PRD-20261129-office-simulation-view](../prds/prd-20261129-office-simulation-view.md)
- Status: `approved`
- Created: `2026-11-29`
- Owner: `ui-ux-designer`
- Source: `designs/design-20261129-office-simulation-view.md` (Open Design MCP not invoked; Markdown spec serves as implementation-ready handoff)

## Design Direction

Preserve the dashboard's **soft-neobrutalist** visual language (`dashboard/src/shared/design-system.css`):
- **Palette**: Warm paper background (`#f6f4ee`), crisp ink borders (`2px solid #1c2430`), hard offset shadows (`4px 4px 0 #1c2430` on cards/panels, `2px 2px 0 #1c2430` on buttons/pills), and semantic surface accents:
  - `yellow` (`#fff1a8`): Coordinator / PM / Warning & Waiting-for-Developer doorbell
  - `blue` (`#bfe4ff`): Tech Lead / Backend Dev / Workstations & Meeting Room
  - `pink` (`#ffd0df`): UI/UX Designer / Frontend Dev
  - `lime` (`#d8f99d`): Active working / Completed / Passing checks
  - `red` (`#ff9aa8`): Security / Blocked / Rate-limited / Token-exhausted
  - `white` (`#ffffff`): Cards, speech bubbles, floorplan base

## Entry Point (`TaskOverview` -> `TaskCard`)

In `TaskCardHeader`, alongside the existing `Task Summary` button:
- **Active / Blocked tasks** (`in-progress`, `blocked`, or fresh live session): Render `<Button size="sm" variant="lime">` with a pulsing status dot + `Live Office` label (`Building2` Lucide icon).
- **Other / Completed tasks**: Render `<Button size="sm" variant="white">` with `Replay Office` label (`Play` / `Building2` Lucide icon).
- Clicking opens the **Office Simulation** as a full-viewport modal/workspace overlay (`role="dialog"`, `aria-modal="true"`, Escape to close, returns focus to trigger button).

## Screen Layout

1. **Top Command Bar**:
   - Left: Back/Close button (`ArrowLeft`), Task Title + Feature ID badge, Mode pill (`LIVE` pulsing lime, `REPLAY` yellow, or `DERIVED` white).
   - Center/Right:
     - Zone filter pills (`All`, `Working`, `Meeting`, `Break`, `Blocked`).
     - Speech Bubbles toggle (`MessageSquare` icon).
     - **Clear Replay** button (`Trash2` icon, `variant="red"`) with inline confirmation (`Confirm Clear?` / `Cancel`) when replay/session data exists.
2. **Main Canvas (Left/Center, ~70% width on desktop)**:
   - Responsive 2D SVG Office Floorplan (`viewBox="0 0 960 560"`) divided into 4 clearly bordered rooms:
     - **Top-Left — Workstations (Desks)**: 7 labeled desks arranged in 2 neat rows with monitors, chairs, and role props (`Coordinator`, `PM`, `Tech Lead`, `UI/UX`, `Backend`, `Frontend`, `Security`).
     - **Top-Right — Meeting Room**: Oval/rectangular conference table + **Dynamic Whiteboard** showing current meeting stage & open-question count.
     - **Bottom-Left — Review Bay**: Code/Security review table with stamp/check/flag indicators.
     - **Bottom-Right — Break Lounge / Pantry ("Nghỉ trưa & Thư giãn")**: Coffee machine, lunch/snack table, beanbags, and a **"Cooldown / Break"** neon-style sign that illuminates when any agent is on break (`waiting-developer`, `rate-limited`, `token-exhausted`).
   - **Wall Kanban TV** (top-center wall): Displays `currentStep`, `taskStatus`, and cumulative token total (if available).
   - **Developer Doorbell**: Pulsing yellow/red bell badge near the Lounge/Reception when any agent is `waiting-developer`.
3. **Agent Avatars & Overhead Bubbles**:
   - Each of the 7 roles renders as a crisp SVG character badge (color-coded by role, short role tag `PM`, `TL`, `UX`, `BE`, `FE`, `SEC`, `COORD`) positioned via CSS `transform: translate(x, y)` with `transition: transform 600ms cubic-bezier(0.22, 1, 0.36, 1)`.
   - Micro-animations (disabled under `prefers-reduced-motion: reduce`):
     - `working` / `thinking`: subtle typing/bobbing motion + monitor glow.
     - `waiting-developer`: pulsing yellow ring + `"Waiting for you"` bubble.
     - `rate-limited` / `token-exhausted`: coffee cup / battery-recharge badge + countdown (`"42s"`).
     - `completed`: brief confetti dots around agents.
   - **Overhead Speech Bubble**: Compact rounded-square pill (`border: 2px solid #1c2430`, `box-shadow: 2px 2px 0 #1c2430`) above active agents, max 36 chars with ellipsis.
   - Every avatar is a focusable `<button>` overlay aligned to its SVG coordinate so keyboard users can Tab through agents and press Enter/Space to inspect.
4. **Right Sidebar (~30% width on desktop, stacked below on mobile)**:
   - **Agent Detail Drawer** (when an agent is selected): Role, model, current zone & state badge, current step, full un-truncated status/blocker text, cooldown timer, token usage (when available), and clickable artifact links (opening `MarkdownDialog`).
   - **Live Activity Ticker**: Scrollable list of recent `OfficeEvent`s (`10:14 Tech Lead -> Meeting Room`). Clicking an event selects/highlights that agent.
5. **Bottom Replay Scrubber** (shown in Replay mode or when events exist):
   - Play/Pause button, speed selector (`1x`, `2x`, `5x`), range slider scrubber, and event index/timestamp readout.

## States & Accessibility

- **Loading**: Skeleton floorplan outline + `"Loading office state..."`.
- **Empty / Derived**: Badge `"Derived from Task Summary"` when no `.agent-workflows/office-sessions/<id>.json` exists; agents are placed deterministically from `task-summary` & `meeting-logs`.
- **Error**: Non-blocking warning banner if session JSON is malformed, automatically falling back to derived state.
- **Keyboard & Reduced Motion**: Full Tab/Enter/Escape support; `@media (prefers-reduced-motion: reduce)` disables all `transform`/pulse/confetti animations.
