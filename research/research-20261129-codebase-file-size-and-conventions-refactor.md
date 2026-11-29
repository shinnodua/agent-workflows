# Research Brief: Root Workspace File-Size and Coding Conventions Refactor

## Metadata

- Research ID: `RESEARCH-20261129-codebase-file-size-and-conventions-refactor`
- Title: `Root Workspace File-Size and Coding Conventions Refactor`
- Type: `research`
- Status: `reviewed`
- Created: `2026-11-29`
- Last updated: `2026-11-29`
- Owner: `tech-lead`
- Related artifact IDs: `["PRD-20261129-codebase-file-size-and-conventions-refactor"]`
- Source request: `/create-prd Refactor code with files have more than 350 lines, check other code convention then refactor also`
- Researcher role: `Project Manager + Tech Lead`

## Executive Summary

A workspace-wide scan identified **14 root-owned source files** exceeding 350 lines across `bin/`, `scripts/`, and `dashboard/` (ranging from 397 to 1,252 lines), plus **10 concrete convention violations** in `dashboard/src/` (static inline `style=` props, raw Tailwind utility strings in `HardnessEngineeringPanel.tsx`, and filtering/grouping helpers embedded in TSX components instead of `utils/`). Meanwhile, Biome formatting/linting, strict TypeScript (`"strict": true`, 0 `any` usages), component folder pairing (`Same/Same.tsx` + `Same.module.css`), and test placement (`utils/test/`) are clean.

The recommended approach is a **behavior-preserving modular refactor** that splits all 14 oversized files into cohesive modules of `<= 350` lines while keeping all public entry points (`bin/workflows.js`, `scripts/add-project.mjs`, `bin/task-summary-checkpoints.mjs`, `bin/office-sessions.mjs`, `dashboard/vite.config.ts`) and `package.json` `"files"`/`"bin"` contracts intact, updates `package.json` test scripts (`workflow:cli:test`, `project:add:test`) so split test files continue to execute, fixes all `dashboard/` convention violations, and documents the root `bin/` and `scripts/` structural conventions (`<= 350` lines, pure helper separation, no behavior change) in `AGENTS.md` / `docs/`.

## Short Version

- **Scope**: 14 files over 350 lines (`bin/`, `scripts/`, `dashboard/` including `vite.config.ts`, tests, and CSS modules) + 10 `dashboard/src/` convention items + documenting `bin/`/`scripts/` structural conventions.
- **Baseline**: `bun run workspace:check` passes cleanly (42 dashboard tests, typecheck, build, Biome lint, CLI tests, project:add tests, security tests, integrity check).
- **Key constraint**: Preserve all CLI entry points, npm `bin`/`files` paths, Vite virtual module & endpoint paths, and CSS module class contracts without altering runtime behavior or visual UI.

## Research Questions

- Which root-owned files exceed 350 lines, and what are their natural modular seams?
- What coding convention violations exist across `dashboard/src/`, `bin/`, and `scripts/`?
- Which public entry points, imports, `package.json` scripts, and skill/doc path references would break if files are split?

## Context

`dashboard/.agents/skills/coding-conventions/SKILL.md` requires keeping dashboard TypeScript/TSX files under 350 lines when practical, keeping component styles in colocated `Feature/Feature.module.css` files (avoiding long Tailwind utility strings or static inline styles in TSX), keeping pure parsing/grouping helpers under `dashboard/src/features/task-status/utils/`, keeping tests under `utils/test/`, and maintaining strict type safety. Root `bin/` and `scripts/` currently lack an explicit documented line-limit and helper-separation convention, and several CLI/script/test files have grown past 500–1,250 lines.

## Current Workspace Findings

- **Root workspace (`bin/`, `scripts/`, `dashboard/`)** (`modules/` is empty):
  - **14 files > 350 lines** (total 16,213 lines across root TS/TSX/JS/MJS/CJS/CSS):
    1. `bin/workflows.test.mjs` (1,252 lines) — CLI, model config, `add-project`, `security`, `summary`, and `office-sessions` tests.
    2. `bin/workflows.js` (1,206 lines) — CLI router, config/legacy migration, model sync/resolve/catalog, shim builders, helpers.
    3. `scripts/add-project.mjs` (990 lines) — git/index/module helpers, validation, `preview`/`save` + rollback, CLI.
    4. `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeSimulationModal.tsx` (927 lines) — polling hook, inline SVG floorplan, agent overlay, inspector sidebar, scrubber modal.
    5. `scripts/add-project.test.mjs` (804 lines) — git fixtures, save/rollback tests, conflict/edge-case tests.
    6. `dashboard/vite.config.ts` (669 lines) — workspace artifact loader, hardness code scanner, Vite plugin + endpoints.
    7. `bin/task-summary-checkpoints.mjs` (531 lines) — file lock/ledger I/O, checkpoint state machine, `recordChild`, CLI router.
    8. `dashboard/src/features/task-status/utils/officeSession.ts` (488 lines) — sanitization, summary derivation, resolution, replay cursor.
    9. `dashboard/src/features/task-status/components/OfficeSimulationModal/OfficeSimulationModal.module.css` (470 lines) — modal, floorplan/overlay, sidebar/ticker, keyframes/media queries.
    10. `bin/office-sessions.mjs` (429 lines) — sanitization, file locking/I/O, state mutation, CLI router.
    11. `dashboard/src/features/task-status/utils/test/artifactGrouping.test.ts` (416 lines) — grouping, identity, filtering, and sorting tests.
    12. `dashboard/src/features/task-status/utils/artifactGrouping.ts` (408 lines) — public filter/group/count functions, `UnionFind`, metadata/sort helpers.
    13. `dashboard/src/features/task-status/utils/hardnessScanner.ts` (406 lines) — `hardnessRuleCatalog` static data + `buildScanReportFromResults`.
    14. `dashboard/src/features/task-status/components/TaskStatusDashboard/TaskStatusDashboard.tsx` (397 lines) — dashboard shell, `ContentPanel`, `buildDocumentModuleTabs`.
  - **Convention violations in `dashboard/src/`**:
    - Static inline `style=` in TSX: `OfficeSimulationModal.tsx:333`, `OfficeSimulationModal.tsx:355`, `TaskOverview.tsx:116`. (Dynamic `style=` for coordinates/colors/widths at `OfficeSimulationModal.tsx:690,723`, `MarkdownDialog.tsx:154`, `HardnessEngineeringPanel.tsx:105` are runtime-computed and valid.)
    - Tailwind utility strings in `className` instead of CSS module classes: `HardnessEngineeringPanel.tsx:80,83,179,209` (4 occurrences).
    - Business/filtering/grouping logic in components instead of `utils/`: `TaskStatusDashboard.tsx:386-397` (`buildDocumentModuleTabs`), `OfficeSimulationModal.tsx:62-78,248-254,268-278` (`matchesFilter`, `zoneCounts`, `linkedArtifact`), `HardnessEngineeringPanel.tsx:44-59` (`filteredItems`).
    - Clean areas (0 violations): component folder pairing (`Same/Same.tsx` + `Same.module.css`), test folder placement (`utils/test/`), TypeScript strictness (0 `any`), thin `App.tsx` (5 lines).
  - **Path & package contracts**:
    - `package.json` `"files"` includes `"bin"`, `"scripts"`, `"dashboard/src"`, `"dashboard/vite.config.ts"` — new helper modules inside those directories are automatically published.
    - `package.json` `"workflow:cli:test"` (`node --test bin/workflows.test.mjs`) and `"project:add:test"` (`node --test scripts/add-project.test.mjs`) target single files and must be updated to run split test files.
    - `bin/postinstall.js:34`, `.agents/skills/auto-mode/SKILL.md:19`, `.agents/skills/add-project/references/save-protocol.md` reference `bin/workflows.js` and `scripts/add-project.mjs` by exact path; these entry points and their named exports must stay intact.

## External Findings

- None (internal workspace refactor).

## Reference URLs

- None.

## Product Implications

- Users and use cases: Workspace maintainers and coding agents reading, modifying, and testing root CLI tools, scripts, and dashboard UI.
- Goals this may support: Faster navigation, smaller reviewable diffs, consistent enforcement of `<= 350` lines and `coding-conventions`, and documented structural standards for `bin/` and `scripts/`.
- Non-goals or scope boundaries: No new user-facing features, no visual redesign, no changes to `modules/`, and no changes to CLI flags or dashboard API/virtual-module contracts.
- UX and workflow notes: Dashboard visual rendering and CLI outputs must remain identical before and after refactoring.

## Technical Implications

- Affected repositories: Root `agent-workflows` repository only (`bin/`, `scripts/`, `dashboard/`, `package.json`, `AGENTS.md` / `docs/`).
- Shared contracts or data models: Preserve all exported symbols, CLI subcommands/flags, Vite virtual module `virtual:workspace-artifacts`, `/__workspace-artifacts.json`, and `/__office-session.json`.
- API/backend considerations: `dashboard/vite.config.ts` runs in Node via Vite/esbuild; extracted loaders/scanners under `dashboard/src/features/task-status/utils/` must use only Node builtins and pure TS types (no browser/Vite-client globals or `.css` imports).
- Web/client considerations: Extracted CSS modules must keep `@keyframes` in the same CSS module as the rules referencing them.
- Security, privacy, or compliance notes: Preserve all path-containment, secret-redaction, symlink-isolation, and atomic-lock behaviors in `bin/office-sessions.mjs`, `bin/task-summary-checkpoints.mjs`, `scripts/add-project.mjs`, and `dashboard/vite.config.ts`.

## Options

- Option: **In-place modular extraction with stable entry-point re-exports**
  - Summary: Keep all existing entry-point filenames (`bin/workflows.js`, `scripts/add-project.mjs`, `bin/task-summary-checkpoints.mjs`, `bin/office-sessions.mjs`, `dashboard/vite.config.ts`, component entry files) and extract cohesive helpers/subcomponents into sibling modules `<= 350` lines, updating `package.json` test scripts for split test files.
  - Pros: Zero breaking changes for npm `bin`, `postinstall.js`, skills, docs, or existing imports; incremental and easy to test per stage.
  - Cons: Entry-point files retain thin re-export/wiring boilerplate.
  - When to choose: Always for behavior-preserving refactors with external path references.

## Recommendation

Adopt **In-place modular extraction with stable entry-point re-exports**, fix all 10 `dashboard/src/` convention violations (static inline styles, `HardnessEngineeringPanel.tsx` Tailwind classes, and component-embedded filtering/grouping logic), update `package.json` test scripts to cover split test files, and document the root `bin/` and `scripts/` structural conventions (`<= 350` lines, pure helper separation, no behavior change) in `AGENTS.md` (and a concise reference in `docs/` if appropriate).

## Risks And Mitigations

- Risk: Split test files silently skipped by `npm`/`bun` test scripts.
  - Impact: False-green `workspace:check`.
  - Mitigation: Update `workflow:cli:test` and `project:add:test` in `package.json` to run all split test files and verify test counts match baseline.
- Risk: `dashboard/vite.config.ts` importing browser-coupled modules when extracting loaders/scanners.
  - Impact: Vite config load failure in Node.
  - Mitigation: Keep extracted Node loaders/scanners free of DOM, CSS, or `import.meta.env` references.
- Risk: `bin/workflows.js` `packageRoot` relative path (`..`) or shebang broken during extraction.
  - Impact: CLI fails when invoked globally or via `postinstall.js`.
  - Mitigation: Keep `bin/workflows.js` at `bin/workflows.js` with `#!/usr/bin/env node` and keep helper modules in `bin/` (same `..` depth) or pass `packageRoot` explicitly.

## Highest-Risk Unknowns Or Clarifications Needed

- None (all scope, convention, and workflow questions were resolved with the developer).

## Validation Ideas

- Run `bun run workspace:check` (integrity, `workflow:cli:test`, `project:add:test`, `security:test`, `lint`, `dashboard:test`, `dashboard:typecheck`, `dashboard:build`) and verify test counts match or exceed baseline.
- Verify with `wc -l` that every root-owned source file under `bin/`, `scripts/`, and `dashboard/` (`*.ts`, `*.tsx`, `*.js`, `*.mjs`, `*.cjs`, `*.css`) is `<= 350` lines.
- Verify 0 remaining convention violations (static inline styles, raw Tailwind utility strings in `HardnessEngineeringPanel.tsx`, component-embedded filtering/grouping helpers).

## Open Questions

- None.

## Follow-Up Inputs For PRD Or Plan

- Suggested PRD scope: Split all 14 root-owned files > 350 lines, remediate `dashboard/src/` convention violations, update `package.json` test scripts, and document `bin/`/`scripts/` structural conventions.
- Suggested affected platforms: Root `agent-workflows` workspace (`bin/`, `scripts/`, `dashboard/`, `package.json`, `AGENTS.md`).
- Suggested acceptance criteria: Every root source file `<= 350` lines, 0 convention violations, `bun run workspace:check` passes with full test coverage, and zero behavior/UI regressions.
- Suggested sequencing: Stage 1: `bin/` + `scripts/` splits and test-script updates; Stage 2: `dashboard/vite.config.ts` + `dashboard/src/` utils & convention fixes; Stage 3: `dashboard/` components & CSS module splits + convention docs + final validation.
