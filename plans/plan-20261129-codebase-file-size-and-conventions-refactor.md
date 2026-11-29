# Implementation Plan: Codebase File-Size and Coding Conventions Refactor

### Metadata

- Plan ID: `PLAN-20261129-codebase-file-size-and-conventions-refactor`
- PRD ID: `PRD-20261129-codebase-file-size-and-conventions-refactor`
- Type: `plan`
- PRD link: [`../prds/prd-20261129-codebase-file-size-and-conventions-refactor.md`](../prds/prd-20261129-codebase-file-size-and-conventions-refactor.md)
- Research sources:
  - `RESEARCH-20261129-codebase-file-size-and-conventions-refactor`: [research-20261129-codebase-file-size-and-conventions-refactor.md](../research/research-20261129-codebase-file-size-and-conventions-refactor.md) - Inventory of 14 oversized files, 10 dashboard convention items, and package/CLI contracts.
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `["PRD-20261129-codebase-file-size-and-conventions-refactor", "RESEARCH-20261129-codebase-file-size-and-conventions-refactor"]`

### Title

`Codebase File-Size and Coding Conventions Refactor`

### Goal

Split all 14 root-owned source files over 350 lines into cohesive modules `<= 350` lines, remediate all `dashboard/src/` coding convention violations, and document structural conventions for `bin/` and `scripts/` in `AGENTS.md`, while preserving 100% of existing CLI, Vite, dashboard, and security behavior.

### Research Inputs

- Research brief: `RESEARCH-20261129-codebase-file-size-and-conventions-refactor`
- Key planning implications:
  - `package.json` `"workflow:cli:test"` and `"project:add:test"` must be updated when splitting `bin/workflows.test.mjs` and `scripts/add-project.test.mjs`.
  - Entry-point files (`bin/workflows.js`, `scripts/add-project.mjs`, `bin/task-summary-checkpoints.mjs`, `bin/office-sessions.mjs`, `dashboard/vite.config.ts`) must remain at their exact paths with unchanged CLI/export contracts; extracted helpers must be leaf modules that never import back from entry points.
  - Security-critical helpers (`O_NOFOLLOW`/`ino`/`dev`/atomic writes/locks, `SECRET_PATTERNS`/ANSI-bidi sanitization, `core.hooksPath=/dev/null`/URL/path containment/rollback, Vite same-origin DELETE/symlink checks) must move as cohesive units with zero loosened checks.
  - `dashboard/vite.config.ts` helpers extracted into `dashboard/src/` must remain Node-only (no DOM, CSS, or Vite client globals).
- Source gaps:
  - None.

### Scope

In scope:

- Split all 14 root-owned files > 350 lines (`bin/`, `scripts/`, `dashboard/` including `vite.config.ts`, tests, and CSS modules) into files `<= 350` lines.
- Update `package.json` test scripts (`workflow:cli:test`, `project:add:test`) to run all split test files.
- Fix static inline `style=` props in `OfficeSimulationModal.tsx` and `TaskOverview.tsx`, raw Tailwind `className` strings in `HardnessEngineeringPanel.tsx`, and component-embedded filtering/grouping/lookup helpers in `TaskStatusDashboard.tsx`, `OfficeSimulationModal.tsx`, and `HardnessEngineeringPanel.tsx`.
- Document root `bin/` and `scripts/` structural conventions (`<= 350` lines, leaf helper extraction, stable entry points) in `AGENTS.md`.

Out of scope:

- Product feature additions, visual/UX changes, `modules/` (empty), or modifying dynamic runtime `style=` props.

### Affected Platforms

| Platform | Responsibility | Detailed Plan |
| --- | --- | --- |
| `agent-workflows` (root) | Root `bin/`, `scripts/`, `dashboard/`, `package.json`, `AGENTS.md` | Root plan (this document) |

### Cross-Repo Design

- Data contracts: Preserve all exported types and helper signatures across `dashboard/src/types.ts`, `officeSession.ts`, `artifactGrouping.ts`, `hardnessScanner.ts`, `bin/office-sessions.mjs`, `bin/task-summary-checkpoints.mjs`, and `scripts/add-project.mjs`.
- Shared packages or APIs: Preserve `virtual:workspace-artifacts`, `/__workspace-artifacts.json`, `/__office-session.json`, and `bin/workflows.js` CLI subcommands/flags.
- Runtime flow: Leaf helper modules -> entry-point modules / React components -> unchanged runtime execution.
- Dependency direction: Strict DAG from entry points/components down to leaf helpers; no helper imports from an entry point.

### Sequence

1. **Stage 1 — `bin/`, `scripts/`, `package.json` test scripts, and `AGENTS.md` conventions**:
   - Split `bin/workflows.js` into `bin/workflows.js`, `bin/workflows-config.mjs`, `bin/workflows-models.mjs`, `bin/workflows-shims.mjs`.
   - Split `bin/task-summary-checkpoints.mjs` into `bin/task-summary-checkpoints.mjs`, `bin/task-summary-ledger.mjs`.
   - Split `bin/office-sessions.mjs` into `bin/office-sessions.mjs`, `bin/office-sessions-io.mjs`.
   - Split `bin/workflows.test.mjs` into `bin/workflows-cli.test.mjs`, `bin/workflows-models.test.mjs`, `bin/task-summary.test.mjs`, `bin/office-sessions.test.mjs`.
   - Split `scripts/add-project.mjs` into `scripts/add-project.mjs`, `scripts/add-project-git.mjs`, `scripts/add-project-validate.mjs`, `scripts/add-project-ops.mjs`.
   - Split `scripts/add-project.test.mjs` into `scripts/add-project-fixture.mjs`, `scripts/add-project-save.test.mjs`, `scripts/add-project-conflicts.test.mjs`.
   - Update `package.json` `"workflow:cli:test"` and `"project:add:test"`; document `bin/`/`scripts/` conventions in `AGENTS.md`.
2. **Stage 2 — `dashboard/vite.config.ts` and `dashboard/src/features/task-status/utils/`**:
   - Extract `workspaceArtifactsLoader.ts` and `hardnessCodeScanner.ts` from `dashboard/vite.config.ts` into `dashboard/src/features/task-status/utils/` (Node-only).
   - Split `officeSession.ts` into `officeSession.ts`, `officeSessionDerive.ts`, `officeSessionSanitize.ts`, and add `matchesOfficeAgentFilter`, `countAgentsByZone`, `findLinkedArtifact`.
   - Split `artifactGrouping.ts` into `artifactGrouping.ts`, `artifactGroupingHelpers.ts`, and add `buildDocumentModuleTabs`.
   - Split `hardnessScanner.ts` into `hardnessScanner.ts`, `hardnessRuleCatalog.ts`, and add `filterHardnessItems`.
   - Split `utils/test/artifactGrouping.test.ts` into `artifactGrouping.test.ts` and `artifactFiltering.test.ts`.
3. **Stage 3 — `dashboard/src/features/task-status/components/` and CSS/convention fixes**:
   - Split `OfficeSimulationModal.tsx` and `OfficeSimulationModal.module.css` into `OfficeSimulationModal.tsx`, `OfficeFloorplanSvg.tsx`, `OfficeAgentOverlay.tsx`, `OfficeInspectorSidebar.tsx`, `useOfficeSessionPolling.ts`, `officeModalTypes.ts`, `OfficeSimulationModal.module.css`, `OfficeFloorplan.module.css`, `OfficeSidebar.module.css`; move static inline styles to CSS modules and delegate filtering/zone counts/artifact lookup to `utils/officeSession.ts`.
   - Split `TaskStatusDashboard.tsx` into `TaskStatusDashboard.tsx` and `TaskStatusContentPanel.tsx`, delegating `buildDocumentModuleTabs` to `utils/artifactGrouping.ts`.
   - Move static inline `style=` in `TaskOverview.tsx` to `TaskOverview.module.css`.
   - Replace raw Tailwind `className` strings in `HardnessEngineeringPanel.tsx` with `HardnessEngineeringPanel.module.css` classes and delegate filtering to `utils/hardnessScanner.ts`.

### Validation

- Root:
  - `bun run workspace:check` (runs `workspace:integrity`, `workflow:cli:test`, `project:add:test`, `security:test`, `lint`, `dashboard:test`, `dashboard:typecheck`, `dashboard:build`)
  - `npm run package:dry-run`
  - Line-count verification confirming all `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.css` files under `bin/`, `scripts/`, `dashboard/` are `<= 350` lines.

### Risks

- Split test files omitted from scripts -> update `package.json` and verify test counts match or exceed baseline.
- `vite.config.ts` importing browser-coupled modules -> keep extracted Vite helpers strictly Node-only.
- `@keyframes` separated from rules in CSS modules -> keep `@keyframes` in the same CSS module as their consumers.

### Open Questions

- None.

### Approval

- Approved by: `auto-mode (developer-enabled)`
- Approved on: `2026-11-29`
- Approval command: `$auto-mode on`
