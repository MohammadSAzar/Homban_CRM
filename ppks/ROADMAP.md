# Lightweight roadmap

Through F0.6 owner acceptance. Approval, implementation and verification are different states.

| Phase | Current evidence level | Boundary |
| --- | --- | --- |
| D-Final conceptual advisor direction | Approved file-first desktop, full action-oriented mobile, continuity, authorized dialer and native sharing. Original fifteen-batch provenance retained. | Conceptual approval does not mean every workflow is implemented. |
| F0.1 advisor shell | Implemented at 07422ac; owner-verified navigation. | Desktop Files-first, mobile Home-first and five destinations preserved. File quick-add became functional in F0.5. |
| PPKS | Installation a67eff3; this is a documentation-only milestone refresh. | Six Markdown files; manual mirror pending. |
| F0.2-BE | Implemented at 66c3374; prior owner-reported 2746 backend passes and framework/migration checks. | Persistent browser sessions coexist with JWT; no production certification. |
| F0.2-FE | Implemented at a4d253a; historical 31/31 frontend passes and local browser acceptance. | Session architecture remains unchanged. |
| F0.3-A/B | API/permission planning followed by bounded read-only Files implementation at ee880ed. Owner reports 72/72 frontend passes, typecheck/build and local browser acceptance. | Initial six-file checks preceded the pagination run below. |
| F0.3-C2/C3 local acceptance preparation | Owner-reported bootstrap and seed completed and independently verified; six files visible and implemented filters working. | Private external operator artifacts and local database state, not new repository/product features. |
| F0.3-C3 local Matching recovery | Accepted and closed 2026-12-17. Owner independently verified all six work records completed and the six files remained unchanged. | Local zero-customer case only. See CURRENT_STATE.md for startup and verification limits. |
| F0.3-D dedicated environment | Suspended by ENG-002. D1/D2 design, D3 inspection and external D4/D4B/D4D tooling and offline checks remain historical evidence. | Preserve artifacts for possible reuse. No dedicated provisioning or startup for pagination. |
| F0.3 pagination | Accepted 12/12 on localhost Development after adding 50 synthetic files to the original six. | 50 per page. Filters and page survive same-scope foreground revalidation. |
| F0.3-UI | Responsive navigation, palette and local Vazirmatn Variable accepted for functional development. | Final desktop and mobile fidelity target remains greater than 95%. Revisit list location truncation. |
| F0.4 Property File Detail | Accepted on desktop and mobile. | Authorized private fields and preserved list query on return. |
| F0.5 Property File Creation | Manual API creation and reusable form controls accepted on desktop and mobile. Both property form migrations applied. | See CURRENT_STATE.md for separate regression and browser results. |
| F0.6-A — Property File Editing | Implemented and owner-accepted. Shared creation/editing form and authorized changed-only PATCH. | Existing backend and Matching policies remain authoritative. |
| F0.6-B — Final Editing Refinements and Global UI Feedback Foundation | Implemented and owner-accepted. | Reusable form and transient feedback standards in UX-011 and UX-012. |
| F0.6-B1 — Focused Monetary Input Display Refinement | Implemented and owner-accepted. | Whole amounts omit unnecessary fractional zeros on focus. See CURRENT_STATE.md for verification scopes. |
| **Next: F0.7-A — PropertyFile Lifecycle Actions** | Focused domain, permission and API review only. | Distinguish status changes, archival, restoration and deletion. No implementation, hard deletion or new backend contract authorized. |
| Eventual local seed cleanup | Decision and dependency-aware plan pending. | No automatic cleanup; preserve C2 and unrelated/modified data. |
| Subsequent CRM screens and richer workflows | Future, subject to bounded approval and API verification. | Gallery, deletion, text search, discovered-property inbox and approval, Matching actions, calling and sharing remain deferred. Persistent Notifications are separate from Toasts. |
| Dedicated manager UX | Separate future design track. | Advisor shell/list is not manager-workflow completion. |
| Production acceptance | Pending separately. | Deployment/security, recovery activation/monitoring, retention and workload/read-consistency requirements remain open. |

D-Final/B and C-F retain their previously recorded scope. Cross-device drafts,
dialer and native sharing remain design requirements. F0.3 acceptance does not
activate other conceptual batches or authorize permission refactors. See
CURRENT_STATE.md for evidence and operational limitations, HANDOFF.md for the one
next task, and DECISIONS.md for ENG-002 and historical approvals.
