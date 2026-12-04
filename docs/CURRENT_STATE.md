# Homban Current Implementation State

## Product Mode Foundation — Phase B1
`Workspace.workspace_mode` now records `personal` / `team`, independently from
unchanged purchaser `customer_type`. Migration `organizations/0004_workspace_mode`
adds the nullable field and `workspace_valid_product_mode` check constraint only.
Existing Workspaces remain NULL/unresolved; no automatic classification occurs.
NULL is a temporary migration state, not a product mode; there is no personal/team
default. Final non-null enforcement awaits an approved inventory/classification.

New application creation must use `organizations.services.create_workspace` with
explicit valid mode and purchaser type. It creates no users or Ranges. No production
provisioning path or registered Workspace admin existed; full provisioning remains
future work. Direct ORM fixtures remain compatible. No customer mode-edit endpoint,
inventory command, permission changes, owner-flag changes, or feature gates are added.
Chat, Matching, Collaboration, Daily Tasks, and other feature behavior is unchanged.
The read-only inventory procedure and migration contract are in
[ADR 0004](decisions/0004-workspace-product-mode.md).

## Current checkpoint — B2a implemented; B2b documentation alignment
GET `/api/v1/auth/me/` exposes read-only workspace_mode from the current Workspace as
"personal", "team" or null. This is informational only; authentication, permissions,
authority and feature availability are unchanged.

Implemented: PropertyFile/Customer APIs, Matching/Profile/recommendations, Collaboration,
Daily Tasks, Manual Tasks/Calendar, in-app Notification Center, private Chat with realtime
and WebSocket text sending, secure image/file and Ogg/Opus voice attachments, Announcements
with realtime, and General Group with realtime/text sending. These are backend capabilities;
this does not claim a completed frontend or production deployment.

Current authorization remains transitional: Chat, Collaboration and cross-consultant Matching are centrally Team-only via capabilities; own Matching remains Core and Daily Tasks is Core and composes capability-filtered source projections (F4).
Remaining Workspace Authority consumer migration, legacy Team topology repair, central
capabilities and final mode NOT NULL enforcement remain future work. C3 removes Location owner administration; C4 removes owner-based Range/roster visibility.

### Phase C1 — Workspace Authority resolver foundation
`apps.organizations.authority.resolve_workspace_authority` now provides an immutable
resolution (status, authority_user, topology, reason) without authorizing endpoints.
Personal returns legitimate no authority; unresolved mode and invalid Team topology
fail closed. Only active Ranges count: one valid Range resolves its current active
same-Workspace Range Manager; multiple valid Ranges require exactly one active local
Agency Manager. Invalid/missing managers or zero active Ranges return invalid. Current
DB state is reloaded; purchaser/owner/staff flags never select authority. C1 introduced no writes,
topology repairs or schema changes. C2 integrates Chat, C3 Location, and C4 organizational User/Range authority.
Other domain permissions remain unchanged; Chat ordinary availability still uses its compatibility policy.

The sections below include historical phase verification totals and implementation detail;
older phase exclusions do not mean later completed features are absent.

## Repository
Root folder:
```text
HombanCRM
```

Git is initialized and commits already exist.

## Runtime
- Python 3.10.11
- Django 5.2.x
- Django REST Framework installed
- djangorestframework-simplejwt 5.5.1 (PyJWT 2.14.0) installed
- django-filter installed
- python-dotenv installed
- mysqlclient installed
- pytest installed
- pytest-django installed
- pytest-cov installed

## Database
MySQL is configured.

Development database:
```text
homban_db
```

A dedicated MySQL application user exists.

A test database permission was configured for:
```text
test_homban_db
```

Secrets/passwords are stored in `.env` and must not be committed.

## Settings
Settings are split approximately as:
```text
config/settings/
├── __init__.py
├── base.py
├── development.py
└── production.py
```

Development settings use MySQL and the dedicated pytest test database configuration.

## Existing apps
Known apps:
- `organizations`
- `accounts`
- `locations`
- `ranges`
- `properties`
- `customers`
- `matching`
- `tasks`
- `notifications`
- `chat`

## Workspace
A `Workspace` model exists.

Known concepts include:
- UUID primary key
- name
- slug
- customer_type (purchaser metadata)
- workspace_mode (nullable personal/team classification)
- active state
- region mode
- timestamps

Buyer/customer types include:
- agency manager
- range manager
- consultant

## User
Custom Django user model exists.

Known fields/concepts:
- UUID primary key
- workspace FK
- role
- `is_workspace_owner`
- phone number
- timestamps

Roles:
- agency manager
- range manager
- consultant
- secretary
- admin

Company-level/support users may eventually exist without customer workspace membership.

Customer usernames now have database uniqueness on `(workspace, username)`, not
globally. Django's `USERNAME_FIELD` is `id` (UUID); customer login still uses username
plus password within resolved workspace context. Workspace-less names may repeat,
but customer access is denied. Internal staff authenticate by UUID only. See ADR 0003.

### Legacy owner role review
Accounts migration 0002 adds `is_workspace_owner` and removes the legacy `owner`
role choice without converting data. The development database was checked on
2026-09-15: this migration is applied, and there are zero users (zero legacy owner
rows). No data migration is needed for this baseline or an empty fresh installation.
Other databases were not inspected. Before upgrading any database containing legacy
owner rows, determine each user's operational role explicitly; ownership alone does
not determine that role. Existing migrations were left unchanged.

## Locations
Models exist for:
- City
- Region

Known behavior:
- Workspace-owned
- City -> Region relationship
- Manual / Divar source concept
- External ID/slug fields
- Workspace consistency validation
- Indexes/uniqueness constraints

## Ranges
Models exist for:
- Range
- RangeMembership

Known behavior:
- Range belongs to workspace
- Range manager relation is nullable and uses `SET_NULL`
- Range may have region restrictions
- Range may have sale/rent/all activity scope
- Consultant membership is optional
- Membership enforces consultant role and workspace consistency

A previous `PROTECT` relation on range manager caused Workspace deletion to fail; this was changed to `SET_NULL`.

Range-region assignments are validated server-side by an `m2m_changed` `pre_add`
receiver registered through `RangesConfig.ready()`, using a reusable queryset
validator. Both forward and reverse related-manager `add()`/`set()` operations are
covered, including primary-key assignments. Cross-workspace links raise a Persian
`ValidationError`; failed set operations preserve existing links transactionally.
No schema change is required.

This is an ORM relationship-manager guard, not a database constraint. Direct writes
to the automatic through table (including bulk writes/raw SQL) bypass it and are
unsupported. Changing an already-linked object's workspace is not protected by this
assignment hook. Broader workspace immutability and bulk-write policies remain unresolved.

## PropertyFile domain foundation
`properties` adds PropertyFile, PropertyFileImage and PropertyFileValuableReason.
Files include assignment, required Region/City, positive area and required bedrooms, address, separate owner/visit
contacts, description, structured characteristics and nullable facilities, sale/rent
Decimal prices in تومان, status, source, valuable flag, code and aware timestamps.
Images are ordered opaque references; each valuable reason has its own child row.
The full UUID-derived code is stable and database-unique. Model validation and database
checks protect the numeric and transaction invariants; relationship validation rejects
foreign-workspace assignments and City/Region mismatches. Referenced Regions cannot
change City inconsistently. Workspace/User/City/Region deletion is protected when files
reference them. No ordinary hard-delete operation is added.

An atomic internal service creates files and children together. New migration
`properties/0001_initial.py` creates only the new models, indexes and constraints;
old migrations are unchanged. No PropertyFile Matching, frontend, media storage,
imports or crawlers are implemented. See DOMAIN for defaults and integrity boundaries.

### Canonical PropertyFile completeness
Region, positive area and nonnegative bedrooms are required. Sale requires total_price;
rent requires deposit_amount and monthly_rent (zero allowed). Incompatible amounts
must be NULL. Stored sale price_per_square_meter is system-derived by flooring the
exact total_price/area ratio to whole millions of تومان, and is read-only to clients.
Normal full/partial model saves recompute from the resulting stored fields; rent clears
it. Newly selected Regions must be active; retained inactive links remain valid.
No permissions, read query shapes, Customer requiredness or Workspace policy changed.

Migration properties/0002_canonical_completeness validates all existing rows before
DDL, stops with category counts on incomplete/inconsistent data, and deterministically
backfills valid sale prices before enforcing NOT NULL/CHECK constraints. It fabricates
no business values and leaves old migrations unchanged. The development database on
2026-09-24 has no properties tables: properties/0001_initial is unapplied. Therefore
there are no existing PropertyFile rows to repair; development migrations remain
unapplied. Test migrations cover legacy valid/incomplete rows and deterministic reruns.
Incomplete future ingestion belongs in a future Draft/Staging layer, not canonical
PropertyFiles. No ingestion, Draft/Staging or Matching was implemented.

Verification: 189 focused PropertyFile cases passed across development runs, including
27 new completeness/migration cases. The full regression passed 740 tests with 99%
apps/common statement coverage. Django check and migration drift check pass. Existing
list/detail query-count assertions remain at 3/4 queries respectively. Schema changes
were exercised in the test database, not applied to development.

## Customer domain foundation
Customer, CustomerRegionPreference and CustomerValuableReason are implemented in
`apps/customers`, with initial migration `customers/0001_initial.py`.
Buyer/tenant money remains separate in تومان. Buyer budget_status is nullable with
the confirmed cash/cash_plus_property Persian choices; tenants cannot use it.
Models include explicit name/mobile/notes, assignment, code/status, required area
bounds and bedrooms, optional age bounds, explicit/all-Region geography and
customer-specific valuable reasons.
SQL CHECKs protect numeric/bound/type invariants. Model and forward/reverse M2M guards
protect workspace integrity and reject new inactive Region links. Existing inactive
links may remain. Region references and business parents are protected from deletion.
Atomic internal services create aggregates and replace preferences. The Customer REST
API now authorizes these operations; frontend and Deal logic remain future work.
Matching is implemented below.
PropertyFile remains unchanged by the Customer API feature.

### Canonical Customer completeness
Migration `customers/0002_canonical_completeness.py` requires min_area, max_area and
bedrooms, buyer budget, and both tenant financial amounts. Zero is valid; bounds and
buyer/tenant separation are enforced. Buyer budget_status stays nullable with no
forced choice. all_regions defaults to False: explicit geography requires one or
more Regions; True means all currently active Regions in this Workspace with no
stored links/backfill. Ambiguous payloads fail. Geography and financial transitions,
scalar fields, assignment and reasons are atomic. Model partial saves and direct
M2M/through writes preserve geography; bulk/raw writes remain unsupported.
Migration preflight rejects incomplete/zero-preference legacy rows rather than
inventing values. Development inspection found no Customer tables/rows, so no data
repair was needed. The migration remains an explicit deployment step.
PropertyFile behavior and Customer permissions are unchanged. Incomplete extraction
belongs to future Draft/Staging, which is not implemented.
Verification: 765 tests pass (740 existing plus 25 new cases), with 99% overall
apps/common coverage. Customer-focused checks passed, including migration refusal,
requiredness, geography transitions/deletion guards, partial saves and aggregate
rollback. List/detail query counts remain 3/4; Django checks and migration-drift
checks pass. No PropertyFile code or permission policy was changed.

## Tests
### File/Customer integration audit
The documented CRM field sets and approved Google Sheets concepts are represented,
including operational notes, contacts, address/images and multi-region preferences.
Matching inputs are a subset of these records, not the whole CRM domain. Current
workspace/FK/unique indexes are sufficient to begin API and Matching query design;
numeric indexes should follow real query plans. Future APIs must enforce actor scope
and contact-field visibility; Matching still needs explicit null/tolerance/scoring
rules. Neither is provided by model validation alone.

The audit reproduced and fixed two partial-save integrity gaps: PropertyFile City/
Region mismatch and CustomerRegionPreference cross-workspace links when unsaved
in-memory changes were excluded by update_fields. Both now validate the resulting
stored relationships. Regression tests cover each FK name and its _id form, rejected
writes preserving history, and valid updates. No schema/index change is needed.
Audit verification: 533 tests pass (525 existing plus 8 regression cases), with 99%
apps/common statement coverage. Django check passes and no migration drift exists.

All six apps use `tests/` packages with correctly named `__init__.py` files.
Customer verification: 525 tests pass (468 existing plus 57 new), with 99% overall
apps/common statement coverage and 100% for Customer models/services/guards.
Django check passes; migration dry-run reports no drift. Tests cover buyer/tenant
money and budget status, nullable bounds, SQL constraints, assignment, Region M2M
guards in both directions, inactive retention, atomic rollback, reasons, codes,
status preservation and protected deletion. The full regression ran once via coverage.
PropertyFile verification: 468 tests pass (395 existing plus 73 new), with 99%
apps/common statement coverage, including test/migration modules; properties models
and services have 100% statement coverage. Django check passes and the migration
dry-run reports no drift. New tests cover sale/rent storage, tenant/location and
assignee validation, numeric SQL constraints, nullable facilities, contacts/notes,
status preservation, code stability/uniqueness, child ordering/uniqueness, atomic
creation rollback, protected deletion and referenced-Region City changes.
`pytest.ini` collects `test_*.py`; there are no conflicting app-level `tests.py` files.
The suite includes the original authentication/baseline cases, updated for explicit
workspace context, plus workspace identity and resolver coverage.

Tests already cover at least:
- Workspace creation
- User belonging to workspace
- Region cannot use a city from another workspace
- Workspace deletion regression around protected range manager relationship
- Deletion assertions use UUIDs preserved before deletion
- Same-workspace range-region assignment in both relation directions
- Cross-workspace rejection and rollback for add/set/set(clear=True)
- Repeated assignment and removal/clearing of region links

Authentication API tests cover login, invalid credentials, current-user response
allowlisting, anonymous denial, current database role/workspace state, inactive users
and workspaces, removed membership/deleted users, refresh rotation/reuse rejection,
invalid/expired/wrong-type tokens, missing/invalid identity claims, and required fields.
The existing suite does not comprehensively cover all model rules or future role policies.
New coverage checks cross-workspace namesakes, database duplicate rejection and
membership moves, wrong-workspace credentials, workspace-less UUID identity,
createsuperuser/admin compatibility, development header selection, configured hosts,
unknown/inactive workspaces, disabled fallback, conflicting selectors, and untrusted hosts.

## API and deployment status
Customer endpoints:
- `GET/POST /api/v1/customers/`
- `GET/PATCH /api/v1/customers/<uuid>/`

Agency managers manage workspace Customers, consultants their own, and range managers
Customers of consultants across all their active managed Ranges. No ownership/staff
bypass or general cross-owner browsing exists. Live Matching uses separate restricted output.
Creation/reassignment requires an active scoped consultant; workspace/code/timestamps
remain server-owned. Contact data is scoped before serialization. Compact lists include
name; mobile, description, preferred Regions and reasons appear in authorized details.
PATCH replaces supplied Region/reason arrays transactionally; omission preserves them
unless switching to all_regions=True. Empty reasons clear; empty explicit geography
is rejected. Existing inactive Region links may remain, but new ones are rejected.
No hard delete is introduced. Domain validation is reused; canonical requiredness
is documented above.

django-filter supports type/status/assignee/preferred Region, area requirement bounds,
bedrooms, buyer budget, tenant deposit/monthly rent budgets, budget status and valuable
flag. Pagination uses 50 records with stable creation/UUID ordering. Reads join assignee
and workspace; only details prefetch scoped Regions and reasons. See DOMAIN and
PERMISSIONS for exact filtering and access semantics.

Customer API verification: 705 tests pass (620 existing plus 85 API cases), with 99%
apps/common statement coverage. Django check passes; migration dry-run reports no
changes. Query regression tests enforce 3 queries for lists and 4 for details across
all authorized roles as related data grows. Tests cover scope/contact isolation,
active-Range unions, assignment, filters, immutable fields, financial/bounds validation,
inactive Region retention, aggregate rollback, reasons, auth state and pagination.
No Customer schema, PropertyFile code or existing tests were changed.

PropertyFile endpoints:
- `GET/POST /api/v1/property-files/`
- `GET/PATCH /api/v1/property-files/<uuid>/`
- `POST/PATCH /api/v1/property-files/<uuid>/images/` (append reference / reorder all)
- `DELETE /api/v1/property-files/<uuid>/images/<image_uuid>/` (reference removal only)

Agency managers manage workspace files; consultants their own files; range managers
files of consultants in all their active managed Ranges. Zero active Ranges gives no
scope; the User Management exactly-one-Range rule is unchanged. There is no general
cross-owner browsing, even for owners. Secretary/admin users have no access. Future
Matching will own restricted candidate output. Details contain contacts only within
authorized scope; compact lists omit contacts and free-text operational data.

Creation/reassignment uses active scoped consultants. Workspace/code/source/timestamps
are server-owned. PATCH updates existing fields/status and atomically replaces reasons
when supplied. Image references can be appended, removed or reordered with a complete
UUID list; no file DELETE, uploads or media fetching exists. Domain validation and
protected history remain unchanged. django-filter narrows workspace/scoped lists by
type/status/assignee/location/area/bedrooms/sale price/source/valuable flag.

Property policies, serializers, filters, views and transactional API services live in
apps/properties, alongside the unchanged internal domain-creation service. Reads join
display relations; list pages omit child collections and detail prefetches them.
This API phase required no schema changes, migrations or dependencies. Matching is implemented below.

PropertyFile API verification: 620 tests pass (533 existing plus 87 API cases),
with 99% apps/common statement coverage. Django check passes and no migration drift
exists. Query regression tests enforce 3 queries for lists and 4 for details across
authorized roles as related records grow. The existing JWT lifetime test now fixes
the token clock during issuance, preserving exact lifetime assertions without
changing authentication behavior or settings.

Range Management endpoints:
- `GET/POST /api/v1/ranges/`
- `GET/PATCH /api/v1/ranges/<uuid>/`
- `GET /api/v1/ranges/<uuid>/consultants/`
- `PUT/DELETE /api/v1/ranges/<uuid>/consultants/<user_uuid>/`

Only resolved Workspace Authority modifies structural fields: name, manager (UUID/null),
activity_scope, regions (UUID list), is_active. PATCH is partial; Range PUT/DELETE
are unavailable. Ownership grants neither broader reads nor structural writes.
Range managers read assigned Ranges; consultants read their membership's Range.
Non-authority secretary/admin/Agency Manager users have no Range API access. Inactive Range reads
retain this scope. Rosters are separate paginated minimal user summaries for
Workspace Authority and assigned Range Managers.

Membership PUT assigns an unassigned consultant, or moves an existing membership
with explicit `from_range` matching the current Range UUID. Same-destination PUT is
idempotent. Relationship DELETE removes membership only. Workspace Authority can move
consultants; local Range Managers can add unassigned/remove own consultants in exactly
one active managed Range. Workspace-owner consultants remain protected targets.
User Management and Location API behaviors are unchanged.

Policies, serializers, transactional services, views, URLs, and API tests live in
apps/ranges. Workspace locking follows the existing management-service order.
Read queries join manager, prefetch Regions, and annotate consultant counts without
fetching unbounded rosters. Lists/rosters paginate at 50, with stable name/UUID or
username/UUID order. Query tests cover fixed Range list/detail/roster costs.

No schema migrations or dependencies were needed. Range.manager remains nullable
and non-unique: multiple Ranges per manager are permitted by existing schema, while
ambiguous active ranges block range-manager membership writes. This unresolved
cardinality is documented for future product review, without a uniqueness migration.
New Region constraints require active Regions/Cities in the workspace; existing
inactive constraints may be retained and are visible to management readers.
Consultants see active constraints only, with has_region_constraints preserving
the distinction between hidden constraints and unrestricted geography.
Range deactivation preserves all relationships and user states; no hard delete exists.

Location configuration endpoints:
- `GET/POST /api/v1/cities/`
- `GET/PATCH /api/v1/cities/<uuid>/`
- `GET/POST /api/v1/regions/`
- `GET/PATCH /api/v1/regions/<uuid>/`
- `GET/PATCH /api/v1/location-settings/` (`region_mode` and Persian display)

City input is name and optional is_active. Region input additionally requires city
(UUID) on creation, and permits same-workspace city changes on PATCH. PATCH is
partial; PUT and DELETE are unavailable. Workspace, source, external ID/slug, and
unknown write fields are rejected. External identifiers are omitted from output.
Creation always uses manual source; external-source records are read-only.

All active customer members can read. C3 central Workspace Authority alone can
manage. Resolved authorities see active/inactive records;
other users see active cities and active regions under active cities. Lists accept
`is_active=true/false`; regions also accept `city=<uuid>`. Filters never broaden the
actor's scope. Managers can configure inactive cities/regions for later activation.
Pagination uses 50 records with stable name/UUID ordering. Region queries join city
with select_related; query regression tests enforce bounded queries per nonempty list,
including JWT authentication and pagination count, independent of result size.

Location policies, read/write/filter serializers, and transactional mutation services
live in apps/locations. Services recheck current management eligibility while locking
the workspace, actor, and affected rows. Existing model uniqueness and workspace
validation are retained. The Region policy migration is described below; no dependencies were added.

Workspace Region policy now permits custom/divar as the only operational values;
NULL is the default incomplete-setup state. One taxonomy/collection belongs to the
Workspace, shared by every Range/user, with no cross-workspace Region sharing.
The settings API reads NULL and only accepts custom/divar writes. C3 configuration authority uses the central resolver.
Migration organizations/0003_workspace_region_policy makes the field nullable,
converts legacy none to NULL, preserves custom/divar and adds a database CHECK.
Unknown stored values stop migration for review; no business mode is invented.
The development data check on 2026-09-24 found zero Workspace rows. Migration tests
exercise legacy rows and preserve their City/Region data. Old migrations are unchanged.
Verification: 180 focused tests and all 715 regression tests pass, with 99% apps/common
statement coverage. Django check passes and migration dry-run reports no drift.
The migration was exercised in the test database; applying it to development remains
an explicit deployment step. PropertyFile/Customer requiredness is unchanged.
Mode changes preserve all data and trigger no network requests or synchronization. City deactivation does not rewrite Region active flags.
Divar synchronization remains future work owned by a separate integration service.
Location tests cover role/owner access, non-destructive mode changes, source protection,
payload allowlists, workspace isolation, uniqueness, city reassignment, deactivation,
visibility, filtering, pagination, query counts, and current authentication state.
The approved Location baseline contained 91 Location API cases and 185 earlier
tests (276 total), with 98% apps/common statement coverage including test/migration
modules. Range API verification extends that baseline.

Organizational user management endpoints:
- `GET /api/v1/users/`: scoped list, ordered by username/UUID, 50 users per page
- `POST /api/v1/users/`: create user, with optional authority-selected consultant `range_id`
- `GET /api/v1/users/<uuid>/`: scoped user detail
- `PATCH /api/v1/users/<uuid>/`: allowed profile fields, status, and consultant range assignment

`PATCH {"is_active": false}` deactivates and `true` reactivates eligible targets.
PUT and DELETE are not exposed. Role/username/workspace/ownership are immutable.
Workspace Authority sees the workspace; local Range Managers see themselves and consultants
in exactly one active managed range. Consultant, secretary, and admin roles are denied.
Self, current authority, Agency Manager and workspace-owner targets are read-only. Local Range-manager
creation assigns consultants automatically; Workspace Authority may assign/clear consultant
membership. New Range Managers are unassigned candidates; creating a user cannot
fill an active managerless Range. Active manager dependencies block ordinary
activity changes, including reactivation as legacy repair.
Sensitive lifecycle operations remain a future explicit administrative workflow.

Policies live in `apps/accounts/policies.py`; multi-model mutations are transactional
functions in `services.py`. Dedicated input serializers reject unknown fields;
output serializers allowlist profile and scoped range data. Password validation uses
Django's configured validators; password storage uses `set_password()`. No model or
migration changes were required; existing workspace uniqueness and RangeMembership
constraints remain in use.

Read queries use select_related for consultant membership and prefetch_related for
managed ranges. Query regression tests enforce fixed JWT-authenticated list counts
(16 for multi-team authority, 17 for local Range Managers) and detail counts (15 and 16).
Range list/detail/roster counts are 20/19/24; resolution adds fixed queries, not N+1.
Tests cover role/target restrictions, cross-workspace ID guessing, range consistency,
protected payload fields, password handling, transactional rollback, pagination,
deactivation/reactivation, and created-user login alongside existing auth regressions.

Customer authentication endpoints:
- `POST /api/v1/auth/login/`: resolved workspace + username/password -> access and refresh tokens
- `POST /api/v1/auth/refresh/`: refresh token -> access and rotated refresh tokens
- `GET /api/v1/auth/me/`: current-user profile only

DRF defaults to database-backed customer JWT authentication and `IsAuthenticated`.
Login and refresh are public (no prior authentication required). All three paths
require an active user with membership in an active workspace. Workspace-less
company/control-plane users are excluded, including staff/superusers without membership.
Access requests load the user and workspace together. Tokens contain identity and
standard token metadata only; roles and workspace data are read from the database.
The profile allowlist is id, username, first_name, last_name, phone_number, role,
role_display (Persian), is_workspace_owner, workspace_id, workspace_name, and read-only
workspace_mode (personal/team/null).

Access lifetime is five minutes; refresh lifetime is one day, renewed on rotation.
SimpleJWT's blacklist app rejects previously rotated refresh tokens. Its bundled
migrations must be applied using `python manage.py migrate` in each environment;
accounts migration `0003_workspace_scoped_username` adds scoped username uniqueness
without deleting data. Schedule `python manage.py flushexpiredtokens`
for production housekeeping. Clients should serialize refresh requests; rotation is
not an absolute session-duration limit or a concurrent replay-prevention system.

Django's `/admin/` uses session authentication with UUID/password login for active
workspace-less staff (enter the UUID as 32 hex characters). Customer login resolves
workspace via `CUSTOMER_WORKSPACE_HOSTS`, or `X-Workspace-Slug` when the map is empty
and `CUSTOMER_ALLOW_WORKSPACE_HEADER` is explicitly enabled (development only).
Missing context fails closed; body workspace IDs are ignored. Refresh and `/me/`
continue to use UUID and current database membership without a workspace selector.
See [ADR 0003](decisions/0003-workspace-scoped-username.md) for migration and compatibility details.
Future workflow policies and the customer frontend remain future work. Production
deployment is incomplete (`ALLOWED_HOSTS` is empty). HTTPS, client token storage,
login rate limiting, and signing-key operations need deployment decisions. This
foundation uses Django's environment-backed secret as SimpleJWT's default signing key.

## Not yet implemented
- Remaining Workspace Authority consumers, legacy topology repair/provisioning and mode-based capability enforcement
- Final workspace_mode NOT NULL enforcement after explicit classification
- Recurring reminders / external calendar integration
- Frontend task/calendar components
- Chat video, reactions, typing/presence, multi-attachment and frontend
- External notification delivery: push/email/SMS (in-app Notification Center is implemented below)
- Deals
- Draft/Staging and imports/external import workers
- Voice-to-CRM structured creation (separate from implemented Chat voice)
- Map implementation
- Customer-facing custom admin panel
- Company control plane
- Production deployment

## Important instruction
Before implementing new work, inspect the repository.

This document may lag behind code; the repository is authoritative for implementation state, while product/domain docs are authoritative for intended product behavior.

## MatchingProfile foundation
`apps/matching` now contains persisted per-user base settings with migration
`matching/0001_initial.py`. UUID/timestamps and OneToOne ownership have no duplicated
Workspace field. Authenticated customer users of every current role manage only their
own settings through GET/PATCH `/api/v1/matching-profile/` and empty POST
`/api/v1/matching-profile/reset/`. Creation is lazy and serialized using existing
Workspace -> User locking; reset is atomic. No list, owner-ID route or DELETE exists.
Defaults: area 25, bedrooms 15, building_age 10, region 10, parking 4, elevator 3,
storage 2, balcony 1; minimum_score 50; sale budget gate 0.80–1.20; monthly-rent
conversion 3,000,000 تومان per fixed 100,000,000 تومان deposit. Weights and money
use Decimal; weights need not sum to 100, but at least one must be positive.
Model/API validation and database checks enforce weight, score, ratio and conversion
invariants. Budget has no weight. Only settings fields are returned/writable.
No scoring, candidate search, hard constraints, temporary overrides, Match/results,
notifications, Tasks, ingestion or frontend were implemented. Production deployment
remains future work; the new migration is an explicit deployment step.

## Pure Matching Engine v1
`apps/matching/engine.py` implements deterministic single-pair evaluation with formula
identifier `matching-v1`; Persian messages are separate in `explanations.py`.
Workspace/type/active-status/budget gates precede the approved area, bedrooms, age,
Region and file-facility curves. Budget is never weighted. Rent uses the fixed 100M
base and profile rate, with exact scaled gate comparisons. Applicable-weight
normalization precedes the 10% explicit non-preferred Region penalty and inclusive
minimum-score threshold. See DOMAIN for the exact curves and approved zero-area /
inactive-all-Regions edge cases. Zero applicable weight returns eligible but unscorable.
Frozen results carry structured explanations and no contact data. The evaluator is
non-persistent and does not mutate inputs; loaded relations yield zero queries,
otherwise at most two bounded reads. No endpoints or model/schema changes were added.
Runtime options and live candidate APIs are implemented separately below; the pure
engine remains unchanged in scope. Saved recommendation foundation is described below.

Verification: 84 focused engine cases passed; the full regression/coverage run passed
893 tests with 99% overall coverage and 100% engine/explanation statement coverage.
Django checks, migration-drift checks and diff checks passed. Query tests verify zero
reads with loaded relations, at most two otherwise, and no writes or input mutation.

## Live Matching v1
Implemented POST `/api/v1/customers/<uuid>/matches/` and
`/api/v1/property-files/<uuid>/matches/`. Source authorization reuses the operational
policies; candidates span consultants/Ranges only within the same Workspace.
The viewer's base profile plus validated temporary overrides feed the finalized v1
pair evaluator. Shared eligibility is exposed before runtime exact «خط قرمز» checks;
scoring formulas and existing pure-engine tests remain unchanged. Area/bedrooms/age/
Region/facility toggles are request-only. Fixed Customers without age bounds reject
an age toggle; candidate Customers without age bounds treat it as inapplicable.
Restricted candidate serializers omit all contacts, Customer names, notes, addresses,
media, reasons and assignee identity. Results include Decimal-string score/budget/
criterion explanations, sort by score descending then UUID, and paginate at 50.
A 1,000-coarse-candidate cap rejects overflow explicitly before evaluation. Joined and
prefetched Region data keep query counts independent of candidate count. Only lazy
profile creation can write; no runtime options, business records or results are saved.
No migration, Match/Recommendation model, notifications, Tasks, pass or frontend added.

Verification: 79 Live Matching tests and 128 unchanged engine/profile regression
tests passed. The full coverage run passed 972 tests with 99% overall coverage.
Query-count tests remain constant as candidates increase in both directions; actual
1,000/1,001-candidate boundary tests verify evaluation and overflow rejection.
Django, migration-drift and diff checks passed; no schema migration is required.

## MatchRecommendation foundation
Persisted viewer-specific pair identity and lifecycle are implemented in
`recommendation_models.py` and `recommendation_services.py`, with migration
`matching/0002_match_recommendation.py`. Only same-Workspace consultant owners qualify;
two owners may have separate rows. Immutable protected references and database
uniqueness preserve history. Scores/threshold/version and independent source,
viewer-association and recommendation flags contain no copied contact data.

Single-pair refresh uses the viewer's base profile and existing pure engine. Explicit
change context controls reactivation; score/metadata changes alone never reset manual
status. Seen/rejected/done transitions are reversible, done is own-own only, and
detail-open records a last-viewed score baseline without scoring. Improvement is a
derived flag against that baseline and the latest evaluated threshold.

Reassignment is never blocked. Former-viewer rows remain historical, are invalidated
on reconciliation, and are excluded immediately by current-ownership query scopes.
Normal direct/bulk writes and deletion are guarded; lifecycle commands use transactions
and existing Workspace-first locking. No automatic generation, Celery, collaboration
requests, daily feed APIs, notifications or frontend were included in the foundation itself. Live Matching and
its non-persistent runtime options remain unchanged.

Verification: 46 focused recommendation tests passed, including real concurrent
creation on MySQL. The single full coverage run passed 1,018 tests with 99% overall
coverage and 100% statement coverage for the new recommendation model/services.
Django check, migration-drift check and diff check passed. Migration 0002 creates
only the recommendation table; no existing source/domain schema was changed.

## Automatic recommendation generation
Matching input saves and preference changes now record transactional, Workspace-scoped
RecommendationWork outbox rows. Celery/Redis transport is configured; on_commit publishes
only IDs after successful writes, and broker failure preserves pending work for internal
recovery. No scoring runs in operational requests. Metadata-only changes create no work.
Current owner-viewers receive independent base-profile scores. Source changes reconcile
both owners and historical rows; profile changes affect only that viewer's universe.
New qualifying pairs are discovered, not merely existing rows refreshed.

Jobs use 25-row/pair chunks, keyset continuations, batched relations and private lifecycle
persistence. Workspace locks, durable step tokens and last_generation_event prevent
duplicate/stale overwrites; pending material context survives out-of-order recovery.
Reassignment history, source expiry, threshold distinction and seen-score baseline rules
are preserved. Internal pending-work recovery and optional Workspace/viewer reconciliation
are available without any customer-facing controls. See DOMAIN for worker/recovery setup.

Migration matching/0003_recommendation_generation.py adds the outbox/progress table and
the per-recommendation generation watermark. Existing formulas and Live Matching endpoints
are unchanged. CollaborationRequest, Daily Tasks and ManualTask/Calendar are implemented
as separate features below; frontend and negotiation/deal workflow remain unimplemented.

Verification: 51 focused generation tests passed, including MySQL concurrent duplicate
processing, rollback/on_commit capture, independent viewer profiles, stale-event ordering,
recovery overtaking material work, bounded continuation and constant relation-query counts.
The single full coverage run passed 1,069 tests, with 99% overall coverage and 96.04%
combined statement coverage for generation.py, generation_events.py, tasks.py and
work_models.py. Django, migration-drift and diff checks passed. Broker publication is
isolated in tests; operational deployment still requires Redis, a running Celery worker
and applying the new migration. Production deployment itself remains incomplete.

## CollaborationRequest v1
Implemented consultant-to-consultant, score-free collaboration around one File/Customer.
Migration `matching/0004_collaboration_request.py` adds CollaborationRequest and its
one-to-one CollaborationEvent. Protected immutable references, canonical UUID participant
ordering, database checks/uniqueness and Workspace-first service transactions prevent
same/reverse duplicate requests and duplicate creation events.

POST from own saved recommendation or five-minute signed Live Matching reference;
GET participant detail; POST recipient status. See DOMAIN for exact routes. References
bind current ownership via a keyed fingerprint without revealing candidate-owner identity.
Submission reloads active same-Workspace source/participant state. Both participants see
professional identities and conservative pair attributes, never contacts, notes, private
media/reasons or any score/profile/runtime settings. Restricted operational access is
unchanged. Recipient statuses are reversible and idempotent; opening NEW marks SEEN.

Validity is read from authoritative sources under the Workspace lock, so reassignment
immediately blocks actions and hides pair details without waiting for generation.
History/manual status remain; same-participant restoration reuses the row and emits no
new alert. One durable recipient creation event supports the feed projection below.
No frontend, generic notifications, manual tasks/reminders, visits,
negotiation, commission or collaboration outcome workflow is implemented.

Verification: 72 Collaboration tests passed (including real opposite-direction MySQL
concurrency, rollback, signed-reference privacy/expiry, historical access and bounded
preference queries). The 304 unchanged Matching regression tests passed separately.
The single final coverage run passed 1,141 tests with 99% overall coverage and 100%
statement coverage across all five collaboration modules. Django check, migration-drift
check and diff check passed. Existing engine/profile/recommendation/generation/Live
Matching tests were not modified. Only the new 0004 feature migration is required.

## Daily Tasks / Suggested Program API v1

Implemented a consultant-only unified read projection over saved recommendations and
participant collaborations; no schema change or DailyTask persistence. SQL UNION ordering
and 50-row database pagination precede page-only domain hydration. Default priority,
type/status filters, sent/incoming direction, source-expired versus below-threshold semantics
and invalid-history privacy are documented in DOMAIN. List reads never score or generate.

Own recommendation detail refreshes one pair using the current viewer base profile, preserves
rejected/done decisions and records the viewing baseline. Strict seen/rejected/done actions
reuse lifecycle authorization without scoring. Collaboration detail/actions reuse finalized
recipient-controlled behavior and remain score-free. All sources use restricted serializers.

Both `/matches/weak/` POST routes reuse Live Matching with below-threshold selection,
request-only overrides/constraints, deterministic pagination and the 1,000-candidate cap.
Preview creates no recommendation, work or event. Existing signed references enable direct
weak-pair collaboration with authoritative revalidation, no persisted score and no fake
recommendation. Lazy profile initialization in preview/detail does not enqueue generation.

At this stage no frontend, manual reminder/calendar, visits, negotiation/deal, commission,
chat or generic notification delivery was included; personal tasks are added below. Existing Matching formulas and schemas are unchanged.

Verification: 69 new focused tests passed (57 Daily Tasks and 12 weak-preview cases),
including mixed UNION pages, same-score/time UUID ties, historical validity, viewer-score
isolation, detail viewing, strict actions, weak-reference reverse deduplication and the
1,000/1,001 candidate boundary. All 376 unchanged Matching regressions passed. The single
full coverage run passed 1,210 tests: 99% overall and 100% statement coverage across
`daily_serializers.py`, `daily_services.py` and `daily_views.py`. Mixed populated feed pages
use nine queries regardless of page size; recommendation detail uses a constant 46 through
existing lifecycle validation/locking. Collaboration detail and weak preview also retain
bounded query counts. Django and migration-drift checks passed; no migration is required.

## Manual Tasks / Reminder + Calendar v1

Added apps.tasks with one ManualTask model and migration tasks/0001_initial.py. Protected
owner/Workspace, aware schedule, all-day flag, title, reversible pending/done/cancelled
and completion timestamps form the personal reminder domain. No duplicate CalendarEvent,
Reminder or DailyTask model, no recurrence, source links or delivery worker were introduced.

ManualTask CRUD-style/status APIs and the inclusive Jalali Calendar projection are owner-only
for all five active customer roles. Daily Tasks now uses a three-way SQL UNION: consultants
retain existing recommendation/participant scopes; every other role sees only personal
manual tasks. Overdue and today tasks appear between new incoming collaboration and new
recommendations. Page-only hydration, deterministic ties and database pagination remain.
Matching/Collaboration detail authorization and scoring/lifecycle rules are unchanged.

common/jalali.py is the single conversion/format/range boundary using jdatetime 6.1.0 and
jalali-core 1.0.0. Inputs are Jalali YYYY/MM/DD and 24-hour HH:MM; normalized ASCII parsing
fields and Persian-digit display fields are deliberate. All Daily Tasks timestamps, including
existing recommendation/collaboration cards and details, now use explicit Jalali *_display
fields. ManualTask/Calendar expose no raw canonical datetime. All-day overdue uses the local
day boundary in configured Asia/Tehran, not its midnight timestamp or UTC date. Calendar
requires a range of at most 366 inclusive days and returns flat, paginated rows.

The global product rule and future RTL/Jalali picker/JavaScript contract are documented in
PRODUCT/DOMAIN. No frontend or JavaScript dependency is added. Recurrence, external calendars,
scheduled reminder delivery, visit scheduling and negotiation/deal workflows remain future work.

Verification: all 130 new focused tests passed. The single full regression/coverage run
passed 1,340 tests with 99% overall coverage. The Jalali adapter, ManualTask model/services
and Daily Tasks integration modules have 100% statement coverage; task serializers have
97%. Calendar and mixed-feed query counts remain bounded as fixtures grow. Django check,
migration-drift check and diff check passed. The only new migration is tasks/0001_initial.py.

## Notification Center v1

Added apps.notifications and notifications/0001_initial.py with one personal Notification
model. Protected recipient/Workspace, immutable summary/source metadata, recipient-event
uniqueness, valid-kind DB check and read/filter indexes support shared in-app publication.
Matching, Collaboration and private Chat are producers; import/voice kinds are extension
points without producer implementation. No extra Celery jobs or delivery infrastructure.

Authoritative recommendation creation/reactivation and CollaborationEvent creation publish
atomically with the source transaction. Retry keys use the existing lifecycle transition /
generation watermark; duplicate refresh/open/status changes do not create alerts. Inactive
recipients are skipped. Notification read/unread and source statuses remain independent.
API list/detail/read/unread/read-all/unread-count are personal for all active customer roles,
with strict inputs, newest-first 50-row pagination, bounded queries and centralized Jalali
output. Source details/contacts/scores/profiles never enter notification summaries or API.

External push/email/SMS, device tokens, preferences, importer/crawler, voice review,
Draft/Staging, frontend and Deal workflow remain outside this feature. Apply the new schema
migration before running the updated web/worker code; no historical notification backfill.

Verification: 70 focused Notification tests passed (54 model/service/API and 16 producer
integration cases), including real MySQL duplicate publication, transaction rollback, privacy,
Jalali output and constant list/count queries. All 368 affected unchanged regressions passed.
The single full coverage run passed 1,410 tests, with 99% overall coverage and 100% statement
coverage across Notification production modules. Django, migration-drift and diff checks
passed. Only notifications/0001_initial.py adds schema; existing migrations are unchanged.

## Internal Chat Phase 1

`apps.chat` implements same-Workspace private two-user conversations and text messages.
Migration chat/0001_initial.py contains only these models, protected references, pair/text
constraints and participant-activity/message-history indexes. Workspace-first transactions
and canonical UUID ordering prevent reverse duplicates. No existing model/schema changes.
Conversation list/create/detail, message history/send and explicit read routes live under
`/api/v1/chat/conversations/`. All active customer roles have participant-only access without
hierarchy/owner/staff bypass. Both participants' current membership/activity are required.
Two read watermarks replace per-message receipts; GET is non-mutating, and history remains
append-only. Lists/history paginate at 50; joined identities and correlated unread/latest
subqueries keep list query counts constant. Common Jalali formatting supplies all timestamps.
Text-message creation atomically publishes a generic deduplicated recipient notification;
no message body is copied and Notification read state remains independent.
Later completed phases below add realtime, attachments/voice, announcements and General
Group. Presence, typing, video, reactions, edit/delete, search, mute/archive and frontend
remain unimplemented.

Verification: 43 focused Chat tests and 70 unchanged Notification tests passed together.
Chat and Notification production modules have 100% statement coverage. The single full
regression run passed 1,453 tests. Real MySQL reverse-creation concurrency, strict inputs,
current participant privacy, read watermark clock ties, notification rollback/deduplication,
Jalali output, 50-row pagination and constant list query counts are covered. Django check,
migration-drift check and diff check passed. Apply chat/0001_initial.py before deployment.

## Internal Chat Phase 2A — realtime delivery

Added Channels/Redis transport without models or migrations. POST
`/api/v1/chat/conversations/<uuid>/realtime-ticket/` issues a no-store, signed 90-second
user/Workspace/Conversation-bound ticket. `/ws/chat/conversations/<uuid>/?ticket=...`
subscribes only to that authorized Conversation. Explicit browser origin configuration is
required; connect and every outbound Message recheck current participant access. HTTP ASGI
and WSGI behavior are preserved. Phase 2B adds text sending as described below.

The shared send service schedules one robust on_commit ID-only group event.
Each authorized participant receives existing Chat message_data (text, id, is_own,
Jalali created_at_display). Redis failures are logged; durable Messages/Notifications remain
successful. Delivery is best effort; reconnect recovery uses REST history, not a replay queue.
Read markers and Notification lifecycle remain independent. See DOMAIN for deployment,
origin/ticket handling and CHAT_REDIS_URL settings. Test channel layers are in-memory only.
Only channels/channels-redis/msgpack dependencies were added; existing versions unchanged.
Phase 2A did not add typing, presence, receipts or frontend. Later completed phases
below add voice, announcements and General Group; video and external push remain future.

### Phase 2B — WebSocket send path

`chat.send` accepts text only and delegates through a database bridge to the unchanged
REST `send_message` service with current authorization revalidation. A `chat.send.ack`
returns the Message UUID after commit; the existing `chat.message` event remains the sole
full realtime representation. Safe Persian errors preserve valid connections; revoked
access closes them. Notification publication, Jalali output and read state are unchanged.
No schema, dependency, additional notification producer or new read semantics were added.

## Internal Chat Phase 3A — image/file attachments

One optional attachment is stored directly on Message with safe filename, MIME and byte size.
REST multipart sends allow text, attachment, or both through the shared service; WebSocket
sending remains text-only. JPEG/PNG/WebP: 10 MiB maximum; PDF/UTF-8 text: 20 MiB maximum.
Pillow validates single-frame images (16-million-pixel bound); PDF/text use conservative
content checks, not antivirus. No archives/executables or office formats are accepted.

Private Django storage uses the `chat` alias/CHAT_STORAGE_ROOT, separate from public media.
The participant-only `/api/v1/chat/messages/<uuid>/attachment/` streams authorized downloads.
REST/history/realtime expose safe metadata and this endpoint only, never storage URLs/paths
or bytes. Notification, read state and centralized Jalali behavior remain unchanged.
Send failures attempt file cleanup; outer-transaction/process/storage failure limitations
are documented in DOMAIN. Migration chat/0002_message_attachment adds only attachment fields
and content/metadata constraints. Pillow is the only added dependency.
No video, multiple attachments, thumbnails, OCR/AV service, edit/delete, reactions
or frontend is implemented. Later phases below add announcements and General Group.


## Internal Chat Phase 3B — Voice Messages

REST multipart supports one Ogg/Opus voice attachment (`audio/ogg`, .ogg/.oga, mono/stereo
mapping family 0), optionally with text. Limit: 25 MiB and 600 seconds. Mutagen 1.47 plus
bounded container/packet validation derives integer duration (fractional seconds rounded up);
client duration/kind are never trusted. WebM/MP3/MP4 are deliberately unsupported in this phase.
Migration chat/0003_voice_duration adds nullable duration and voice/non-voice constraints;
validated MIME supplies API classification. Existing image/file responses remain compatible.
Private storage and current participant-only streaming endpoint are reused; voice is inline,
with no public storage URLs. Sequential playback is supported without custom Range seeking.
Shared send service, one generic Notification, after-commit realtime metadata, explicit read
state, Jalali timestamps and existing cleanup guarantees/limitations remain unchanged.
WebSocket sending remains text-only. No STT, transcription, AI, Voice-to-CRM, transcoding,
waveform, recording frontend, antivirus, video, multi-attachment or background media pipeline.

## Internal Chat Phase 4A — Announcement Channel Foundation

One logical official channel per Workspace is now available through GET/POST
`/api/v1/chat/announcements/`. All active customer roles may read when Chat is Team-capable;
current Workspace Chat authorities publish by default. Only they manage
GET/POST `/api/v1/chat/announcement-publishers/` and DELETE
`/api/v1/chat/announcement-publishers/<uuid>/`. Delegation is idempotent and limited to active
same-Workspace Range Managers/Secretaries. Current role/activity/membership is rechecked;
retained invalid delegations confer no access. Admin/Consultant and owner/staff flags grant
no publishing bypass. Multiple Agency Managers are supported; private Chat remains private.

Announcement is append-only text (trimmed, 1..4,000 characters) with protected author and
Workspace. Publisher permissions have database Workspace/user uniqueness. Both lists use
50-row database pagination, newest time then UUID, joined safe identities and Jalali display.
Generic `announcement` Notifications publish atomically for eligible Workspace members except
author, in 100-recipient keyset batches using existing publication/deduplication. Failures roll
back the entire publish. No announcement body/contact data enters Notification summaries.

Migrations: chat/0004_announcements and notifications/0002_announcements. No new dependency.
Announcement realtime is added separately in Phase 4A.1 below.
General Group is implemented separately below. No announcement replies/discussion, threads, reactions, media,
targeting, receipts, edit/delete, pinning, scheduling or frontend is added.

## Internal Chat Phase 4A.1 — Announcement Realtime Delivery

POST `/api/v1/chat/announcements/realtime-ticket/` issues a no-store 90-second signed ticket
for user/Workspace/announcement purpose, with a distinct signing salt from private Chat.
`/ws/chat/announcements/?ticket=...` is read-only, available to all current active customer
roles in an active Workspace; no publisher permission is required. The existing Chat origin
allowlist applies. Both connect and each delivery recheck current authoritative membership,
activity and role. Announcement ID lookup is Workspace-scoped before REST-safe serialization.

The sole publish service schedules ID-only Workspace fanout after outermost commit, following
successful atomic Notifications. Rollback emits nothing. Publisher sockets also receive events.
The event reuses announcement_data with Jalali time and safe professional identity. Redis or
callback failure is logged without invalidating durable publication. REST history/Notification
Center remain recovery sources. Text commands are rejected safely; binary input closes.
No announcement socket writes, read-state mutation, replay/outbox/backfill, receipts or media
or frontend. No migrations/dependencies or private Conversation consumer changes.


### Chat Team-only capability policy (Phase F1)

Chat availability uses the central `resolve_workspace_capability(workspace, "chat")`
policy. Team is product-eligible without requiring manager presence. Personal and NULL
mode deny every Chat surface: private history, sends, read actions, attachments/voice,
announcement history/publishing/delegation, General Group settings/history/send, and
all Chat realtime tickets, socket connections and deliveries. Actor/Workspace activity
and existing participant checks still apply. Historical records and Notifications remain
stored; access can resume when the Workspace is Team.

C1 authority remains separate from capability eligibility. The Chat
policy now consumes `organizations.authority.resolve_workspace_authority` inside the
existing Workspace-first service boundary. A valid single-team Workspace resolves only
its Range.manager, even with Agency Managers present. Valid multi-team resolves exactly
one active local Agency Manager; every active Range must have a valid manager. Personal,
NULL and invalid Team topology provide no Workspace Chat Authority. No purchaser, owner,
staff or superuser fallback exists. Explicit eligible publisher delegation still permits
publishing only, including retained delegation while canonical authority is unavailable;
it never grants delegation administration or General Group settings access.

Ordinary Chat may be available in Team without canonical management authority.
Retained delegation permits publishing only while Chat capability is allowed.
Every current-state recheck remains; no ticket/protocol change or participant privacy
bypass is introduced. Chat is the first capability consumer; no other feature consumer
is migrated in F1. No schema change is required.

Delegation remains limited to active same-Workspace Range Managers/Secretaries and is not
needed for current authorities. Existing delegation rows are preserved until explicit
revocation. Authority never grants access to another user's private conversation.
`customer_type`, workspace ownership, staff and superuser flags grant no Chat authority.
No schema, dependency, ticket/protocol or notification/read lifecycle change is introduced.
Availability remains Chat-only compatibility; authority now uses C1. General Group is
implemented below; other domain authority migration and central capabilities remain deferred.


### Internal Chat Phase 4B — General Group Foundation

One logical optional General Group per Workspace uses two Chat models, separate from
private Conversation/Message: GeneralGroupSettings (UUID, unique protected Workspace,
is_enabled, created_at/updated_at) and GeneralGroupMessage (UUID, protected Workspace/sender,
text, created_at). No settings row means disabled; GET never creates a row. Authorized
PATCH lazily creates settings. Disable denies history/sending while retaining settings and
messages; re-enable restores history. Workspace-first locking serializes settings writes
and message sends; database uniqueness prevents duplicate settings.

GET/POST `/api/v1/chat/general-group/` lists/sends; GET/PATCH
`/api/v1/chat/general-group/settings/` reads/changes only is_enabled. PATCH requires a JSON
boolean. Unknown inputs are rejected. Sender and Workspace are server-derived. Messages
are append-only trimmed text of 1..4,000 characters. History is database-paginated (50),
oldest created_at then UUID, with joined safe professional sender identity and centralized
Jalali created_at_display. A sender moved to another Workspace is represented as null;
the message stays in its original Workspace. No phone or raw Gregorian timestamps appear.

The unchanged centralized Chat policy applies before all access. All current active customer
roles may read settings, and read/send when enabled, regardless of Range. Only current
Workspace Chat Authority changes settings through C1 resolution: the single operational
Range Manager, or the unique Agency Manager in valid multi-team topology. Owner/staff/superuser/customer_type confer no bypass. Authority transitions are
immediate without changing enabled state. Losing the final active manager denies all access but retains
state/history; restoring a manager restores access if still enabled. These are
compatibility-state transitions, not workspace_mode changes. Private Chat and
Announcements remain independent and unchanged.

Migration chat/0005_general_group adds only these two models, Workspace uniqueness,
nonempty message constraint and Workspace/created_at/UUID history index. No dependency.
No group Notifications, unread/read markers, receipts, membership rows or GET mutations.
Phase 4B.1 below adds realtime/tickets/Channels fanout. Media, replies, reactions,
edit/delete, targeting, custom groups, moderation and frontend remain unavailable.
General Group phases changed no organization schema; B1 later added workspace_mode
without changing this compatibility policy.


### Internal Chat Phase 4B.1 — General Group Realtime Delivery

POST an empty object to `/api/v1/chat/general-group/realtime-ticket/` for a no-store
90-second signed ticket containing only user, Workspace and purpose=general_group.
Salt `homban.chat.general-group.websocket.v1` is distinct from private and announcement
salts; tickets cannot be exchanged between these surfaces. No raw JWT travels in the URL.
`/ws/chat/general-group/?ticket=...` uses the existing Chat origin allowlist (empty denies)
and deterministic `chat.general-group.<workspace_uuid_hex>` group. Keep ticket query strings
out of access logs, as for other Chat sockets.

Current active customer membership, active Workspace, Team Chat availability and enabled
General Group are checked at ticket issuance, connect, every send and every delivery.
Disabling the group, losing the final manager, deactivation or moving Workspace revokes
access at the next check (4403); retained history/settings are unchanged. Re-enable or
Team restoration allows a fresh ticket/reconnection, not revival of a closed socket.
No owner/staff/superuser/customer_type bypass is introduced.

The only socket command is `{"type":"chat.general_group.send","text":"..."}` with no
extra fields. The async DB bridge delegates to the same authoritative General Group send
service as REST. `chat.general_group.send.ack` contains only message_id besides event type,
and confirms durable creation, not delivery/read. Expected invalid input returns safe Persian
errors while keeping the connection open; binary input closes with 1008. Settings remain
REST-only. Message validation and persistence remain in the existing domain service.

One robust after-outermost-commit callback emits only event type, Workspace ID and message
ID internally. Rollback emits nothing. Each socket reauthorizes and reloads the message in
its ticket Workspace before using the exact REST general_group_message_data representation:
`chat.general_group.message` with message id/text/safe sender (or null after a move)/Jalali
display time. Sender sockets may receive the same event; foreign Workspaces cannot.
Redis failure does not invalidate durable sends or ACKs; safe failure logging and REST
history provide best-effort recovery. There is no replay/outbox/backfill.

No Notifications, read/unread state, receipts, membership, media, settings commands, schema
or dependency changes. Private/announcement protocols and centralized Chat authority remain
unchanged; mode-based capabilities and repository-wide authority enforcement remain deferred.

### Phase C3 — Location Workspace Authority
Workspace-wide City/Region create, update and activation changes, and region_mode
configuration now use the C1 resolver. A valid single active Range's manager is
authority; valid multi-team topology requires exactly one active Agency Manager.
Personal, NULL and invalid Team topology have no Location administration authority.
Owner/customer_type/staff/superuser flags grant none. Existing authentication,
Workspace isolation and Workspace-first write locking remain required.
Ordinary active geography reads remain available to customer members; only resolved
authority can inspect inactive taxonomy. Personal setup/admin UX remains an explicit
later product decision. Geography semantics, Range.regions, capability gating and
structural topology enforcement are unchanged; no schema migration is added.

### Phase C4 — User and Range authority consumption
Workspace-global user lists/detail, supported user creation/profile/activation and
consultant assignment, Range structure/Region constraints and global membership
moves now use C1 resolution. Single-team authority is its assigned Range Manager;
valid multi-team authority is the unique Agency Manager. Personal, NULL and invalid
topology grant no global authority. No owner/customer_type/staff/superuser shortcut
remains. Owner is still a protected lifecycle target, not an administrator.
Non-authority Range Managers retain self/local consultant visibility and existing
exactly-one-active-Range consultant creation/update/add/remove rules. Invalid global Team topology does not erase valid local scope; F5 denies NULL
product mode through the central management capability checks. Personal legacy managers receive
no organizational administration surface. Consultants retain membership-scoped
Range reads; owner flags confer no global Range/roster visibility.
Self, current authority, purchaser targets and Agency Managers remain protected
from ordinary user lifecycle edits. Agency Manager protection is deliberately
retained pending explicit lifecycle design, even when not current authority.
D2d-2 now constrains topology-changing structural edits to valid transitions;
active manager removal and implicit single-to-multi expansion are rejected.
An authorized transition returns its saved result even after authority handoff;
subsequent requests resolve current authority. Ordinary global APIs cannot
bootstrap or repair invalid legacy topology. No automatic succession is added.
No capability layer, schema migration or Personal setup workflow is introduced.
Other domains and canonical geography remain unchanged.

### Phase D2a — Read-only target topology validation
`apps.organizations.topology.validate_workspace_topology` returns an immutable
status/mode/topology/errors result with stable diagnostic codes. Personal permits
no active Ranges; NULL mode remains unresolved. Team requires valid active
same-Workspace Range Managers, at most one active Range per manager, and exactly
one active Agency Manager only for multi-team topology. Inactive assignments are
excluded. C1 authority resolution remains unchanged, including its existing
interpretation of repeated managers. D2b/D2c subsequently added internal mutation
consumers; D2d-2 now integrates ordinary structural writes. Provisioning and legacy
repair remain deferred.

### Phase D2b — Internal topology transaction foundation
`organizations.topology_services.topology_transaction` locks Workspace first,
then declared same-Workspace Users and Ranges in primary-key order. Trusted callers
must authorize separately; this internal boundary grants no customer permissions.
Final persisted state must pass D2a validation before transaction exit, otherwise
all enclosed writes and on-commit callbacks roll back. Nested use awaits the outer
transaction for durability. `bootstrap_team_first_range` creates only the first
active Range for an existing active Team and existing eligible Range Manager;
existing active Ranges are rejected. C1 and D2a remain unchanged. D2c added
transitions/replacement and D2d-2 adds customer mutation enforcement; automatic
repair and complete onboarding remain deferred. No schema migration is added.

### Phase D2c — Explicit internal atomic topology transitions
`organizations.topology_transitions` adds single-to-multi and multi-to-single
transitions, active Range Manager replacement, and multi-team Agency Manager
replacement. Each requires a valid active Team starting state and uses D2b's
Workspace-first boundary with deterministically locked current Users/Ranges,
canonical D2a final validation and C1 authority verification. C1/D2a are unchanged.
Single-to-multi uses existing active Agency/Range Managers; multi-to-single retains
inactive Range history and the former Agency account, handing authority to the
kept Range Manager. Range replacement leaves the outgoing user active. Agency
replacement activates an explicitly selected existing inactive Agency Manager and
deactivates the outgoing one atomically, preserving roles and owner flags.
Outgoing owner Agency replacement is rejected (`outgoing_agency_manager_is_owner`)
pending explicit owner lifecycle design; incoming legacy owner status is allowed.
D2c itself adds no ordinary API enforcement; D2d-2 supplies the customer integration.
Complete onboarding, generic repair and automatic role conversion/user creation
remain absent. No schema migration is introduced.

### Phase D2c.1 — Multi-team expansion and prepared Range activation
Internal `add_active_range_to_multi_team` adds one eligible managed active Range
to valid multi-team topology while preserving its Agency authority.
`activate_prepared_range` activates an existing inactive Range without changing
its manager, memberships or Regions. Single-to-multi activation requires explicit
existing active Agency designation; multi-team activation preserves current Agency
authority and rejects a conflicting designation. Both use D2b locking and final
D2a validation with C1 verification. Manager discovery includes the requested
inactive Range before User/Range locks. Zero-to-one prepared restoration remains
deferred to repair design. D2d-2 subsequently wires ordinary multi-team expansion
and activation. No onboarding, automatic role conversion/user creation or schema
migration is introduced.

### Phase D2d-2 — Customer User/Range topology enforcement
Topology-changing Range writes now use D2b/D2c/D2c.1 with canonical D2a validation
and C1 authority. Workspace is locked first; the current actor is reloaded and
authorized under that lock, before D2b locks relevant Users by PK then Ranges by
PK. No early actor User lock is added: cooperating management writes serialize on
the same Workspace, and D2b includes current authority among its ordered Users.

Ordinary active Range creation and prepared activation require valid multi-team
topology and preserve Agency authority. Zero-to-one bootstrap and implicit
single-to-multi expansion are rejected. Active manager replacement delegates to
D2c; unchanged manager is a no-op, and clearing an active manager is rejected.
Last active Range deactivation is rejected; two-to-one delegates to D2c and hands
authority to the remaining manager; N>=3 deactivation validates the final state
and retains Agency authority. Inactive history, memberships and Regions remain.
Each request permits at most one topology-changing intent. Neutral name,
activity_scope and Region changes may accompany it atomically; any failure rolls
back the transition and its on-commit callbacks.

Explicit Workspace-Authority-only workflows:

- `POST /api/v1/ranges/expand/`: `agency_manager_id`, `new_range_manager_id`,
  `new_range_name`, optional `activity_scope` and `regions`; returns the created
  Range (201) after an atomic single-to-multi handoff.
- `POST /api/v1/ranges/replace-agency-manager/`: `incoming_agency_manager_id`;
  activates an existing inactive Agency Manager and deactivates the outgoing
  authority atomically (204). Outgoing owner Agency replacement remains blocked;
  owner flags and roles are never transferred or changed.

User activity changes are rejected for any target managing an active Range,
including reactivation of an invalid legacy assignment. Ordinary Agency lifecycle
PATCH remains protected. User creation cannot fill an active managerless Range;
unassigned manager candidates and existing supported non-manager roles remain
creatable. Profile changes, consultant membership, local Range Manager scope and
inactive Range preparation retain their existing policies without blanket global
D2a validation. Invalid Team topology does not erase valid local scope; F5 denies NULL product mode.
Owner/customer_type/staff/superuser confer no authority. Foreign/missing resources
remain non-disclosing and internal topology codes map to Persian API validation.

C1/D2a semantics and D2b/D2c/D2c.1 primitives are unchanged. Explicit prepared
single-to-multi activation remains internal; its customer contract is deferred.
Legacy repair, complete onboarding and owner Agency lifecycle remain deferred.
No generic repair, automatic successor/role conversion, capability gating or schema
migration is introduced.

### Phase D2e.1 — Read-only legacy inventory and reviewed plans
`topology_inventory.inventory_workspace(id)` and `inventory_workspaces(ids=None)`
combine canonical D2a validity and C1 authority with deterministic, contact-free
context, historical warnings and a SHA-256 state token. Query count is bounded per
Workspace (not per Range); all-Workspace inventory streams IDs and reuses canonical
resolvers. `manage.py topology_inventory` defaults to all Workspaces; repeated
`--workspace UUID`, `--json` and `--invalid-only` are supported. Invalid/unresolved
rows are inventory data, not a command failure. Owner Agency warnings identify a
potential lifecycle blocker, not a D2a validity failure.

`topology_repair_plan.parse_repair_plan` accepts strict version-1 JSON-shaped data:
workspace_id, expected_state_token (from inventory), expected_workspace_mode,
expected_d2a_status, expected_d2a_errors (sorted unique list), operations, reviewer
and reason. Reviewer/reason are required; operations have explicit allowlisted IDs
and values. Bootstrap specifies manager_id/range_name/activity_scope; active manager
assignment/replacement specifies range_id/manager_id; deactivation specifies range_id;
Agency activity specifies user_id; inactive-link repair specifies range_id and an
explicit manager_id (or null to clear); classification explicitly specifies mode.

`validate_repair_plan` performs read-only preflight: stale-state comparison, local
reference/eligibility checks and outgoing owner Agency deactivation blocking.
The token includes mode/activity, all Range manager assignments/eligibility and local
user role/activity/owner state; missing/foreign candidates share one internal error.
Foreign legacy FK replacement/clearing targets only the local Range. Inactive null,
inactive or repeated managers are tolerated; foreign/wrong-role history is warned.

A valid dry-run means the starting state and plan references pass preflight, NOT
that the proposed final topology was simulated or certified. Results explicitly
warn `final_topology_not_simulated`. No locks/snapshot guarantee are provided: D2e.2
must recheck under Workspace lock and validate final D2a state before commit.
NULL classification remains explicit/manual with no purchaser/role/count inference.
No repair application, customer API, admin action or schema migration exists in
D2e.1. D2e.2 application is described below; owner Agency lifecycle remains deferred.


### Phase D2e.2 — Trusted reviewed repair application
`topology_repair.apply_repair_plan` applies one strictly parsed, reviewed RepairPlan
inside its own outermost transaction; nested callers are rejected. Repair is an
internal operational boundary, never customer authorization through purchaser,
owner, staff or superuser flags. No customer API or admin action is provided.

Workspace is locked before inventory/preflight reads. The existing D2b boundary
then locks explicit local Users by PK followed by local Ranges by PK; foreign
legacy managers are never locked or modified. Stale tokens/expectations and plan
preconditions are rechecked before and after subordinate locks. Operations run in
canonical order: mode, active manager assignment/replacement, inactive-link cleanup,
Range deactivation, Agency deactivation/activation, then first-Range bootstrap.
File order cannot change execution semantics. Bootstrap shares D2b's already-locked
helper; its public contract is unchanged. Final persisted D2a validity and C1
consistency are mandatory; failure rolls back the entire repair.

Malformed foreign/wrong-role manager links may be explicitly retained on a
Range being deactivated. Only this repair case bypasses Range.full_clean through
a scoped update of is_active/updated_at, checking one affected row and refreshing.
Other Range writes use existing validation. History, memberships and Regions are
preserved. Agency activity uses normal User tracking; transactional Matching work
and callbacks roll back with repair. Callbacks publish after outer commit; a later
delivery failure cannot undo committed data. No events are globally suppressed.

`manage.py topology_repair --plan PATH --dry-run [--json]` performs read-only D2e.1
preflight (not final-state simulation). Application requires `--apply` instead of
`--dry-run` plus `--confirm-workspace UUID` matching the plan. Stale/blocked/failed
requests exit non-zero. Immutable results include reviewer/reason, ordered operations,
created Range ID, before/after tokens, completion time, final D2a/C1 state and warnings.
Archive the reviewed plan and JSON result externally; no DB audit model is added.
Unexpected execution errors report unknown commit state rather than falsely claiming
rollback; output/archive errors after success likewise require operational review.

Every successful repair deliberately advances Workspace.updated_at so replay of
the same plan is stale, including logical no-ops. NULL mode classification remains
explicit/manual. Owner Agency deactivation remains blocked with
owner_agency_lifecycle_unresolved. No role conversion, successor selection, owner
transfer, user creation, onboarding, prepared zero-to-one restoration, or schema
migration is introduced. Optional inactive-history cleanup is not required for D2a
validity. D2f concurrent-connection verification remains deferred.


### Phase D2f — Concurrency verification and Phase D software closure
Real independent MySQL connections now exercise overlapping Workspace-lock
attempts with event synchronization and bounded waits (no timing-only race tests).
Verified cases cover single-to-multi expansion, multi-team additions, manager and
Agency replacement, prepared activation, both orderings of public User deactivation
versus Range replacement, both orderings of repair versus customer structural writes,
and identical repair-plan replay for bootstrap and Agency activation. Permitted
sequential operations may both commit; conflicting transitions fail safely. Repair
replay has exactly one winner, and Matching publication belongs only to committed
work. Final D2a validity and C1 authority are checked. No deadlock or lock timeout
was observed; database errors fail the tests rather than count as acceptable losers.

The scoped writer audit confirms Workspace-first serialization for customer User
activity and Range structural services, D2b/D2c/D2c.1, and D2e.2/its command. D2b
locks local Users by PK before Ranges; repair uses explicit local IDs, excluding
foreign legacy managers. Existing neutral management paths retain their subordinate
ordering behind the same Workspace lock and never dispatch transitions after those
locks. Workspace creation is a trusted provisioning primitive, not a customer
repair/activation endpoint. Direct ORM/manual SQL bypasses are unsupported for
runtime topology mutation; relevant admin modules register no topology writers.

Phase D software architecture is complete, subject to finalization of this
verification change: authority, validation, supported mutation enforcement, explicit
transitions, inventory, reviewed plans and atomic repair are implemented and tested.
This does not certify deployment data: production inventory/classification and
reviewed repair execution remain a separate operational rollout. Workspace-mode
NOT NULL and other DB tightening remain deferred until that rollout. Owner Agency
lifecycle remains safely blocked/deferred; no owner transfer is inferred. Full
onboarding/provisioning is deferred. No production behavior, model, migration, or
customer API changes are introduced by D2f. Phase E capability work is next and
has not started. Concurrency guarantees cover cooperating Workspace-locked writers,
not arbitrary SQL or a substitute for production monitoring.


### Phase E1 — Read-only capability policy foundation
`organizations.capabilities.resolve_workspace_capability(workspace, capability)`
returns a frozen result with allowed, capability, persisted workspace_mode,
capability_class and a stable reason. One read query checks product-mode eligibility
only, with no cache, writes, C1 authority resolution or D2a topology validation.
Core IDs are property_files, customers, own_matching, matching_profile, manual_tasks,
calendar, notifications and geography. Team-only IDs are chat, announcements,
general_group, collaboration, cross_consultant_matching and cross_consultant_pass.
Topology-dependent Team IDs are user_management, range_management,
workspace_administration, global_reporting, map_territory_assignment and
custom_admin_permissions.

Core is eligible in Personal/Team; the other classes require Team. NULL/missing
Workspace mode fails closed (workspace_mode_unresolved); unknown IDs return
unknown_capability with no class. Personal denial uses
capability_not_available_in_personal. Eligible topology-dependent Team results use
mode_eligible, not a claim of valid topology or actor authority; other eligibility
uses allowed. Purchaser metadata and owner/staff/superuser identity are ignored.
Authentication, Workspace activity/isolation, authority, topology and privacy remain
separate checks. E1 introduced the foundation without migrating consumers. F1 now
migrated Chat; F2 now migrates Collaboration. F3 migrates cross-consultant Matching; Daily Tasks is Core and composes capability-filtered source projections (F4).
Phase E capability foundation is complete; consumer migrations belong to Phase F. No model or migration changes are introduced.


### Phase F2 — Collaboration capability integration

The shared Collaboration service actor boundary requires the central `collaboration`
capability under its existing Workspace-first lock. Team is eligible; Personal and NULL
are denied for live/saved request creation, detail and status operations. History remains
stored and becomes accessible again only when capability and existing participant rules
allow it. Owner/staff/superuser and purchaser metadata confer no entitlement.
Participant scope, tenant privacy, status transitions, duplicate suppression and existing
notification/Matching side effects are unchanged for eligible Team operations. C1 authority
is unchanged. Chat + Collaboration + cross-consultant Matching are migrated; Daily Tasks is Core and composes capability-filtered source projections (F4).
No model, migration or new API is introduced.


### Phase F3 — Cross-consultant Matching capability

Matching uses `cross_consultant_matching` only for different-owner File/Customer pairs.
Personal/NULL exclude cross-owner live and weak candidates; Team retains existing scope
and privacy checks. Own Matching, MatchingProfile and own recommendation lifecycle remain
Core in Personal + Team. Pure scoring/formulas and restricted serializers are unchanged.
Generation excludes unentitled new pairs and reconciles retained historical rows as not
current; viewer scopes deny cross-owner history immediately while entitlement is absent.
Allowed live cross-owner results alone can carry collaboration references; F2 redemption
rules are unchanged. Chat + Collaboration + cross-consultant Matching are migrated;
Daily Tasks is Core and consumes capability-filtered Matching and Collaboration
projections (F4). No model fields, schema, migrations or authority semantics change.


### Phase F4 — Daily Tasks source capability composition

Daily Tasks remains Core; no new Daily Tasks capability class or Team-only gate is added.
Its Workspace-locked aggregation composes the authoritative recommendation viewer scope,
Collaboration participant scope plus its central capability, and ManualTask owner scope.
The same scoped querysets supply pagination and card hydration. Personal and NULL retain
own Matching + ManualTask where existing rules allow, with no Collaboration/cross-consultant
Matching cards. Team retains the existing mixed feed. Detail/actions continue to delegate
to source services, so source capability restrictions cannot be bypassed through Daily Tasks.
Ordering, Jalali timestamps, privacy, score isolation, read-only feed behavior and query
bounds remain unchanged. No model/migration, source lifecycle or ManualTask behavior changes.


### Phase F5 — Management capability enforcement

Customer User list/detail/create/update/activity paths require `user_management`.
Range list/detail/roster/membership and structural create/update/activity/manager-change,
explicit expansion and Agency replacement paths require `range_management` through the
existing customer policy/service boundaries. Personal and NULL have no Team management
surfaces. Team product eligibility alone grants no authority: C1, local Range Manager
scope, protected targets, D topology validation and atomic lock ordering remain unchanged.
Neutral/local operations in invalid Team topology retain their existing scope. No
owner/customer_type/staff/superuser capability bypass exists.

No distinct customer Workspace-administration consumer exists in this scope beyond
User/Range surfaces; `workspace_administration` remains a defined capability without a
fabricated endpoint. Geography/Chat administrative consumers are outside F5. Trusted
internal provisioning, topology transitions and reviewed repair retain their existing
contracts without customer capability gates. No model/schema/migration change.


### Phase F6 � Notification source capability revalidation

Notification Center remains Core in Personal and Team; existing Core notification
access also remains available for unresolved mode. Publication and all recipient
list/count/detail/read operations revalidate source entitlement. Collaboration uses
`collaboration`; private Chat notifications use `chat`, and Announcement notifications
use `announcements`.
Matching uses `cross_consultant_matching` and its authoritative viewer scope to keep
own recommendations accessible while excluding cross-consultant sources in Personal/NULL.
Import/voice kinds remain Core service placeholders; there are no ManualTask or General
Group notification producers. Historical Team-only rows are retained, hidden and excluded
from read-all while entitlement is unavailable. Source links still enforce source services'
authorization/privacy; notification entitlement grants no source permission or score access.
Checks use bounded queries without hydrating private source data. No model/schema change,
new notification producer, or duplicated source authorization is introduced.


Phase E covers the completed Capability Foundation only. Phase F consumers are:
F1 Chat family, F2 Collaboration, F3 cross-consultant Matching, F4 Daily Tasks,
F5 User/Range Management, and F6 Notifications. Chat-family entitlement uses distinct
IDs: private Chat `chat`, Announcements `announcements`, General Group `general_group`.
These product checks remain separate from authentication, C1 authority and participant access.


### Phase F7 - Existing administration consumers

`workspace_administration`: migrated existing PATCH `/api/v1/location-settings/`
through `set_region_mode`, under its Workspace lock and existing C1 authority.
Personal/NULL are denied without purchaser/owner/staff/superuser bypass; Team
eligibility does not grant authority. Read-only settings and City/Region APIs
retain their policies; these are not map territory assignment.
`custom_admin_permissions`: reserved at F7 closure; CA1 now implements its delegation consumer below.
`global_reporting`: no current consumer; reserved for reporting.
`map_territory_assignment`: no current consumer; reserved for the Map feature.
Framework `/admin/` remains internal/operator administration. Internal provisioning,
repair and F5 User/Range paths are unchanged. This supersedes F5's no-distinct-admin-
consumer note: F7 identifies the existing location configuration mutation.
No endpoint, model or migration is added. F7 completes planned Phase F consumer
migration, subject to closure review. Phase G has not started.


### Custom Admin CA1 - Permission foundation

Custom Admin is customer delegation, separate from Django/operator admin and C1.
The closed catalog is `manage_users`, `manage_ranges`, `manage_workspace_settings`.
`custom_admin_permissions` is now consumed by CA1: Personal/NULL fail closed;
Team eligibility still requires canonical C1 authority for grant management.
GET `/api/v1/custom-admin/permissions/` exposes IDs and translated labels to eligible
Team users. GET/POST `/api/v1/custom-admin/grants/` and DELETE
`/api/v1/custom-admin/grants/<uuid>/` are authority-only. POST accepts only `user_id`
and `permission`; Workspace, grantor and creation timestamp are server-owned.
No PATCH or recursive delegation exists. Active local users of existing customer
roles are eligible; authority self-grants are rejected. Grant responses include only
user ID/username/name, permission/display, grant ID and creation time.
CustomAdminGrant stores current state, not audit history; revocation deletes the row.
A schema-only migration adds UUID/FKs/timestamp and unique Workspace/user/permission
and closed-permission constraints. Model validation checks same-Workspace FKs;
supported writes serialize Workspace -> local Users ordered by PK -> grant rows.
Raw ORM/SQL bypass is not a customer write interface.
The read helper reloads actor state, requires active user/Workspace and capability,
then resolves C1: canonical authority is allowed, otherwise an exact local grant is
required. Invalid authority state fails closed. Inactive/moved users and mode changes
suspend access without deleting grants; grants remain current state across authority
handoff. Grantor membership must still match the Workspace. No purchaser/owner/staff/
superuser flag grants customer authorization. Future mutation consumers must recheck
under their existing transaction boundary and still enforce their own capability,
organizational scope, ownership, action and sensitive-field policies.
CA1 does not integrate grants into User/Range/Location or other consumers. CA2+ owns
that integration. Existing topology, repair/provisioning and Django admin are unchanged.


### Custom Admin CA2: scoped consumer integration

- `manage_users` remains in the CA1 catalog and grant storage, with no new operational authorization effect. Existing F5 local Range Manager User Management works without grants and retains its existing scope. Future explicitly-scoped User Management expansion is deferred to CA3 or later.
- `manage_ranges` permits only name, activity_scope, and regions metadata PATCH within the delegate's existing exactly-one-active-managed-Range scope. The exact grant and independent `range_management` capability are required. Other roles gain no Range scope.
- Range creation, activation/deactivation, manager replacement, expansion, Agency replacement, and all structural/authority transitions remain canonical-authority-only. Delegated metadata requests containing structural fields are denied, including unchanged structural values. Existing local membership operations are unchanged.
- `manage_workspace_settings` delegates only `set_region_mode` (PATCH /api/v1/location-settings/), independently requiring `workspace_administration`. City/Region management and read behavior are unchanged.
- Consumers reuse the CA1 current-state permission helper; grants do not redefine C1 authority. Workspace-first writes recheck authorization; revoked grants, inactive actors/workspaces, changed tenancy, lost scope, and Personal/NULL mode fail closed. No owner/customer_type/staff/superuser bypass is added.
- Custom Admin grant administration remains canonical-authority-only; no recursive delegation. Feature capabilities, scope, topology and action restrictions remain independent. No schema/migration change. CA2 tests await external verification.


### Custom Admin CA3: backend read contract

Custom Admin backend implementation is complete through CA3, pending external verification; frontend/UI remains future work. No schema or migration change.

The closed catalog retains permission/display and adds id/label/status/operational. manage_users is reserved/non-operational but remains grantable and stored; future activation requires explicitly defined safe scope. manage_ranges and manage_workspace_settings are active; their CA2 scope and structural restrictions are unchanged. Metadata is code-defined, never client-controlled or stored in the database.

GET /api/v1/custom-admin/me/ returns is_authority, granted_permissions, and operational_permissions. Authority is canonical C1 only, with no synthetic grants. Granted permissions are current valid local stored grants, in catalog order; operational permissions are their catalog-active subset, NOT a guarantee of action authorization or local scope. A stored manage_users grant appears only in granted_permissions.

The read endpoint reloads actor/workspace state and requires custom_admin_permissions; Personal/NULL, inactivity, and unresolved authority fail closed. Revocation is immediately reflected. Foreign/malformed tenant grants and unknown permission IDs never apply. No owner/staff/superuser/customer_type bypass. No writes or cross-request permission cache.

Grant-list fields remain unchanged and safe: id, minimal user identity, permission, permission_display, created_at. Labels share the central catalog; clients can join catalog metadata by permission ID. Grant administration remains authority-only. No new administrative powers or feature consumers.


### Draft/Staging DS1 foundation

DS1 provides a separate apps/staging service/model domain for incomplete or uncertain source data. Canonical PropertyFile/Customer validation is unchanged; PropertyFile still requires a non-null Workspace Region. No canonical conversion, duplicate detection, crawler/import/API/voice integration, or review hierarchy exists in DS1. DS2 will add canonical validation/conversion/review flow.

StagedRecord stores UUID, Workspace, entity_type (property_file/customer), source_type (crawler/api/import/voice), raw_payload JSON, normalized_data object, structured validation_issues (field/code/message), status, nullable created_by, and timestamps. There is no Region FK or provider-specific schema. Source provenance remains in raw_payload; no extra metadata field is needed yet. No secrets/tokens should be supplied as source payload.

Staging is Core: Personal and Team eligible; NULL fails closed. Services require an active Workspace and staging capability without purchaser/owner/staff/superuser bypass. Trusted internal calls require explicit workspace_id and may use created_by=None; creator is attribution, not a global ownership policy. Actor-originated service calls derive Workspace/creator from current actor and restrict mutations to that creator. No customer API, directory, list/detail projection, or raw-payload exposure is added. Review/read authorization is deferred to DS2.

Writes use Workspace-first transactions and scoped record locks. Services preserve raw_payload after creation, allow draft edits, draft->ready/rejected and ready->draft/rejected; rejected is terminal. Edits return ready records to draft. Readiness checks valid vocabulary/object data and no issues only; it does NOT certify canonical validity. Model/service validation enforces creator tenancy; closed vocabularies also have DB constraints. Schema migration: staging.0001_initial. External verification pending.


### Draft/Staging DS2: review and canonical conversion (external verification pending)

DS2 adds GET /api/v1/staging/ and /api/v1/staging/<uuid>/, PATCH detail, and POST detail actions validate/, convert/, ready/, reject/. No customer creation endpoint is added. Lists are paginated newest-first and exclude raw_payload, normalized_data and issue text; authorized detail includes the source payload. PATCH accepts normalized_data/validation_issues only; source identity and raw payload remain immutable.

Current active actor, active Workspace and staging capability are required. Personal review covers the own Workspace, including system-created rows. Team creators review their own rows; canonical C1 authority reviews all local rows including created_by=NULL. No Range reviewer hierarchy or owner/staff/superuser/customer_type bypass. Guessed foreign/out-of-scope IDs return 404. Review rights do not grant canonical creation or assignee rights.

Validation preview is read-only for draft/ready and returns valid, entity_type, issues (canonical), and staging_issues separately. Ready remains foundation-ready, NOT canonical-valid. Normalized input uses the existing PropertyFileWriteSerializer or CustomerWriteSerializer fields; unknown inputs are rejected. Shared canonical field resolution, model validation, customer region-set validation and child validation are reused. No Region inference/creation occurs. Canonical assignment follows the conversion actor's normal application scope, not the ingestion creator. Managers still supply an eligible assigned_to.

Conversion requires ready and empty staging issues, then revalidates under Workspace -> current User -> staging-row locks. Existing canonical save services retain matching event/relationship behavior. Canonical creation and converted status/linkage/audit commit atomically; errors roll back all writes and transactional callbacks. A concurrent loser observes terminal converted state. Post-commit broker delivery is not part of database rollback. No duplicate matching/merging is performed.

Staging migration 0002 adds converted status, protected converted_property_file/converted_customer links, converted_by and converted_at. DB checks require exactly one entity-correct target plus audit fields when converted, and no conversion fields otherwise; model validation enforces target/actor tenancy. Rejected and converted rows remain readable but terminal/immutable, with protected canonical history. DS1 records need no data migration. Canonical models and non-null PropertyFile Region requirement are unchanged.

No source integrations, import parser, crawler, Voice-to-CRM, duplicate engine, Map, reviewer assignment or frontend are included. DS2 backend completion awaits external verification; DS3 has not started.


### Normalize/Duplicate ND1: advisory preview (external verification pending)

GET /api/v1/staging/<uuid>/duplicates/ computes ephemeral staging-to-canonical candidates for draft/ready only; terminal rejected/converted records return 400. DS2 current-actor review scope and staging capability apply unchanged. Candidate queries additionally reuse canonical PropertyFile/Customer visibility; review authority does not broaden canonical visibility. There is no cross-Workspace comparison, phone/raw payload/private-note response, or new reviewer hierarchy.

Comparison-only normalization v1 trims/collapses Unicode whitespace, maps Arabic yeh/kaf to Persian, and casefolds Latin text while retaining punctuation/joiners. Address matching is normalized exact equality, minimum eight characters, without geocoding/fuzzy similarity. Iranian mobile recognition supports national/98/+98/0098 forms and Persian/Arabic digits with common punctuation. Other/ambiguous numbers do not match; landlines are deferred. Decimal comparisons reject floats/non-finite values and preserve exact input values; booleans retain true/false/unknown. No source values are rewritten.

Property high confidence requires matching normalized contact phone, Region, transaction type, and either exact address or near area plus equal bedrooms. Medium requires phone with partial identity, or Region+exact address+near area+bedrooms; transaction type must agree. Region/area/bedrooms/prices alone never qualify. Area tolerance is max(1 square metre, 2% of staged area); financial 5% tolerance provides supporting evidence only. Phone fields may match across owner/visit contact fields.

Customer high confidence requires exact normalized mobile. Medium requires exact normalized name (at least three characters), same type, near min/max area and finances, plus overlapping preferred Regions or both all_regions; at least one recognized mobile must be absent. Two conflicting recognized mobiles never qualify via preferences. Archived/inactive canonical records remain eligible historical comparison targets within existing visibility.

Queries use finite raw phone forms (at most 57), or selective Region/area/bedroom and name/type/area/financial predicates before Python normalization. At most 200 canonical candidates are compared, ordered by stable PK, with one extra row to detect truncation; at most 50 results are returned. Customer preferences load in one bounded relationship query, never per row. No normalized columns/indexes are added; unusual stored whitespace/punctuation can be missed. Limits and finite prefilters make this advisory, non-exhaustive analysis, not proof of uniqueness.

Results contain entity_type, normalization_version, candidate_count (returned count), candidates (id/code/confidence/evidence/boolean comparisons), limits and truncated. Ordering is high then medium, strongest evidence, then stable ID. A truncation flag does not claim all stronger matches were found beyond the prefilter cap. Sensitive values are omitted even when a reviewer could otherwise see them.

No models/migrations or duplicate persistence. No canonical/staging writes, merges, deletions, auto-updates, or conversion hooks: DS2 conversion remains unblocked and always creates a new canonical target. No staged-to-staged analysis, AI, source integration, frontend or duplicate-resolution workflow. ND1 completion awaits external verification; ND2 remains separate.


### Normalize/Duplicate ND2: explicit reviewer decisions (external verification pending)

ND2 adds duplicate_resolution=unresolved/create_new/use_existing to StagedRecord. Unresolved has no target or audit metadata; create_new has reviewer/time and no target; use_existing has exactly one entity-correct target and reviewer/time. Protected resolved_property_file/resolved_customer and duplicate_resolved_by FKs retain current decision audit. DB consistency checks and model/service tenant validation apply. Migration staging.0003_duplicate_resolution is schema-only; historical DS2 converted rows retain their outcome with unresolved default rather than inventing reviewer intent.

POST /api/v1/staging/<uuid>/duplicate-resolution/create-new/ records intent only. POST .../duplicate-resolution/use-existing/ accepts only target_id. DELETE .../duplicate-resolution/ explicitly clears the decision. All use DS2 staging review scope, active actor/Workspace and staging eligibility. Decisions may change only in draft/ready. Repeating the same decision/target by the same actor preserves the timestamp; a different actor or changed decision records latest intent. Terminal rejected/converted state cannot reset audit. Normal PATCH still accepts only normalized_data/validation_issues and retains the existing decision.

Readiness and resolution are separate: neither automatically sets the other. ND2 supersedes unconditional DS2 conversion: unresolved ready rows are blocked; create_new uses the unchanged canonical validation/create path; use_existing revalidates and locks the visible same-Workspace canonical target and finalizes converted_* linkage WITHOUT canonical creation, updates, merge, enrichment or matching hooks. No new-record canonical validation is required for linking an existing target. Staging readiness checks still apply.

Workspace -> current User -> staging row -> selected canonical target serialization prevents resolution/clear racing past a successful conversion. Final outcome, audit and status commit atomically; rollback retains the previous decision. Existing DS2 exactly-once creation remains. PROTECT prevents selected target/resolver deletion while referenced.

Resolution requires BOTH staging review scope and independent canonical target visibility/tenant integrity. Foreign, hidden, wrong-entity or unavailable targets return 404. No owner/staff/superuser/customer_type bypass or Range review hierarchy. Target need not appear in the bounded ND1 candidate results, and confidence never auto-resolves.

Resolution responses contain state, minimal target (entity_type/id/code), resolved_at and minimal resolved_by only; no phones, notes or raw payload. Target summaries are omitted when current canonical visibility is lost. Detail and duplicate preview include current decision metadata. Validation preview reports duplicate_resolution.state and ready_for_conversion without writes; use_existing previews linkage rather than new-record fields. Canonical validity alone does not mean an unresolved/draft record can convert.

No duplicate history table, field merge, canonical deletion, automatic candidate selection, source ingestion, Map or frontend. ND2 backend completion awaits external verification; ND3 has not started.


### IM1 import foundation (finalized)

CSV/XLSX imports use the existing Core `staging` capability and canonical
PropertyFile/Customer creation-role policies. No new capability or administrative
bypass is introduced. Active actors and Workspaces are revalidated; NULL mode is
denied. Personal access is Workspace-scoped; Team access is creator-only or
canonical Workspace Authority. No Range hierarchy grants review access.

The API is `/api/v1/imports/` (multipart POST, safe GET list), `/<uuid>/` (metadata),
`/<uuid>/rows/` (50-row pages), `/<uuid>/mapping/` and `/<uuid>/commit/` (POST).
Upload does not create Staging records. Explicit column-ID mapping, confirmation,
and the current preview revision are required before commit. Duplicate destination
fields and protected/unknown fields are rejected. Geography uses explicit active
Workspace City/Region UUIDs, never inferred names. Assignment, tenant, status,
provenance and canonical/duplicate linkage cannot be mapped. Canonical assignment
remains a later DS2 review responsibility.

ImportBatch progresses uploaded -> previewed -> committed. Mapping may be revised
before commit, advancing its revision; committed batches are immutable. ImportRow
retains source row number, sanitized source evidence, mapped data, separate import
and canonical-input issues, disposition, and a unique StagedRecord link. Formula,
ambiguous spreadsheet date, ragged and empty rows are explicitly skipped. Other
parseable rows, including incomplete canonical inputs, become draft StagedRecords
with structured issues. An all-skipped batch cannot commit. Preview checks are
bounded preparation, not full canonical validation or certification of readiness.

Commit locks Workspace, actor, batch and rows, and atomically creates import-source
draft/unresolved StagedRecords through the bounded staging creation service. Replay
of the same confirmed revision returns the committed batch; overlapping confirms
serialize without duplicate StagedRecords. Failure rolls back rows, counters and
staging writes. The server-side confirmer is the staging creator; batch creator and
preview/commit actors remain recorded. Immutable staging raw evidence includes batch
ID, row number, selected sheet, columns and sanitized source values. There is no
canonical linkage on ImportRow. DS2 review, ND1 advisory analysis, ND2 explicit
duplicate decision and explicit conversion remain required and unchanged.

CSV accepts comma-delimited UTF-8/BOM. XLSX uses a bounded passive OOXML reader
built from Python ZIP/XML primitives, with no new dependency or formula evaluation.
Only ordinary worksheet/string/style/theme metadata parts are accepted; macros,
external relationships, embeddings, DTD/entities, unknown package parts and malformed
archives are rejected. Formula cached values are ignored. Multi-sheet workbooks
require explicit selection (reupload with the returned sheet name); a single sheet
is selected automatically. Numeric XML text avoids float conversion; Persian/Arabic
digits are normalized only for typed parsing, preserving zero/false versus empty.
Dates are not mapped or guessed. Rich/unsupported workbook features are deferred.

Limits: 5 MiB upload, 10 sheets, 1000 data rows, 80 columns, 5000 characters/cell,
2 million extracted characters (including shared-string budget), 1000 issues,
200 ZIP entries, 20 MiB expanded content, compression ratio 200, 100000 XML nodes,
32 XML levels, and 2000 geographic references. Oversized inputs must be split.
Parsing is outside database transactions; original uploads are not retained. Batch
lists omit headers, row values and contact details; authorized row previews may
contain mapped contacts. Sanitized evidence is persisted for review/provenance;
automatic retention cleanup is deferred. Errors contain safe codes/messages, not
cell values or internal exceptions. No raw file content is logged.

IM1 adds ImportBatch/ImportRow and `imports.0001_initial` only; canonical schema
and validation remain unchanged. No frontend, remote URL, crawler, voice, Google
Sheets, source synchronization, automatic duplicate decision, merge, overwrite,
notification workflow or bulk canonical conversion is included. IM1 is finalized; IM2 enhancements are documented separately below.


### IM2 engineering state

IM1 is finalized (verified baseline: 2539 tests). IM2 adds advisory alias/conflict
metadata, conservative Iranian value parsing, actionable Persian issues, CSV
PropertyFile/Customer templates and an authorized field guide. Implementation is
pending external verification; do not mark IM2 complete until that verification.
Existing IM1 limits, staging drafts, explicit duplicate resolution/conversion and
atomic idempotent commit remain. No migrations/dependencies added. XLSX templates,
unit conversion, geography inference, source integrations, frontend and IM3 remain
deferred. External verification should include all imports and staging tests,
including the existing real MySQL overlapping-confirm test.

### Matching manual-decision precedence (BA2-D-FIX-01)

Explicit REJECTED/DONE decisions record `manual_decision_event`, the latest
Workspace RecommendationWork ID observed under the Workspace lock (zero if none).
This is separate from `last_generation_event`: pending work still evaluates current
sources and advances its normal cursor. Only relevant material events after the
manual boundary can reactivate a recorded decision, subject to current eligibility.
Pre-decision events cannot undo a later decision, including when ordinary recovery
overtakes delayed material work. Retries and worker execution time do not change
this serialized business ordering. Ordinary refresh alone does not reactivate.
Source restoration uses the same ordering; a stale invalid-source projection cannot
bypass the boundary. Opening/SEEN preserves viewing behavior without recording a
REJECTED/DONE boundary. DONE still requires ownership of both sources.

The additive nullable field leaves historical rows at NULL: their unrecorded decision
order cannot be reconstructed, so legacy reactivation semantics remain until the next
explicit REJECTED/DONE decision. No historical ordering is inferred or backfilled.
Completed work markers remain retained under the existing retention contract.
Apply the schema migration before deploying code/workers; verification is pending.

### Validated repair mode changes and Matching (BA2-D-FIX-02)

A successful reviewed topology repair that changes persisted product mode records
one additional ordinary, non-material Workspace reconciliation event inside the
repair transaction, after final D2a/C1 validation. Unchanged mode adds no such event;
other legitimate repair events remain intact. Publication occurs only after commit.
Current capability scopes apply immediately; stored Matching projections converge
asynchronously through existing bounded generation. Mode change alone does not reset
manual REJECTED/DONE decisions; the manual-decision event ordering still applies.
Broker failure leaves durable pending work for existing recovery tooling.
This guarantee excludes direct raw SQL/ORM maintenance and is not a commercial
upgrade/downgrade workflow. Historical Workspaces may need separately approved
operational reconciliation. No schema change is required. External verification pending.

### R02 grant-revocation concurrency proof (pending verification)

Focused independent-connection MySQL overlap tests have been authored for grant
revocation versus delegated Range metadata and location configuration, in both
Workspace-lock orders, plus duplicate grant operations, rollback, stale actors,
scope loss and foreign targets. Tests require READ COMMITTED and bounded event
synchronization; unexpected database failures are not authorization denials.
Owner execution is pending: R02 is not closed. The intended guarantee depends on
cooperating Workspace-first service writers; direct raw SQL/ORM maintenance is
outside it. No production authorization or schema change was made.
