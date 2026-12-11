# Homban PPKS — entry point

Status: installed repository-local knowledge layer; uncommitted. This folder contains **development knowledge**, not a product feature.

## Read order for a new ChatGPT chat or Codex session
1. `ppks/CURRENT_STATE.md` — current verified state and next action.
2. `ppks/DECISIONS.md` — confirmed decisions, with status.
3. `ppks/HANDOFF.md` — session restart and open questions.
4. `ppks/ROADMAP.md` — near-term sequence.
5. `ppks/WORKFLOW.md` — how to keep this knowledge accurate.
6. Existing engineering sources (if present): `AGENTS.md`, `docs/PRODUCT.md`, `docs/DOMAIN.md`, `docs/ARCHITECTURE.md`, `docs/PERMISSIONS.md`, `docs/TESTING.md`, `docs/DEVELOPMENT.md`, `docs/CURRENT_STATE.md`, `docs/decisions/`.

## Authority rules
- **Actual code, Git HEAD and test runs** determine implementation status. Never infer implementation from UX approval.
- Product decisions are valid when explicitly approved by the owner; record approval in `DECISIONS.md`.
- Existing `docs/` engineering documents remain authoritative for technical details unless deliberately updated via reviewed code changes.
- This folder is a compact **navigation and handoff layer**, not a second copy of the complete architecture.
- When sources conflict, explicitly report conflict; do not silently overwrite.
- Do not add credentials, customer records, phone numbers, tokens, private business data or access keys.

## Update quickstart
At end of a substantive task, refresh CURRENT_STATE and HANDOFF; for a confirmed product/architecture decision update DECISIONS; for a phase shift update ROADMAP. Then run `python ppks/validate.py`, review `git diff`, and commit only when explicitly authorized.
