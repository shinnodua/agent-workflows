# Design Spec: Task Card Token Usage Badge

## Metadata

- Design ID: `DESIGN-20261129-task-summary-token-usage-backfill`
- PRD ID: `PRD-20261129-task-summary-token-usage-backfill`
- Type: `design`
- Status: `approved`
- Created: `2026-11-29`
- Owner: `ui-ux-designer`

## Layout & Placement

- **Surface:** `TaskCardHeader` inside `dashboard/src/features/task-status/components/TaskOverview/TaskOverview.tsx`.
- **Element:** Add a compact token usage indicator in the `.meta` row right after `{task.artifacts.length} artifacts` when `parseTotalTokensFromSummary(summary.content)` returns a positive integer.
- **Format:** `<Coins size={12} aria-hidden="true" /> {totalTokens.toLocaleString()} tokens` (or `Cpu` icon from `lucide-react`, matching `.updatedIcon` / `.artifactCount` styling).
- **Empty / Unavailable state:** Omit the token pill when `task.summary` is missing, `"unavailable"`, or has no recorded token total—avoid cluttering legacy cards with `"0 tokens"` or `"Unavailable"`.

## Visual & Accessibility

- Reuse existing `--border`, `--surface`, `--text-muted`, and `--font-mono` / `artifactCount` tokens in `TaskOverview.module.css` so there is zero layout shift and full Soft-Neobrutalist consistency.
- Ensure sufficient contrast and `aria-label={`Total token usage: ${totalTokens.toLocaleString()} tokens`}` for screen readers.
