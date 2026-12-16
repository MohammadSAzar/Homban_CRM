# Lightweight roadmap

Updated: 2026-12-13. Approval, implementation and verification are different states.

| Phase | Current evidence level | Boundary |
| --- | --- | --- |
| D-Final conceptual advisor direction | Approved design: file-first desktop, full action-oriented mobile, continuity, authorized dialer and native sharing. Original fifteen-batch register retained with starter provenance. | Not a claim that every conceptual workflow or D-Final subphase is complete. |
| D-Final navigation subset / F0.1 | Owner-approved; implemented at 07422ac; owner-verified shell/navigation. | Home/Files/Customers/Map/Chat destinations and global quick-add do not implement CRM operations. |
| PPKS | Installed and committed at a67eff3; current milestone refresh is documentation only. | Six Markdown files; optional manual mirror pending. |
| F0.2-BE | Implemented at 66c3374; owner reports 2746 backend tests and framework/migration checks passing. | Browser sessions coexist with JWT; no production certification. |
| F0.2-FE | Implemented at a4d253a; owner reports 31/31 tests, typecheck/build and local browser acceptance passing. | Real authentication/current-user integration; CRM screens remain placeholders. |
| **F0.3 — next** | **Plan the first functional Files screen against inspected backend APIs and permissions.** | Planning and acceptance criteria before implementation; endpoint contracts not asserted here. |
| Subsequent CRM screens and richer workflows | Future, subject to scoped approval and API verification. | Do not automatically activate all conceptual batches. |
| Dedicated manager UX | Separate future design track. | Existing advisor shell is not manager-workflow completion. |
| Production acceptance | Pending separately. | Deployment, full security checks, operational recovery/retention and measurement requirements remain open. |

D-Final/B flows and C-F design/handoff work retain their previously recorded scope;
no blanket completion is inferred from F0.1/F0.2. Cross-device drafts, dialer and photo
sharing remain design requirements. F0.3 must identify relevant permission mapping or
refactor needs concretely rather than assuming old future-tense documentation is current.
See CURRENT_STATE.md for verification provenance and DECISIONS.md for decision history.
