# UI/UX Design Spec: Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat

## Metadata

- Design ID: `DESIGN-20261129-office-replay-camera-simulation`
- Title: `Replay Office Auto-Simulation, Camera View, and Meeting Bubble Chat`
- PRD: [PRD-20261129-office-replay-camera-simulation](../prds/prd-20261129-office-replay-camera-simulation.md)
- Status: `approved`
- Created: `2026-11-29`
- Owner: `ui-ux-designer`
- Source: `designs/design-20261129-office-replay-camera-simulation.md` (Open Design MCP not invoked; Markdown spec serves as implementation-ready handoff)

## Design Direction

Extend the existing Soft-Neobrutalist 2D SVG office (`DESIGN-20261129-office-simulation-view`) with an observational **Office Camera Recording** layer and **Meeting Bubble Chat** clarity while keeping the warm paper background (`#f6f4ee`), `2px solid #1c2430` borders, and hard offset shadows.

## Screen & Component Specs

1. **Top Command Bar (`OfficeSimulationModal.tsx`)**:
   - Add a **Camera Follow** toggle button (`Video` Lucide icon, `size="sm"`, `variant={cameraFocus ? "blue" : "white"}`, `aria-pressed={cameraFocus}`, `aria-label="Toggle camera follow"`) next to the **Bubbles** toggle. Defaults to `true` in `replay`/`derived` mode and `false` in `live` mode.
2. **Camera Recording HUD & Viewport (`OfficeSimulationModal.tsx` & `OfficeFloorplan.module.css`)**:
   - **Camera Viewport Isolation**: Wrap `.stage` inside a `.cameraViewport` container (`position: relative; overflow: hidden` when `cameraFocus` is active). Keep the **Top-Left Camera Badge** (`REC` / `PAUSED` / `LIVE` + `CAM-01` + `stepLabel`) *outside* the transformed `.stage` so `scale(1.06)` never clips or shifts the HUD.
   - **Docked Dialogue Preview Bar**: Place the **Dialogue Preview Bar** in a dedicated non-overlapping strip directly above `OfficeScrubberFooter` (outside `.stage`), using `<Card variant="white">` styling (`2px solid var(--color-border)`, `line-clamp: 3` up to `240` chars, `aria-live="polite"` at `1x`/scrub and `aria-live="off"` at `2x`/`5x`), so it never overlaps `review-bay` or `lounge` avatars.
   - **Camera Focus Transform**: When `cameraFocus` is enabled and an active event targets a zone, apply `transition: transform 650ms cubic-bezier(0.22, 1, 0.36, 1)` with `scale(1.06)` and pan clamped to `±3%` toward that zone's quadrant (`desk`, `meeting-room`, `review-bay`, `lounge`). Disabled under `@media (prefers-reduced-motion: reduce)`.
3. **Active Speaker Bubble Chat Box (`OfficeAgentOverlay.tsx` & `OfficeFloorplan.module.css`)**:
   - Gate all overhead bubbles (including active speaker) on `showBubbles`. When `showBubbles` is `true`, bypass the `crowded = zoneCounts[zone] >= 4` suppression for the **active speaker** (`agent.roleId === activeSpeakerRoleId`).
   - Render `.bubbleSpeaking` with wrapped multi-line chat-box styling (`max-width: 220px`, `white-space: normal`, `word-break: break-word`, `line-height: 1.25`, `padding: 0.35rem 0.55rem`, `z-index: 20`, pointer tail `::after`, truncated at `110` chars) and `.avatarSpeaking` highlight ring.
   - Flip `.bubbleSpeaking` below the avatar (`top: calc(100% + 8px); bottom: auto`) when `point.y < 140` so top-row `meeting-room` / `desk` bubbles never clip at the top edge.
4. **Auto-Play & Step Scrubber (`OfficeScrubberFooter.tsx`)**:
   - Auto-start playback (`cursorIndex = 0`, `isPlaying = true`) once when opening in `replay` or `derived` mode with `events.length > 1`.
   - Display `stepLabel` alongside `Event X / Y` in the scrubber footer.
   - Clicking `Replay` when at the final event restarts from `0`.

## Accessibility & States

- `prefers-reduced-motion: reduce`: Disables `REC` dot pulse, speaker ring pulse, and camera pan/zoom transitions.
- Keyboard navigation: Camera HUD and Dialogue Preview Bar use `pointer-events: none` and are non-focusable so `Tab` order across avatars and controls remains unchanged.
- Empty/Single-event state: If `events.length <= 1`, auto-play does not start and the scrubber shows the static snapshot message.
