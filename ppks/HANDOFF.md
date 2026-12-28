# Session handoff

## Exactly one next task
**F0.6 — Property File Editing.** Reuse the accepted F0.5 components, validation, authorization rules and backend update contract. Preserve unchanged historical values, assignment scope, unsaved edits and submission safeguards. Keep the existing Files list and detail navigation intact.

## Accepted baseline
- The owner accepted F0.3 pagination and tab-return state preservation, F0.3-UI, F0.4 authorized detail and F0.5 manual creation on desktop and mobile. Both property migrations through 0004 are applied. See CURRENT_STATE.md for verification scopes and DECISIONS.md for canonical semantics.
- The detail-response error no longer reproduced in owner testing. Its cause remains unknown. Final visual fidelity and the temporary list location limit remain future review items.

## Boundaries
- Follow ENG-002 and HEEP. Preserve browser sessions, tenant isolation, backend privacy and the separate manager UX track. Local acceptance does not certify production readiness.
- C2/C3 and scoped Matching recovery are closed. Do not replay, reseed or automatically clean up. Cleanup requires explicit approval and dependency checks. Dedicated F0.3-D provisioning stays suspended. Preserve private external artifacts outside PPKS and Project Sources.
- Last reported manual Project Sources sync was 5978f05 on 2026-12-17. This documentation update remains unvalidated and unmirrored. Owner check under HEEP: `python ppks/validate.py`.
