# Homban PPKS — entry point

Status: repository-local knowledge layer, initially committed at a67eff3. Current milestone evidence is maintained in CURRENT_STATE.md; this sync does not create a commit. This folder contains **development knowledge**, not a product feature.

## Read order for a new ChatGPT chat or Codex session
1. `ppks/CURRENT_STATE.md` — current verified state and next action.
2. `ppks/DECISIONS.md` — confirmed decisions, with status.
3. `ppks/HANDOFF.md` — session restart and open questions.
4. `ppks/ROADMAP.md` — near-term sequence.
5. `ppks/WORKFLOW.md` — how to keep this knowledge accurate.
6. Existing engineering sources (if present): `AGENTS.md`, `docs/PRODUCT.md`, `docs/DOMAIN.md`, `docs/ARCHITECTURE.md`, `docs/PERMISSIONS.md`, `docs/TESTING.md`, `docs/DEVELOPMENT.md`, `docs/CURRENT_STATE.md`, `docs/decisions/`.

## Authority rules
- Distinguish source inspection, Git metadata, owner-reported test outcomes, local browser observations and UX approvals. Never infer implementation from design approval or production readiness from a local check.
- Product decisions are valid when explicitly approved by the owner; record approval in `DECISIONS.md`.
- Existing `docs/` engineering documents remain authoritative for technical details unless deliberately updated via reviewed code changes.
- This folder is a compact **navigation and handoff layer**, not a second copy of the complete architecture.
- When sources conflict, explicitly report conflict; do not silently overwrite.
- Do not add credentials, customer records, phone numbers, tokens, private business data or access keys.

## Update quickstart
At end of a substantive task, refresh CURRENT_STATE and HANDOFF; for a confirmed product/architecture decision update DECISIONS; for a phase shift update ROADMAP. Have the owner run `python ppks/validate.py` and review changes under the active task rules. Do not execute prohibited Git/check commands; commit only when explicitly authorized.
