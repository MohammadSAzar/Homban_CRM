# Lightweight roadmap

Updated: 2026-12-16. Approval, implementation and verification are different states.

| Phase | Current evidence level | Boundary |
| --- | --- | --- |
| D-Final conceptual advisor direction | Approved file-first desktop, full action-oriented mobile, continuity, authorized dialer and native sharing. Original fifteen-batch provenance retained. | Conceptual approval does not mean every workflow is implemented. |
| F0.1 advisor shell | Implemented at 07422ac; owner-verified navigation. | Desktop Files-first, mobile Home-first and five destinations preserved; quick-add remains placeholder. |
| PPKS | Installation a67eff3; this is a documentation-only milestone refresh. | Six Markdown files; manual mirror pending. |
| F0.2-BE | Implemented at 66c3374; prior owner-reported 2746 backend passes and framework/migration checks. | Persistent browser sessions coexist with JWT; no production certification. |
| F0.2-FE | Implemented at a4d253a; historical 31/31 frontend passes and local browser acceptance. | Session architecture remains unchanged. |
| F0.3-A/B | API/permission planning followed by bounded read-only Files implementation at ee880ed. Owner reports 72/72 frontend passes, typecheck/build and local browser acceptance. | Only canonical list, implemented filters, counts and page controls; 50+ pagination not browser-verified. |
| F0.3-C2/C3 local acceptance preparation | Owner-reported bootstrap and seed completed and independently verified; six files visible and implemented filters working. | Private external operator artifacts and local database state, not new repository/product features. |
| **Next: Matching timeout assessment** | **Open operational follow-up: prepare a bounded read-only recovery assessment for C3 publication failure.** | Database seed succeeded; broker/work processing health unverified. No service startup, recovery execution or reseeding without separate approval. |
| Additional pagination acceptance | Pending separately scoped 50+ browser case. | Do not automatically enlarge the six-record seed. |
| Eventual local seed cleanup | Decision and dependency-aware plan pending. | No automatic cleanup; preserve C2 and unrelated/modified data. |
| Subsequent CRM screens and richer workflows | Future, subject to bounded approval and API verification. | Detail/CRUD/search, discovered inbox, approval, Matching actions, calling and sharing were not implemented by F0.3. |
| Dedicated manager UX | Separate future design track. | Advisor shell/list is not manager-workflow completion. |
| Production acceptance | Pending separately. | Deployment/security, recovery activation/monitoring, retention and workload/read-consistency requirements remain open. |

D-Final/B and C-F retain their previously recorded scope. Cross-device drafts,
dialer and native sharing remain design requirements. F0.3 acceptance does not
activate other conceptual batches or authorize permission refactors. See
CURRENT_STATE.md for evidence and operational limitations, HANDOFF.md for the one
next task, and DECISIONS.md for unchanged decision IDs and historical approvals.
