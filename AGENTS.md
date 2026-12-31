# Project Rules (`bill-commission-management-system`)

## Architecture & Boundaries
- **UI components:** Render data and handle user input only. Do not put billing, commission, or ledger calculation logic inside UI components.
- **Business logic / utilities:** Keep calculations, formatting, and validation in dedicated helper/domain modules so they can be reused and tested.
- **Types:** Define shared TypeScript interfaces/types in one place rather than duplicating them across files.

## Code Hygiene
- **File size limit:** Keep files focused and roughly under 250–300 lines. Split larger files into smaller, named modules.
- **Reuse first:** Before creating a new helper or component, search the existing repo for one you can reuse or extend.
- **No unrelated edits:** Touch only the files required for the current task. Do not reformat or refactor unrelated files in a feature PR.

## Git & Verification
- Never push directly to `main`. Use prefixed branches (`feat/`, `fix/`, `chore/`, `refactor/`).
- Never commit build artifacts (`*.tsbuildinfo`), `.env` files, or local caches.
- Before pushing or opening a PR, run `tsc --noEmit` (plus lint/tests if configured) and report the results.

## Workflow
- Before editing code on any non-trivial task, list the exact files you plan to create or modify and wait for approval.

## Documentation & Testing (Required for Every Change)
- **Changelog:** Update `CHANGELOG.md` under `## [Unreleased]` with a 1-line summary for every `feat/`, `fix/`, or `refactor/` PR.
- **Architecture:** If you add, rename, or remove a module/function, update `docs/ARCHITECTURE.md` in the same PR.
- **Unit tests:** Every new or modified calculation, helper, or business-logic function must include or update corresponding unit tests covering normal and edge cases.
- **PR check:** Before opening any PR, run `tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build`, and report pass/fail results using `.github/PULL_REQUEST_TEMPLATE.md`.
- **Workflow & ADRs:** Follow the Kanban, trunk-based branching, and release cadence in `docs/WORKFLOW.md`. Record major architectural decisions in `docs/decisions/` using `0000-template.md`.

## Known Issues & Tech Debt Tracking
- When encountering a reproducible, out-of-scope bug, failing test/tooling issue, or security/config gap during a task, do NOT fix it in the current PR.
- Track these in GitHub Issues (labels: `bug` or `tech-debt`), checking for existing duplicates first.
- Require user approval before creating a GitHub Issue: propose the issue title, labels, priority, and body (exact error/repro command, affected file(s), impact/severity, and PR/branch where noticed) and wait for confirmation.
- Always add newly created issues to the project board and set their **Priority** field (if the GitHub token/integration lacks Project board access, explicitly remind the user to set it manually).
- Do not propose issues for trivial style nitpicks or transient local environment hiccups (e.g., stray swap files).
