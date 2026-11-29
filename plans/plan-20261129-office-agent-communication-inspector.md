# Office Agent Communication Inspector - Plan

## Metadata

- Plan ID: `PLAN-20261129-office-agent-communication-inspector`
- PRD ID: `PRD-20261129-office-agent-communication-inspector`
- Type: `plan`
- PRD link: [`../prds/prd-20261129-office-agent-communication-inspector.md`](../prds/prd-20261129-office-agent-communication-inspector.md)
- Research sources:
  - `RESEARCH-20261129-office-simulation-view: [Live Office Simulation View for Running Tasks](../research/research-20261129-office-simulation-view.md) - derived vs pushed session model.`
- Status: `complete`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `[PRD-20261129-office-agent-communication-inspector]`

## Title

Office Agent Communication Inspector

## Goal

Selecting a role in the Office Simulation modal lists that role's real communications (meeting and code review) with source links, and clearly labels placeholder/inferred text.

## Research Inputs

- Research brief: `RESEARCH-20261129-office-simulation-view`
- Key planning implications:
  - `parseMeetingDialogue` in `dashboard/src/features/task-status/utils/officeSessionHistory.ts` keeps only the first line per role and falls back to `DEFAULT_MEETING_DIALOGUE` in `officeSessionDeriveHelpers.ts`; this is the main accuracy gap.
  - Meeting logs have `Design Review` (agent, ?, contribution), `Agent Roster` and `Security Review` (finding) tables, so all rows are attributable per role (security findings to `security`).
  - Code review results (per `.agents/skills/approve-plan/repository-code-review.md`) are returned by reviewers with status and findings and recorded in `task-summary/<feature-id>.md`; there is no stable per-role table there, so reviews cannot be reliably derived today.
  - Pushed sessions use `workflows office set` (`bin/office-sessions.mjs`), which stores one bubble/detail per role.
- Source gaps:
  - Exact review rows in task summaries need a format check; the plan uses the pushed path for reviews and derivation only where attribution is explicit.

## Scope

In scope:

- Add `OfficeMessage` type and optional `messages` on `OfficeAgentState` (additive) in `dashboard/src/types.ts`.
- Parse all meeting rows per role into messages with kind, source path and row reference; mark defaults as `placeholder`.
- Stop presenting `DEFAULT_MEETING_DIALOGUE` as real text (bubble remains allowed but flagged).
- `workflows office set` appends to a capped per-role message history (new `--bubble`/`--detail` kept; add `--kind meeting|review` and `--source`).
- Derive review messages from task-summary review entries only when role attribution is explicit; otherwise unattributed.
- Inspector message list: grouping (Meeting / Code Review), source badge, link to artifact, expandable text, redaction badge, empty state, a11y labels.
- Tests (dashboard unit tests, `bin/office-sessions.test.mjs`).
- Update review skill doc to instruct reviewers/coordinator to push review findings via `workflows office set` (root workflow doc only).

Out of scope:

- Raw LLM transcripts, streaming, authoring from dashboard, submodule changes.

## Affected Platforms

| Platform | Responsibility | Detailed Plan |
| --- | --- | --- |
| root `dashboard/` | Types, derivation, Inspector UI, tests | this plan |
| root `bin/` | Office session CLI message history, tests | this plan |

No submodule plans are needed.

## Cross-Repo Design

- Data contracts: `OfficeMessage { id, roleId, kind: contribution|note|finding|verdict|reported, context: meeting|review, text, origin: source|placeholder|reported, timestamp?, sourcePath?, redacted? }`; `messages?: OfficeMessage[]` on agent state, capped (for example 50 per role, 1000 chars each with truncation flag).
- Shared packages or APIs: none; reuse `sanitizeReadText` / `officeSessionSanitize.ts` for all text.
- Runtime flow: derive -> merge pushed history -> inspector filters by selected role.
- Dependency direction: `bin/` writes JSON, `dashboard/` reads; both stay compatible with sessions lacking `messages`.

## Sequence

1. Types and sanitization contract (`dashboard/src/types.ts`, `officeSessionSanitize.ts`).
2. Derivation: refactor `parseMeetingDialogue` to return full message lists, keep `dialogue` map for existing bubbles; update `officeSessionDeriveHelpers.ts` and `officeSessionDerive.ts`.
3. `bin/office-sessions.mjs` (and `office-sessions-io.mjs`): message history append, new flags, caps; keep files <= 350 lines and `biome check .` clean.
4. UI: message list in `OfficeInspectorSidebar.tsx` plus CSS module; ticker selection reuses it.
5. Docs: update repository-code-review instructions and `docs/` mapping if any dashboard doc changes.
6. Repository code review (Tech Lead + Security) gate for root changes.

## Validation

- Root: `bun run dashboard:typecheck`, `bun run dashboard:test`, `bun run dashboard:build`, `bun run lint`, plus the root test script covering `bin/office-sessions.test.mjs`.
- Manual: open Office modal on a task with a meeting log; verify multi-line contributions, source links, placeholder badge, empty state.

## Risks

- Review attribution unavailable: show unattributed/empty state and rely on pushed messages; documented in the UI.
- Payload growth: caps and truncation indicators.
- Sensitive text: single sanitization path, redaction badge.
- Regression of existing bubbles/replay: keep `dialogue` map and add tests for unchanged sessions.

## Decisions From Review

- Review messages are push-only (`workflows office set --context review`); no review artifact parsing.
- Session-supplied origins are forced to `reported`; text inputs are bounded before sanitization; CLI message cap is 500 chars to stay under the 512KB session reader limit.


## Open Questions

- None blocking. Review row format in task summaries to be confirmed during implementation; fallback is the pushed path.

## Approval

- Approved by: `developer (explicit command)`
- Approved on: `2026-11-29`
- Approval command: `$approve-plan PLAN-20261129-office-agent-communication-inspector`
