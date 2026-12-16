# Decision register

Format: ID | Status | Decision | Evidence/source | Consequence. `APPROVED` means product design approval, **not** that code exists. Add new rows; preserve history; mark superseded records explicitly.

| ID | Status | Decision | Source | Impact |
|---|---|---|---|---|
| UX-001 | APPROVED | 15 batches of conceptual Homban UX designs approved; preserve distinct batch identities. | Owner approvals in prior ChatGPT conversations | Baseline for D-Final |
| UX-002 | APPROVED | Advisor desktop landing page is property-file-first with table/list, filters, discovered-property inbox, quick matching/actions; all primary features still available. | Partner feedback + owner approval, 2026-12-11 | D-Final/A1 |
| UX-003 | APPROVED | Advisor mobile remains action-first and fully operable away from office. | Partner feedback + owner approval, 2026-12-11 | Mobile flows |
| UX-004 | APPROVED | Cross-device state and draft continuity must be considered. | Owner approval, 2026-12-11 | D-Final/B + technical planning |
| UX-005 | APPROVED | Call action opens system dialer with number only if permitted; never bypass backend contact privacy. | Owner approval, 2026-12-11 | Mobile integration |
| UX-006 | APPROVED | Select single/multiple/all property photos for OS-native sharing, with compatibility check/fallback. | Owner approval, 2026-12-11 | Mobile integration |
| UX-007 | APPROVED | Dedicated range manager/office manager UX is postponed to a later design phase; preserve previously approved Batch 14 concept. | Owner approval, 2026-12-11 | Roadmap |
| UX-008 | APPROVED | User-visible label for collaboration is «پاس»; do not use «درخواست همکاری» in interface. | Prior Batch 7/8 approval | Language consistency |
| OPS-001 | APPROVED | Lightweight repository-local `ppks/` directory; Git is technical truth; chat/project sources mirror are optional/manual unless automated reliably. | Owner approval, 2026-12-11 | Knowledge workflow |

## Confirmed milestone decisions (2026-12-13 sync)

These entries supplement the original register; they do not erase its provenance.
Implementation/check evidence is maintained in CURRENT_STATE.md.

| ID | Status | Decision | Source | Impact |
|---|---|---|---|---|
| UX-009 | APPROVED / IMPLEMENTED SHELL | Advisor desktop root starts Files; mobile root starts action-oriented Home. Five mobile destinations: Home, Files, Customers, Map, Chat. Global quick-add: File, Customer, Task. Primary #173F38; Persian RTL. | Explicit F0.1 task and current owner milestone confirmation; 07422ac; frontend/src/navigation.ts | Navigation operational; feature/quick-add screens remain placeholders. |
| ENG-001 | APPROVED / IMPLEMENTED | React + TypeScript + Vite in frontend/, preserving the API-first backend boundary. | Explicit F0.1 authorization; 07422ac and inspected source | Replaces earlier unselected/proposed frontend status, not backend architecture. |
| AUTH-001 | APPROVED / IMPLEMENTED | Django database-backed, Workspace-bound customer browser sessions; HttpOnly/Secure production cookies, CSRF, real server logout; existing JWT contracts preserved. | Approved F0.2-BE task; 66c3374; accounts session source | Persistent browser sessions, not memory-only login across reloads. |
| AUTH-002 | APPROVED PROVISIONAL POLICY / IMPLEMENTED | Configurable seven-day idle and thirty-day absolute server expiry. Only explicit foreground activity renews idle; absolute expiry always applies. | Approved F0.2-BE policy; config/settings/base.py | Policy values can change through reviewed configuration; no trusted-device extension implied. |
| AUTH-003 | APPROVED / IMPLEMENTED | Frontend restores through me; masked CSRF stays in memory; no browser-storage credentials; real logout, cross-tab signals and distinct unavailable state. | F0.2-FE authorization and a4d253a; frontend/src/auth/ | Owner local browser acceptance recorded separately; no new permission authority. |

The earlier memory-only proposal was rejected by the owner as the target session
strategy; it is superseded by AUTH-001 through AUTH-003. The initial next-step A2
installation handoff is historical; current next work is the F0.3 planning task.

## Batch titles (conceptual UX)
01 Home/dashboard/navigation; 02 property files/detail; 03 property register/edit; 04 auto-discovered properties; 05 voice input; 06 customers; 07 matching and passes; 08 internal chat; 09 tasks/day plan/reminders; 10 deals/commissions; 11 main map; 12 analytical map/working zones; 13 profile/settings/notifications; 14 office/users/permissions; 15 bulk import/cleanup.

## Notes
A decision entry never replaces code tests, or any official engineering documentation. Do not silently reinterpret decisions based on an illustration. The user-approved wording and written corrections take precedence over accidental image labels.

## Installation provenance clarification (2026-12-11)
APPROVED rows above preserve starter claims, not independently inspected approval transcripts. The current owner request directly reconfirms the core file-first desktop, full mobile, continuity, authorized dialer, native sharing, future manager track and local PPKS requirements. Fifteen-batch approval, detailed A1 elements and UX-008 wording remain unverified starter provenance; preserve pending original artifacts. No row implies implementation.

## Milestone provenance clarification (2026-12-13)
The installation clarification above describes the evidence available on 2026-12-11,
not an assertion that PPKS or frontend are still uncommitted. PPKS was subsequently
committed at a67eff3 and F0.1/F0.2 are implemented as recorded above. The current
owner reconfirms the core D-Final direction and milestone outcomes. Original complete
fifteen-batch approval artifacts, detailed discovered-inbox design and UX-008 wording
were not newly inspected; retain their starter-recorded history without inventing
additional approvals. Backend readiness for each future screen must be established
from its code and tests, not from conceptual UX approval.
