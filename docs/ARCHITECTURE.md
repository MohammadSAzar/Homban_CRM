# Homban Architecture

## Current stack
- Python 3.10.11
- Django 5.2 LTS line
- Django REST Framework
- MySQL
- pytest
- pytest-django
- Git
- PyCharm for local development

## Architectural style
API-first backend.

Frontend will be developed separately and consume REST APIs.

Avoid building a large server-rendered template architecture.

## Repository layout
Current intended shape:

```text
HombanCRM/
├── AGENTS.md
├── apps/
│   ├── accounts/
│   ├── organizations/
│   ├── locations/
│   ├── ranges/
│   ├── properties/
│   ├── customers/
│   ├── matching/
│   ├── tasks/
│   ├── chat/
│   └── notifications/
├── common/
├── config/
│   └── settings/
├── docs/
├── requirements/
├── manage.py
└── pytest.ini
```

Future apps may include:
- deals
- imports/integrations
- audit/logging

Do not create apps only because they are listed here. Create them when the domain boundary is ready.

`properties` contains the PropertyFile domain models and atomic aggregate-creation
service and operational REST endpoints. File-owned image references and valuable-reason
rows have no duplicated workspace field: their parent is the isolation boundary.
Business references use PROTECT to retain file history. See DOMAIN for fields,
validation limits, monetary units and the UUID-derived display code.

`customers` holds Customer, customer-specific valuable reasons and an explicit Region
preference through model. Model and M2M guards enforce cross-table integrity; internal
transactional services follow the existing Workspace lock order. Customer REST APIs
and Matching are implemented; their contracts are described in DOMAIN.

## Settings
Settings are split into:
- `base.py`
- `development.py`
- `production.py`

Secrets belong in environment variables.

## Workspace isolation
Homban uses one codebase with multiple customer workspaces.

Phase B1 adds explicit `Workspace.workspace_mode` (`personal` / `team`) while
preserving purchaser `customer_type` metadata. The expand migration allows NULL
only for unresolved classification, with no product-mode default or heuristic
backfill. New application creation uses the small organization-layer
`create_workspace` service and requires an explicit mode. No customer mode-edit
API is added. Existing runtime permissions remain unchanged; authority consumer migration,
capabilities, topology enforcement, and final non-null enforcement are deferred.
See [ADR 0004](decisions/0004-workspace-product-mode.md).

B2a exposes workspace_mode read-only in GET `/api/v1/auth/me/` as personal/team/null,
from the current Workspace row. No fallback or authorization behavior is attached.

Every workspace-owned business entity must be isolated by workspace.

The backend must never rely on frontend filtering for tenant isolation.

Typical query flow:
1. Determine authenticated user's workspace
2. Scope queryset to workspace
3. Apply role/organizational scope
4. Apply object-level restrictions
5. Apply field-level serialization restrictions

## Planned authority and capability layers
The C1 foundation now exists in `apps.organizations.authority`: read-only
`resolve_workspace_authority(workspace)` returns a frozen result with status
(`resolved`/`none`/`invalid`), authority_user, topology and an internal reason code.
It reloads Workspace mode and considers active same-Workspace Ranges only. Personal
returns none even with legacy teams; NULL fails closed. Team requires valid active
same-Workspace Range Managers for every operational Range. One Range resolves its
manager regardless of Agency Manager presence; multiple Ranges require exactly one
active same-Workspace Agency Manager. Zero active Ranges or malformed topology is invalid.
Repeated Range managers remain schema-permitted; no topology is repaired or enforced.
The resolver introduces no purchaser/owner/staff fallback, writes or caching.
This resolver is not endpoint authorization or a Workspace activation check. Consumers
must retain access checks and use their Workspace-locked transaction when needed.

Keep tenant isolation, purchaser metadata, product mode and operational authority separate.
Personal is one consultant with Core capabilities. Team-only and topology-dependent
features are classified in PRODUCT; the read-only E1 foundation is described below,
with consumer enforcement tracked separately in Phase F (F1-F6).
Target Team has one or more Ranges: single-team authority is the Range Manager;
multi-team authority is an Agency Manager above managed teams. Current schema permits
legacy states and does not enforce these invariants.

C2 migrates Chat announcement default publishing, delegation administration and General
Group settings to the C1 resolver. Personal/NULL/invalid Team have no Workspace Chat
Authority; valid single-team uses its Range Manager, valid multi-team its unique Agency
Manager. Explicit eligible delegation remains publishing-only. F1 Chat availability
uses the central `resolve_workspace_capability(workspace, "chat")` policy: Team is
eligible without manager presence; Personal/NULL deny all Chat HTTP, media and realtime
surfaces while retaining history. C1 authority, delegation, participant privacy and
actor/Workspace activity checks remain separate. Ticket/socket protocols are unchanged.
Chat is the first capability consumer; no other feature consumer is migrated in F1.
No model or migration change is required.
Other domains retain role/scope rules and some owner privileges. Target owner identity
never grants operational authority; future authority cannot override private object
boundaries documented in PERMISSIONS.

Migration remains incremental: B1 mode foundation and B2a read-only context are complete;
B2b aligns documentation. C1 adds the resolver; C2 migrates Chat and C3 Location authority consumers.
Next come remaining authority consumer migration,
topology invariants
(D), and capabilities (E), followed by focused feature refactors (F): Chat, Collaboration,
Matching scopes, Daily Tasks projection, User/Range management, Notification producers,
File/Customer scopes, then remaining admin-facing permissions.
Review data/backward compatibility before final architecture verification. Explicit legacy
classification and verified provisioning must precede final NOT NULL enforcement.
No big-bang permission rewrite or heuristic mode inference is part of this plan.

## Company control plane
Customer credential lookup is scoped by workspace. A reusable resolver in
`apps/accounts/workspace_context.py` uses an exact configured host-to-slug map,
with an explicit development-only `X-Workspace-Slug` fallback. Missing or conflicting
context fails closed. No body-supplied workspace ID selects the tenant.

The database enforces `(workspace, username)` uniqueness. UUID remains the Django
internal/JWT identity; authorization uses current database state. Workspace-less
staff use UUID-based internal authentication and never enter customer auth.
See [ADR 0003](decisions/0003-workspace-scoped-username.md) for configuration,
nullable-uniqueness semantics, admin compatibility, and future host-routing limits.

A future company-level control plane may manage:
- Customer provisioning
- Subscription/service status
- Support
- Operational observability
- Legal/privacy-aware analytics

Do not mix control-plane privileges with ordinary workspace roles.

Company support access to customer data must eventually be:
- Explicit
- Auditable
- Least-privilege
- Privacy/legal-aware

## Database
MySQL with `utf8mb4`.

Prefer:
- Explicit indexes for common filters
- Uniqueness constraints scoped to workspace when appropriate
- UUID primary keys where already established
- Foreign keys with business-appropriate deletion behavior

Be careful with `PROTECT`, `CASCADE`, and `SET_NULL`.
Deletion behavior is business logic.

## Services
Business logic that spans models should generally live in service modules rather than serializers/views/signals.

Good examples:
- Create consultant in range
- Register deal and transition statuses
- Calculate match score
- Approve imported external file

Signals should be used only for truly implicit side effects that remain safe and testable.

## Integrations
External systems must use dedicated clients/adapters.

Examples:
- Divar
- Amlak Plus
- Kashano
- Peyvand

Do not scatter raw HTTP calls across views/tasks.

Future scheduled ingestion likely uses Celery or a similar task runner, but implementation is deferred.

## Chat
Real-time chat likely requires ASGI and a real-time layer (for example Django Channels/WebSocket architecture), but exact technology is not finalized.

## Frontend
Not yet selected.

Mandatory frontend properties:
- Persian
- 100% RTL
- Mobile-first
- Fast and low-friction
- Full desktop functionality
- Minimal typing

Backend APIs must remain frontend-agnostic.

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


### IM2 implementation boundary

`imports.suggestions` owns alias version 1. NFC, Yeh/Kaf normalization, ZWNJ,
whitespace and simple separators are deterministic and tenant-independent. Each
alias resolves only to the current import allowlist. Batch detail adds
header_suggestions {version, suggestions}; entries expose column_id, proposed_field,
confidence (exact_alias/normalized_alias/ambiguous/none), reason and conflicting_columns.
Confidence compares the stored sanitized header, not original upload bytes. Multiple
columns proposing one destination become ambiguous with null proposed_field; generic
price/region/contact labels without entity-specific meaning never choose a winner.
Suggestions never examine cell values or persist mapping decisions.

`imports.values` provides conservative typed parsing; `imports.templates` produces
bounded in-memory CSV and serializer-derived field guidance without DB queries.
Template responses use static attachment filenames, text/csv UTF-8, nosniff and
private/no-store. Guide metadata is additive and not canonical-validation approval.
No model, migration, dependency, staging conversion or duplicate workflow changes.
