## Summary

Closes #

<!-- Brief summary of what changed and why. -->

## Change Type

- [ ] `feat` (new feature)
- [ ] `fix` (bug fix)
- [ ] `refactor` (code restructuring without behavior change)
- [ ] `chore` / `docs` (tooling, CI, tests, documentation)

## Database / Migration Impact

- [ ] None
- [ ] Schema change (`prisma/schema.prisma`) — describe migration/backfill steps:
- [ ] Seed change (`prisma/seed.ts`)

## Verification Results

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc --noEmit` | <!-- PASS / FAIL --> |
| Lint | `npm run lint` | <!-- PASS / FAIL --> |
| Unit tests | `npm test` | <!-- PASS (X/X) / FAIL --> |
| Build | `npm run build` | <!-- PASS / FAIL --> |

## Definition of Done

- [ ] Branch uses a prefixed name (`feat/`, `fix/`, `chore/`, `refactor/`)
- [ ] New/modified helpers and calculations include unit tests (normal + edge cases)
- [ ] `CHANGELOG.md` updated under `## [Unreleased]` (for `feat/`, `fix/`, `refactor/`)
- [ ] `docs/ARCHITECTURE.md` updated if modules or exports were added/renamed/removed
- [ ] Changed files stay focused (~under 250–300 lines) with no unrelated edits
- [ ] No `.env`, `*.tsbuildinfo`, or local cache files committed
