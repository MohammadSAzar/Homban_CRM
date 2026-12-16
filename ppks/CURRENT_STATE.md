# Current state

Updated: 2026-12-13. Milestone sync only; no runtime verification performed here.

## Repository and evidence
- Repository: D:/Future/Homebia/SAAS/HombanCRM.
- Branch: main; HEAD: a4d253a42b841854c77cf686f112cf935b9e5447.
- Independently read .git/HEAD, refs/heads/main and recent HEAD reflog without Git commands. The ref/reflog corroborate the milestone identifiers below; this is not a commit-content or working-tree diff verification.
- Working tree was clean at task start according to the owner, not independently checked. This sync modifies only the six existing ppks Markdown files; it is not committed by Codex.
- Evidence levels below are distinct: design approval, repository source inspection, commit metadata, owner-run automated checks and owner-observed local browser acceptance.

## Implemented milestones
| Milestone | Commit | State and evidence |
| --- | --- | --- |
| PPKS installation | a67eff3 | Previously installed and committed; ref/reflog corroborates owner report. This is a subsequent knowledge refresh. |
| F0.1 advisor shell | 07422ac | React/TypeScript/Vite, Persian RTL, responsive desktop sidebar and five mobile destinations. Desktop root starts Files; mobile starts Home. Source: frontend/src/main.tsx and navigation.ts. Navigation works; CRM destinations and File/Customer/Task quick-add operations remain placeholders. |
| F0.2-BE browser sessions | 66c3374 | Django database-backed Workspace-bound customer sessions; CSRF; HttpOnly cookies; server logout; server-enforced seven-day idle/thirty-day absolute defaults. JWT APIs retained. Source: apps/accounts/browser_sessions.py, urls.py and config/settings/base.py. |
| F0.2-FE browser integration | a4d253a | Real login, me bootstrap, persistent-cookie restoration, protected shell, cross-tab signals, explicit outage handling and foreground activity integration. Source: frontend/src/auth/ and main.tsx. |

Verified route definitions use GET /api/v1/auth/session/csrf/, POST
/api/v1/auth/session/login/, POST /api/v1/auth/session/logout/, POST
/api/v1/auth/session/activity/, and GET /api/v1/auth/me/. See
apps/accounts/urls.py and docs/CUSTOMER_BROWSER_SESSIONS.md for full contracts.
Frontend stores no authentication credentials in localStorage/sessionStorage;
CSRF and current identity stay in memory while the browser holds the HttpOnly session cookie.

## Owner-reported verification (not rerun by Codex)
- Backend: 2746 pytest passed; Django system check passed; migration dry-run check reported no changes.
- Frontend: 31/31 Vitest passed; TypeScript typecheck passed; production Vite build passed.
- Local Django/Vite browser acceptance: real login, page-refresh persistence, browser-restart persistence, cross-tab logout, unavailable state during backend outage and successful automatic recovery.
- These are local observations, not production deployment approval or a comprehensive security certification. The inspected provider rechecks on focus, visibility and pageshow events; the observation does not establish unconditional background recovery or a new polling guarantee.
- Owner reports a local demo Workspace/account only in the development database. No database was inspected, and no demo identifiers, credentials or private data are copied into PPKS.

## Approved UX versus implementation
Advisor desktop entry is file-first; mobile is a complete, action-oriented CRM target.
The implemented shell has Home, Files, Customers, Map and Chat navigation plus global
File/Customer/Task quick-add. Destination placeholders do not mean the underlying
frontend workflows are operational. Primary color #173F38 and Persian RTL remain approved.
Cross-device continuity/drafts, permission-aware dialer handoff and native image sharing
are approved design requirements, not implemented/tested features of F0.1/F0.2.
Dedicated manager UX remains a separate future track. Original fifteen-batch/detail
approval provenance is preserved in DECISIONS.md, not newly certified by this sync.

## Remaining limitations and discrepancies
- First functional CRM frontend screens are not built. Backend feature availability must be inspected per screen; this sync does not establish PropertyFile endpoint/field/action contracts for F0.3.
- Permission-aware frontend action/field mapping and any specifically justified permission refactors remain separate work. Authentication and role labels are not authorization. Do not infer access from purchaser/owner identity or reopen closed backend decisions from historical wording alone.
- Full security verification, deployed host/HTTPS/cookie configuration, browser/device coverage and production operational acceptance remain outside these local milestones. Prior recovery/monitoring, storage-retention and workload/read-consistency limitations are not closed by frontend acceptance.
- docs/ARCHITECTURE.md still says frontend not selected; docs/CUSTOMER_BROWSER_SESSIONS.md and frontend/README.md retain verification-pending text. Older docs/CURRENT_STATE.md and AGENTS/ADR passages also retain historical phase wording. Current code, milestone metadata and the attributed owner results supersede stale status descriptions, not architectural decisions. Those files were not edited.
- The 2026-12-11 PPKS installation snapshot was accurate at installation; its uncommitted/no-frontend/2715-test state is historical, not the current milestone baseline.
- Project Sources manual mirror sync remains pending; no upload or integration was attempted.

## Next task
Plan F0.3: the first functional Files screen against freshly inspected backend APIs,
with permission-aware scope. Planning only; do not assume endpoint or field contracts.
