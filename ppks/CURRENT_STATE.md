# Current state

Updated: 2026-12-16. Milestone sync only; no runtime verification performed here.

## Repository and evidence
- Repository: HombanCRM.
- Latest owner-reported committed baseline: main, ee880ed (F0.3-B). The owner confirmed a clean working tree immediately after that commit; this is not a current independent Git inspection.
- No Git metadata, database or private operator manifests were inspected in this sync. Owner reports below are attributed evidence, not checks executed by Codex.
- This update changes only relevant PPKS Markdown handoff records and is not committed by Codex.
- Design approval, committed implementation, automated checks, browser observations and local database provisioning are distinct evidence levels.

## Implemented milestones
| Milestone | Commit | State and evidence |
| --- | --- | --- |
| PPKS installation | a67eff3 | Previously installed and committed; historical milestone evidence retained. |
| F0.1 advisor shell | 07422ac | React/TypeScript/Vite, Persian RTL, responsive sidebar and five mobile destinations. Desktop root starts Files; mobile starts Home. Other feature destinations and File/Customer/Task quick-add remain placeholders unless separately implemented. |
| F0.2-BE browser sessions | 66c3374 | Workspace-bound Django database sessions, CSRF, HttpOnly cookies, server logout and configurable seven-day idle/thirty-day absolute defaults. Existing JWT APIs retained. |
| F0.2-FE browser integration | a4d253a | Real login, current-user bootstrap, persistent-cookie restoration, protected shell, cross-tab signals, explicit outage handling and foreground activity integration. |
| F0.3-B canonical Files list | ee880ed | Bounded read-only /files screen implemented and owner-accepted: desktop table/mobile cards, authorized server list, implemented filters, result count and page controls, loading/empty/error states. No feature mutation workflows added. |

Implementation references: frontend/src/main.tsx, navigation.ts, auth/, files/;
apps/accounts/urls.py and browser_sessions.py; apps/properties/urls.py, views.py,
serializers.py, filters.py and policies.py. These are navigation references, not a
claim that code was re-audited during this documentation sync.

## Owner-reported verification (not rerun by Codex)
- Backend: last previously reported result remains 2746 pytest passed, Django check passed and migration dry-run check with no changes. No new backend suite result is asserted for F0.3.
- Frontend F0.2 historical result: 31/31 tests, typecheck and production build passed.
- Frontend F0.3-B: 72/72 automated tests, TypeScript typecheck and production build passed.
- Earlier local browser checks covered authentication, refresh/restart persistence, cross-tab logout, outage handling/recovery, and desktop/mobile Files empty states.
- Subsequent owner browser acceptance used the existing demo-manager session: all six synthetic files were visible at /files, all implemented filter controls worked, and no frontend error was observed. This does not assert a separately repeated live-data device/browser matrix.
- Pagination beyond the first 50 results remains browser-unverified. Six records cannot establish that acceptance case.
- Local observations are not production deployment approval, comprehensive security certification or proof of Matching/Redis health.

## F0.3 scope and privacy
The list uses GET /api/v1/property-files/ with supported transaction_type, status,
is_valuable and page parameters. Backend scope remains authoritative; newest-first
ordering and a fixed 50-row page size remain unchanged. Financial Decimal values
are formatted without floating-point conversion. The list excludes contacts,
precise addresses and private notes; it does not fetch detail per row.

CRUD, functional detail navigation, text search, discovered-file inbox, approval,
Matching shortcuts, calling and sharing were not implemented in F0.3. Other future
modules are not activated by this milestone. Role labels, purchaser identity and
Workspace ownership are not substitutes for endpoint authorization.

## Local acceptance provisioning (owner-reported, not repository features)
- C2 completed and independently reported VERIFY PASSED with committed acknowledgement True: one synthetic Range Manager and one active Range establish valid single_team topology. Original demo-manager and Workspace identity were preserved. The Range Manager is canonical authority; the existing Agency Manager is not granted new organizational authority.
- C3 completed and independently reported VERIFY PASSED: one synthetic consultant and membership, one City, one Region and six synthetic PropertyFiles exist in the existing local demo Workspace. The six-file dataset exercises sale/rent, valuable/nonvaluable, supported statuses and zero/fractional values.
- C2/C3 scripts and manifests are private local operator artifacts outside Git. Never copy them, their concrete identifiers, credentials or sensitive contents into PPKS or Project Sources. This sync records outcomes only.
- These are local database changes, not committed provisioning features or production rollout evidence.

## Open follow-ups
- **OPEN — Matching publication/recovery:** owner reports Redis/Kombu connection timeout while publishing Matching work IDs 1-6 after the C3 commit. The main database seed committed and was independently verified. Publication failure is not failed database creation. Durable work may remain available for recovery, but its current pending/completed state, broker availability, workers and recovery activation have not been inspected. Do not rerun seeding to recover publication. Recovery requires separate review and owner execution; do not claim Matching or Redis is healthy.
- **OPEN — 50+ pagination acceptance:** separately scope a bounded acceptance test; do not silently expand the six-record seed.
- **OPEN — eventual demo cleanup decision:** retain current data pending an explicitly approved dependency-aware cleanup plan. Use private manifest identities and unchanged-state checks; never delete unrelated/subsequently modified records, C2 topology or protected derived records to force cleanup. No cleanup is authorized by this sync.
- Deployment, complete security checks, operational monitoring/recovery, storage retention, workload measurement and paginated-read consistency remain separate acceptance concerns.

## Approved UX and historical documentation
Desktop advisor entry remains file-first; mobile remains a complete action-oriented
CRM target. Five mobile destinations, global quick-add, Persian RTL and primary
#173F38 remain unchanged. Cross-device continuity/drafts, permission-aware dialer
handoff and native image sharing remain approved design requirements, not delivered
F0.3 functionality. Dedicated manager UX remains a separate future track.

DECISIONS.md preserves historical approvals and milestone-era descriptions; its
2026-12-13 placeholder/planning wording is historical, not the current Files state.
No new durable architecture/product decision is introduced by this sync. Earlier
engineering-document status discrepancies remain recorded history; docs/ was not
updated or re-audited. The installation snapshot and older PPKS HEAD/test counts
must not be mistaken for the latest owner-reported milestone.

Project Sources manual mirror sync remains pending. Private operator artifacts must
never accompany any Markdown mirror. No upload was attempted.

## Next task
Prepare a bounded read-only local Matching publication/recovery assessment for the
C3 timeout, identifying owner-run checks and a safe recovery proposal without
re-seeding data or starting services. Execution requires separate approval.
