# PRD: Task Summary Coverage and Antigravity Token Usage Accounting

## Metadata

- PRD ID: `PRD-20261129-task-summary-token-usage-backfill`
- Title: `Task Summary Coverage and Antigravity Token Usage Accounting`
- Type: `prd`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `project-manager`
- Related artifact IDs: `["RESEARCH-20261129-task-summary-token-usage-backfill", "PRD-20261127-task-summary"]`
- Source request: `Phần lớn Task Summary trên dashboard không có dữ liệu, đặc biệt Token usage cần phải có dữ liệu`
- Research sources:
  - `RESEARCH-20261129-task-summary-token-usage-backfill`: [Task Summary Coverage and Antigravity Token Usage Accounting](../research/research-20261129-task-summary-token-usage-backfill.md) - Root-cause analysis of missing summaries and Antigravity `transcript.jsonl` telemetry.

## Problem

Most task cards on the dashboard (`TaskOverview`) show `"No summary yet"` because 21 of 25 PRDs predate `task-summary/`. Furthermore, the three recent `2026-11-29` task summaries show `Unavailable (interactive session)` and `[]` in `## Token usage` because `bin/task-summary-checkpoints.mjs` only supports Codex rollouts, even though Antigravity persists per-turn `input_tokens`, `cache_read_tokens`, `output_tokens`, `model`, and `created_at` in `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`.

## Research Context

- Research brief: `RESEARCH-20261129-task-summary-token-usage-backfill`
- Key findings used:
  - 21 PRDs lack `task-summary/<prd-id>.md`.
  - Antigravity `transcript.jsonl` records `PLANNER_RESPONSE` entries with `input_tokens`, `cache_read_tokens`, `output_tokens`, `model`, and `created_at`.
  - Codex `rollout-*.jsonl` logs exist for `2026-11-20` and `2026-11-27`.
  - `dashboard/src/features/task-status/utils/officeSessionDerive.ts` already parses cumulative total tokens via `parseTotalTokensFromSummary`.
- Source gaps:
  - None.

## Goals

- Support automatic token usage capture for interactive Antigravity sessions in `bin/` (`task-summary-checkpoints.mjs` / `antigravity-usage-snapshot.mjs`).
- Surface cumulative token usage directly on dashboard `TaskOverview` cards when available.
- Backfill `task-summary/*.md` for all existing PRDs in `prds/` and populate real token usage from verified local Antigravity `transcript.jsonl` and Codex `rollout-*.jsonl` logs where matching sessions exist.

## Non-Goals

- Do not fabricate or estimate token counts for legacy tasks that have no local session logs (mark `Unavailable` with clear reason).
- Do not store raw conversation IDs, prompts, or file paths inside `task-summary/*.md` or dashboard payloads.
- Do not modify `modules/` (all changes belong in root workspace `bin/`, `dashboard/`, `templates/`, and `task-summary/`).

## Users And Use Cases

- User: Workspace developer using the dashboard (`bunx workflows dashboard`).
- Use case: View a complete Task Summary and real Token Usage breakdown for tasks, and see total token usage at a glance on `TaskOverview` cards.

## Requirements

Functional requirements:

- **FR-1 (Antigravity snapshot reader):** Add `bin/antigravity-usage-snapshot.mjs` to safely read `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl` (regular file, `O_NOFOLLOW`, bounded read), summing `PLANNER_RESPONSE` token counts (`input_tokens`, `output_tokens`, `cache_read_tokens`) and hashing `conversation-id` into a 64-char `threadAlias`.
- **FR-2 (Checkpoint & usage integration):** Update `bin/task-summary-checkpoints.mjs` and `bin/task-summary-usage.mjs` (or ledger) to support Antigravity interactive transcript snapshots alongside Codex snapshots, preserving `cacheRead` as separate metadata and `Partial` coverage when `cacheRead > 0`.
- **FR-3 (Dashboard token visibility):** Extract a shared token summary parser utility in `dashboard/src/features/task-status/utils/` and display a compact token usage pill on `TaskOverview` task cards when cumulative tokens are present in `task.summary`.
- **FR-4 (Backfill Task Summaries & Token Usage):** Backfill missing `task-summary/<prd-id>.md` files for all existing PRDs using their saved `prd`, `plan`, `research`, `design`, and `meeting-logs` artifacts, and populate `## Token usage` from verified local Antigravity (`transcript.jsonl`) and Codex (`rollout-*.jsonl`) session logs where matched.

Non-functional requirements:

- **NFR-1 (File size & conventions):** Keep all `.ts`, `.tsx`, `.js`, `.mjs`, `.css` files under `bin/`, `scripts/`, `dashboard/` at `<= 350` lines; pass `biome check .`, `dashboard:lint`, `dashboard:typecheck`, `dashboard:test`, `dashboard:build`, and `workspace:check`.
- **NFR-2 (Security & privacy):** Never expose raw conversation IDs, OS paths, or transcript text in `task-summary/*.md` or dashboard UI. Reject symlinks and oversized files when reading local logs.
- **NFR-3 (Backward compatibility):** Preserve all existing Codex checkpoint behavior, CLI flags, and `task-summary-template.md` v1 layout.

## User Flows

1. Developer opens the dashboard (`Task overview`).
2. Every PRD task card now has an active `Task Summary` button (no `"No summary yet"` for existing PRDs) and displays a compact token count badge when verified token usage exists.
3. Clicking `Task Summary` opens the markdown preview showing `## Workflow steps`, `## Repository results`, and `## Token usage` with real input/output/total/cache-read counts where session logs existed.

## Affected Platforms

- Root workspace (`agent-workflows` `bin/`, `dashboard/`, `templates/`, `task-summary/`): Affected.
- `example-core`, `example-service`, `example-web`: Not affected.

## Data, API, And Package Contracts

- Shared types or packages: `task-summary-template.md` v1 `### Usage records` JSON schema (`runtime`, `id`, `step`, `model`, `asOf`, `source`, `input`, `output`, `total`, optional `cacheRead`).
- API endpoints: None (dashboard reads `task-summary/*.md` via existing `taskSummaryFiles.ts`).
- Events or runtime interfaces: `workflows summary checkpoint` / `snapshot` CLI commands.
- Compatibility requirements: Existing Codex tests (`bin/task-summary-checkpoints.test.mjs`, `bin/task-summary-usage.test.mjs`) must continue passing unchanged.

## Acceptance Criteria

- [ ] `bin/antigravity-usage-snapshot.mjs` reads `transcript.jsonl` safely and produces deterministic, monotonic usage snapshots with hashed `threadAlias`.
- [ ] `bin/task-summary-checkpoints.mjs` records Antigravity interactive checkpoints when Codex rollout is absent and Antigravity conversation ID / `transcript.jsonl` is provided or active.
- [ ] `TaskOverview` displays a token usage badge on task cards when `task.summary` has cumulative tokens, using a shared parser helper without duplicating regexes.
- [ ] Every PRD in `prds/` has a valid `task-summary/<prd-id>.md` file, and `2026-11-29` (plus any matched `2026-11-20`/`2026-11-27`) summaries contain real token usage from local logs.
- [ ] All root and dashboard checks pass (`bun run workspace:check`, `bun run dashboard:lint`, `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`).

## Open Questions

None.

## Approval

- Approved by: `auto-mode (developer-enabled)`
- Approval command: `$auto-mode on`
- Approved on: `2026-11-29`
