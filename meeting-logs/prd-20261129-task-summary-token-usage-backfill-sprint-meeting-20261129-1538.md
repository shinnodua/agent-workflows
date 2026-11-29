# Sprint Meeting: Task Summary Coverage and Antigravity Token Usage Accounting

- PRD: [prd-20261129-task-summary-token-usage-backfill.md](../prds/prd-20261129-task-summary-token-usage-backfill.md)
- Design: [design-20261129-task-summary-token-usage-backfill.md](../designs/design-20261129-task-summary-token-usage-backfill.md)
- Date: `2026-11-29T15:38:00+07:00`
- Mode: Auto (`$auto-mode on`)

## Participants & Findings

- **Tech Lead:**
  - `bin/antigravity-usage-snapshot.mjs` must read `transcript.jsonl` from byte 0 in bounded chunks (not tail-only) because `PLANNER_RESPONSE` entries are per-turn, not cumulative.
  - Extract a leaf adapter (`bin/task-summary-snapshot-adapter.mjs`) so `bin/task-summary-checkpoints.mjs` (292 lines) and `bin/task-summary-usage.mjs` (295 lines) stay `<= 350` lines.
  - Extract `parseTotalTokensFromSummary` into `dashboard/src/features/task-status/utils/summaryTokenParser.ts` and standardize on `<Coins size={12} />` with `totalTokens > 0`.
- **Security:**
  - Validate `conversation-id` strictly as UUIDv4 and verify `path.resolve` containment inside `brain/`.
  - Enforce `lstatSync` directory checks, `O_NOFOLLOW | O_RDONLY | O_NONBLOCK`, `fstatSync().isFile()`, and a bounded file-size cap (e.g. 64 MiB) + line-length cap when reading `transcript.jsonl`.
  - Hash `conversation-id` into 64-char `threadAlias` (`workflow-antigravity-usage:<id>`); never write raw conversation IDs, OS paths, or transcript text into `task-summary/*.md`.
  - Tighten `parseTotalTokensFromSummary` to `Number.isSafeInteger(value) && value > 0`.
- **PM / UI-UX / Backend / Frontend:** Aligned on non-fabricated `Unavailable` for legacy pre-telemetry PRDs, compact token pill on `TaskOverview` cards, and full `task-summary/*.md` backfill.

## Accepted Decisions

1. Create `bin/antigravity-usage-snapshot.mjs` and `bin/task-summary-snapshot-adapter.mjs` as `<= 350`-line leaf modules.
2. Add `dashboard/src/features/task-status/utils/summaryTokenParser.ts` and update `TaskOverview.tsx` + `officeSessionDerive.ts` to share it.
3. Add negative security & edge-case tests in `bin/antigravity-usage-snapshot.test.mjs` and `dashboard/src/features/task-status/utils/test/summaryTokenParser.test.ts`.
4. Backfill all missing `task-summary/*.md` files and populate real token usage from verified local Antigravity and Codex logs.
