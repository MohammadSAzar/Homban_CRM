# Working protocol — minimal PPKS

## Session start (ChatGPT or Codex)
1. Read `ppks/INDEX.md`, `CURRENT_STATE.md`, `DECISIONS.md`, `HANDOFF.md` and relevant existing `docs/` + `AGENTS.md`.
2. Inspect relevant code/docs and establish repository evidence within the active task restrictions. Under HEEP owner-run execution, request/attribute owner Git results; do not run Git commands. Read-only Git metadata may corroborate identifiers when permitted, but does not prove a clean tree. Do not overwrite existing knowledge blindly.
3. Compare task proposal with approved decisions; flag contradictions before coding.

## Risk-proportionate development (ENG-002)
Choose by actual effects. Preserve approved decisions, correctness, security and architecture at every level.

1. **Standard development** — use focused tests and direct acceptance for ordinary UI, sorting, filters and pagination.
2. **Sensitive development** — review domain, permissions, Matching, migration, authentication and tenant impacts with targeted regression and integration checks.
3. **Critical operations** — require explicit operational approval and appropriate safeguards for production, real customer data, destructive actions, secrets, backup/restore and critical infrastructure.

Reuse localhost Development and synthetic fixtures. Create, update, retain or selectively remove them within authorization and through supported application paths. Historical fingerprints describe an earlier state. Preserve unrelated data, tenant boundaries, permissions, validation and normal Matching events.

Group related work to maintain momentum. Use meaningful focused regressions for narrow changes and consolidate broader verification at milestones. Avoid repeated audits, redundant full-suite runs, dedicated provisioning for ordinary local acceptance and extra approval gates for routine read-only steps. Reassess when support work outweighs the feature. If one part is blocked, continue independent work and report the specific remaining gap.

HEEP and task-specific owner-run restrictions still apply. Material architecture changes, sensitive operations and destructive actions require explicit authority. This policy grants no Git, deployment or production access.

## At meaningful milestones
Consolidate minor corrections into the milestone update. Record material decisions or changes of direction when they affect ongoing work. Keep overlapping regression runs separate. Attribute rendered visual checks to the actual reviewer and tested scope. A successful retest alone cannot establish a root cause or final design fidelity.
- Update CURRENT_STATE with concrete changes and separately attributed Git identifiers, source observations, owner-run test results and local browser checks. Local acceptance is not deployment/security certification.
- Update HANDOFF with one next task, unresolved questions and references.
- Update DECISIONS only upon explicit approval, architecture decision or supersession.
- Update ROADMAP when phase state changes.
- Supply `python ppks/validate.py` and relevant check commands for owner execution when agent execution is prohibited. Record actual outcomes only after reported/executed; never label unrun checks as passed.
- Have the owner review the diff under HEEP; commit knowledge with related work only when explicitly authorized and execution rules permit it. Keep HANDOFF to exactly one concrete next task.

## Privacy/security
- No secrets, tokens, .env, customer names/contact data, personal transcripts, production DB, or confidential exports in PPKS or public project sources.
- Scope authority by role/workspace and enforce phone-number privacy in backend; PPKS is not an access-control mechanism.

## Mirror to ChatGPT Project Sources
- Git `ppks/` is the authoritative versioned source; Project Sources may be updated manually with exported Markdown files or through a verified connector/integration.
- Do **not** claim Codex can upload directly to ChatGPT Project Sources until this is tested in the actual account/environment.
- When mirroring, log Git SHA and date in HANDOFF. A stale mirror must not override repository state.

## Conflict resolution
- Don't invent current implementation state. Check repo and tests.
- If existing `docs/` contradict PPKS, make discrepancy explicit and resolve by evidence + owner approval when product behavior is involved.
- Preserve history of superseded decisions; never silently erase them.
