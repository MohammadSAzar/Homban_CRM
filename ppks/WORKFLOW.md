# Working protocol — minimal PPKS

## Session start (ChatGPT or Codex)
1. Read `ppks/INDEX.md`, `CURRENT_STATE.md`, `DECISIONS.md`, `HANDOFF.md` and relevant existing `docs/` + `AGENTS.md`.
2. Inspect relevant code/docs and establish repository evidence within the active task restrictions. Under HEEP owner-run execution, request/attribute owner Git results; do not run Git commands. Read-only Git metadata may corroborate identifiers when permitted, but does not prove a clean tree. Do not overwrite existing knowledge blindly.
3. Compare task proposal with approved decisions; flag contradictions before coding.

## After meaningful work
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
