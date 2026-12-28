# Current state

**F0.6 accepted.** The owner accepted PropertyFile editing, shared UI feedback and the focused monetary display refinement locally. Production and security certification remain separate.

## Repository and evidence
- Repository: HombanCRM.
- Historical baseline: main at 5978f05, reported clean and eight commits ahead of origin/main after the 35c5cb7 acceptance sync and subsequent recovery update. The owner later reported 62fd059 before F0.5.
- Owner-reported Git evidence follows application milestone `d706d10` and documentation milestone `9823ac5`. Commit `b2a337e` (`feat(frontend): add property file editing and global UI feedback`) changed 27 files with 1,095 insertions and 97 deletions. Before this documentation update, the owner reported a clean working tree and local `main` one commit ahead of `origin/main`, still unpushed.
- No Git metadata, database or private operator manifests were inspected in this sync. Owner reports below are attributed evidence, not checks executed by Codex.
- This milestone update changes PPKS documentation only.
- Design approval, committed implementation, automated checks, browser observations and local database provisioning are distinct evidence levels.

## Implemented milestones
| Milestone | Commit | State and evidence |
| --- | --- | --- |
| PPKS installation | a67eff3 | Previously installed and committed; historical milestone evidence retained. |
| F0.1 advisor shell | 07422ac | React/TypeScript/Vite, Persian RTL, responsive sidebar and five mobile destinations. Desktop root starts Files; mobile starts Home. Other feature destinations and File/Customer/Task quick-add remain placeholders unless separately implemented. |
| F0.2-BE browser sessions | 66c3374 | Workspace-bound Django database sessions, CSRF, HttpOnly cookies, server logout and configurable seven-day idle/thirty-day absolute defaults. Existing JWT APIs retained. |
| F0.2-FE browser integration | a4d253a | Real login, current-user bootstrap, persistent-cookie restoration, protected shell, cross-tab signals, explicit outage handling and foreground activity integration. |
| F0.3-B canonical Files list | ee880ed | Bounded read-only /files screen implemented and owner-accepted: desktop table/mobile cards, authorized server list, implemented filters, result count and page controls, loading/empty/error states. No feature mutation workflows added. |

## Accepted Files workflow
- **F0.3** — Authorized list, filtering and pagination at 50 records per page. Foreground revalidation preserves filters and page for the same authenticated scope while protected results are withheld and refreshed.
- **F0.3-UI** — Responsive desktop and mobile layouts use the approved navigation, emerald (#173F38), cream and gold palette and locally hosted Vazirmatn Variable 33.003.
- **F0.4** — Responsive read-only detail at `/files/:fileId` displays full locations and authorized contact and private fields through `GET /api/v1/property-files/{uuid}/`. Returning restores the list query and fetches fresh authorized results.
- **F0.5** — Desktop and mobile File quick-add open `/files/new`. The responsive manual form uses reusable inputs, scoped consultant lookup and authenticated `POST /api/v1/property-files/`. Confirmed creation opens detail. See DECISIONS.md for canonical values and form safety.
- **F0.6-A** — Authorized editing at `/files/:fileId/edit` shares `PropertyFileForm.tsx` with creation. Authenticated `PATCH /api/v1/property-files/{uuid}/` sends only semantic changes and required dependent clears. Unchanged forms skip both CSRF acquisition and PATCH. UUID, code and registration source stay immutable. Exact decimals and unchanged historical values survive edits.
- DOM-001 governs assignment and ENG-003 protects drafts and writes. Confirmed updates fetch fresh authorized detail. Loss of access, including after reassignment, clears protected data and allows safe return to Files with filters and pagination preserved. Existing canonical services retain Matching generation for material changes. F0.6 required no backend, model, migration or infrastructure changes.
- **F0.6-B and F0.6-B1** — Accepted shared monetary presentation, validation timing and global operation feedback, including whole amounts without a focused decimal suffix. See UX-011 and UX-012. Files list layout and monetary display remain unchanged.

Implementation references: frontend/src/main.tsx, navigation.ts, auth/, files/;
apps/accounts/urls.py and browser_sessions.py; apps/properties/urls.py, views.py,
serializers.py, filters.py and policies.py. These are navigation references, not a
claim that code was re-audited during this documentation sync.

## Owner-reported verification (not rerun by Codex)
### F0.6 verification by stage
| Stage | Checks | Browser observations |
| --- | --- | --- |
| F0.6-A | Django system check PASS. Targeted PropertyFile API and Matching generation tests 167 passed. Complete frontend suite 251 passed across 13 files. TypeScript typecheck and production build PASS. | Owner identified UX refinements addressed in B. |
| F0.6-B | Complete frontend suite 275 passed across 13 files. TypeScript typecheck and production build PASS. | Passed except for the focused monetary decimal suffix. |
| F0.6-B1 | Targeted frontend suite 89 passed across 3 files. TypeScript typecheck PASS. Git diff checks reported LF/CRLF warnings only, no whitespace errors. | Final owner acceptance PASS after the suffix correction. |

These runs overlap. No new complete frontend suite or production build was reported after B1.

### F0.5
- **F0.5 evidence** — F0.5-D broader backend regression **379 passed**. Final targeted backend regression **194 passed**. Final full frontend suite **214 passed**. These runs have distinct scopes and must not be added together.
- Django check, migration consistency check, TypeScript typecheck and production build all passed. The owner successfully applied `properties.0003_property_form` followed by `properties.0004_property_categories`.
- Final owner desktop and mobile browser acceptance **PASS**. The previously reported detail-response error was no longer reproducible. Its original root cause remains unconfirmed.

### Earlier evidence
- Historical backend result: 2746 pytest passed, Django check passed and migration dry-run check with no changes. No new backend suite result is asserted for F0.3.
- Frontend F0.2 historical result: 31/31 tests, typecheck and production build passed.
- Frontend F0.3-B: 72/72 automated tests, TypeScript typecheck and production build passed.
- Earlier local browser checks covered authentication, refresh/restart persistence, cross-tab logout, outage handling/recovery, and desktop/mobile Files empty states.
- Subsequent owner browser acceptance used the existing demo-manager session: all six synthetic files were visible at /files, all implemented filter controls worked, and no frontend error was observed. This does not assert a separately repeated live-data device/browser matrix.
- After expanding the six-file fixture by 50 synthetic files, the owner observed a tab-return filter reset. Final pagination acceptance passed 12/12 with 50 + 6 records. The owner verified filter and page preservation with and without Developer Tools. The 56-file count describes that acceptance run.
- Browser acceptance does not establish Matching or Redis health. Local checks do not certify production deployment or security.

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

## Local Redis and Celery startup (owner-verified 2026-12-17)
Django, MySQL and Python remain on Windows 10 Enterprise build 19045. WSL2 runs
Ubuntu 24.04 LTS with Redis Server and CLI 7.4.12 from the official Redis APT
repository. Redis listens only on IPv4/IPv6 loopback with protected mode enabled.
The owner verified PONG in Ubuntu, Windows TCP connectivity and redis-py 6.4.0
connectivity. Redis service autostart remains disabled.

Start Redis when needed in Ubuntu Bash and wait for PONG:

```bash
sudo systemctl start redis-server
redis-cli PING
```

With the local queue isolated, use a dedicated Windows PowerShell terminal at
the repository root with the existing virtual environment active:

```powershell
$env:DJANGO_SETTINGS_MODULE = "config.settings.development"
python -B -m celery -A config worker --loglevel=INFO --pool=solo --concurrency=1 --queues=celery
```

The owner verified Celery 5.6.3 startup (entry point `config`, app `homban`,
broker `redis://127.0.0.1:6379/0`, task results disabled) and registration of
both Matching tasks. Beat was unnecessary for this recovery. The external C3
recovery script is a historical artifact. Never include it in routine startup
or automatically replay the work.

## F0.3-C3 scoped Matching recovery — accepted and closed locally
The original seed committed before Redis/Kombu publication timed out. On
2026-12-17 the owner reported passing the read-only database preflight, external
script AST check and check mode. Recovery targeted only the six existing
RecommendationWork rows in the synthetic demo Workspace. No reseeding, global
recovery, reset, purge, product code or schema changes occurred.

- Six initial producer signals were observed. The worker received and processed
  14 tasks including continuations. All returned True, with no errors or retries
  observed in the supplied logs.
- Independent database verification passed. All six rows completed in
  `discover`: IDs 1 and 4 at step 3, IDs 2, 3, 5 and 6 at step 2. Zero Customers,
  zero associated recommendations and no other pending work in this Workspace.
- The six PropertyFiles matched the original SHA-256 baseline covering concrete
  file fields and selected immutable work identities. Related records were not
  exhaustively fingerprinted. Notifications were not independently counted.
- No application tests or builds were rerun during recovery. This result covers
  one local zero-customer case. Comprehensive Matching acceptance, production
  readiness and Windows/Ubuntu security maintenance remain unverified.

## Open follow-ups
- **Concurrent editing** — The backend has no version-based optimistic concurrency control. Changed-only PATCH reduces unrelated overwrites but cannot prevent concurrent edits to the same field from overwriting one another.
- **Visual review** — The owner accepts the current foundation for functional development. Final acceptance still requires greater than 95% fidelity to the approved desktop and mobile mockups. Review the temporary 14-character City and Region display limit in list rows and cards. Full names remain accessible and appear in detail.
- Dedicated F0.3-D infrastructure remains suspended under ENG-002. Preserve external artifacts. The six-file fingerprints are historical baselines. No later Matching result is inferred.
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
ENG-002 records the owner-approved development strategy. Earlier
engineering-document status discrepancies remain recorded history; docs/ was not
updated or re-audited. The installation snapshot and older PPKS HEAD/test counts
must not be mistaken for the latest owner-reported milestone.

The owner reported manual mirror sync for 5978f05 on 2026-12-17. This update is pending sync. Private operator artifacts must
never accompany any Markdown mirror. No upload was attempted.

## Next task
F0.7-A — PropertyFile Lifecycle Actions. Review domain distinctions, permissions and APIs only as scoped in HANDOFF.md.
