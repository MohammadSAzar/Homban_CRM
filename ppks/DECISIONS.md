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

## Batch titles (conceptual UX)
01 Home/dashboard/navigation; 02 property files/detail; 03 property register/edit; 04 auto-discovered properties; 05 voice input; 06 customers; 07 matching and passes; 08 internal chat; 09 tasks/day plan/reminders; 10 deals/commissions; 11 main map; 12 analytical map/working zones; 13 profile/settings/notifications; 14 office/users/permissions; 15 bulk import/cleanup.

## Notes
A decision entry never replaces code tests, or any official engineering documentation. Do not silently reinterpret decisions based on an illustration. The user-approved wording and written corrections take precedence over accidental image labels.

## Installation provenance clarification (2026-12-11)
APPROVED rows above preserve starter claims, not independently inspected approval transcripts. The current owner request directly reconfirms the core file-first desktop, full mobile, continuity, authorized dialer, native sharing, future manager track and local PPKS requirements. Fifteen-batch approval, detailed A1 elements and UX-008 wording remain unverified starter provenance; preserve pending original artifacts. No row implies implementation.
