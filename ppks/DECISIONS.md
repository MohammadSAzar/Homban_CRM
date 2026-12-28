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
installation handoff and F0.3 planning task are historical. See HANDOFF.md for current work.

## Development strategy (2026-12-18)

| ID | Status | Decision | Source | Impact |
|---|---|---|---|---|
| ENG-002 | APPROVED | Match controls to actual risk. Preserve quality, security, correctness and architecture while reusing local infrastructure and mutable synthetic fixtures. | Explicit owner decision, 2026-12-18 | Supersedes the dedicated F0.3-D environment requirement for Files pagination. Suspend provisioning, preserve reviewed artifacts and use the existing demo Workspace. See WORKFLOW.md for HEEP boundaries. |

## PropertyFile decisions through F0.6

| ID | Status | Decision | Source | Impact |
|---|---|---|---|---|
| DOM-001 | APPROVED | Consultants self-assign automatically on creation without a selector and cannot reassign PropertyFiles on edit. Range Managers may assign active consultants through active memberships in their managed Ranges. Agency Managers may assign active consultants within the Workspace. | Owner acceptance of F0.5-A1, reaffirmed F0.6 | Use all pages of `GET /api/v1/property-files/eligible-consultants/`, including consultants with zero files. Recheck eligibility on write. Future ingestion must follow the same canonical policy without inferring access from file history or widening directory permissions. |
| DOM-002 | APPROVED | Single `building_age` field. Null means unknown, -1 means never occupied, 0 means new construction and positive integers represent actual years. | Owner correction F0.5-D | Applied 0004 supersedes the separate `never_occupied` field introduced in 0003. Display -1 by category and normalize it to zero for Matching comparisons and scoring. Preserve weights. |
| DOM-003 | APPROVED | Parking, storage, elevator and balcony each retain nullable presence. Only a present amenity may carry quantity. Null means unknown. New known choices are 1, 2, 3 or `over_3` (more than three, no exact count implied). | Owner acceptance F0.5-C/D | Preserve historical exact counts, including those above three, when unchanged. Clear incompatible quantities on presence changes and reject contradictory submissions. Matching uses presence only with unchanged weights. |
| DOM-004 | APPROVED | Area is 20–20,000 m² inclusive with existing decimal precision. Known total floors are 1–50 inclusive. Unit floors -2 and -1 are basements, 0 is ground. A known positive floor cannot exceed a known total. | Owner acceptance F0.5-C through E | Enforce ranges on creation and explicit field updates. Recheck the pair when either floor changes. Preserve nullable floors, historical records and unrelated updates. |
| DOM-005 | APPROVED | Valuable reasons remain an ordered list of distinct nonblank reasons under the existing valuable-status rules. | Owner acceptance F0.5-D/E | Edit in place and remove individually. Protect pending additions and edits before submission. |
| UX-010 | APPROVED | Responsive Persian RTL foundation, local Vazirmatn Variable and UX-009 navigation accepted for functional development. | Owner F0.5 milestone | Final target remains greater than 95% desktop and mobile mockup fidelity. Review temporary list location truncation later. |
| UX-011 | APPROVED | Reuse the input and validation conventions below for creation, editing, customer and transaction forms. | Owner acceptance F0.5-E1 through F0.6-B1 | Keep presentation separate from exact canonical values. |
| UX-012 | APPROVED | Use shared transient Toast feedback for authenticated operations. | Owner acceptance F0.6-B | Creation and editing use this system. Persistent Notifications remain a separate future subsystem. |
| ENG-003 | APPROVED | Preserve in-memory drafts across same-scope revalidation. Withhold protected content during checks and discard it on logout, lost authorization or identity, role or Workspace change. | Owner F0.5 and F0.6 milestones | Keep authenticated CSRF protection, guard unsaved changes and block duplicate submissions. Never automatically replay creation POST or editing PATCH. On ambiguous outcomes, verify the record before another attempt. |

### Reusable form conventions
- `NumericInput` accepts Persian, Arabic and ASCII digits, displays Persian digits and preserves exact decimal strings, zero and null.
- Forms, suggestion labels, confirmation and detail share natural Persian digits and monetary units. Omit zero components and redundant fractional zeros. Preserve zero, unknown and every meaningful fraction, including historical decimals, without rounding or floating-point conversion. Reuse this standard for Customers, Matching, Deals and other financial workflows.
- `MoneyInput` restores exact grouped numeric editing on focus, omitting `.00` for whole amounts without changing the underlying Decimal or marking a field changed. Restore human-readable text after editing. Keep the current amount readable and optionally selectable for confirmation. Submission requires no confirmation. Rank persistent suggestions by sale, deposit or rent context and filter distant alternatives once the magnitude is established. Suggestions never constrain or silently change the submitted amount.
- Validate nonempty invalid values as usual. Focus and blur alone leave empty required fields quiet until a submission attempt. Then show required errors, a compact summary and accessible anchored popovers. Clear resolved errors while retaining unrelated server errors. Preserve focus, selection, caret and continuous typing.
- Keep bounded amenity quantity controls within their mobile grid cells.
- `TagInput` keeps reason chips ordered. Preserve unfinished text during typing and request resolution at submission without silently discarding it.

### Transient operation feedback (UX-012)
- Shared authenticated Toasts use Persian RTL, Homban styling, accessible announcements and manual dismissal. Success and information dismiss after about 4.5 seconds. Warnings and errors remain until dismissed or replaced.
- Preserve feedback through navigation and redirects. Withhold it during revalidation and clear it on logout, including cross-tab logout, or an authorization-scope change. Keep messages free of protected record details. No persistent storage, backend infrastructure or new dependencies are required.
- Show one success per confirmed PropertyFile creation or update. No success for unchanged edits, rejected requests, malformed responses or ambiguous outcomes. Treat subsequent detail access or refresh failures separately. Reuse for future authorized operations such as Customer workflows and deletion. PropertyFile deletion remains unimplemented.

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
