# Research Brief: Task Summary Coverage and Antigravity Token Usage Accounting

## Metadata

- Research ID: `RESEARCH-20261129-task-summary-token-usage-backfill`
- Title: `Task Summary Coverage and Antigravity Token Usage Accounting`
- Type: `research`
- Status: `reviewed`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `["PRD-20261127-task-summary", "PLAN-20261127-workflow-step-token-accounting"]`
- Source request: `Phần lớn Task Summary trên dashboard không có dữ liệu, đặc biệt Token usage cần phải có dữ liệu`
- Researcher role: `Project Manager + Tech Lead`

## Executive Summary

Two separate gaps cause most dashboard tasks to lack Task Summary and Token Usage data:

1. **Missing historical Task Summary files:** `task-summary/` was introduced on `2026-11-27`, so 21 of the 25 PRDs in `prds/` have no `task-summary/<prd-id>.md` file and render `"No summary yet"` on the dashboard.
2. **Missing Antigravity interactive token capture:** `bin/task-summary-checkpoints.mjs` only reads Codex rollouts (`bin/codex-usage-snapshot.mjs`). Interactive Antigravity sessions wrote `Unavailable (interactive session)` and `[]` in `## Token usage`, even though Antigravity persists per-turn `input_tokens`, `cache_read_tokens`, `output_tokens`, `model`, and `created_at` in `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`.

We should add an Antigravity interactive transcript snapshot reader (`bin/antigravity-usage-snapshot.mjs`), integrate it with `task-summary-checkpoints.mjs` and `task-summary-usage.mjs`, expose token usage summary badges on dashboard `TaskOverview` cards, and backfill `task-summary/*.md` files (including real token usage from local Antigravity `transcript.jsonl` and Codex `rollout-*.jsonl` logs where available).

## Short Version

- **Root causes:** (1) 21 older PRDs predate `task-summary/`; (2) `bin/task-summary-checkpoints.mjs` only supports Codex rollouts, leaving Antigravity interactive sessions with `Unavailable`.
- **Key discovery:** Antigravity interactive sessions record `input_tokens`, `cache_read_tokens`, `output_tokens`, `model`, and `created_at` on `PLANNER_RESPONSE` entries in `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`.
- **Recommendation:** Add Antigravity transcript snapshot support to `bin/`, display total token counts on `TaskOverview` cards when present, and backfill `task-summary/*.md` + token usage from local session logs.

## Research Questions

- Why do most tasks on the dashboard show `"No summary yet"`?
- Why do existing `2026-11-29` task summaries show `Unavailable (interactive session)` for `## Token usage`?
- Does Antigravity persist interactive token usage locally in a verifiable format?
- How should historical PRDs without `task-summary/*.md` be backfilled?

## Context

The workspace dashboard (`dashboard/`) renders `TaskOverview` cards by grouping `prds/`, `plans/`, `designs/`, `research/`, and `task-summary/` artifacts. Only 4 `task-summary/*.md` files currently exist (`prd-20261127-task-summary`, `prd-20261129-codebase-file-size-and-conventions-refactor`, `prd-20261129-office-simulation-view`, `prd-20261129-office-replay-camera-simulation`).

## Current Workspace Findings

- Root workspace:
  - `prds/` contains 25 PRD files; `task-summary/` contains 4 files (`prd-20261127-task-summary.md` and 3 `prd-20261129-*.md` files).
  - `bin/codex-usage-snapshot.mjs` reads `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` and extracts `token_count` events (`input_tokens`, `output_tokens`, `total_tokens`).
  - `bin/task-summary-checkpoints.mjs` hardcodes `readCodexSnapshot` as its default `takeSnapshot` provider and only formats `thread/tokenUsage/updated` reports.
  - `bin/task-summary-usage.mjs` supports `antigravity` only for CLI `result` JSON (`antigravityResult`), not interactive `transcript.jsonl` logs.
  - Local Antigravity logs exist under `~/.gemini/antigravity/brain/<uuid>/.system_generated/logs/transcript.jsonl` (including Nov 29 sessions). Each `PLANNER_RESPONSE` JSON line with `status: "DONE"` includes `input_tokens`, `cache_read_tokens`, `output_tokens`, `model`, and `created_at`.
  - Local Codex logs exist under `~/.codex/sessions/2026/11/20/` and `2026/11/27/`.
  - `dashboard/src/features/task-status/components/TaskOverview/TaskOverview.tsx` renders the `Task Summary` button when `task.summary` exists, or `"No summary yet"`, without surfacing token totals directly on the card.
  - `dashboard/src/features/task-status/utils/officeSessionDerive.ts` already implements `parseTotalTokensFromSummary(content)` to extract cumulative total tokens from `## Token usage`.

## External Findings

None required; all findings are verified from local workspace code and session logs.

## Reference URLs

None.

## Product Implications

- Users and use cases: Developers inspecting the dashboard (`TaskOverview` and `Task Summary` modal) want every task to have a Task Summary and real token usage metrics when session logs exist.
- Goals this may support: Complete visibility into task outcomes and token consumption across both Codex and Antigravity sessions.
- Non-goals or scope boundaries: Do not fabricate token counts when no session log exists (use `Unavailable` with clear reason). Do not expose raw transcripts or sensitive prompts in `task-summary/*.md`.
- UX and workflow notes: Keep `TaskOverview` cards scannable—show a compact token count pill/badge on the card when cumulative tokens are available, and keep full per-step breakdown inside the `Task Summary` markdown.

## Technical Implications

- Affected repositories: Root `agent-workflows` only (`bin/`, `dashboard/`, `templates/`, `task-summary/`).
- Shared contracts or data models: `task-summary-template.md` v1 format (`## Token usage`, `### Usage records` JSON).
- API/backend considerations: `bin/antigravity-usage-snapshot.mjs` should safely read `transcript.jsonl` (regular file checks, bounded read, no symlinks) and sum `input_tokens`, `output_tokens`, and `cache_read_tokens` into monotonic snapshots.
- Web/client considerations: Extract a small shared helper (e.g. `parseTotalTokensFromSummary`) so `TaskOverview` and `officeSessionDerive` do not duplicate regex parsing, respecting `dashboard/.agents/skills/coding-conventions/SKILL.md` and `<= 350` line limits.
- Security, privacy, or compliance notes: Never store raw conversation IDs, file paths, or prompt text in `task-summary/*.md`; hash conversation IDs into `threadAlias` just like `codex-usage-snapshot.mjs`.
- Performance, reliability, or scalability notes: `transcript.jsonl` files are small (~50-500 KB) and can be read line-by-line or bounded.

## Options

- Option: `Antigravity transcript snapshot + backfill`
  - Summary: Add `bin/antigravity-usage-snapshot.mjs`, wire it into `task-summary-checkpoints.mjs`, add token badge in `TaskOverview`, and backfill `task-summary/*.md` from local artifacts + session logs.
  - Pros: Works automatically for future Antigravity sessions and populates real historical token data.
  - Cons: Older PRDs without local session logs will still show `Unavailable` for tokens (though their Task Summary overview/steps/repo results will be populated).
  - When to choose: Always—this is accurate, verifiable, and non-fabricated.

## Recommendation

Implement Antigravity interactive transcript snapshot support in `bin/`, surface cumulative token usage on `TaskOverview` cards, and backfill all missing `task-summary/*.md` files and `2026-11-29` / `2026-11-20` / `2026-11-27` token usage from verified local logs.

## Risks And Mitigations

- Risk: Double-counting or misattributing subagent transcripts to the wrong PRD.
  - Impact: Inflated or inaccurate token totals.
  - Mitigation: Match conversations to PRDs using explicit PRD/feature references in `transcript.jsonl` or `rollout-*.jsonl` and deduplicate by hashed conversation alias + invocation ID.
- Risk: Exceeding 350-line file limit in `bin/` or `dashboard/`.
  - Impact: Violates `AGENTS.md` repository rules.
  - Mitigation: Keep `bin/antigravity-usage-snapshot.mjs` as a focused leaf module `<= 250` lines.

## Highest-Risk Unknowns Or Clarifications Needed

None.
