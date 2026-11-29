# Office Agent Communication Inspector

## Metadata

- PRD ID: `PRD-20261129-office-agent-communication-inspector`
- Title: `Office Agent Communication Inspector`
- Type: `prd`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `project-manager`
- Related artifact IDs: `[PRD-20261129-office-simulation-view, PRD-20261129-office-replay-camera-simulation]`
- Source request: `Khi chọn 1 Agent role đang trong meeting hoặc review code, có hiển thị được chính xác giao tiếp của agent đó là gì không? -> có, tạo PRD rồi approve luôn`
- Research sources:
  - `RESEARCH-20261129-office-simulation-view: [Live Office Simulation View for Running Tasks](../research/research-20261129-office-simulation-view.md) - defines derived vs pushed office session data and the role/zone model.`

## Problem

In the Office Simulation modal, selecting an agent role shows only status (model, zone, state, tokens, step) plus a single `detailText`/`bubbleText` line. During a sprint meeting or code review the developer cannot see what that agent actually communicated. Today's meeting text is the first parsed line per role from the meeting log, or a hard-coded default sentence (`DEFAULT_MEETING_DIALOGUE`) that looks like real speech but is not. Code review output (Tech Lead / Security findings and verdicts) is not attributed to roles at all. The display is therefore neither accurate nor traceable.

## Research Context

- Research brief: `RESEARCH-20261129-office-simulation-view`
- Key findings used:
  - Office sessions are either `derived` from workspace artifacts or `pushed` via `workflows office set`; both carry short, sanitized, truncated text.
  - Meeting logs under `meeting-logs/` and review results are existing sources of per-role communication.
- Source gaps:
  - Repository code review artifact format is not yet confirmed as role-attributable; to be verified during planning.

## Goals

- Selecting a role shows an ordered list of that role's real communications (meeting contributions and review findings/verdicts), each with timestamp, context (meeting or review) and source.
- Every shown line is clearly labelled as real (from a source artifact) or placeholder/inferred, so default text is never presented as actual speech.
- Each real message links to its source artifact (meeting log or review record).

## Non-Goals

- Capturing raw LLM chat transcripts or tool calls.
- Real-time streaming of agent output beyond existing polling.
- Changing how meetings or reviews are run.
- Editing or authoring messages from the dashboard.

## Users And Use Cases

- User: Developer monitoring a running task.
- Use case: Click an agent in a meeting or review and read exactly what it said or flagged, and jump to the source.

## Requirements

Functional requirements:

- The Agent Inspector lists all messages for the selected role in the current session, newest context clearly grouped (Meeting / Code Review), in chronological order.
- Each message shows: text, kind (contribution, note, finding, verdict), timestamp when available, and source label with a link to the artifact.
- Meeting messages come from all parsed contributions, notes and findings of the role, not only the first one.
- Code review messages come from Tech Lead and Security review results attributed to the correct role.
- Messages derived from defaults or step-name inference are shown with an explicit "placeholder / inferred" badge, or omitted from the message list; they must never appear as real speech.
- Messages pushed through `workflows office set` appear as "reported by agent" messages with timestamps.
- Roles with no real communication show an explicit empty state.
- Selecting a role from the activity ticker opens the same message list.

Non-functional requirements:

- Existing sanitization and redaction rules apply; redacted messages show the redaction badge.
- Long text is expandable rather than silently truncated; truncation is indicated.
- Message list is keyboard accessible and screen-reader labelled.
- Backwards compatible with existing session JSON and meeting log formats.

## User Flows

1. Developer opens the Office Simulation for a running task.
2. Developer clicks a role during a meeting or review step.
3. Inspector shows the role status and a message list with source badges.
4. Developer clicks a source link to open the meeting log or review artifact.

## Affected Platforms

- Root `dashboard/`: Inspector UI, message derivation from meeting logs and review artifacts.
- Root `bin/` (`workflows office`): optional message history for pushed messages.
- Submodules: not affected.

## Data, API, And Package Contracts

- Shared types or packages: extend dashboard `OfficeAgentState` / session types with an optional per-role `messages` list; additive only.
- API endpoints: none new expected.
- Events or runtime interfaces: `workflows office set` bubble/detail may append to message history.
- Compatibility requirements: sessions without `messages` render as before with the empty state.

## UX Notes

- Empty, loading and error states must be defined; placeholder badge uses clear non-speech styling.
- Messages remain within existing modal layout; sidebar scrolls.

## Acceptance Criteria

- Selecting a role in a meeting shows every contribution for that role from the meeting log with a source link.
- Selecting Tech Lead or Security after a code review shows their findings/verdicts when the review artifact provides them.
- No default or inferred sentence is shown as real communication without a placeholder badge.
- Roles with no communication show the empty state.
- Existing office session tests pass and new tests cover multi-message parsing, attribution and placeholder labelling.

## Risks And Tradeoffs

- Review artifacts may lack stable role attribution; mitigation: show only attributable items and label the rest as unattributed.
- Sensitive content in messages; mitigation: reuse existing sanitization.
- Larger session payloads; mitigation: cap message count and length with indicators.

## Decisions From Review

- Code review messages are push-only: the coordinator publishes Tech Lead and Security findings with `workflows office set --context review`; review artifacts are not parsed. Derived sessions show meeting messages only.
- Redaction is best-effort pattern matching; full agent transcripts are never persisted. Session files can only produce `reported` messages; `placeholder` and `source` origins are derive-only.
- Undated source messages stay visible at every replay cursor.


## Open Questions

- None

## Design Artifacts

- None (reuses existing Office Simulation modal and sidebar patterns).

## Approval

- Approved by: `developer (explicit request: "tạo PRD rồi approve luôn")`
- Approved on: `2026-11-29`
- Approval command: `$approve-prd PRD-20261129-office-agent-communication-inspector`
