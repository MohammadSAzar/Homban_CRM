# Session handoff

## Exactly one next task
**F0.7-A — PropertyFile Lifecycle Actions.** Review the domain rules, permissions and existing API support for status changes, archival, restoration and deletion. Identify distinctions and unresolved decisions before implementation. This review grants no authority to implement lifecycle actions, perform hard deletion or introduce a backend contract.

## Accepted baseline
- The owner accepted F0.3 through F0.6-B1, including editing and transient feedback. The owner reported `b2a337e` locally committed and unpushed. Property migrations through 0004 remain applied. See CURRENT_STATE.md for verification scopes and concurrency limits, and DECISIONS.md for canonical semantics and reusable UX standards.
- The detail-response error no longer reproduced in owner testing. Its cause remains unknown. Final visual fidelity and the temporary list location limit remain future review items.

## Boundaries
- Follow ENG-002 and HEEP. Preserve browser sessions, tenant isolation, backend privacy and the separate manager UX track. Local acceptance does not certify production readiness.
- C2/C3 and scoped Matching recovery are closed. Do not replay, reseed or automatically clean up. Cleanup requires explicit approval and dependency checks. Dedicated F0.3-D provisioning stays suspended. Preserve private external artifacts outside PPKS and Project Sources.
- Last reported manual Project Sources sync was 5978f05 on 2026-12-17. This documentation update remains unvalidated and unmirrored. Owner check under HEEP: `python ppks/validate.py`.
