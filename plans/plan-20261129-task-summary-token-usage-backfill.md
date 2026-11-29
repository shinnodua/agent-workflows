# Implementation Plan: Task Summary Coverage and Antigravity Token Usage Accounting

- Plan ID: `PLAN-20261129-task-summary-token-usage-backfill`
- PRD ID: `PRD-20261129-task-summary-token-usage-backfill`
- Type: `plan`
- Status: `approved`
- Created: `2026-11-29`
- Owner: `tech-lead`
- PRD: [prd-20261129-task-summary-token-usage-backfill.md](../prds/prd-20261129-task-summary-token-usage-backfill.md)
- Design: [design-20261129-task-summary-token-usage-backfill.md](../designs/design-20261129-task-summary-token-usage-backfill.md)
- Research: [research-20261129-task-summary-token-usage-backfill.md](../research/research-20261129-task-summary-token-usage-backfill.md)

## Sequence

1. **Antigravity snapshot & adapter (`bin/`):**
   - Create `bin/antigravity-usage-snapshot.mjs` (`<= 250` lines): UUIDv4 validation, `brain/` containment, `O_NOFOLLOW` + `fstatSync` + 64 MiB cap, chunked full-file read summing `PLANNER_RESPONSE` (`input_tokens`, `output_tokens`, `cache_read_tokens`, `model`, `created_at`), hashed `threadAlias`.
   - Create `bin/task-summary-snapshot-adapter.mjs` (`<= 150` lines) to normalize Codex and Antigravity interactive snapshot reports without inflating `task-summary-checkpoints.mjs` or `task-summary-usage.mjs` past 350 lines.
   - Update `bin/task-summary-checkpoints.mjs` and `bin/task-summary-usage.mjs` to use the adapter and support `antigravity` interactive snapshots (`ANTIGRAVITY_CONVERSATION_ID` / `--conversation <id>` or auto-fallback when Codex snapshot is null).
   - Add unit & security negative tests in `bin/antigravity-usage-snapshot.test.mjs` and update `package.json` test globs if needed.
2. **Dashboard token badge (`dashboard/`):**
   - Create `dashboard/src/features/task-status/utils/summaryTokenParser.ts` with strict `Number.isSafeInteger(value) && value > 0` validation.
   - Update `officeSessionDerive.ts` to import `parseTotalTokensFromSummary` from `summaryTokenParser.ts`.
   - Update `TaskOverview.tsx` and `TaskOverview.module.css` to display `<Coins size={12} /> {totalTokens.toLocaleString()} tokens` in `.meta` when `totalTokens > 0`.
   - Add tests in `dashboard/src/features/task-status/utils/test/summaryTokenParser.test.ts`.
3. **Backfill `task-summary/*.md` & Token Usage:**
   - Run a local inspection script (outside tracked source, in scratch) to match local Antigravity `transcript.jsonl` and Codex `rollout-*.jsonl` sessions to PRDs, and generate/update `task-summary/<prd-id>.md` for all 25 PRDs + the active feature.
   - Verify no raw conversation IDs, OS paths, or prompt text appear in `task-summary/*.md`.
4. **Review & Validation:**
   - Dispatch `workspace-tech-lead` and `workspace-security` to review all changes.
   - Run `bun run workspace:check`, `bun run dashboard:lint`, `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`, and `<= 350` line-count verification.

## Approval

- Approved by: `auto-mode (developer-enabled)`
- Approval command: `$auto-mode on`
- Approved on: `2026-11-29`
