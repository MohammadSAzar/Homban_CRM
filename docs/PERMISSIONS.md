# Homban Permissions

## TARGET Personal/Team authorization model — not yet centrally implemented
Workspace is the tenant boundary; customer_type is purchaser metadata, not entitlement.
workspace_mode is personal/team; NULL is unresolved transition state, not a third mode.
GET `/api/v1/auth/me/` exposes it read-only without changing authentication or access.

Target permission evaluation:
authentication → Workspace isolation → product capability → Workspace Authority / role
→ organizational scope → ownership → action → sensitive-field visibility.

Personal is one consultant using Core features, with no organizational management, Chat,
Announcements, General Group, Collaboration or cross-consultant matching/pass. Team has
at least one Range: single-team Workspace authority is its Range Manager; multi-team
authority is an Agency Manager above managed Ranges. C1-C4 implement authority
resolution/consumption; D2d-2 enforces customer User/Range topology mutations. Central
capability gating remains planned. Mode storage alone does not gate features.

Workspace Authority will not bypass these privacy boundaries:

- Private Chat: current participants only.
- ManualTask/Calendar: owner only.
- Notification Center: recipient only.
- MatchingProfile: owner only.
- Saved recommendations: current viewer ownership.
- Collaboration: current participants only.
- Restricted contacts and sibling scoring: existing visibility restrictions still apply.

is_workspace_owner is purchaser/primary identity, not target operational authorization.
C4 removes owner-based broad Range and roster reads; owner lifecycle protection remains. Staff/superuser status is not customer authority.

## CURRENT IMPLEMENTED PERMISSIONS
Domain sections below describe current behavior unless explicitly marked future. Chat
and Collaboration use central Team-only capabilities, as does cross-consultant Matching.
Own Matching remains Core; Daily Tasks is Core and composes capability-filtered source projections (F4). NULL mode does not deny authentication.

Current general authorization layers (domain-specific policies apply):
1. Authentication
2. Workspace isolation
3. Role
4. Organizational scope
5. Object ownership/assignment
6. Action
7. Field-level sensitivity

Never expose restricted data and merely hide it in the frontend.

Customer login must first resolve an active workspace, then validate credentials
only within it. Never fall back to a global username search. Development may select
the workspace by `X-Workspace-Slug`; deployed host configuration takes precedence.
This selector is not authorization. Inactive users/workspaces and workspace-less
users are rejected. Staff/superuser flags do not bypass customer membership checks.
JWT and `/me/` use UUID identity and current database membership; roles are not
trusted from claims. See [ADR 0003](decisions/0003-workspace-scoped-username.md).

## Current Agency Manager role and legacy broad expectations
Scope:
- Entire workspace

Legacy broad expectations (implemented only where domain policy below says so):
- Manage organizational structure
- Create/manage range managers
- Create/manage consultants
- Manage ranges
- Manage workspace regions/configuration
- View/manage files and customers across workspace
- Future Deal administration
- Future Custom Admin delegation
- Manage general-group availability
- Manage announcement posting permissions

Exact delete/archive policies will be defined per entity.

## Range manager
Scope:
- Own range for management actions

Within own range:
- Broad create/view/update/manage permissions as later specified

Outside own range:
- May view file/customer information needed for matching/pass
- Must not see restricted contact information such as phone numbers
- Must not manage records from other ranges unless a future explicit permission grants it

May create consultants for own range.

## Consultant
Scope:
- Own assigned operational records

Can:
- Create files/customers
- Automatically receive assignment to newly created manual records
- Manage records assigned to self, subject to future status rules
- View matching candidates belonging to other consultants as needed for pass/collaboration

Cannot:
- Access contact phone numbers or other sensitive contact data for records not assigned to self
- Manage another consultant's records by default

## Secretary
Not fully specified yet.

Current explicit announcement delegation is supported. Future wider delegation must use
the central Workspace Authority policy, not purchaser identity.

Do not assume secretary has broad data access until specified.

## Admin
Product-level delegated workspace admin role.

A future configurable bundle must be explicitly delegated under Workspace Authority.
It is not implemented; customer Admin is not an unrestricted superuser.

## Workspace owner
`is_workspace_owner` identifies the purchaser/primary user.

It is not itself a job role.

Ownership grants no User/Range administrative or visibility authority. Purchasers remain
protected lifecycle targets; that protection does not grant the actor permissions.

## Organizational user API policy
This feature's explicit policy takes precedence over broad future capabilities:

| Actor | Visible users | Creation | Updates and activation |
| --- | --- | --- | --- |
| Resolved Workspace Authority | Entire own workspace | Range manager, consultant, secretary, admin | Same-workspace users except protected targets |
| Non-authority Range manager | Self and consultants in exactly one active own range | Consultant automatically assigned to that range | Only those consultants, except workspace owners; no range selection |
| Consultant, secretary, admin | None through management endpoints | Denied | Denied |

Protected targets are self, current Workspace Authority, all Agency Managers (conservative
legacy lifecycle protection), and workspace owners. D2d-2 exposes a separate atomic
Agency replacement workflow; outgoing owner Agency replacement remains blocked.
They may be viewed within the actor's scope but not edited/deactivated through this
API. Ownership and Django staff/superuser status never grant management permissions.
Self-service `/auth/me/` retains its existing read-only behavior.

Workspace is always derived from the authenticated user. Body fields cannot override
it; workspace headers/query parameters cannot change management scope. Foreign and
missing user UUIDs return the same 404 response for permitted actors. Range IDs are
resolved only in the actor's workspace; foreign/unknown/inactive ranges share a
generic validation error. An invalid/ambiguous range-manager scope allows only self
visibility and prevents consultant management.

Updates allow first_name, last_name, phone_number, is_active, and consultant range
assignment by Workspace Authority. Username, role, workspace, is_workspace_owner,
password, Django flags, groups, and permissions are rejected on update rather than
silently ignored. Creation uses an explicit field allowlist; extra fields are rejected.
No hard delete or password-reset endpoint is included. Protected lifecycle operations
are deferred to an explicitly designed administrative workflow.

User/password/range writes are transactional services that recheck current actor
state and scope. Workspace-row locking serializes these management writes within a
workspace; row locks protect the actor, target, and selected range/membership where
needed. This is not a universal guarantee for arbitrary direct ORM writes elsewhere.

Responses include only id, username, first_name, last_name, phone_number, role,
Persian role_display, is_active, is_workspace_owner, consultant range (id/name or
null), and managed_ranges (id/name). No password/hash, email, Django permission
internals, backend identity, or token data is returned. Related ranges are scoped
to the same workspace even when reading inconsistent legacy relationships.

## Range API policy

| Actor | Range reads | Structural writes | Membership writes |
| --- | --- | --- | --- |
| Resolved Workspace Authority | All own-workspace Ranges | Allowed | Add, explicit move, remove |
| Non-authority Range manager | Assigned Ranges | Denied | Add unassigned consultants/remove own consultants, exactly one active managed Range |
| Consultant | Own membership's Range | Denied | Denied |
| Non-authority secretary/admin/Agency Manager | Denied | Denied | Denied |

Inactive Range reads use the same scope. Rosters are visible to Workspace Authority
and the assigned Range Manager, not ordinary consultants.
Roster/manager summaries expose only id, username, first_name, last_name; no phone,
email, credentials, permission internals, or tokens. Nested manager, Region, roster,
and count queries also enforce workspace consistency for legacy invalid relations.

Only Workspace Authority changes name, manager, activity_scope, is_active, or regions.
Ownership and Django staff/superuser flags never grant structural write access.
Membership services retain protected-target checks: self and workspace-owner users
cannot be reassigned/removed through ordinary membership operations. Consultant role
and same-workspace membership are mandatory. Ownership grants no additional read or write scope; local membership writes remain
restricted to exactly one active managed Range.

The new relationship endpoints permit range managers to add unassigned consultants
and remove own consultants; `/api/v1/users/` permissions are unchanged. Other-Range
consultants and foreign/missing IDs are not revealed by membership writes. Workspace
Authority moves require an explicit matching `from_range`; changes are transactional.
Range.manager allows multiple Ranges per manager in the existing schema. That
schema remains unchanged; D2d-2 structural writes enforce at most one active Range
per manager. Legacy ambiguous active states still block local management.

Existing inactive Region constraints are visible to Workspace Authority and
assigned Range Managers. Ordinary consultants receive only active Regions under
active Cities plus `has_region_constraints`, which remains true for hidden constraints.
New Region assignments reject inactive Regions/Cities. Existing assignments can be
retained/removed. Range deactivation changes no memberships or child/user active flags.
There is no Range hard delete; relationship DELETE only removes RangeMembership.

All writes derive workspace from current authenticated membership. Strict payload
allowlists reject workspace/user privilege overrides. Services use the existing
workspace-then-actor locking order and recheck role, target scope, manager/member
relationships, and Region validity. Direct bulk/SQL writes outside these services
remain unsupported; no new database constraints or signals are introduced.

## Location API policy

All authenticated active customer users with an active workspace may read location
settings and available cities/regions in their workspace. Management requires
the current resolved Workspace Authority, independently of purchaser/owner/staff flags.
Single-team resolves its Range manager; multi-team resolves its unique Agency Manager.
Personal, NULL and invalid topology confer no administration authority.

Location managers may read inactive records. Read-only users see active cities and
active regions with active cities only, including on detail endpoints. Filters can
narrow this scope but cannot broaden it. Deactivation never deletes or cascades
changes to child records. The stored region active flag is independent of city state.

Workspace comes only from the authenticated user's current database membership.
Foreign object UUIDs and missing UUIDs return the same 404. Foreign/missing city
assignments share a generic validation error. Write serializers and services reject
workspace, source, external identifiers, and other fields outside their allowlist.
External-source records cannot be edited or deactivated through ordinary APIs.

Mutation services recheck current actor permission inside a transaction, locking
workspace before actor and affected records. This follows the existing management
write pattern; arbitrary ORM writes outside these services are not covered by it.
Mode changes are non-destructive and never invoke external synchronization.
Region configuration is one Workspace-wide custom OR divar taxonomy, never per Range
or consultant. NULL denotes incomplete setup only; operational configuration rejects
none and NULL. Only resolved Workspace Authority configures the Workspace.
No unrelated operational permissions are broadened; all Regions remain Workspace-owned.

## Sensitive fields
### Customer API policy

Agency managers read/manage all valid Customers in their Workspace. Consultants
read/manage only their own assigned Customers. Range managers read/manage Customers
assigned to consultants in the union of all ACTIVE Ranges they manage. Zero active
Ranges gives no scope. This does not change User Management's exactly-one-Range guard.
Secretary/admin roles have no Customer API access; workspace ownership or Django
staff/superuser flags do not expand operational scope.

Consultants automatically assign new Customers to themselves and may only submit
their own assignee UUID. Agency/range managers must explicitly select an active
same-workspace consultant in their scope. Reassignment follows the same rule and
immediately changes visibility. Authorized managers may still manage existing records
of inactive consultants. All Customer statuses remain readable within actor scope.

Workspace is derived from authenticated server context. Missing, foreign-workspace
and out-of-scope Customer UUIDs return the same 404. There is no cross-owner browsing
surface: name/mobile/description are never returned outside authorized scope. Lists
include name, while mobile and notes are detail-only. Live Matching uses its
own restricted representation. Assignee summaries contain only UUID, username,
first_name and last_name; no phone, password or permission internals are exposed.

Strict payload allowlists reject workspace/code/timestamps and privilege overrides.
Services lock Workspace, current actor and Customer, recheck scope, and reuse domain
validation and preference services. Preferred Regions must belong to the same
Workspace (including their City); new inactive links are rejected, retained inactive
links remain visible. Preferences and reasons are replaced transactionally with the
parent update. all_regions=True stores no explicit links; False requires at least
one. Switching to all clears links atomically; switching to explicit requires supplied
Regions. This does not broaden actor scope or expose cross-owner data.
No Customer hard-delete endpoint exists.

### PropertyFile API policy

The general PropertyFile API is not a workspace-wide Matching browsing surface.
Agency managers read/manage all valid workspace files; consultants read/manage only
their own assigned files. Range managers read/manage files assigned to consultants
in the union of all ACTIVE Ranges they manage, with same-workspace membership checks.
Zero active Ranges gives empty scope; multiple active Ranges are valid here. The
exactly-one-active-Range guard for User Management automatic placement is unchanged.
Inactive/sold/rented/archived files remain accessible within the same authorized scope.

Secretary/admin roles have no access. Workspace ownership and Django staff/superuser
flags do not expand operational permissions. Domain assignment remains consultant-only,
so range-manager users cannot directly receive files. New assignment/reassignment
requires an active consultant in the actor's authorized scope. Existing files of an
inactive consultant remain manageable by an authorized manager without activating them.

Consultant creation auto-assigns self. Agency/range managers explicitly provide
assigned_to; consultants may supply only their own UUID. Agency managers may reassign
within the Workspace; range managers within their active-Range union. Reassignment
immediately changes visibility. Workspace is derived from current authentication,
never body/query/header authority. Out-of-scope/missing files and child IDs return 404.

Authorized detail responses include owner_name, owner_phone and visit_contact_phone.
List responses omit contacts, address, notes, images and reasons. There is no restricted
cross-owner detail/list response in this feature: out-of-scope readers receive no file.
Live Matching uses its own restricted candidate representation. Consultant
summaries expose only UUID, username, first_name and last_name.

Strict write allowlists reject workspace, code, timestamps, source and privilege fields.
Ordinary creation uses manual source. Transactional services lock Workspace before the
current actor and parent file, recheck role/scope and validate assignment/location through
the existing domain. Nested writes use the same parent scope; reason replacement and
image operations are transactional. No file DELETE endpoint exists.

Examples:
- Owner phone
- Customer phone
- Contact person phone
- Potential future personal identifiers

Serializer/API output must be permission-aware.

Where a user lacks permission:
- Prefer omission of the field when practical
- Or explicit masked representation if UX requires it
- Never send the raw value to the frontend

## Cross-workspace isolation
This must be tested aggressively.

No user from Workspace A may:
- Retrieve Workspace B records
- Guess an ID and access Workspace B detail endpoint
- Update/delete Workspace B objects
- View Workspace B contact fields
- Create an object linked to Workspace B entities

## Future permission design
Prefer reusable permission/service/query-scope components over role checks duplicated across views.

Candidate abstractions:
- Workspace scoping mixin
- Role permissions
- Object scope policies
- Contact visibility policy
- Range scope service

Do not prematurely build a highly generic permission framework before real use-cases exist.

### MatchingProfile settings
All active authenticated customer users in an active Workspace may GET/PATCH/reset
only their own base MatchingProfile, including agency managers, range managers,
consultants, secretaries and admins. No additional operational role restriction applies.
Workspace-less internal users are denied; owner/staff/superuser flags grant no bypass
or access to another profile. No profile-owner route or collection is exposed.
Ownership/workspace/timestamps and unknown fields are rejected in payloads; query
parameters cannot select another owner. Services recheck current database membership
and active state while holding Workspace/User locks. Settings disclose no other
user's data and do not change PropertyFile/Customer operational permissions.
Restricted live Matching candidate visibility is separate, as documented below.

### Live Matching v1
Matching POSTs require operational authorization on the fixed Customer/PropertyFile
source, rechecked against current database state. Agency managers retain workspace
scope, range managers the union of their active managed Ranges, and consultants own
sources only. Secretary/admin denial remains; owner/staff/superuser flags do not expand
scope. Out-of-scope/foreign sources return 404 without creating a profile.
After authorization, candidate discovery is intentionally Workspace-wide across
consultants and Ranges. Every candidate receives the same restricted Matching output,
including owned candidates. Customer names/mobile, all contacts/addresses/notes,
images, valuable reasons and assignee identity are omitted. No operational detail
serializer is reused. This grants no access to the corresponding operational detail API.
Viewer-owned base settings and validated in-memory overrides determine results.
Temporary «خط قرمز» and overrides never grant permissions or persist. No standalone
Workspace-wide browse endpoint exists. These live calls do not persist recommendations. See DOMAIN for
exact age applicability, criterion checks, pagination and the 1,000-candidate cap.

### Saved recommendation lifecycle
MatchRecommendation belongs to a consultant who owns at least one side of the pair
in the same Workspace. Agency/range-manager scope, ownership flags and staff/superuser
flags grant no extra saved-recommendation rights. Each owner of a two-consultant pair
may have an independent projection evaluated with their own base profile.
Manual actions are viewer-only and check current database ownership/account state.
Done requires ownership of BOTH sources; seen/rejected remain reversible. A seen
action is an actual detail-open event and records the score baseline without scoring.
Manual actions cannot supply score, validity, viewer, source IDs or evaluation metadata.

Losing both sources through reassignment does not block reassignment or delete history.
Reconciliation invalidates the viewer association while retaining manual status and
historical metadata. Current-owner query scopes exclude former owners immediately;
their guessed recommendation IDs fail closed and manual actions are denied. Retained
rows grant no access to newly unauthorized source/contact data. Internal services
return domain models, not customer-facing payloads; feed/detail callers must
use scoped queries plus restricted serialization. The Daily Tasks API below does so.
Automatic generation and participant-only collaboration are described below.
Operational and live Matching permissions are unchanged.

### Automatic recommendation workers
Source events are Workspace-scoped internal work. Only current consultant owners of
one or both sources are evaluated, each with their own profile; profile-change work
affects only that viewer. File/Customer changes may affect both owners. Range boundaries
do not restrict same-Workspace candidate discovery. No agency/staff/owner flag creates
third-party recommendations. Inactive or former viewers are invalidated, not deleted.
Active access checks current ownership immediately, even before queued reconciliation.
No source/contact data or profile settings are placed in queue payloads or outbox rows.
The batch persistence sink is private, reuses lifecycle transitions and runs under
Workspace/source locks; it is not an alternate API write path. Recovery is internal-only.
Consultants do not manage jobs, refresh modes or validity flags. Workers add no daily
feed, reminder/task, frontend or deal workflow. Collaboration has a separate boundary.

### CollaborationRequest v1
Only current active consultant owners of opposite sides of a same-Workspace active pair
may submit from their own saved recommendation or an authorized signed Live Matching
reference. Agency/range authority, Workspace owner, staff and superuser flags do not bypass
participation. Source reauthorization occurs under Workspace-first locking. Live references
expire after five minutes and bind the actor/Workspace/pair plus a keyed ownership
fingerprint; they disclose no other consultant identity, contacts or score.

The original requester and recipient share one unordered-pair request, including reverse
submissions and accepted/rejected history. Both see professional ID/username/name/role,
but never consultant phones. Only recipient controls seen/accepted/rejected; incoming new
detail opens mark seen. Requester cannot impersonate recipient. All inputs are strict.
No general collaboration listing, delete or unrestricted update exists; unrelated/foreign UUIDs fail closed.

Valid detail uses one restricted pair shape for both participants: no Customer name/mobile,
owner/visit contacts, addresses, notes, media or private reasons. No scores/profile/runtime
settings appear in any collaboration response or event. Collaboration never grants access
to another consultant's operational detail API. On reassignment/inactivity, history remains
but pair details are null and manual actions are denied immediately. Cross-Workspace
relationship changes deny the entire response. Restoration preserves recipient status.
One durable creation event is for the original recipient only; no repeat/restoration spam.
Daily Tasks reuses this authorization boundary. Frontend, external notification delivery and
visit/negotiation/commission/outcome workflows remain absent; personal reminders and in-app notifications are below.

### Daily Tasks / Suggested Program
All active customer roles in an active Workspace may use Daily Tasks for their own
ManualTasks. Only consultants receive Matching/Collaboration items and may use their
detail/actions. Other roles requesting those feed types receive no items; their detail
access remains denied. Agency/range authority, purchaser ownership and staff/superuser
flags never bypass these boundaries. Recommendations use current viewer ownership scope, including historical filters;
no sibling viewer score, status, profile or breakdown is accessible. Collaboration uses
original participant scope and current authoritative validity. Invalid participant history
retains professional identities/status but hides source data and denies response actions.
Incoming and sent cards are distinct; only the recipient changes collaboration status.

Recommendation detail recalculates only its own viewer's one pair with base settings and
records viewing. Manual actions cannot set scores, validity, sources, ownership or profile.
All recommendation and collaboration source representations remain restricted: no Customer
name/mobile, owner/visit contacts, address, notes, media, reasons or assignee internals.
Collaboration never exposes Matching scores/settings, even to an owner of either source.

Weak-preview endpoints retain operational source authorization and Workspace-wide candidate
scope of Live Matching. Only eligible below-threshold pairs are returned, using the same
restricted representation for owned and cross-owner candidates. No recommendation/work/event
is created by preview. Signed collaboration references retain the existing expiry, ownership
fingerprint and current participant revalidation; weak scores are not stored in collaboration.

### ManualTask / Calendar
Every active authenticated customer role may create/read/edit/change status only on their
own tasks in their current active Workspace. Hierarchy, purchaser ownership, staff and
superuser flags grant no access to anyone else's tasks. Workspace-less/internal users are
denied. Guessed foreign/non-owner UUIDs return not found. Owner and Workspace come from
current authenticated state under Workspace-first locking and cannot be overridden.
Manual task status changes use a dedicated strict endpoint; no arbitrary status PATCH or
delete exists. Calendar/list queries are owner- and Workspace-scoped before date filters.
Daily manual detail/status reuse these same services, without granting Matching access.
All timestamps on this surface use the centralized Persian/Jalali display boundary;
internal canonical datetime storage is never exposed as a calendar display field.

### Notification Center
All five active customer roles may list/retrieve/count and mark read/unread only their own
notifications in their current active Workspace. Workspace-less/internal users are denied.
Agency/Range hierarchy, purchaser ownership, staff and superuser flags grant no bypass.
Guessed foreign/non-recipient UUIDs return not found. Read-all is recipient/Workspace scoped.
No customer creation, editing, delete or archive endpoint exists. Domain producers alone
publish; recipient state is authoritatively rechecked under Workspace-first locking.

Persisted summaries are intentionally generic, without contacts, notes, addresses, media,
scores, profiles or other-owner identity. No source objects are loaded in notification reads.
A link grants no source access: the target endpoint revalidates current operational/viewer/
participant authorization. Notification read state is independent of source seen/status.
All dates use the shared Persian/Jalali boundary; event keys and internal ownership are hidden.

### Private Chat Phase 1
All five active customer roles may open private conversations with another active user in
the same active, Team-capable Workspace (Phase 4A.2 below). Only the two current participants may list/read/send/mark read.
Agency/Range hierarchy, workspace ownership, staff and superuser confer no bypass.
Workspace-less users are denied; foreign, unrelated, or no-longer-valid conversation UUIDs
return not found. Both participant Workspace memberships and active states are checked on
every access. Deactivation/reassignment hides retained history rather than deleting it.
Clients cannot choose Workspace, sender, canonical participant slots, read markers or dates.
GET is non-mutating; explicit read changes only the caller's marker. No edit/delete exists.
Only approved professional identity and private chat content are returned to participants;
no phone/security/CRM fields. Generic recipient-only notifications omit message content and
reuse the existing independent read lifecycle. Chat dates use centralized Jalali presentation.

### Chat realtime delivery
The authenticated empty-body realtime-ticket POST reuses exactly the private Conversation
scope. A signed 90-second ticket selects only its issuing user, Workspace and Conversation;
it grants no hierarchy/owner/staff bypass. Browser origins require explicit allowlisting.
Connect and each delivered event recheck current database authorization through Chat services.
Inactive/moved users or invalid participants receive no Message payload. Only Message IDs
travel through the internal group; authorized sockets receive the existing allowlisted Chat
message representation, including text and Jalali display time. No JWT travels in the URL.
Tickets are short-lived bearer credentials, so WebSocket query strings must not enter logs.
The socket accepts only `chat.send` text commands, using the same authoritative service as
REST. Every send rechecks current user/Workspace/participant access; clients cannot choose
sender or Conversation. No hierarchy bypass or read-state commands exist. ACK confirms
durable creation only; Notification behavior and read markers are unchanged.

### Chat image/file attachments
REST uploads use the same current participant authorization and send service. Only one
attachment is accepted; clients cannot supply sender, path, MIME metadata or byte size fields.
The authenticated attachment GET rechecks active Workspace and both participants before
opening private storage. Manager/owner/staff/superuser privileges never bypass membership.
Neither history nor realtime exposes a raw storage path/public URL. Downloads are forced
attachments for images/general files (voice streams inline), with no-store/nosniff headers; Notifications omit filenames and contents.
WebSocket uploads remain unsupported. Read state and Jalali timestamps are unchanged.


### Chat Voice Messages
Ogg/Opus voice uploads share the same service, Workspace and participant-only permissions.
Duration/kind are server-derived; client metadata overrides are rejected. Playback uses the
same private attachment endpoint and rechecks current access before storage is opened.
No public URL or privileged-role bypass exists. REST uploads only; WebSocket sends remain
text-only and receive safe voice metadata through normal fanout. Playback does not mark
Conversation or Notification read. No transcription, AI or Voice-to-CRM access is introduced.

### Official announcements (Chat Phase 4A)
All five current active customer roles may read only their active Workspace's logical official
channel when Chat is Team-capable. Current Workspace Chat authorities may publish and manage
publisher delegation; non-authority Range Managers/Secretaries may publish while delegated.
Customer Admins/Consultants
cannot publish, and no owner/staff/superuser flag bypasses these rules. Current authority identity
follows the C2 central resolver integration below. Delegation is unique/idempotent, revocable and cannot change
Workspace/user identity. Inactive, moved or role-ineligible users fail current-state checks even
when an old delegation remains. Private Chat privacy is unaffected.

Announcement author and Workspace are server-derived. Lists are Workspace-scoped and
paginated; only safe professional identity and Jalali time are returned. Moved users' identities
are omitted from retained history/delegation responses. Announcement body is visible only in
its original Workspace, never copied into Notifications. Generic notifications go atomically
to current eligible members except publisher, using recipient-scoped event deduplication.
GET changes no read state. Announcement edits/deletes, media, targeting and read receipts
are unavailable. Phase 4A.1 adds the read-only announcement WebSocket described below.

### Announcement realtime (Phase 4A.1)
All active customer roles can request the empty-body announcement realtime-ticket POST and
subscribe to their Workspace stream, independently of publishing permission. A distinct signed
90-second user/Workspace/purpose ticket is mandatory; private Conversation tickets and raw JWT
query parameters are rejected. Existing Chat origin allowlisting applies and fails closed empty.
Current user activity, Workspace membership/activity and valid role are rechecked on connect
and every delivery; staff/owner flags grant no bypass. Event IDs are verified against the same
Workspace before REST-safe Announcement serialization, including moved-author privacy.
Announcement sockets cannot publish, delegate or mutate read state. Publisher may receive
realtime while still receiving no self-Notification. Delivery is after commit and best-effort;
REST history and Notification Center remain independent recovery sources. No replay or receipts.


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


### IM2 read-path security

Template and field-guide GET routes apply the same current active actor, Workspace,
staging capability and canonical creation-role checks as imports. Inputs accept
only one entity_type; unknown/protected and repeated query parameters are denied.
Downloads contain code-defined headers only, with no tenant geography, contacts,
examples or permissions-owned fields. No source lookup or tenant existence oracle
is added. Header suggestions appear only in already-authorized batch detail, never
batch lists; results contain column IDs and allowlisted destinations, not row data.

Team creator/C1 authority scope and Personal Workspace scope remain unchanged.
Owner/staff/superuser/customer_type confer no bypass. Existing upload/package limits,
formula rejection, preview pagination, commit locking, revision checks and immutable
committed batches remain. Suggestions and templates neither write nor convert data.
