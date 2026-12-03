# Homban Domain Model

## Core aggregate: Workspace
A `Workspace` is the isolation boundary for one Homban customer installation.

Commercial purchasers may be an agency, a Range Manager or an individual consultant.
Purchaser identity does not determine operational topology or capability.

Purchaser type is commercial metadata, not runtime product mode. Phase B1 adds
`Workspace.workspace_mode`: `personal` / `team`, independent of `customer_type`.
The nullable expand state means classification is unresolved, not a third mode.
Existing rows are not inferred or backfilled. New application creation uses
`organizations.services.create_workspace` with an explicit mode. No permissions
or topology change in B1; later phases migrate those policies. B2a exposes the current
Workspace value read-only in GET `/api/v1/auth/me/` (personal/team/null), without gating
authentication or features. See
[ADR 0004](decisions/0004-workspace-product-mode.md).

## User roles
Customer usernames are unique within their Workspace. The same username may exist
in other workspaces; the globally unique identity is `User.id` (UUID).
Workspace-less internal users retain nullable membership and may share display
usernames, but cannot authenticate as customers. Their internal identity is UUID.

Current roles:
- `agency_manager` — مدیر املاک
- `range_manager` — مدیر رنج
- `consultant` — مشاور
- `secretary` — منشی
- `admin` — ادمین

The workspace purchaser/primary user is not a role.
The existing `is_workspace_owner` identifies that primary account only in the target.
C4 removes owner-based User/Range authority and broad reads; owner lifecycle protection remains.

## Organization — target and current schema
Target Personal is one consultant with no operational Range/team semantics. Target Team
requires at least one operational Range. Single-team authority is its Range Manager;
no Agency Manager is required. Multi-team has managed Ranges under one Workspace-level
Agency Manager. Central Workspace Authority and topology enforcement remain future work;
changing Range count does not change product mode.

The current schema permits zero or more Ranges, nullable managers and consultants without
membership. The following API descriptions record current implementation, including legacy
Agency Manager/owner rules, not the final Personal/Team policy.

A range:
- Belongs to one workspace
- Has an optional current range manager
- Has consultants
- May be limited to one or more regions
- May be limited by activity scope such as sale/rent
- Has no restriction if scopes are empty/default

Consultants can exist without a range.

### Organizational user management
The customer API supports user creation, scoped list/detail, profile updates, and
activation/deactivation. It does not hard-delete users or create ranges implicitly.
Role and username are immutable after creation through this API. Workspace,
ownership, Django staff/superuser flags, groups, and permissions cannot be supplied
or changed. Passwords are validated and hashed on creation; password resets are
outside this feature.

Workspace Authority may create range managers, consultants, secretaries, and workspace
admins. Consultants may be unassigned or receive an active same-workspace range
through `RangeMembership`. The existing optional new-manager assignment contract remains, but an active
managerless Range invalidates global authority; it cannot serve as a repair workflow.
An occupied range is rejected rather than silently replacing its manager.

Non-authority Range Managers may create consultants only. Exactly one active, same-workspace
managed range is required, and membership is assigned automatically. Any supplied
`range_id` is rejected, including their own range or null. No/multiple valid active
ranges fail with a Persian validation error. Inactive ranges are not candidates.

Through the User Management API, only Workspace Authority can update a consultant's
range assignment, including clearing membership with `range_id: null`. That API
does not update a range manager's managed-range assignment. The Range Management
API below provides explicit structural/membership operations. Secretary/admin users
do not receive consultant membership.

Deactivation only sets `User.is_active=False`. It preserves UUID, username, ownership,
range membership, managed ranges, and other users' state. Reactivation is explicit.
It does not cascade deactivation to a manager's consultants. Existing authentication
checks deny inactive users on login, access, and refresh. Deactivation does not
blacklist tokens: a still-unexpired token may work again after reactivation.

Agency managers (including self) and workspace owners are read-only targets in this
API. Non-authority Range Managers can view themselves but only manage in-scope consultants.
The current Workspace Authority and acting user are also protected lifecycle targets.
Sensitive agency-manager/owner lifecycle operations require a future explicit
administrative workflow, as confirmed by the product owner for this feature.

### Range Management API
Workspace Authority manages Range structure in their workspace: name, optional manager,
activity_scope (`all`, `sale`, `rent`), Region constraints, and active status.
Workspace ownership grants no broader structure or roster visibility. Range managers read Ranges assigned to
them; consultants read only their own Range. Non-authority secretary/admin/Agency Manager users have
no access. Inactive assigned Ranges remain readable in the same scope.

Managers are existing same-workspace users with role `range_manager`. Assignment,
replacement, and removal are explicit; neither users nor Regions are created
implicitly. Existing model behavior permits inactive managers to remain/be assigned
without activating their account. Assignment does not modify the user's profile,
role, ownership, or authentication state.

Manager multiplicity remains unresolved: Range.manager is a nullable ForeignKey,
so one user may manage multiple Ranges. This API preserves that schema and permits
such assignments, with no uniqueness migration. Range managers can read their
assigned Ranges, but membership writes retain User Management's requirement of
exactly one active same-workspace managed Range; ambiguous states fail safely.
Topology enforcement must reconcile this legacy cardinality explicitly; B2b changes no model invariant.

Workspace Authority adds/removes consultants and explicitly moves them between Ranges.
Range managers may add an unassigned same-workspace consultant to their one active
Range, or remove its consultants; they cannot take consultants from another Range.
RangeMembership remains OneToOne per consultant. Membership writes protect workspace
owners and self targets using the existing user-management target policy.
Inactive consultants may retain/be assigned membership without account activation.
New assignments require an active destination Range. Workspace Authority may remove
memberships from inactive Ranges; range-manager writes require their active Range.

Membership assignment uses PUT on the destination Range/consultant relationship.
Moving an existing membership requires `from_range` equal to its current Range UUID;
missing/stale source fails without changing membership. Repeating assignment to
the same destination is idempotent. Non-authority Range Managers cannot supply `from_range`.
DELETE on that relationship removes only membership, never the user or Range.

Region constraints are replaced explicitly with a list; an empty list means
unrestricted geography. New assignments require same-workspace active Regions
under active same-workspace Cities. Existing inactive assignments may be retained
or removed, but not newly added. External-source Regions can be linked without
mutating their integration-owned data. No Region constraints means unrestricted
geography; `activity_scope=all` is the default activity setting.

Workspace Authority and assigned Range Managers see existing inactive Region
constraints. Consultants see only active Region constraints under active Cities;
`has_region_constraints` still reports true when constraints are hidden, so an
empty visible list must not be interpreted as unrestricted geography.
Roster reads are limited to Workspace Authority and the assigned
range manager. User summaries contain only UUID, username, first_name, last_name.

Range deactivation preserves manager, memberships, Regions, and user active flags.
Reactivation is explicit; there is no hard-delete Range endpoint. Existing model
constraints and the Range.regions M2M workspace guard remain unchanged.

## Location
Geography remains Workspace-wide and Core-capable in both modes. Range.regions constrains
a team; it is not a future consultant territory/work-area identity. C3 Location administration uses
central Workspace Authority without redesigning geography.

Conceptual hierarchy:
- City
- Region

Workspace Region configuration is workspace-wide: exactly one operational taxonomy,
`custom` OR `divar`, shared by all users and Ranges. It is never a per-user,
per-consultant or per-Range setting. A custom Workspace has one Workspace-owned
collection of Regions, grouped by City, not multiple independent Region systems.
`region_mode = NULL` (the default) means setup is incomplete, not an operating mode.
`none` is no longer valid. Configuration must explicitly choose custom or divar.
Cities/Regions, including future Divar-derived records, remain stored within each
Workspace boundary; there is no cross-workspace Region sharing or business mapping.

External-source identity may be stored separately from internal identity.

Do not assume external region labels exactly match internal Homban regions.

### Location configuration API
All active customer members may read their workspace's location configuration.
C3 management requires resolved Workspace Authority: the single-team Range Manager
or valid multi-team Agency Manager. Personal/NULL/invalid topology has no authority;
Personal setup remains a later decision. Owner identity grants no Location bypass.

City names are unique per workspace; Region names are unique per workspace/city.
The API derives workspace from authentication and validates Region.city against
that workspace. Manual records can be created, renamed, activated/deactivated;
manual Regions may be assigned to another city in the same workspace. Hard deletion
is not exposed. Existing model constraints are retained without migrations.

Location managers can read both active and inactive records for configuration and
reactivation. Other customer users can read only active cities and active regions
whose city is active. City deactivation preserves Region records and their active
flags; reactivation restores visibility for regions that remain active. Managers
may configure regions under inactive same-workspace cities; they remain hidden from
read-only users until the city is active. Region-mode selection does not alter this
visibility policy.

Ordinary creation always uses `source=manual`. Source and external ID/slug fields
cannot be supplied or changed. External-source records (currently Divar) are
read-only through this API, including their active state, and belong to a future
integration service's synchronization lifecycle.

The settings API reads NULL/custom/divar, but accepts only custom or divar for
configuration. It rejects none, NULL, blank and arbitrary write values. Switching
mode never deletes, rewrites or synchronizes Cities/Regions, nor changes their source.
Retained records are history in the same Workspace collection, not separate taxonomies.
Existing manual location management remains available; no source-based filtering or
Divar synchronization is introduced. Setup state does not change existing record
requiredness or block the existing operational APIs in this focused change.

## Records
Future crawler/API/voice-AI ingestion may use incomplete Draft/Staging records.
Canonical PropertyFile/Customer records will require complete operational data before
promotion. No Draft/Staging implementation is included. Canonical PropertyFile
and Customer completeness are enforced below. Incomplete extracted data cannot
become canonical until validation succeeds.

### File
`apps.properties.PropertyFile` is the core stored CRM record, with an operational REST API.
It has a UUID, immutable workspace, required same-workspace consultant assignee,
server-generated code, transaction type (`sale`/`rent`), status, and timezone-aware
created/updated timestamps. Range membership is not required.

City and exactly one Region are required, even while Workspace setup is incomplete.
Both, and the Region's City, must belong to the file's Workspace; Region.city must
match the selected City. New Region selection requires an active Region. An existing
link may remain after its Region becomes inactive; changing Region requires an active
replacement. No new City-active-state rule is introduced.
A Region with linked files cannot move to a City inconsistent with those files.
Address and description are explicit text fields. Owner name, owner phone, and
visit-contact phone are separate fields; contact data is sensitive and must receive
field-level authorization in future APIs.

Structured characteristics are area (decimal square metres), bedrooms, total_floors,
units_per_floor, unit_floor, building_age, parking, storage, elevator, and balcony.
Area is required and strictly positive; bedrooms is required and may be zero. Other
optional numbers may be NULL; zero is accepted for ground floor and new buildings.
Negative numbers are rejected (basement numbering is not introduced in this stage).
Facilities are nullable booleans: NULL means unknown, False explicitly absent.
No floor-count interpretation or additional upper business bounds are inferred.

All four monetary fields use Decimal values in **Iranian تومان**, with two decimal
places, never floats or rials. Sale total_price is required and nonnegative; rent
amounts must be NULL. Rent deposit_amount and monthly_rent are both required and
nonnegative (zero is valid); total_price and price_per_square_meter must be NULL.
No deposit/rent conversion occurs.

For sale, price_per_square_meter is stored but system-derived:
`floor((total_price / area) / 1_000_000) * 1_000_000` تومان. Thus 152,778,623
becomes 152,000,000, not 153,000,000. Exact Decimal integer ratios avoid floating point
and intermediate division rounding. Model validation derives it; normal saves run in
an atomic block and lock an existing row. Partial saves validate the resulting stored
row and always persist its recomputed derived price, ignoring excluded in-memory
changes. Rent saves clear the derived value. API create/PATCH rejects this field.
Type changes must explicitly clear incompatible amounts and supply all target-type
amounts; missing values are never invented. Invalid aggregate changes roll back.

Source is an extensible technical choice field, currently `manual` only. Future
choices may include Divar, Amlak Plus, Kashano, Peyvand, colleague, previous contact,
or office sources; no integrations, discovery or import framework exists yet.

`is_valuable` is independent of zero or more `PropertyFileValuableReason` children.
Each child stores one reason label, unique per file. There is no comma-separated
list, shared cross-workspace catalogue, seeded reason taxonomy, or inferred flag
change when reasons are edited.

`PropertyFileImage` stores UUID, parent, one opaque reference (URL/path/storage key),
nonnegative sort_order and created_at. Ordering uses sort_order, then created_at/UUID
for ties. No fetching, URL rendering, file uploads or storage infrastructure is added.
A future storage relation can extend this child model without changing PropertyFile.

The display/search code is `PF-` plus the complete uppercase UUID hex (35 characters).
It is derived server-side, stable, non-sequential and globally UNIQUE in the database.
No row counts, shortened random codes or read-then-increment races are used. A UUID/code
collision fails safely on uniqueness rather than overwriting a record during creation.
Codes are identifiers, never authorization credentials.

Statuses are active (default), inactive, sold, rented and archived. This foundation
stores status without introducing a deal workflow or automatic transitions. Ordinary
workflows should change status, not delete records. Workspace, assignee, City and
Region use PROTECT: deleting them cannot cascade away property history. This also
intentionally blocks Workspace deletion when files exist. Image/reason children use
CASCADE only if a file is deliberately deleted through privileged maintenance ORM;
no hard-delete service or customer workflow is provided.

Model saves call full_clean for workspace/assignee/location and field validation.
NOT NULL fields and CHECKs enforce required core data, positive area, nonnegative
amounts, required sale/rent financials and their separation, valid status,
and nonempty code. The code and per-file reason uniqueness also have database guards.
The atomic creation service saves a file and its children together, using the existing
Workspace lock order. It is an internal domain operation, not an authorization API.
Bulk updates/raw SQL bypass cross-table model validation and are unsupported for
relationship mutation or derived-price maintenance. Derived equality is an application
invariant, not a database-generated column. Existing User/City workspace changes must not be made through
unvalidated maintenance writes; cross-table invariants are not SQL CHECK constraints.
PropertyFile partial saves also validate the resulting stored row: an unsaved City
change cannot conceal an incompatible Region-only update (or the reverse).

Indexes cover workspace + status, transaction_type, region and assigned_to for normal
CRM scoping/filtering, in addition to FK and unique-code indexes. Area, bedrooms,
total_price and building_age are future Matching/filter candidates; additional indexes
await actual query plans rather than speculative independent numeric indexes.
Location, transaction, characteristics and prices may inform future Matching. Address,
description, owner/visit contact data, sources, images and valuable reasons remain
first-class CRM data regardless of Matching use. Implemented Matching is described below.

#### PropertyFile operational API
`/api/v1/property-files/` supports paginated GET and POST; `/<uuid>/` supports GET and
PATCH only. Actor scope is documented in PERMISSIONS; this API does not expose files
outside management/assignment scope for Matching. PATCH supports profile/property data,
sale/rent values and existing statuses, with no Deal-driven transitions. Workspace,
UUID/code, timestamps, source and price_per_square_meter cannot be written. Applicable fields may be cleared
with null when switching sale/rent type. Existing domain rules remain authoritative;
existing inactive Region links may remain, but newly selected Regions must be active.

`valuable_reasons` is an optional array of individual labels on create/PATCH. Supplying
it replaces the entire set atomically; [] clears it. Omission preserves existing reasons.
The is_valuable flag remains independent. Detail returns reasons and ordered images.
POST `/<uuid>/images/` with reference appends an opaque reference. PATCH that endpoint
with `order: [image UUIDs]` requires every current image exactly once and assigns
contiguous positions. DELETE `/<uuid>/images/<image_uuid>/` removes only that reference;
it never deletes the file or external media. No uploads, fetching or storage are added.

List filtering supports transaction_type, status, assigned_to, city, region, min_area,
max_area, bedrooms, min_total_price, max_total_price, source and is_valuable. Monetary
filters use تومان; price bounds naturally exclude rent rows whose total_price is NULL.
Filters narrow authorized scope and do not implement Matching. Lists use 50-row pages
with created_at/UUID ordering, join display relations, and omit child collections.
Detail prefetches images/reasons and includes contact data only after scope checks.

### Customer
`apps.customers.Customer` is a first-class CRM record with an operational REST API.
Core fields are UUID, immutable workspace, required same-workspace consultant
assigned_to, stable code, customer_type (`buyer`/`tenant`), status, name, mobile,
description, is_valuable and timezone-aware created_at/updated_at. Name is required;
unknown mobile and notes may be empty. Mobile is contact data, not a unique identity.
Current assignment does not require Range membership and remains explicit for pass.
This record API adds no automatic pass, Matching or Deal transitions; Matching and
Collaboration are separate features below. API access uses explicit actor scope.

Canonical min_area/max_area (decimal square metres) and bedrooms are required;
zero is valid and min_area must not exceed max_area. Building-age bounds remain
nullable (no requirement). Negative values and invalid bounds are rejected by model
validation and database CHECKs; required core fields are NOT NULL.

Buyers require nonnegative budget; budget_status remains nullable. The confirmed Google Sheets choices are
`cash` — کاملاً نقد and `cash_plus_property` — بخشی نقد + آپارتمان.
No choice is forced: default is NULL and empty strings normalize to NULL.
Tenants require separate nonnegative deposit_budget and monthly_rent_budget; zero is valid for either. Buyer tenant-only
amounts must be NULL; tenant budget and budget_status must be NULL. All money uses
Decimal (two decimal places), in Iranian **تومان**. No automatic conversion occurs.

preferred_regions is a real M2M via CustomerRegionPreference, with a unique
(customer, region) pair. all_regions defaults to False: canonical creation must
explicitly select all_regions=True or provide at least one preferred Region.
True requires empty M2M links and means every currently active Region in this
Workspace, including future active additions, without backfill. False requires one
or more explicit Regions, possibly in different Cities; there is no duplicated City
preference. No Regions from another Workspace count. This defines future Matching
semantics only; no Matching implementation exists.
Every Region (and its City) must belong to the customer's workspace. New links to
inactive Regions are rejected. Existing inactive preferences can remain or be removed;
removing then re-adding is a new assignment. City active state is not an additional
preference rule. Empty explicit preferences are never a canonical state.

An m2m_changed guard protects forward/reverse add/set because Django's M2M manager
bulk-creates links without calling the through model's save. Direct through-model
saves also validate. Customer.save(preferred_regions=...) and domain/API services
use Workspace-row locking and transactions for aggregate creation and replacement.
Replacement adds validated links before removing old ones. Direct forward/reverse
remove/clear and through-model deletions cannot remove the last explicit preference;
use the aggregate service to replace the full set. all_regions=True clears links
atomically. Customer partial saves validate the effective stored state, not excluded
in-memory changes. Failed changes preserve old links.
These are internal domain services, not actor authorization. Bulk writes/raw SQL
bypass application-level cross-table checks and are unsupported; direct mutation of
related Workspace membership also remains outside these guarantees.
Partial saves of a CustomerRegionPreference validate the resulting stored pair,
so excluded in-memory changes cannot conceal a cross-workspace relationship.

CustomerValuableReason stores one label per child, unique within its Customer.
Reasons are independent of PropertyFile vocabulary. is_valuable may be true with
zero reasons; neither reasons nor flag are automatically inferred from the other.
Statuses are active (default), inactive, completed and archived. They preserve
relationships; no automatic completion or ordinary hard-delete workflow is added.
Workspace and assignee use PROTECT. Region preferences use PROTECT for Region,
also preventing cascading City deletion from silently losing selected preferences.
Customer-owned reasons/preferences use CASCADE only for explicit maintenance deletion.

Customer codes use `CU-` plus complete uppercase UUID hex, unique in the database and
immutable through model saves. This follows PropertyFile's UUID convention without
modifying PropertyFile (it has no existing shared generator to reuse). No row counts
or shortened random values are used; collisions fail safely at uniqueness validation.
Code is searchable/displayable and is never authorization.

Indexes cover workspace + status, customer_type and assigned_to, plus normal FK and
unique-code/pair indexes. Further budget/bedroom/area indexes await actual query plans.
Regions, type, requirements and original financial values are future Matching inputs.
Name, mobile, description, status, assignment and valuable reasons remain essential
operational CRM data regardless of future Matching use. Canonical dates stay timezone
aware; Jalali display is deferred to presentation.

#### Customer operational API
`GET/POST /api/v1/customers/` lists/creates and `GET/PATCH /api/v1/customers/<uuid>/`
retrieves/updates authorized Customers. No PUT or DELETE is available. PATCH accepts
existing statuses without automatic Deal transitions. Workspace, code, UUID and
timestamps are server-owned. Name is required on creation; notes/mobile may be empty.
Type changes require target-type financial values; the API clears incompatible
old fields atomically and rejects supplied incompatible amounts. Missing target
values reject the transition; no amount is invented.

`all_regions` is returned in both list and detail. `preferred_regions` writes use
an array of Region UUIDs. Omission preserves links unless switching to all_regions=True,
which clears them. True plus nonempty explicit Regions is rejected. Switching back
to False requires at least one supplied Region in the same operation. An empty
array while False is rejected. Replacement retains unchanged inactive links but rejects
new inactive links, including previously removed links. Duplicate UUIDs represent one
preference. Regions under inactive Cities remain permitted; Workspace setup policy is unchanged. Reads expose scoped Region id/name/city/is_active in detail.
`valuable_reasons` is an array of labels; omission preserves, `[]` clears, and duplicate
labels fail validation. The valuable flag remains independent. Scalar, assignment,
preference and reason changes roll back together if any validation fails.

Lists are ordered by descending creation time then UUID, with 50 records per page.
They include the authorized Customer name and requirement/financial summaries;
mobile, description, preferred Regions and reasons are detail-only. Filtering supports
customer_type, status, assigned_to, preferred_region, bedrooms, budget_status and
is_valuable. `min_area` filters stored min_area >= the supplied value; `max_area`
filters stored max_area <= the supplied value. These are requirement-bound filters,
not Matching or overlap rules. preferred_region filters explicit links only;
it does not expand all_regions into Matching candidates.
min_budget/max_budget, min_deposit_budget/max_deposit_budget and
min_monthly_rent_budget/max_monthly_rent_budget are inclusive stored-amount filters.
All money remains تومان; no financial conversion is performed.

## Assignment
A consultant is the responsible owner of an assigned file/customer.

Assignment affects:
- Edit/delete permission
- Contact visibility
- Task ownership
- Matching collaboration
- Future commission attribution

## Matching
### Persisted base MatchingProfile
`apps.matching.MatchingProfile` stores each user's base/default configuration,
with a UUID, OneToOne user ownership and timezone-aware timestamps. Workspace is
inherited through the user, never duplicated on the profile. The profile is lazily
created on first authenticated GET/use; Workspace -> User -> Profile locks serialize
creation, PATCH and reset, and the database enforces one profile per user. Personal
settings use CASCADE on user deletion; they are not CRM history records.

Persisted defaults (relative weights, not percentages):
- area = 25, bedrooms = 15, building_age = 10, region = 10
- parking = 4, elevator = 3, storage = 2, balcony = 1
- minimum_score = 50 (allowed range 0–100)
- sale_budget_lower_ratio = 0.80; sale_budget_upper_ratio = 1.20
- rent_per_100m_deposit = 3,000,000 تومان

Weights are nonnegative Decimals with two decimal places; at least one must be
positive. They need not total 100 and are never normalized by settings storage.
Budget is an eligibility gate, not a weighted criterion: there is no budget weight.
Sale gate ratios use four decimal places, with 0 < lower <= 1 <= upper and
lower <= upper. Rent conversion must be positive: the fixed v1 base is 100,000,000
تومان deposit, equivalent by default to 3,000,000 تومان monthly rent. Only the
monthly-rent equivalent is configurable. No conversion or gate is calculated here.

`GET/PATCH /api/v1/matching-profile/` reads/updates only the authenticated user's
settings. `POST /api/v1/matching-profile/reset/` accepts an empty object and restores
all defaults atomically, preserving profile identity. Responses expose only settings,
not owner/workspace/security fields. PATCH validates the complete resulting profile.
There is no collection, owner-ID route or DELETE endpoint.

Temporary detail-page sliders and «خط قرمز» hard constraints are live request
options described below, not persisted fields. The profile does not persist results.

### Pure Matching Engine v1
`apps.matching.engine.evaluate_match(property_file, customer, profile)` evaluates
exactly one canonical pair; direction does not change logic. It returns frozen
MatchingResult/BudgetGate/CriterionResult/RegionPenalty value objects, identified by
`matching-v1`. It never creates profiles, mutates source objects or writes results.
Authorization and candidate visibility belong to future callers, not this evaluator.

Eligibility is checked before scoring: equal Workspace IDs, buyer/sale or tenant/rent,
`active` status on both records, and an inclusive budget gate. Other existing statuses
are rejected. Foreign file Region relationships fail closed. Rejection gives
eligible=False, recommended=False, no score, and an English code/Persian explanation.

Sale gate: customer budget × profile lower/upper ratios bounds file total_price.
Rent equivalent: deposit + monthly_rent × 100,000,000 / rent_per_100m_deposit,
for both sides; apply the same profile ratios to customer equivalent. Budget earns
no scoring points. Zero amounts are allowed. Gate comparison uses amounts scaled
by the common conversion rate before division, preserving exact inclusive boundaries
even when equivalent deposits repeat as decimals.

Scoring (W is the corresponding profile weight):
- Area inside [min_area,max_area]: W. Outside, distance from the nearest boundary
  divided by that boundary gives percentage deviation. <=5%, <=10%, <=15%, <=20%,
  <=25%, >25% earn respectively .88W, .76W, .56W, .32W, .16W, 0.
  Approved zero-bound edge case: max_area=0 with positive file area earns 0;
  percentage deviation is undefined (None), never division by zero.
- Bedrooms: exact earns W, one-room absolute difference earns 8W/15, >=2 earns 0.
- Age: no requested bound excludes the criterion entirely. A one-sided bound leaves
  the other side unrestricted. Requested but unknown file age earns 0. Inside earns
  W; outside the nearest bound by <=2, <=5, <=10, >10 years earns .80W, .50W, .20W, 0.
- Explicit preferred Region earns W, including retained inactive historical links.
  Non-preferred earns 0. all_regions=True earns W only for an active Region in this
  Workspace. Approved historical edge case: inactive Region earns 0 under all_regions,
  remains eligible, and receives no region penalty.
- Parking/elevator/storage/balcony are file-quality bonuses, always applicable:
  True earns W; False or NULL earns 0. No Customer facility preferences are inferred.

Normalized score = earned applicable points / available applicable weight × 100.
Zero weights add nothing. If applicable weight is zero, eligible remains True but
recommended=False, both scores are None, and reason_code is `no_applicable_weight`.
For explicit non-preferred Regions only, final score is normalized score × .90;
otherwise it is unchanged. Final score is clamped to [0,100]. Recommendation uses
final score >= minimum_score inclusively; below threshold remains eligible.
Arithmetic uses a fixed 50-significant-digit Decimal context, independent of the
caller, without display rounding or quantization. Bucket comparisons avoid early
division rounding. Persian messages live separately in `explanations.py`.

Results expose eligibility/recommendation, scores/threshold, version, technical codes,
Persian explanations, per-criterion applicability/weight/earned/reference values,
budget amounts/range/conversion, point totals and region penalty. No contacts,
addresses, notes, image references or source model instances are returned.
Load scalar fields normally and use select_related("region") on PropertyFile plus
prefetch_related("preferred_regions") on Customer for zero-query evaluation. Otherwise
there is at most one file Region read and one preference existence read; all_regions
skips the preference read. The evaluator does not populate input relation caches.

The pure evaluator remains free of runtime overrides and hard constraints. Live
request handling below adds those options without changing v1 formulas. Saved
recommendation lifecycle and score-free collaboration requests are separate below.

### Live Matching v1
`POST /api/v1/customers/<uuid>/matches/` and
`POST /api/v1/property-files/<uuid>/matches/` calculate non-persistent matches.
The source must be in the actor's existing operational scope: agency workspace,
consultant ownership, or union of a range manager's active managed Ranges. Existing
secretary/admin denials and 404 behavior remain. Candidates may belong to any
consultant in the same Workspace, across Range boundaries. Active record status and
compatible type are coarse filters; inactive assignees do not erase otherwise active
historical records. Workspace/assignee/location integrity filters fail closed.

The viewer's own MatchingProfile supplies defaults (lazy creation is reused).
The body accepts only `overrides` and `hard_constraints`, both optional objects.
Overrides may contain the twelve MatchingProfile setting fields, validated with the
same field limits and positive-weight invariant. They form an in-memory settings
object and never update the profile. Unknown keys and non-boolean hard toggles fail.
An empty body uses base settings with no hard constraints.

«خط قرمز» toggles are exact runtime checks, independent of scoring weights:
- area: inside the Customer's inclusive min/max bounds, without tolerance.
- bedrooms: exact equality.
- building_age: known age within all requested bounds. A fixed Customer source with
  no age bounds rejects the toggle. In File -> Customers, the toggle is inapplicable
  for candidate Customers without age bounds; no requirement is invented.
- region: explicit preferred membership (including retained inactive links), or an
  active same-Workspace Region for all_regions=True. Failure excludes the pair.
- parking/elevator/storage/balcony: the selected facility must be True; False/NULL fail.

Order: shared engine eligibility -> exact hard checks -> finalized evaluate_match ->
existing Region penalty/threshold. Eligibility is exposed for reuse, without changing
formulas or existing evaluator output. Only recommended, eligible, hard-passing pairs
are returned; there is no diagnostic mode. Results sort by full-precision final score
descending, then UUID ascending, never ownership. Both directions reuse the same pair
logic and score representation. Decimal results are serialized as strings, not floats.

Each row contains a restricted `candidate` plus the engine result: scores, version,
threshold, budget summary, criterion/reference explanations and Region penalty.
The same restricted serializers apply even to owned records. No Customer name/mobile,
contact fields, addresses, descriptions, private media/reasons, assignment identity or
user/security internals are included. Location IDs and matching requirements/financials
are exposed only within the Workspace.

At most 1,000 coarse candidates are evaluated per request. The query fetches at most
1,001 to detect overflow; overflow returns a clear 400 before scoring, rather than
silently returning a partial ranking. Within that bound all qualifying matches are
ranked, then paginated at 50 with `?page=N`, `count/next/previous/results`. Repeat the
same POST body on subsequent pages; results are live, not a saved snapshot. No client
page-size or evaluation-cap override exists. Out-of-range pages use DRF 404 behavior.
Region joins/prefetches prevent per-candidate queries. Requests follow Workspace ->
User -> Profile locking and reauthorize current actor state; only absent-profile lazy
creation may write. Source records, preferences, runtime options and results are never
persisted. No Tasks, notifications, pass workflow or frontend is included.

### MatchRecommendation foundation
MatchRecommendation is a persisted operational projection unique on
`(viewer, property_file, customer)`. The viewer must currently be an active consultant
in the same active Workspace, owning at least one side. Own-own pairs have one viewer;
two-owner pairs can have independent rows, scores and manual statuses for each owner.
Workspace is derived through the references, not duplicated. UUID and timezone-aware
created_at/updated_at/last_evaluated_at follow project conventions. PROTECT on all three
references retains business history; reassignment remains allowed.

`recommendation_services.refresh_recommendation(viewer, property_file, customer, change)`
is an internal single-pair command. It locks current data, evaluates using only the
viewer's persisted base MatchingProfile, and applies the verified result privately.
No caller-supplied score, runtime overrides or hard constraints are accepted. A first
non-recommended evaluation creates no row; existing rows remain even when no longer
recommended. Automatic generation below reuses this lifecycle's private application
function with batch persistence; the standalone command still evaluates one pair.

System flags are independent of manual status:
- is_source_valid: both source statuses are active. A budget/type/threshold failure
  does not itself expire otherwise active sources.
- is_currently_recommended: the authoritative unrounded engine recommendation decision.
- is_viewer_valid: the consultant still has a valid same-Workspace owner association.

Manual statuses are new, seen, done and rejected. `change_manual_status` accepts seen,
rejected or done, reversibly, only for the current viewer/owner. Seen represents an
explicit detail-open event, including reopening an already seen item. Done requires
current ownership of BOTH sides. Manual commands never invoke the engine. Source
expiry preserves manual status; expired is not a user-selectable status.

Frozen `ChangeContext(material_inputs_changed=False, sources_became_operational=False)`
is supplied by trusted generation. It must reflect actual events, not score
variation or updated_at. If recommended, rejected/done rows become new on a material
change or source restoration. Restoration observed in the previous persisted invalid
source flag is also recognized; the explicit context supports restoration between
evaluations. New/seen statuses are not reset by refreshed scores or these events.
No reactivation timestamp/count is stored because this lifecycle needs neither.

Reassignment never blocks on recommendations. If the viewer loses both sides, keep
the historical row/status/score/view baseline, invalidate its association and current
recommendation during reconciliation, and deny manual actions immediately. The
`for_viewer`/`active_for_viewer` query scopes check CURRENT ownership, role, Workspace
and active account state even before reconciliation. Active scope also checks source
statuses and saved validity/recommendation flags; it does not override manual status.
Future feeds must use these scopes and their own restricted serialization, never raw
model relations. New owners are reconciled independently. A historical done status
survives ownership loss, but a new done action still requires ownership of both sides.

Scores use Decimal(33,30), flooring only for MySQL storage AFTER the engine decision.
The persisted minimum_score is evaluation metadata, not a copy of personal settings.
`score_at_last_view` changes only on an actual seen action, never on recalculation.
The derived has_improved_score flag requires seen status, valid/recommended state and
current_score > score_at_last_view >= the latest evaluated minimum_score. Unknown,
expired or below-threshold scores do not show improvement. Reopening details updates
the baseline and clears the indicator. Differences below storage precision are not
badged; threshold eligibility always comes from the full-precision engine result.

Workspace -> User -> File -> Customer locks serialize lifecycle work with operational
writes; projection/profile locks and the unique DB key protect repeated/concurrent
upserts. Model validation preserves immutable references and validates the effective
stored state for update_fields. Normal save, bulk_create, bulk_update, QuerySet.update
and deletion are service-guarded. Deliberate raw SQL/base QuerySet bypasses remain an
internal maintenance boundary: database uniqueness, scalar checks and foreign keys
still apply, but cross-table ownership cannot be guaranteed by a simple CHECK.

No contacts, names, notes, addresses, images, full result JSON or profile settings are
copied into recommendations. Sources are never mutated. No automatic generation,
Celery processing, collaboration requests, daily feed APIs, notifications or frontend
were implemented by the foundation itself. Generation is implemented separately below.
Existing live Matching remains non-persistent.

### Automatic recommendation generation
Normal PropertyFile/Customer/model and API saves compare persisted Matching input
values before/after the aggregate transaction, including update_fields and Customer
preferred Regions. Known scalar inputs are enumerated in generation_events.py; phones,
notes, images, valuable reasons, names and updated_at do not trigger work. Profile
settings changes/reset use the same comparison. Region activation affects files using
that Region and all_regions Customers; explicit historical Region links retain their
existing engine semantics. City activation does not alter the finalized engine formula.
Direct preference save/delete and M2M add/remove paths also capture changes; nested
aggregate operations avoid duplicate events. Raw SQL/QuerySet bulk source updates are
maintenance-only and require explicit reconciliation; they bypass ordinary model hooks.

Each committed change records a RecommendationWork outbox row containing Workspace,
target kind/ID and bounded continuation state, never source contacts or model payloads.
Publication uses transaction.on_commit. Rollbacks discard both data changes and work.
Broker failures leave durable pending work and do not undo committed business writes.
Celery runs the work asynchronously; operational requests never evaluate candidates.

File/Customer events first reconcile existing affected recommendations, including
inactive/type-incompatible sources and former owners, then discover new active,
same-Workspace, compatible pairs with valid assignment/location links. A pair has
one viewer for own-own ownership or up to two current consultant-owner viewers.
Every viewer uses their own base profile, loaded in a batch; missing profiles are
lazily created only for valid viewers actually evaluated. No third-party viewer or
runtime live-Matching option enters generation. Profile events reconcile/discover only
that viewer's universe, leaving the other owner's row untouched. Region work remains
Workspace-local. Account/Workspace entitlement changes trigger ordinary reconciliation,
not material reactivation, without broadening operational permissions.

The pure evaluate_match function remains the only scoring authority. Its unrounded
recommendation decision and existing lifecycle application are reused. Source expiry,
below-threshold state, reversible manual statuses, own-own DONE restriction and viewed
score baselines retain foundation semantics. Known Matching input changes may reactivate
rejected/done only when recommended and entitled; new/seen are preserved. No score-only
or metadata-only inference of material change is made. Reassignment never blocks and
former-owner history stays inaccessible through current-owner scopes; new owners get
independent evaluation. Seen score improvements never overwrite the viewing baseline.

Each task processes at most 25 existing rows, or one File with at most 25 Customers
(at most 50 owner-specific evaluations). UUID keyset cursors continue across tasks;
there is no full Cartesian load or silent truncation. Region joins, preference prefetch,
bulk user/profile/row loading and a private validated bulk persistence sink keep relation
queries constant as candidates increase. Missing-profile creation is bounded by the
current chunk. All normal source writes and jobs follow Workspace-first locking.

Work IDs are monotonically allocated under the Workspace lock. Each projection stores
last_generation_event. Jobs reload authoritative current records/settings under that
same lock: older events cannot overwrite rows processed by newer events. Durable step
tokens make duplicate delivery/continuation a no-op; chunk writes and cursor advancement
commit atomically. Database failures retry with backoff (five retries), and exhausted
work remains recoverable. Material-event high-water marks per relevant target preserve
unconsumed material context when a newer ordinary recovery overtakes older work.
Completed outbox rows retain these markers; do not purge them without a future safe
compaction policy. No full status history or result JSON is stored.

Internal recovery: recover_pending(after_id=0, limit=100) republishes a bounded page
of pending work; recover_recommendations chains those pages. reconcile_workspace(id,
viewer_id=None) schedules a bounded ordinary repair/discovery after maintenance, optionally
for one viewer. Recovery has no customer-facing endpoint and does not continuously scan
all Workspaces. It preserves statuses unless applicable unconsumed material events or
the existing source-restoration rule warrant reactivation.

Deployment requires applying matching/0003_recommendation_generation.py, installing
requirements and providing CELERY_BROKER_URL (default local Redis). Start a worker with
`celery -A config worker -l INFO`; local Windows development uses `--pool=solo`.
There is no result backend or Beat requirement. Following broker/worker outages, an
operator may enqueue `apps.matching.tasks.recover_recommendations.delay()` from a
trusted Django shell. Task payloads contain only work ID and step. Tests isolate broker
publication and execute real DB task bodies; Redis service provisioning is operational
setup. Celery wiring follows its [Django integration documentation](https://docs.celeryq.dev/en/stable/django/first-steps-with-django.html).

Generation itself does not add a feed, frontend, manual reminders/tasks or deal workflow.
CollaborationRequest and its minimal recipient event are implemented separately below.

### CollaborationRequest v1
A request connects two consultants around one PropertyFile/Customer pair for manual
coordination. It tracks no visit, negotiation, commission, outcome or free-text notes.
Only active consultant owners of opposite sides in the same active Workspace may
submit. Own-own pairs and unrelated viewers cannot collaborate; agency/range roles,
Workspace ownership and staff/superuser flags confer no additional permission.

CollaborationRequest has UUID identity, protected immutable File/Customer and original
requester/recipient references, canonical participant_a/participant_b and timezone-aware
timestamps. The database enforces participant_a < participant_b, orientation matching
that participant set, valid manual status, and uniqueness of File + Customer + unordered
participants. Both directions, including accepted/rejected requests, reuse the same row
without resetting status. A different later owner pair may create a different row.

Creation services hold the existing Workspace-first lock throughout authoritative source
reload, canonical lookup and insertion. Opposite submissions therefore serialize before
lookup, with database uniqueness as an additional safeguard. The request and its one
CollaborationEvent commit together or both roll back. Normal direct/bulk writes and
hard deletion are guarded, including partial saves; raw SQL/base QuerySet are privileged
maintenance boundaries, not supported product write paths. Foreign keys use PROTECT.

Endpoints:
- POST `/api/v1/match-recommendations/<uuid>/collaboration-request/`: empty object;
  own saved recommendation, valid viewer/source flags and current cross-owner sources.
  No recipient recommendation/profile or recalculated score is required.
- POST `/api/v1/collaboration-requests/from-live-match/`: `{ "reference": "..." }`.
- GET `/api/v1/collaboration-requests/<uuid>/`: participant-only restricted detail.
- POST `/api/v1/collaboration-requests/<uuid>/status/`: only `status`, one of seen,
  accepted, rejected. Recipient-only, current-validity checked, idempotent.
No list, DELETE, unrestricted PATCH or arbitrary pair-ID creation endpoint exists.
Creation returns 201; duplicate reuse returns 200 with `created=false`, existing ID/URL,
other consultant professional identity and a Persian already-exists message.

Eligible returned cross-owner Live Matching rows include `collaboration_reference` only
for a consultant who owns one side. This Django timestamp-signed reference expires after
300 seconds and binds actor, Workspace, File and Customer, plus a keyed ownership
fingerprint. Signing alone is not encryption: the fingerprint deliberately hides the
other owner's UUID until collaboration exists. No score, profile settings or contacts
enter the token. Redemption verifies signature/age/actor/Workspace, reloads current
assignments, active accounts/sources, type compatibility and location/preference integrity.
Assignment mismatch rejects redemption. Repeat redemption is idempotent. Existing
Matching scoring, candidate restrictions, ordering and pagination are unchanged.

Manual status is new/seen/accepted/rejected. Only the recipient responds; opening a new
valid incoming detail marks it seen. Requester opens and accepted/rejected opens preserve
status. Seen/accepted/rejected are reversible without text, confirmation or scoring.

System `is_valid` is derived from current authoritative records, not a persisted stale
flag: active Workspace/consultants, current two-owner association, active sources,
compatible types and same-Workspace location integrity. Requests remain stored when
invalid, preserving manual status. Invalid historical detail exposes participant/status
metadata but returns null for both source details; manual actions fail. Workspace changes
fail closed entirely. Same original participants returning to validity reuse history and
preserve status without another event. No generation job is needed to revoke access.

Both participants see IDs, usernames, first/last names and roles. They receive the same
conservative pair representation: codes, location IDs, property characteristics,
requirements and financial values. Customer name/mobile, owner/visit phones, owner name,
addresses, private notes, media, valuable reasons and consultant phones are never exposed.
Collaboration has NO score, threshold, formula breakdown, profile or runtime settings,
in storage, responses or events. Operational access remains separately authorized.
Joined sources/users and prefetched Regions with Cities bound relation queries, including
repeated validity checks and serialization with multiple preferred Regions.

CollaborationEvent is one UUID/timestamp record with a unique protected request reference.
Its recipient is the immutable request recipient. It is a durable in-app alert foundation
for the Daily Tasks feed, not a generic notification system. Duplicate submissions,
status changes, opens and system revalidation do not emit another creation event.

Frontend and external push/email/SMS delivery,
visit scheduling, negotiation, commission splitting and collaboration outcome tracking
remain unimplemented.

## Daily Tasks / Suggested Program API v1

The `GET /api/v1/daily-tasks/` endpoint is a role-aware read projection over
MatchRecommendation, CollaborationRequest and ManualTask rows, with no DailyTask table.
Consultants receive their own recommendations, participant collaborations and personal
tasks. Other active customer roles receive only their own ManualTasks. It neither
scores pairs nor enqueues generation. Recommendation cards expose only the current
viewer's persisted score, source codes, validity/recommendation/improvement flags and
status/Jalali display timestamps. Collaboration cards expose direction, participant professional
identity, manual status and current validity; source codes are null when invalid.
Collaboration cards/details/actions never contain scores, thresholds or profiles.

Filters: `type=all|matching|collaboration|manual` (default all) and
`status=active|new|seen|rejected|done|accepted|expired|pending|cancelled|all` (default active).
Matching+accepted and collaboration+done are invalid. Combined accepted selects only collaborations; rejected selects recommendations and collaborations. Combined done
includes done recommendations and manual tasks; pending/cancelled select only manual tasks.
Manual accepts active/pending/done/cancelled/all, rejecting other status combinations. Recommendation active/new/seen require
current viewer access, valid active sources and currently recommended state. Rejected/done
are manual history; expired means source/viewer invalid, not merely below threshold.
Former owners lose all recommendation access immediately, even with status=all.
Collaboration active requires current validity and new/seen; named manual-status filters
include that status independently of validity. Expired selects invalid participant history.
Invalid collaboration history exposes metadata, never newly unauthorized source details.

Default priority: new incoming collaboration, overdue manual tasks, today manual tasks,
new recommendations, seen recommendations, seen incoming collaboration, sent collaboration.
Manual tasks sort by scheduled time ascending then UUID; future days are absent from active
feed, but remain available through explicit pending/all filters and Calendar.
Recommendations sort by persisted viewer score descending then UUID; collaborations by
creation time descending then UUID. A database UNION projects normalized ordering keys,
counts and slices a 50-item page, then loads only that page's domain rows. No full-history
Python sort/load occurs. Page requests use `?page=N`; ordering is deterministic for
unchanged data. Workspace-first locking keeps index and cards consistent per request.

Endpoints:
- `GET /api/v1/daily-tasks/matching/<uuid>/`
- `POST /api/v1/daily-tasks/matching/<uuid>/status/`
- `GET /api/v1/daily-tasks/collaboration/<uuid>/`
- `POST /api/v1/daily-tasks/collaboration/<uuid>/status/`

Recommendation detail locks/reloads one authorized pair, evaluates with the viewer's
current base profile and updates that row through the existing lifecycle. NEW becomes
SEEN; REJECTED/DONE remain unchanged on opening. Actual viewing records the current-score
baseline and clears improvement. No bulk generation occurs. Strict manual status payloads
accept seen/rejected/done without scoring; DONE requires current ownership of both sources.
Collaboration detail/actions reuse the finalized participant service: only recipient NEW
opens become SEEN, accepted/rejected remain, requester cannot change recipient status,
and invalid requests deny mutation. No contact/private operational fields are returned.

### Weak matching preview

`POST /api/v1/customers/<uuid>/matches/weak/` and
`POST /api/v1/property-files/<uuid>/matches/weak/` reuse live Matching source authorization,
viewer base profile, temporary overrides/hard constraints, restricted serializers and
formula. They return only eligible scored pairs below the effective threshold; ineligible,
hard-constraint failures and recommended pairs are omitted. Scores sort descending then
UUID, pages contain 50, and more than 1,000 coarse candidates rejects the request before
scoring. Existing recommended-only `/matches/` behavior remains unchanged.

Preview writes no recommendation, work, alert, override or result; only an absent viewer
profile may be lazily initialized, without scheduling generation. Cross-owner consultant
rows carry the existing five-minute actor/Workspace/pair/ownership-bound collaboration
reference. Redemption uses the existing score-free CollaborationRequest path, revalidates
current ownership and deduplicates reverse/repeat requests without a fake recommendation.
Same-owner rows have no collaboration reference. Preview scores never enter collaboration.

Frontend, visit scheduling, negotiation/deals, commission and generic push/email/SMS
remain future work. Internal Chat is implemented separately below.

## Pass
"Pass" is cross-consultant collaboration around a candidate file/customer match.

It must preserve:
- Original file owner
- Original customer owner
- Participants
- Future transaction/commission attribution

Do not implement commission calculations until specified.

## Manual Tasks / Reminder + Calendar v1

ManualTask is the only persistence concept for personal one-time reminders. Calendar and
Daily Tasks are projections, not additional task/event models. Fields: UUID, protected
Workspace and owner, title (required, trimmed API input, maximum 200 characters), canonical
aware scheduled_for, is_all_day, pending/done/cancelled, created_at, updated_at and nullable
completed_at. No File/Customer relation, description requirement, recurrence or delivery job.
Workspace/owner are immutable. Application writes go through transactional services locking
Workspace -> User -> task. Direct save/update_fields/bulk/delete bypasses are guarded.
Internal raw SQL remains a maintenance boundary: database checks enforce status/completion
consistency, while cross-table owner/Workspace validation belongs to model/services.

Only done has completed_at. Entering done sets now; leaving done clears it. All transitions
are reversible and repeating the same status preserves timestamps. GET never changes a
ManualTask's status. No hard-delete API exists. Workspace and owner FKs use PROTECT.
Indexes cover (workspace, owner, status, scheduled_for) and (workspace, owner, scheduled_for)
for pending feeds and all-status Calendar ranges; UUID breaks time ties.

### Jalali boundary and timezone

**All customer-facing Homban date/calendar presentation is Persian/Jalali. Gregorian dates
are internal implementation details only.** This applies now to ManualTask, Calendar and
all Daily Tasks card/detail/action timestamps, including Matching and Collaboration. Raw
created_at/updated_at/last_evaluated_at values are replaced by corresponding *_display
fields. Other historical APIs are unchanged until their presentation contracts are revised.

`common/jalali.py` centralizes parsing, conversion, date ranges, local-day boundaries and
formatting. Dependency `jdatetime==6.1.0` (with jalali-core 1.0.0) supplies calendar conversion,
leap-year validation and arithmetic; no calendar algorithm is implemented locally.
See https://pypi.org/project/jdatetime/ . Database datetimes remain canonical and aware;
no duplicate Jalali strings are persisted. The configured business timezone is settings
TIME_ZONE (currently Asia/Tehran), independent of request-local timezone activation.
No user timezone setting is added. Historical nonexistent/ambiguous timed inputs are
rejected in Persian; all-day boundaries use the earliest real instant of the local day.

Input dates are strictly Jalali YYYY/MM/DD, times HH:MM (24-hour). ASCII, Persian and Arabic
Indic numerals are accepted and normalized. Machine parsing fields jalali_date/time use
ASCII digits; date_display and every timestamp *_display use Persian digits. Month names:
فروردین، اردیبهشت، خرداد، تیر، مرداد، شهریور، مهر، آبان، آذر، دی، بهمن، اسفند.
Weekdays: شنبه، یکشنبه، دوشنبه، سه‌شنبه، چهارشنبه، پنجشنبه، جمعه.
Actual weekdays are calculated by the adapter, not inferred from example labels.

Responses expose id/title/status, jalali_date/date_display/weekday/month_name/time,
is_all_day/is_overdue, created_at_display/updated_at_display/completed_at_display.
They omit scheduled_for and raw Gregorian/ISO timestamps entirely. For all-day work,
time is null. Timed tasks require time; all-day input omits time and rejects a supplied time.
PATCH may preserve existing date/time. Switching timed -> all-day clears the time;
all-day -> timed requires an explicit time. Title-only PATCH preserves the schedule.

Today is the current business-timezone Jalali day, never UTC's date. Timed pending tasks
are overdue strictly before now; all-day pending tasks become overdue only once their
local Jalali day has ended. Completed/cancelled tasks are never overdue. Daily active feed
includes only pending tasks due today or overdue; future days do not appear there.

### APIs and calendar

- POST/GET `/api/v1/manual-tasks/`
- GET/PATCH `/api/v1/manual-tasks/<uuid>/`
- POST `/api/v1/manual-tasks/<uuid>/status/` with status only
- GET `/api/v1/calendar/tasks/?from=1405/07/01&to=1405/07/30`
- GET `/api/v1/daily-tasks/manual/<uuid>/`
- POST `/api/v1/daily-tasks/manual/<uuid>/status/`

Create accepts title, jalali_date, optional time and is_all_day (default false). PATCH accepts
only those mutable fields. Owner/Workspace/status/timestamps/Gregorian input and unknown
fields are rejected. List defaults pending; status=all|pending|done|cancelled and optional
inclusive Jalali from/to bounds are supported. Calendar requires both bounds, defaults all,
and permits at most 366 inclusive Jalali days. Reversed/invalid/leap-day ranges fail.
Both return flat task rows inside conventional count/next/previous/results pagination,
50 per page, scheduled time ascending then UUID. Frontend groups by Jalali date. SQL handles
range filtering and pagination; the three-way Daily Tasks UNION likewise hydrates only its
50-row page. No recommendation scoring or generation occurs during list/calendar reads.

### Future frontend contract

Frontend is not implemented. It must use one centralized Jalali utility and one Jalali-aware
picker, Persian locale/weekdays/months, RTL, Persian display digits and a 24-hour clock.
Form values use Jalali YYYY/MM/DD. Native Gregorian input type="date", Gregorian grids,
default JavaScript Date.toLocaleDateString()/weekday rendering, English month/day names,
ISO strings shown in forms and calendar-type toggles are forbidden. Any JS library must be
reviewed when the frontend is built; no JS dependencies are added by this backend feature.
Recurrence, external calendars, push/SMS/email/browser notification delivery and Celery
reminder delivery remain unimplemented.

## Deal
A Deal is historical/business-critical data.

It links the relevant file/customer and captures transaction facts.

Creating a deal triggers business state transitions on related records.

Treat historical deal data more conservatively than ordinary operational records.

## Chat
Conversation types:
- Private direct conversation
- Official announcement channel
- Optional general group

All conversations belong to one workspace.

## Notification
A notification belongs to a recipient and has:
- Type/category
- Event/reason
- Destination/action
- Read state
- Timestamp

Notifications are downstream of domain events and should not own business logic.

## External imports
Future external-import flow:
External source -> fetch/discover -> normalize -> stage -> consultant review -> approve/reject -> internal region mapping -> file creation/update.

Do not directly trust external source fields as internal canonical values.

## Notification Center v1

`apps.notifications.Notification` is the shared personal in-app event summary, separate
from Daily Tasks and source-domain state. UUID, protected Workspace/recipient, kind,
Persian title/message, safe internal action_url, optional source_type/source_id, event_key,
nullable read_at and canonical created_at are the only stored fields. No payload JSON,
score, profile settings, contact, address, notes or media are copied. Source metadata is
not a GenericForeignKey and reads never load source objects. Existing deep-link endpoints
remain responsible for current source authorization, including reassignment.

Kinds: match_recommendation, collaboration_request and chat_message have producers.
import_review and voice_review remain reserved service values without producers.
`publish_notification` is the one trusted internal publication entry point; it derives
Workspace from a reloaded recipient under Workspace -> User locks. Inactive, moved or
workspace-less recipients cause a no-op `(None, False)`, never manager fallback.
Customer requests cannot publish, select recipients or change event content.

The database enforces unique (recipient, event_key) and valid kind. Workspace consistency,
field lengths, immutable summary/reference fields and internal path validation are checked
in the service/model. URLs accept only slash-delimited internal route segments, no external
host, query/fragment, encoded slash, dot traversal or scripts. Normal direct/partial/bulk
writes and deletion are guarded; trusted base QuerySet/raw SQL maintenance is outside
application guarantees. Recipient/Workspace history uses PROTECT.

Publication and the authoritative source transition commit in the SAME transaction.
An insertion failure rolls back the source transition (and generation cursor); the existing
background retry/recovery can retry the whole operation. There is no notification queue,
outbox, delivery worker or GET-time repair scan. Workspace serialization plus the unique
DB key makes concurrent normal duplicate publication return one row and one created flag.
First publication wins: retry does not replace content or reset read state.

Recommendation creation publishes once to its viewer. Only the existing lifecycle's actual
rejected/done -> new reactivation publishes again. The shared lifecycle marks that transition;
generation publishes after its batch write with the durable work ID in the event key.
Direct single-pair lifecycle commands use the persisted last_evaluated_at transition marker,
not a fresh publication timestamp. Created events use a fixed recommendation-ID key. No new
reactivation definition, score-change inference or recommendation counter is introduced.
Ordinary evaluation, seen score improvement, detail opens and manual actions emit nothing.
Two owner-viewers retain independent notifications, never sibling scores or identities.
Batch publication stays within existing 25-pair/50-viewer bounds; ordinary refreshes add no
notification queries. Notification insertion is synchronous within the background chunk.

Collaboration publication bridges the existing one-time CollaborationEvent in the creation
transaction, keyed by request ID + created. Only the original recipient is notified. Duplicate,
reverse, status/open and restoration paths do not emit events or notifications. Text is generic
Persian and contains neither requester contacts nor source details. No second event lifecycle
is introduced. Historical events are not backfilled by GET or this schema migration.

Read state is only read_at: null means unread. Explicit read/unread commands are reversible
and same-state idempotent. Read-all updates only the locked recipient's currently unread, source-entitled rows
in one SQL UPDATE and reports affected_count. Reading a notification never marks a source
seen, and opening a source never marks its notification read. Notifications are not inserted
into Daily Tasks, and the two unread/action counts are intentionally independent.

Endpoints:
- GET `/api/v1/notifications/`: status=unread (default), read or all; optional kind; page.
- GET `/api/v1/notifications/<uuid>/`: no mutation.
- POST `/api/v1/notifications/<uuid>/read/`: empty object.
- POST `/api/v1/notifications/<uuid>/unread/`: empty object.
- POST `/api/v1/notifications/read-all/`: empty object, no optional kind filter in v1.
- GET `/api/v1/notifications/unread-count/`: efficient COUNT, no source loading.

List ordering is created_at descending then UUID descending, DB-paginated at 50.
Indexes cover recipient/read_at/created_at and recipient/kind/created_at; the unique key
also begins with recipient. API output contains id/kind/title/message/action_url/is_read,
created_at_display, created_date, created_time and read_at_display using common.jalali.
No raw canonical dates, event keys, recipient/Workspace internals or source payload appear.
Jalali dates, Persian display names/digits and 24-hour time reuse the centralized adapter.

External push/email/SMS, device tokens, delivery receipts, preferences/quiet hours,
importer/crawler, voice review, Draft/Staging and Deal workflows are not implemented here.

## Internal Chat Phase 1 — private text conversations

`apps.chat` adds Conversation and Message only. A Conversation has a UUID, protected
Workspace and two protected, distinct User references in canonical UUID order, two nullable
read timestamps, and creation/activity timestamps. Database pair uniqueness and ordered-pair
checks back Workspace-first transactions: opposite-direction creation returns the same row.
All five active customer roles may participate; both users must remain active in the same
active, Team-capable Workspace (Phase 4A.2 below). Inactive/moved participants make the conversation inaccessible without
deleting history. Restoration of valid participant state exposes that same history again.

Messages have UUID, protected Conversation/sender, plain text and an aware created_at.
Text is trimmed and limited to 4,000 characters. Phase 3A below allows a single attachment
instead of or alongside text. No edits/deletes exist.
Services derive sender and Workspace, revalidate current participants and write atomically.
Normal direct/bulk writes are guarded; raw SQL/base QuerySet maintenance remains trusted
and outside service guarantees. References are immutable and history is protected.

Endpoints:
- GET/POST `/api/v1/chat/conversations/`; POST accepts only participant_id.
- GET `/api/v1/chat/conversations/<uuid>/`.
- GET/POST `/api/v1/chat/conversations/<uuid>/messages/`; POST accepts text and optional attachment.
- POST `/api/v1/chat/conversations/<uuid>/read/`; empty object.

GET never advances read state. Explicit read records the current last-message timestamp
for only the caller; repeat reads are idempotent and do not reorder the conversation.
Unread counts exclude the caller's own messages. Sending does not mark earlier received
messages read. Under the Workspace lock, message times increase strictly (one microsecond
past the preceding message on a clock tie/rollback), so later sends cannot fall behind a
read watermark. There are no per-message receipts or public read ticks.

Conversation lists order activity descending then UUID ascending; history orders oldest
first by created_at then UUID. Both use database page-number pagination at 50. List rows
join participant identities and use correlated latest-message/unread subqueries, not
per-conversation queries. Preview is at most 120 characters. Professional identity exposes
only id/username/first_name/last_name/role. All display times use common.jalali; no canonical
Gregorian timestamps or read markers are returned.

Each successfully created Message publishes one generic Persian chat_message Notification
to the other participant in the SAME transaction, keyed `chat-message:<message-id>:created`.
The existing publish_notification service deduplicates retries for that message. No message
body, phone or CRM data is copied. The internal link targets the authorized conversation.
A repeated send POST represents a new Message; notification retry is not send deduplication.
Chat read state and Notification read state are independent in both directions.

Later completed phases below add realtime, image/file/voice attachments, General Group
and announcements. Not implemented: presence, typing, video, reactions,
edit/delete, forwarding, custom groups, search, pins, mute/archive,
blocking, external users or push/email/SMS.

## Internal Chat Phase 2A — realtime delivery

The shared Chat send service is the authoritative Message write path. POST an empty object to
`/api/v1/chat/conversations/<uuid>/realtime-ticket/` using normal customer JWT authentication.
The no-store response contains a signed 90-second bearer ticket bound to user UUID,
Workspace UUID and Conversation UUID, with no JWT, contacts or message data. The ticket
is reusable during its short handshake lifetime (not a persisted/one-time token).
Connect to `/ws/chat/conversations/<uuid>/?ticket=<ticket>` over WSS. Treat the ticket as
a short-lived credential; deployment access logs must redact WebSocket query strings.
Never place the API JWT in the WebSocket URL. TLS and an explicit origin allowlist are
deployment requirements. Invalid credentials and inaccessible Conversations fail closed.

Channels routes only Chat WebSockets alongside the existing Django HTTP ASGI application;
WSGI is unchanged. Set CHAT_WEBSOCKET_ORIGINS to comma-separated exact browser origins,
including scheme and port; empty denies all. Non-test channel layers use channels_redis
with CHAT_REDIS_URL, falling back to the existing environment-backed CELERY_BROKER_URL,
and a separate homban-chat key prefix. No credentials are stored in code. Run the ASGI
application with a WebSocket-capable ASGI server and Redis; deployment itself is not part
of this feature. Tests use an isolated in-memory layer and do not require Redis.

Each socket joins only its authorized Conversation group. Ticket claims are rechecked
against current active user/Workspace/participant state through existing Chat services.
Each event repeats that authorization before loading/serializing its Message; revoked
connections close without receiving message data. Ticket expiry limits new connections;
an existing socket stays usable only while its current participant authorization holds.
Disconnect removes group membership. Binary frames close with policy violation;
text sends follow Phase 2B below. Socket activity never marks anything read.

The existing send service registers one fanout callback after its OUTERMOST transaction
commits. Rollback emits nothing. Redis carries only Conversation/Message IDs. Authorized
sockets receive `type: chat.message`, conversation_id, and the existing message representation:
id, text, viewer-specific is_own and Jalali created_at_display. Both participants/tabs may
receive it; no separate sender profile or private fields are introduced. Message and
Notification insertion still occurs exactly once in the shared service transaction.
Realtime receipt neither advances Chat read watermarks nor reads Notifications.

Delivery is best effort, without durable replay, delivery acknowledgement or an outbox.
Redis connection/timeouts are logged without body/ticket data; unexpected callback errors
are logged with tracebacks by Django's robust on_commit handling. Neither makes an already
committed send appear unsuccessful. Clients must recover missed events using paginated
REST history, reconcile by Message UUID, and order by canonical history rather than assume
network arrival order. No guarantee of delivery during disconnects or process failure.

Dependencies added: channels 4.3.2, channels-redis 4.3.0 and its msgpack 1.2.3 dependency;
existing Redis/Django dependencies are unchanged. Phase 2A added no schema migration,
frontend or additional Notification producer. Voice, General Group and announcements
are implemented in later phases below; typing, presence, receipts, video and reactions
remain unimplemented.

### Phase 2B — WebSocket text sending

The authorized socket accepts exactly `{"type":"chat.send","text":"سلام"}`.
REST and WebSocket both use `send_message`; a synchronous database bridge rechecks current
user, Workspace and participant access before invoking it. No client ownership fields are
accepted. Existing text validation, Notification publication and after-commit fanout apply.
After durable creation, `chat.send.ack` contains only `message_id`; it acknowledges the send,
not recipient delivery or reading. The authoritative payload remains `chat.message`.
Invalid input returns Persian `chat.error` with `invalid_message` or `unsupported_command`
and leaves the socket open. Unexpected service failures are logged and return `send_failed`
without internal details; revoked authorization closes with 4403. Read state is unchanged.
There is no retry deduplication key: each successful send command creates one Message.

### Phase 3A — one private image/file attachment

Message stores one optional private FileField plus safe display filename, validated MIME
type and measured byte size. No separate attachment/gallery model or speculative indexes.
Database checks require text or an attachment, and coherent attachment metadata/size.
The same `send_message` service handles text-only, attachment-only and combined messages.
REST accepts multipart `text` and `attachment`; duplicate/unknown fields are rejected.
WebSocket `chat.send` remains text-only; binary uploads and attachment fields are rejected.

Allowed: JPEG/PNG/WebP images up to 10 MiB, PDF and UTF-8 plain text up to 20 MiB. Extension
and declared MIME must agree with inspected content. Pillow verifies/decodes single-frame
images with a 16-million-pixel safety bound; PDF checks only header/EOF envelope, and text
must decode as UTF-8 without binary control characters. These checks are NOT antivirus or
deep PDF validation. No office/archive/executable types or video are supported. Voice support is defined below.
Display filenames remove path components/control characters and are limited to 180 characters.
Storage keys contain only Workspace/Conversation/Message UUIDs, never uploaded filenames.

The Django `chat` storage alias defaults to PrivateChatStorage at CHAT_STORAGE_ROOT (default
private-chat under the project root), separate from public media/static. Never expose this
directory through the web server. It refuses raw URLs; future object storage must use a
private bucket with access only through the service, not public URLs. No CDN/signed URLs.
GET `/api/v1/chat/messages/<uuid>/attachment/` authenticates and rechecks current participants
before opening storage. It streams via FileResponse with validated Content-Type, attachment
disposition for images/general files (voice inline), no-store, nosniff and sandbox headers.
No hierarchy bypass exists.

History, REST creation and the normal realtime Message payload include `attachment` only
when present: kind, filename, content_type, size and that authenticated internal download_url.
No bytes/base64, backend URL or storage path is serialized. Text-only responses stay unchanged.
Notifications remain generic (no filename/content); read state and Jalali formatting are unchanged.

Storage is written before the Message is saved. Failures inside send (including DB/Notification
failure or commit failure) roll back database writes and attempt to delete the uploaded object;
partial local-storage failures also attempt cleanup. Cleanup failures are logged. REST calls
send without an enclosing transaction. Internal upload callers must likewise own the outer
transaction: a later external rollback, process crash or storage outage can leave an orphan;
there is no distributed transaction or automatic orphan sweeper. No successful Message is
returned on storage failure. Existing after-commit fanout runs once and remains best-effort.

Pillow is the only added dependency. Migration chat/0002_message_attachment preserves old
text messages. No thumbnail/resizing pipeline, multi-attachment, OCR, antivirus, video,
edit/delete or reactions are implemented. General Group and announcements are implemented below.


### Phase 3B — private Voice Messages

Voice reuses the single Message attachment and authoritative `send_message` service.
The deliberately narrow format is Ogg/Opus (`audio/ogg`, `.ogg`/`.oga`), single-stream
mono/stereo mapping family 0. WebM, MP3 and MP4 are not accepted: safely checking their
containers/duration is deferred rather than adding codecs or a media-processing stack.
Maximum size is 25 MiB; duration must be positive and at most 600 seconds before rounding.
Mutagen 1.47 provides container/header parsing. Bounded checks verify every page CRC,
sequence/EOS, packet framing and sample-position consistency. Duration derives from
48 kHz granules/pre-skip, using integer arithmetic and rounding fractions up to seconds.
This is container/framing validation, not full audio decoding or antivirus scanning.
Chained/multiplexed streams and packets/comments exceeding 64 KiB are rejected.

Migration chat/0003_voice_duration adds only nullable duration and corresponding constraints.
The validated persisted MIME determines explicit API `kind=voice`; no redundant kind column
or separate VoiceMessage model exists. Non-voice duration must be NULL; voice requires 1..600.
Clients may submit only text/attachment, never trusted kind, duration, MIME or storage metadata.
Text may accompany voice. Image/file representations remain unchanged; voice metadata adds
`duration_seconds`. No bytes/base64 or private storage paths are returned.

REST multipart upload only; WebSocket send stays text-only. Existing private Django storage,
current participant authorization and streaming attachment endpoint are reused. Voice uses
inline disposition and validated audio Content-Type; no-store/nosniff/sandbox remain intact.
FileResponse supports sequential playback/download; custom byte-range seeking is not provided.
General files retain attachment disposition. Playback changes no read markers or Notifications.
Existing generic Notification and after-commit fanout run once. Jalali output is unchanged.
The existing cleanup guarantee and process/outer-rollback/storage-outage limitations apply.
No STT, transcription, AI, Voice-to-CRM, transcoding, waveform, recording frontend or AV exists.

### Phase 4A — official Workspace announcements

Each Workspace has one logical official announcement channel, without a Channel row or
customer-configurable channels. Announcement stores UUID, protected Workspace/author, text
and canonical aware created_at. Text is trimmed, required and limited to 4,000 characters.
Announcements are append-only through the service and API; no edit/delete or replies exist.

All current active customer roles in a Team-capable Workspace may read its history.
Current Workspace Chat authorities may publish and manage delegation (Phase 4A.2 below).
Only active same-Workspace Range Managers and Secretaries may be delegated publishing.
Consultants and customer Admins cannot publish. Owner/staff/superuser flags grant nothing.
AnnouncementPublisher stores UUID, protected Workspace/user and created_at, with database
Workspace/user uniqueness. Identity is immutable. Delegation POST is idempotent (201 new,
200 existing); explicit authorized revocation deletes the permission, not announcement history.
Inactive/moved/role-changed delegates cannot publish; their retained permission is rechecked
against current state on every action and is not automatically deleted. Current managers
may revoke retained invalid delegations. Private Conversation access remains unchanged.

GET/POST `/api/v1/chat/announcements/` reads/publishes. GET/POST
`/api/v1/chat/announcement-publishers/` and DELETE its `<uuid>/` manage permissions, only for
Workspace Chat authorities. Client inputs are text or user_id respectively, never
Workspace/author/time.
Both lists use database pagination (50), newest created_at first then UUID ascending, joined
safe professional identities and centralized Jalali created_at_display. Historical identities
are null if their user has moved to another Workspace; history itself remains in its original
Workspace. GET does not alter any read state. No per-user announcement read records exist.

Publishing holds the existing Workspace-first lock and creates the Announcement and generic
Persian `announcement` Notifications in one transaction. Recipients are current active customer
members, excluding the publisher, discovered in keyset batches of 100. No full member list is
materialized; transaction work still scales with recipient count. Existing Notification service
rechecks recipients and deduplicates `announcement:<uuid>:created` per recipient. Publication
errors roll back all rows, never silently leave partial notifications. Notifications contain no
announcement body/contact data and link to the announcement list. A second publish request
is a new Announcement; retrying a notification for the same Announcement is deduplicated.

Migrations chat/0004_announcements and notifications/0002_announcements add the two models
and Notification kind/constraint only. Standard service-only ORM guards apply; raw SQL/base
QuerySet bypasses are privileged internal operations, not supported application write paths.
No dependencies were added. Phase 4A.1 below adds separate purpose-bound realtime delivery;
private Conversation sockets remain unchanged. REST history and Notification Center remain
available independently of realtime.
General Group is implemented separately below. Announcement replies, threads, comments,
reactions, media, mentions, targeting, receipts, pinning, scheduling, edit/delete and
frontend remain unimplemented.

### Phase 4A.1 — read-only announcement realtime

POST an empty object to `/api/v1/chat/announcements/realtime-ticket/` with normal customer
authentication. The no-store response contains a 90-second signed bearer ticket bound to
user, Workspace and `purpose=announcement`, using salt `homban.chat.announcements.websocket.v1`.
Private Conversation tickets are not interchangeable. No JWT/body/contact data is in the ticket.
All active customer roles may subscribe; publisher delegation is not required.

`/ws/chat/announcements/?ticket=...` joins only `chat.announcements.<workspace_uuid_hex>`.
The existing explicit Chat origin allowlist applies; an empty allowlist denies connections.
Use WSS and redact ticket query strings from access logs as with private Chat. Handshake
expiry is 90 seconds; established sockets instead recheck current authorization on every event.
The dedicated consumer reloads current active user/Workspace/role on connect and each delivery,
and loads only an Announcement belonging to that Workspace. Revoked membership closes with
4403 before payload delivery. Moved author identity follows the existing REST privacy rule.

The existing publish service schedules exactly one robust on_commit callback after all
Notifications succeed. Only the outermost commit triggers delivery; rollback emits nothing.
Internal events contain type, Workspace ID and Announcement ID only. Consumers reload and
return `{"type":"chat.announcement","announcement":<announcement_data>}` with exactly the
REST-safe identity/text/Jalali representation and no Workspace field or raw Gregorian time.
Publisher sockets may receive the event although publisher Notifications remain excluded.
No new Announcement/Notification/read-state write occurs in the socket.

Text input returns a safe Persian unsupported-command error; binary input closes with 1008.
REST remains the only announcement write path. Disconnect removes group membership.
Redis connection/timeouts log a safe warning; unexpected callbacks use Django's robust
logging. Delivery failures cannot undo committed Announcements or Notifications. Delivery
is best-effort: REST history and Notification Center remain recovery sources, with no replay,
outbox, durable event log, reconnect backfill, receipt, targeting or General Group. No schema,
dependency, origin setting or private Conversation consumer changes are introduced.


### Chat Team-only compatibility policy (Phase 4A.2)

Current availability supersedes the Phase 4A.2 heuristic: F1 uses the distinct Chat-family
capability. Team is eligible without manager presence; Personal/NULL deny private,
announcement and General Group reads/writes/media/tickets/socket access. History is retained.
Capability entitlement is separate from C1 authority, topology and participant privacy.
The shared Workspace-first Chat boundary retains activity and current-state checks;
no cached ticket claim grants continued access. C1 governs administration, while
eligible explicit delegation remains publishing-only.

Delegation remains limited to active same-Workspace Range Managers/Secretaries and is not
needed for current authorities. Existing delegation rows are preserved until explicit
revocation. Authority never grants access to another user's private conversation.
`customer_type`, workspace ownership, staff and superuser flags grant no Chat authority.
No schema, dependency, ticket/protocol or notification/read lifecycle change is introduced.
Chat (F1), Collaboration (F2) and cross-consultant Matching (F3) use central Team-only
capabilities. Own Matching remains Core; Daily Tasks is Core and composes capability-filtered source projections (F4).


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
C1 Workspace Chat Authority changes settings. Owner/staff/superuser/customer_type confer no bypass. Authority transitions are
immediate without changing enabled state. Personal/NULL mode denies all access but retains
state/history; Team restores eligibility if still enabled, subject to existing access checks. Private Chat and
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
Disabling the group, losing Chat capability, deactivation or moving Workspace revokes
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
unchanged; F1 now enforces `general_group` independently of C1 authority.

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
Existing structural edits may invalidate authority (manager removal, deactivation,
or a second Range without a unique Agency Manager). The authorized write returns
its saved result; subsequent requests resolve current state and fail closed. No
auto-repair/succession or topology enforcement is added. Creating an active
managerless Range can therefore require a later controlled repair workflow; ordinary
global APIs cannot bootstrap/repair an already invalid topology.
No capability layer, schema migration or Personal setup workflow is introduced.
Other domains and canonical geography remain unchanged.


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


### IM2 value interpretation

Import normalization changes mapped candidate data only, never persisted source
values. Persian/Arabic digits become ASCII in typed values. Decimal dot or Arabic
U+066B is supported; comma, Arabic U+066C, or single Unicode whitespace separators
are accepted only as consistent groups of three digits after a 1-3 digit nonzero
leading group. Decimal comma, mixed separators, scientific notation, NaN/Infinity,
unsafe precision and unit-bearing values are rejected with issues. Financial fields
retain the canonical toman unit: rial/toman labels and thousand/million/billion
suffixes never trigger multiplication. Area is numeric square meters only.

Decimal output is exact text without float conversion or rounding. Blank, zero,
false and invalid stay distinct. Boolean spellings: true/false, yes/no (case
insensitive), 1/0, and Persian affirmative/negative forms documented by the parser.
Phones are text: normalize Persian/Arabic digits and whitespace, preserve leading
zeros and an explicitly supplied leading +; no country-code inference. Punctuation,
scientific notation and non-digit phone contents require correction.

Existing row number and separate parsing/import/canonical-input issues remain.
Stable codes include invalid_number, ambiguous_monetary_unit, invalid_boolean,
invalid_phone, numeric_out_of_range, required, invalid_local_reference,
unknown_source_column, unknown_or_protected_destination and duplicate_destination.
Malformed geography retains invalid_value with UUID correction guidance. Formula,
date, empty and ragged-row skip codes remain. Issues explain correction in Persian
without repeating source values. Parseable incomplete rows still stage as draft
with issues; canonical DS2 validation remains authoritative.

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
