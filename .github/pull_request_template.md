## Agent and version
- Agent (Claude, Codex, person):
- Version (next above main's VERSION):
- [ ] Merged the latest `origin/main` just before opening this; version, DEC and migration numbers taken after that
- [ ] `CHANGELOG.md` entry `## [x.y.z] · YYYY-MM-DD · Agent: <name>`
- [ ] `npm run release:check -- --base origin/main` prints OK
- [ ] `docs/progress.md` updated

## Scope
- Build-plan phase and item:
- Decision record (docs/DECISIONS.md, DEC-…):
- Scope proposals raised (not implemented):

## What changed
-

## Evidence
- Tests added or changed (failure paths, retries, duplicates, permissions, empty/error states as they apply):
- `npm run typecheck && npm test && npm run build` result:
- Screens checked:

## Guardrails (AGENTS.md §4–5)
- [ ] No earning without a verified retail sale; no financial event for enrollment, recruitment or placement
- [ ] Money as integer paise or exact numeric, no floats
- [ ] Journals append-only; retries and webhooks idempotent
- [ ] Migrations new, additive, never edited after merge
- [ ] No secrets in code, fixtures, logs or docs
- [ ] Header comment in every new source file

## Verified / not verified
- Verified:
- Not verified:
