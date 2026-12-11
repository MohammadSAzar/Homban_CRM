# Working protocol — minimal PPKS

## Session start (ChatGPT or Codex)
1. Read `ppks/INDEX.md`, `CURRENT_STATE.md`, `DECISIONS.md`, `HANDOFF.md` and relevant existing `docs/` + `AGENTS.md`.
2. Codex: run `git status --short`, `git branch --show-current`, `git rev-parse HEAD`; inspect relevant code/docs. Do not overwrite an existing PPKS blindly.
3. Compare task proposal with approved decisions; flag contradictions before coding.

## After meaningful work
- Update CURRENT_STATE with concrete, verifiable changes and Git SHA/test results.
- Update HANDOFF with one next task, unresolved questions and references.
- Update DECISIONS only upon explicit approval, architecture decision or supersession.
- Update ROADMAP when phase state changes.
- Run `python ppks/validate.py` and tests relevant to code changes; do not report unrun tests as passed.
- Review diff; commit knowledge alongside corresponding work only when explicitly authorized.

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
