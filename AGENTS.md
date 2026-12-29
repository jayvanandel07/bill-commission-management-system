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
