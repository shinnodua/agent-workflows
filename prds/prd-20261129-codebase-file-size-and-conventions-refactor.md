# Product Requirements Document: Codebase File-Size and Coding Conventions Refactor

## Metadata

- PRD ID: `PRD-20261129-codebase-file-size-and-conventions-refactor`
- Title: `Codebase File-Size and Coding Conventions Refactor`
- Type: `prd`
- Status: `approved`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `project-manager`
- Related artifact IDs: `["RESEARCH-20261129-codebase-file-size-and-conventions-refactor"]`
- Source request: `/create-prd Refactor code with files have more than 350 lines, check other code convention then refactor also`
- Research sources:
  - `RESEARCH-20261129-codebase-file-size-and-conventions-refactor`: [research-20261129-codebase-file-size-and-conventions-refactor.md](../research/research-20261129-codebase-file-size-and-conventions-refactor.md) - Full inventory of 14 files > 350 lines, convention audit, and entry-point/package contracts.

## Problem

Fourteen root-owned source files across `bin/`, `scripts/`, and `dashboard/` have grown beyond 350 lines (up to 1,252 lines), making them harder to navigate, review, and maintain safely. Additionally, `dashboard/src/` contains several coding convention violations relative to `dashboard/.agents/skills/coding-conventions/SKILL.md` (static inline `style=` props, raw Tailwind utility strings in `HardnessEngineeringPanel.tsx`, and filtering/grouping helpers embedded in TSX components instead of `utils/`), and `bin/`/`scripts/` lack documented structural conventions for file size and pure-helper separation.

## Research Context

- Research brief: `RESEARCH-20261129-codebase-file-size-and-conventions-refactor`
- Key findings used:
  - 14 root-owned files exceed 350 lines (`bin/workflows.test.mjs`, `bin/workflows.js`, `scripts/add-project.mjs`, `OfficeSimulationModal.tsx`, `scripts/add-project.test.mjs`, `dashboard/vite.config.ts`, `bin/task-summary-checkpoints.mjs`, `officeSession.ts`, `OfficeSimulationModal.module.css`, `bin/office-sessions.mjs`, `artifactGrouping.test.ts`, `artifactGrouping.ts`, `hardnessScanner.ts`, `TaskStatusDashboard.tsx`).
  - `dashboard/src/` has 3 static inline `style=` props, 4 raw Tailwind `className` usages in `HardnessEngineeringPanel.tsx`, and 3 components with embedded filtering/grouping helpers.
  - `package.json` `"workflow:cli:test"` and `"project:add:test"` invoke single test files by exact path and must be updated if test files are split.
  - `bin/workflows.js`, `scripts/add-project.mjs`, `bin/task-summary-checkpoints.mjs`, `bin/office-sessions.mjs`, and `dashboard/vite.config.ts` are referenced by external callers/docs and must preserve their paths, CLI interfaces, and public exports.
- Source gaps:
  - None.

## Goals

- Reduce every root-owned source file (`bin/`, `scripts/`, `dashboard/` including `vite.config.ts`, test files, and CSS modules) to `<= 350` lines.
- Resolve all coding convention violations in `dashboard/src/` per `dashboard/.agents/skills/coding-conventions/SKILL.md` and `biome.json`.
- Document and apply consistent structural conventions (`<= 350` lines, pure helper separation, behavior preservation) for root `bin/` and `scripts/`.
- Preserve 100% of existing CLI, Vite endpoint, dashboard UI, and security/integrity behavior.

## Non-Goals

- Adding new product features, CLI subcommands, or UI/UX changes.
- Modifying `modules/` (currently empty) or `templates/`/`roles/` outside documenting `bin/`/`scripts/` conventions.
- Changing npm package exports, CLI flags, or dashboard visual appearance.
- Modifying dynamic runtime `style=` props that compute coordinates, widths, or role colors at runtime.

## Users And Use Cases

- User: Workspace maintainers and AI coding agents.
- Use case: Quickly locate, understand, modify, and review modular files under 350 lines without breaking CLI entry points, tests, or dashboard styling conventions.

## Requirements

Functional requirements:

- Split all 14 root-owned source files currently over 350 lines into cohesive modules, each `<= 350` lines.
- Preserve all existing entry-point file paths, CLI commands/flags, and exported public symbols via thin entry points or re-exports.
- Update `package.json` test scripts (`workflow:cli:test`, `project:add:test`) so all split test files execute during `bun run workspace:check`.
- Move static inline `style=` props in `OfficeSimulationModal.tsx` and `TaskOverview.tsx` into their colocated CSS modules.
- Replace raw Tailwind utility `className` strings in `HardnessEngineeringPanel.tsx` with semantic classes in `HardnessEngineeringPanel.module.css`.
- Extract component-embedded filtering/grouping/lookup helpers (`buildDocumentModuleTabs` in `TaskStatusDashboard.tsx`, `matchesFilter`/`zoneCounts`/`linkedArtifact` in `OfficeSimulationModal.tsx`, `filteredItems` in `HardnessEngineeringPanel.tsx`) into `dashboard/src/features/task-status/utils/`.
- Document the root `bin/` and `scripts/` structural conventions (`<= 350` lines, pure helper separation, stable entry points, behavior preservation) in `AGENTS.md`.

Non-functional requirements:

- Zero behavioral or visual regressions across CLI commands, `add-project`, `office-sessions`, `task-summary-checkpoints`, and the dashboard UI.
- Security-critical helpers (secret redaction/sanitization, `O_NOFOLLOW`/`ino`/`dev`/atomic lock/write with `0o700`/`0o600` modes, `core.hooksPath=/dev/null`/URL/path-containment/rollback, and Vite same-origin DELETE/symlink checks) must be extracted as cohesive units without loosening modes, checks, or regex patterns.
- All `bun run workspace:check` checks must pass after refactoring.

## User Flows

1. Developer or CI runs `bun run workspace:check` — all CLI, `add-project`, security, integrity, lint, dashboard unit tests, typecheck, and production build checks pass.
2. Developer runs `bunx workflows ...` or `node scripts/add-project.mjs ...` — behavior, flags, and outputs match pre-refactor behavior.
3. Developer opens the dashboard (`bun run dashboard:dev` / `bunx workflows dashboard`) — all views, including Office Simulation and Hardness Engineering, render and behave identically.

## Affected Platforms

- `agent-workflows` (root workspace): `bin/`, `scripts/`, `dashboard/`, `package.json`, `AGENTS.md`.

## Data, API, And Package Contracts

- Shared types or packages: Keep `dashboard/src/types.ts` and all public exports in `officeSession.ts`, `artifactGrouping.ts`, `hardnessScanner.ts`, `bin/office-sessions.mjs`, `bin/task-summary-checkpoints.mjs`, and `scripts/add-project.mjs` stable.
- API endpoints: Preserve `virtual:workspace-artifacts`, `/__workspace-artifacts.json`, and `/__office-session.json` in `dashboard/vite.config.ts`.
- Events or runtime interfaces: Preserve `bin/workflows.js` npm `"bin"` entry and `bin/postinstall.js` invocation.
- Compatibility requirements: `package.json` `"files"` already publishes `bin`, `scripts`, `dashboard/src`, and `dashboard/vite.config.ts`. Extracted `dashboard/vite.config.ts` helpers must live under `dashboard/src/` (Node-only, no DOM/CSS imports) or `"files"` must be updated and verified with `npm run package:dry-run`.

## UX Notes

- No UI/UX changes. Visual appearance, layout, and interactions remain identical.
- Design not applicable: This is a behavior-preserving internal code refactor with zero user-facing visual, layout, or interaction changes.

## Acceptance Criteria

- Every `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, and `.css` source file under `bin/`, `scripts/`, and `dashboard/` (excluding `node_modules` and `dist`) is `<= 350` lines.
- Zero static inline `style=` props in dashboard TSX files (`OfficeSimulationModal.tsx`, `TaskOverview.tsx`).
- Zero raw Tailwind utility `className` strings in `HardnessEngineeringPanel.tsx`; semantic CSS module classes used instead.
- Component-embedded filtering/grouping/lookup helpers moved to `dashboard/src/features/task-status/utils/` with unit coverage where appropriate.
- Root `bin/` and `scripts/` structural conventions documented in `AGENTS.md`.
- `bun run workspace:check` passes completely with all existing positive and negative/abuse-case tests (secret redaction, path traversal/symlink rejection, same-origin DELETE, lock/TOCTOU, rollback) passing and zero deleted or relaxed assertions.

## Risks And Tradeoffs

- Risk: Split test files could be omitted from `package.json` test scripts. Mitigation: Update `workflow:cli:test` and `project:add:test` and verify total test counts match or exceed baseline (42 dashboard tests + all CLI/add-project tests).
- Risk: Extracting `dashboard/vite.config.ts` helpers into `dashboard/src/` could accidentally pull in browser/CSS imports. Mitigation: Keep Node-only loaders/scanners strictly free of DOM, CSS, or Vite client globals.
- Risk: Splitting CSS modules could separate `@keyframes` from rules that reference them. Mitigation: Keep `@keyframes` in the same CSS module as their consumers.
- Risk: Extracted `bin/`, `scripts/`, or `OfficeSimulationModal` helpers could import back from entry points or hardcode `..` `packageRoot` depth. Mitigation: Extract shared constants/types into leaf modules that never import from entry points, and pass `packageRoot` explicitly if helpers live in subdirectories.

## Open Questions

- None.

## Design Artifacts

- `N/A`: Behavior-preserving refactor with no UI/UX changes; design stage skipped per `auto-mode` policy.

## Approval

- Approved by: `auto-mode (developer-enabled)`
- Approved on: `2026-11-29`
- Approval command: `$auto-mode on`
