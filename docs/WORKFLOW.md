# Agile Operating Playbook (`HarborBooks`)

This playbook defines how **HarborBooks (`bill-commission-management-system`)** is planned, built, verified, and released by a solo founder/operator working with AI agents.

## 1. Kanban Flow

Work is tracked continuously in GitHub Issues + a GitHub Project board with five columns:

| Column | Meaning | Exit Rule |
| --- | --- | --- |
| **Backlog** | Ideas, future roadmap items, untriaged bugs. | Reviewed during triage. |
| **Ready** | Well-scoped issues that pass Definition of Ready. | Picked up on a prefixed branch. |
| **In Progress** | Actively being implemented (**WIP limit: 1–2**). | PR opened with verification output. |
| **Review** | PR open; CI running or operator reviewing diff/preview. | CI green and approved. |
| **Done** | Merged into `main` and ready for Staging/release. | Included in next `v0.x.0` tag. |

## 2. Definition of Ready (DoR)

Before moving an issue from **Backlog** to **Ready**, ensure it has:
- A clear problem statement or user outcome.
- Testable acceptance criteria checkboxes.
- Identified scope (UI, API, accounting/calculations, Prisma schema, auth/storage).
- Size estimate ≤ **M** (split **L** issues into smaller vertical slices first).

## 3. Definition of Done (DoD)

An issue is **Done** only when:
- Changes live on a short-lived prefixed branch (`feat/`, `fix/`, `chore/`, `refactor/`) merged via PR.
- Automated CI passes: `prisma generate`, `tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build`.
- New or changed calculation/domain logic has unit tests covering normal and edge cases.
- `CHANGELOG.md` is updated under `## [Unreleased]` (for `feat/`, `fix/`, or `refactor/`).
- `docs/ARCHITECTURE.md` is updated if any module or export was added, renamed, or removed.
- No `.env`, `*.tsbuildinfo`, or unrelated edits are included.
- Files remain focused (~under 250–300 lines).

## 4. Branching & Release Strategy (Trunk-Based)

- **`main` is always releasable.** Never push directly to `main`.
- Branch from latest `main` using a prefix:
  - `feat/<short-name>` — new functionality
  - `fix/<short-name>` — bug fix
  - `refactor/<short-name>` — internal cleanup with no behavior change
  - `chore/<short-name>` — tooling, docs, CI, dependencies
- **Staging / Preview:** Every merge to `main` deploys to the Staging/Preview environment (when hosting is configured).
- **Production Releases:** Cut semantic tags (`v0.x.0`) from `main` after verifying Staging:
  1. Move `## [Unreleased]` entries in `CHANGELOG.md` under `## [v0.x.0] - YYYY-MM-DD`.
  2. Tag and push: `git tag v0.x.0 && git push origin v0.x.0`.
  3. Create a GitHub Release summarizing the changes.
- **Hotfixes:** Branch `fix/<issue>` from `main`, pass CI, merge, and tag a patch release (`v0.x.y`).

## 5. Weekly Triage & Release Cadence (15 Minutes)

1. **Triage:** Label and prioritize new issues; close duplicates/stale items.
2. **Promote:** Refine the top 2–4 issues to meet DoR and move them to **Ready**.
3. **Review:** Confirm `main` CI is green and verify completed work in Staging/Preview.
4. **Release:** If user-facing value landed, promote `CHANGELOG.md` and tag `v0.x.0`.
5. **Align:** Update `ROADMAP.md` only when phase milestones shift.

## 6. Architecture Decision Records (ADRs)

Record significant technical decisions (database design, storage drivers, auth changes, accounting rules) in `docs/decisions/` using `docs/decisions/0000-template.md` (e.g., `0001-cloud-storage-adapter.md`).

## 7. AI Agent Handoff Protocol

When delegating an issue to an AI agent:
1. Share the issue link or acceptance criteria verbatim.
2. Require the agent to list exact files to create/modify and wait for approval before editing code (per `AGENTS.md`).
3. Require the agent to run `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build`, and paste pass/fail results into the PR description using `.github/PULL_REQUEST_TEMPLATE.md`.

## 8. One-Time GitHub Setup Checklist

After merging this playbook:
1. **Branch protection (`Settings → Branches`):** Protect `main` — require a pull request before merging, require the `Typecheck, Lint, Test & Build` CI check to pass, and block force pushes.
2. **Project board (`Projects → New project`):** Create a Board view named **HarborBooks** with columns `Backlog`, `Ready`, `In Progress`, `Review`, and `Done`.
3. **Seed issues:** Turn remaining Phase 2/3 items from `ROADMAP.md` into GitHub Issues and link them to the board.
